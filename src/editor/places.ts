/** Where a part goes that is not built in yet: every place where it, or a part just like it, lies against something that stands there. */
import type { Stand } from "../timeline.js";
import type { Matrix4 } from "three";
import { alike } from "./floor.js";
import { endOf, type Thing } from "./joined.js";
import type { Work } from "./work.js";

export interface Place {
  /** The part whose place it is. Of equal parts it may be another one than the hand took. */
  part: string;
  /** What it is joined to there. */
  to: Thing;
  /** Where that stands when the step ends, and so where the part is seen. */
  pose: Stand;
  /** The part is carried along with it. Else it has to come into the group first, or it goes where the finished product has it. */
  carried: boolean;
}

const near = (a: Matrix4, b: Matrix4): boolean => a.elements.every((x, i) => Math.abs(x - b.elements[i]!) < 1e-2);

/** The parts in no step that are the same as this one, itself first. Where the guide has different names for them, as for a leg A and a leg B, they are not. */
export function equals(work: Work, part: string): string[] {
  const { parts } = work.shown.guide;
  const other = (n: string) => Boolean(parts?.[n]?.name && parts[part]?.name) && work.name(n) !== work.name(part);
  return [part, ...work.loose.filter((n) => n !== part && !other(n) && work.room.same(n, part))];
}

/** The free places of a part when a step of the picture ends. */
export function placesOf(work: Work, at: number, part: string): Place[] {
  const { timeline } = work.plan;
  const { room } = work;
  const { things } = endOf(work, at);
  const poses = timeline.matrices(at, Infinity);
  const out: Place[] = [];
  for (const own of equals(work, part)) {
    const box = room.box(own);
    const carrier = timeline.carrier(at, Infinity, own);
    for (const to of things) {
      // A part that was bent has no place of its own to go by; its neighbours say where the thing stands.
      const beside = to.parts.filter((n) => !poses.get(n)!.bent && room.touch(box, room.box(n)));
      const seen: Stand[] = [];
      for (const n of beside) {
        const pose = poses.get(n)!;
        if (!seen.some((m) => alike(m, pose))) {
          seen.push(pose);
          out.push({ part: own, to, pose, carried: near(carrier, pose) });
        }
      }
    }
  }
  return out;
}
