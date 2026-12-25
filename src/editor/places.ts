/** Where a part goes that is not built in yet: every place where it, or a part just like it, lies against something that stands there. */
import type { Stand } from "../timeline.js";
import { Matrix4 } from "three";
import { alike } from "./floor.js";
import { endOf, type Thing } from "./joined.js";
import type { Work } from "./work.js";

export interface Place {
  /** The part whose place it is. Of equal parts it may be another one than the hand took. */
  part: string;
  /** What it is joined to there; null where it stands by itself. */
  to: Thing | null;
  /** Where that stands when the step ends, and so where the part is seen. */
  pose: Matrix4;
  /** The part is carried along with it. Else it has to come into the group first, or it goes where the finished product has it. */
  carried: boolean;
}

/** Whether two things stand alike, for the eye. */
export const sameSpot = (a: Matrix4, b: Matrix4): boolean =>
  a.elements.every((x, i) => Math.abs(x - b.elements[i]!) < 1e-2);

/** The parts in no step that are the same as this one, itself first. Where the guide has different names for them, as for a leg A and a leg B, they are not. */
export function equals(work: Work, part: string): string[] {
  const { parts } = work.shown.guide;
  const other = (n: string) => Boolean(parts?.[n]?.name && parts[part]?.name) && work.name(n) !== work.name(part);
  return [part, ...work.loose.filter((n) => n !== part && !other(n) && work.room.same(n, part))];
}

/** The places of some parts beside the things that are there, each thing in its own place. */
function beside(work: Work, at: number, own: string, parts: readonly string[], things: Thing[]): Place[] {
  const { timeline } = work.plan;
  const { room } = work;
  const poses = timeline.matrices(at, Infinity);
  const carrier = timeline.carrier(at, Infinity, own);
  return things.flatMap((to) => {
    // A part that was bent has no place of its own to go by; its neighbours say where the thing stands.
    const near = to.parts.filter((n) => !poses.get(n)!.bent && parts.some((p) => room.touch(room.box(p), room.box(n))));
    const seen: Stand[] = [];
    for (const n of near) {
      const pose = poses.get(n)!;
      if (!seen.some((m) => alike(m, pose))) {
        seen.push(pose);
      }
    }
    return seen.map((pose) => ({ part: own, to, pose, carried: sameSpot(carrier, pose) }));
  });
}
/** The free places of a part when a step of the picture ends. Where nothing stands yet it has the one in the finished product. */
export function placesOf(work: Work, at: number, part: string): Place[] {
  const { things } = endOf(work, at);
  const all = equals(work, part);
  return things.length ? all.flatMap((own) => beside(work, at, own, [own], things)) : all.map(alone);
}
const alone = (part: string): Place => ({ part, to: null, pose: new Matrix4(), carried: true });
/** The places of a thing that is built: at the others, and where it stands in the finished product. */
export function placesOfThing(work: Work, at: number, what: string, thing: Thing): Place[] {
  const { things } = endOf(work, at);
  const others = things.filter((t) => t.parts[0] !== thing.parts[0]);
  const from = work.plan.timeline.matrices(at, Infinity).get(thing.parts[0]!)!;
  const out = beside(work, at, what, thing.parts, others).filter((p) => !sameSpot(p.pose, from));
  const home = alone(what);
  return sameSpot(from, home.pose) || out.some((p) => sameSpot(p.pose, home.pose)) ? out : [...out, home];
}
