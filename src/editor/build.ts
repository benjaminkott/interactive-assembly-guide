/**
 * Building by hand: a part goes to its place, a thing that lies there is joined to another one or stands up, and the first
 * part of something new is laid on the floor. Each is one change of the text, and is tried before it is taken over: what
 * the steps before show stays as it is.
 *
 * What lies on the floor is a group with a `set`. What is joined to it comes into that group, so it lies there with it.
 */
import { Box3, Matrix4, Quaternion, Vector3 } from "three";
import type { WrittenGuide } from "../format.js";
import type { Planned } from "../planner.js";
import { alike } from "./floor.js";
import { endOf, type Thing } from "./joined.js";
import type { V } from "./moves.js";
import { sameSpot, type Place } from "./places.js";
import { settleShows } from "./shows.js";
import { removePart, type Outcome } from "./steps.js";
import { append, find, insert, remove, set, valueOf } from "./text.js";
import { SIDES } from "./ways.js";
import type { Work } from "./work.js";

const HOME = new Matrix4();
const round = (x: number, k = 1000): number => Math.round(x * k) / k + 0;
const guideOf = (text: string): WrittenGuide => valueOf(text) as WrittenGuide;

/** A place as the format has it, turned about the middle of the thing. */
export function poseOf(m: Matrix4, middle: V): unknown {
  const c = new Vector3(...middle);
  const move = c.clone().applyMatrix4(m).sub(c).toArray();
  const q = new Quaternion().setFromRotationMatrix(m).normalize();
  if (q.w < 0) {
    q.set(-q.x, -q.y, -q.z, -q.w);
  }
  const degrees = (2 * Math.acos(Math.min(1, q.w)) * 180) / Math.PI;
  const by = move.map((x) => round(x, 100)) as V;
  if (degrees < 0.01) {
    return by;
  }
  const axis = new Vector3(q.x, q.y, q.z).normalize().toArray();
  const turn = { axis: axis.map((x) => round(x, 1e6)), degrees: round(degrees), at: middle.map((x) => round(x, 100)) };
  return by.some((x) => x !== 0) ? { move: by, turn } : { turn };
}

/** What a hand can take: a part, or a thing that is built, by the name the guide moves it by. */
export interface Taken {
  what: string;
  parts: string[];
  /** Where it is now; null while it is not there. */
  from: Matrix4 | null;
}
export const partTaken = (part: string): Taken => ({ what: part, parts: [part], from: null });
/** A built thing; null where the guide has no name to move it by. */
export function thingTaken(work: Work, at: number, t: Thing): Taken | null {
  const what = t.group ?? layerOf(work.written, t.parts) ?? (t.parts.length === 1 ? t.parts[0]! : null);
  const from = work.plan.timeline.matrices(at, Infinity).get(t.parts[0]!);
  return what && from ? { what, parts: t.parts, from } : null;
}
/** The group a thing lies in: of a single part that was laid down, too. */
export function layerOf(guide: WrittenGuide, parts: readonly string[]): string | null {
  const laid = new Set(guide.steps.flatMap((s) => Object.keys(s.set ?? {})));
  const own = Object.entries(guide.groups ?? {}).find(
    ([id, g]) => laid.has(id) && g.parts.length === 1 && parts.length === 1 && g.parts[0] === parts[0],
  );
  return own?.[0] ?? null;
}

/** Parts that all have the same pose. */
const all = (parts: string[], pose: Matrix4) => new Map(parts.map((n) => [n, pose]));

// ── Joining ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** From where a thing comes to its place, against where that stands: from above as it is seen, else from the first free side, and from below only when no other is free. */
export function comesIn(work: Work, what: string, there: ReadonlySet<string>, pose: Matrix4): V {
  const up = (d: readonly number[]) => new Vector3(...(d as V)).transformDirection(pose).z;
  const sides = SIDES.toSorted((a, b) => up(b.d) - up(a.d));
  const side = sides.find((s) => !work.room.blocked(what, s.d as V, there).length) ?? sides[0]!;
  const far = work.room.away(what, side.d as V, there);
  return side.d.map((x) => round(x * far, 10)) as V;
}

/** Puts something to a place. */
export function put(work: Work, step: number, taken: Taken, place: Place): Outcome {
  const at = work.seenAs(step)!;
  let { text } = work;
  const { what } = taken;
  const guide = guideOf(text);
  const { to, pose } = place;
  if (to && !place.carried) {
    const group = to.group ?? layerOf(guide, to.parts);
    if (!group) {
      return { no: `Give the ${to.parts.length} joined parts a name first. Then other parts can be joined to them.` };
    }
    text = into(text, group, what);
    if (taken.from) {
      text = against(text, step, what, group, pose, taken.from, work.room.middle(what));
    }
  }
  const there = new Set((to?.parts ?? []).filter((n) => !taken.parts.includes(n)));
  const near = to || !taken.from ? comesIn(work, what, there, pose) : null;
  const start = taken.from && poseOf(pose.clone().invert().multiply(taken.from), work.room.middle(what));
  const way = !start ? { from: near } : near ? { path: [start, near, [0, 0, 0]] } : { from: start };
  text = comes(text, step, { what, ...way });
  return tried(work, text, at, all(taken.parts, pose));
}
/** Brings a movement into a step, as the last one, and what it moves into the picture. */
export function comes(text: string, step: number, value: Record<string, unknown>): string {
  const path = ["steps", step, "moves"];
  const guide = guideOf(text);
  const next = find(text, path)
    ? insert(text, path, guide.steps[step]!.moves!.length, [{ value }])
    : set(text, path, [value]);
  return settleShows(
    guide,
    next,
    guide.steps.map((_, i) => i),
  );
}
/** A part or a group comes into a group. */
export function into(text: string, group: string, what: string): string {
  const { parts } = guideOf(text).groups![group]!;
  return parts.includes(what) ? text : append(text, ["groups", group, "parts"], [{ value: what }]);
}
/** A thing that lies somewhere by itself comes into a group that lies somewhere, too: from then on its place is told against that one. */
function against(
  text: string,
  step: number,
  what: string,
  group: string,
  pose: Matrix4,
  from: Matrix4,
  middle: V,
): string {
  const { steps } = guideOf(text);
  const has = (id: string) => steps.findIndex((s, i) => i <= step && s.set?.[id] !== undefined);
  const [mine, its] = [has(what), has(group)];
  if (mine < 0) {
    return text;
  }
  let out = set(text, ["steps", mine, "set", what], poseOf(pose.clone().invert().multiply(from), middle));
  if (its > mine) {
    const value = steps[its]!.set![group];
    out = unset(out, its, group);
    out = set(out, ["steps", mine, "set", group], value);
  }
  return out;
}
function unset(text: string, step: number, id: string): string {
  const own = guideOf(text).steps[step]!.set ?? {};
  return remove(text, ["steps", step, "set", ...(Object.keys(own).length > 1 ? [id] : [])]);
}

// ── On the floor ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** The height of the floor: under all that is there, else under the finished product. */
export function floorAt(work: Work, at: number): number {
  const poses = work.plan.timeline.matrices(at, Infinity);
  const seen = [...work.plan.timeline.steps[at]!.visible].filter((n) => work.parts.has(n));
  const boxes = seen.length
    ? seen.map((n) => work.room.boxAt(n, poses.get(n)!))
    : [...work.parts.keys()].map((n) => work.room.box(n));
  return Math.min(...boxes.map((b) => b.min.z));
}
/** A part as it lies flat, with the least turn; its middle over this point, or on the next free spot. */
export function flatOn(work: Work, at: number, part: string, over: { x: number; y: number } | null): Matrix4 {
  const { room } = work;
  const c = new Vector3(...room.middle(part));
  const box = room.box(part);
  const turned = [null, "X", "Y"].map((k) =>
    k === "X" ? new Matrix4().makeRotationX(Math.PI / 2) : k === "Y" ? new Matrix4().makeRotationY(Math.PI / 2) : HOME,
  );
  const tall = turned.map((m) => {
    const b = box.clone().applyMatrix4(m);
    return b.max.z - b.min.z;
  });
  const least = Math.min(...tall);
  const m = turned[tall.findIndex((h) => h <= least + room.near)]!;
  const set = (x: number, y: number) =>
    new Matrix4()
      .makeTranslation(x, y, 0)
      .multiply(m)
      .multiply(new Matrix4().makeTranslation(-c.x, -c.y, -c.z));
  const floor = floorAt(work, at);
  const down = (p: Matrix4) => {
    const b = box.clone().applyMatrix4(p);
    return new Matrix4().makeTranslation(0, 0, floor - b.min.z).multiply(p);
  };
  if (over) {
    return down(set(over.x, over.y));
  }
  const poses = work.plan.timeline.matrices(at, Infinity);
  const taken = [...work.plan.timeline.steps[at]!.visible]
    .filter((n) => work.parts.has(n))
    .map((n) => room.boxAt(n, poses.get(n)!));
  const free = (p: Matrix4) => {
    const b = box
      .clone()
      .applyMatrix4(p)
      .expandByVector(new Vector3(1, 1, 0).multiplyScalar(room.size * 0.08));
    const all = new Box3(b.min.clone().setZ(-Infinity), b.max.clone().setZ(Infinity));
    return !taken.some((t) => t.intersectsBox(all));
  };
  const [x0, y0] = room.centre;
  for (let ring = 0; ring < 40; ring++) {
    const n = ring ? 16 : 1;
    for (let k = 0; k < n; k++) {
      // In front first: there one sees it.
      const a = -Math.PI / 2 + ((k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2 * Math.PI) / n;
      const p = down(set(x0 + Math.cos(a) * ring * room.size * 0.15, y0 + Math.sin(a) * ring * room.size * 0.15));
      if (free(p)) {
        return p;
      }
    }
  }
  return down(set(x0, y0));
}
/** Lays the first part of something new on the floor. */
export function lay(work: Work, step: number, part: string, pose: Matrix4): Outcome {
  const at = work.seenAs(step)!;
  const { groups = {}, parts = {} } = guideOf(work.text);
  const taken = new Set([...Object.keys(groups), ...Object.keys(parts), ...work.parts.keys()]);
  let n = 1;
  while (taken.has(`assembly-${n}`)) {
    n++;
  }
  const id = `assembly-${n}`;
  let text = set(work.text, ["groups", id], { name: `Assembly ${n}`, parts: [part] });
  text = set(text, ["steps", step, "set", id], poseOf(pose, work.room.middle(part)));
  const up = new Vector3(0, 0, 1).transformDirection(pose.clone().invert());
  const high = work.room.size * 0.25;
  text = comes(text, step, { what: part, from: up.toArray().map((x) => round(x * high, 10)) });
  return tried(work, text, at, all([part], pose));
}

/** Rolls what this step has laid on the floor over its long side, so that it lies on the next one; null where it was not laid here. */
export function rolled(work: Work, step: number, part: string): Outcome | null {
  const at = work.seenAs(step);
  const { steps, groups = {} } = work.written;
  const id = Object.keys(steps[step]!.set ?? {}).find((n) => groups[n] && work.room.own(n).includes(part));
  if (at === null || !id) {
    return null;
  }
  const { room } = work;
  const { timeline } = work.plan;
  const pose = timeline.matrices(at, Infinity).get(part)!;
  if (sameSpot(pose, HOME)) {
    return null;
  }
  const there = room.own(id).filter((n) => timeline.steps[at]!.visible.has(n));
  const boxOf = (m: Matrix4) => there.reduce((all, n) => all.union(room.boxAt(n, m)), new Box3());
  const box = boxOf(pose);
  const size = box.getSize(new Vector3());
  const c = box.getCenter(new Vector3());
  const turn = size.x > size.y ? new Matrix4().makeRotationX(Math.PI / 2) : new Matrix4().makeRotationY(Math.PI / 2);
  const next = new Matrix4()
    .makeTranslation(c)
    .multiply(turn)
    .multiply(new Matrix4().makeTranslation(c.clone().negate()))
    .multiply(pose);
  next.premultiply(new Matrix4().makeTranslation(0, 0, box.min.z - boxOf(next).min.z));
  let text = set(work.text, ["steps", step, "set", id], poseOf(next, room.middle(id)));
  // The first part still comes down from above.
  const own = steps[step]!.moves ?? [];
  const first = own.findIndex((m) => m.what === groups[id]!.parts[0] && Array.isArray(m.from));
  if (first >= 0) {
    const far = Math.hypot(...(own[first]!.from as V));
    const up = new Vector3(0, 0, 1).transformDirection(next.clone().invert());
    text = set(
      text,
      ["steps", step, "moves", first, "from"],
      up.toArray().map((x) => round(x * far, 10)),
    );
  }
  return tried(work, text, at, all(there, next));
}

// ── Out again ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Takes out what a step brought. An assembly that nothing is left of goes, too. */
export function takeOut(text: string, step: number, move: number, nth: number | null): Outcome {
  const out = removePart(text, step, move, nth);
  if ("no" in out) {
    return out;
  }
  const guide = guideOf(out.text);
  const moved = new Set(
    guide.steps.flatMap((s) =>
      (s.moves ?? []).flatMap((m) => [
        m.what,
        ...(m.with ?? []).map((t) => t.what),
        ...(m.again ?? []).map((t) => (typeof t === "string" ? t : t.what)),
      ]),
    ),
  );
  const shown = new Set(guide.steps.flatMap((s) => s.show ?? []));
  let next = out.text;
  for (const [id, g] of Object.entries(guide.groups ?? {})) {
    const inside = Object.values(guide.groups!).some((o) => o.parts.includes(id));
    const own = /^assembly-\d+$/.test(id) && !inside && !moved.has(id) && !shown.has(id);
    if (own && !g.parts.some((n) => moved.has(n) || shown.has(n))) {
      guide.steps.forEach((s, i) => {
        if (s.set?.[id] !== undefined) {
          next = unset(next, i, id);
        }
      });
      next = remove(next, ["groups", ...(Object.keys(guideOf(next).groups!).length > 1 ? [id] : [])]);
    }
  }
  return { ...out, text: next };
}

/** Takes everything apart: one empty step is left, and the parts with their names. */
export function apart(text: string): Outcome {
  const { groups = {}, steps, ...rest } = guideOf(text);
  let next = set(text, ["steps"], [{ title: "First step", view: { turn: 32, tilt: 28 } }]);
  // A group that the end of the guide or a choice of the reader names stays, with the groups in it.
  const said = JSON.stringify(rest);
  const stays = new Set(Object.keys(groups).filter((id) => said.includes(JSON.stringify(id))));
  for (const id of stays) {
    groups[id]!.parts.filter((n) => groups[n]).forEach((n) => stays.add(n));
  }
  const go = Object.keys(groups).filter((id) => !stays.has(id));
  if (go.length) {
    next = stays.size ? go.reduce((t, id) => remove(t, ["groups", id]), next) : remove(next, ["groups"]);
  }
  return { text: next, from: steps.length ? [0] : [] };
}

// ── Whether it holds ──────────────────────────────────────────────────────────────────────────────────────────────────

const CANNOT = "This part cannot go there without a change of other steps.";
/** Takes a change only if the part is where it should be when the step ends, and all else is where it was. */
export function tried(work: Work, text: string, at: number, ends: ReadonlyMap<string, Matrix4>): Outcome {
  let next: Planned;
  try {
    next = work.planOf(text);
  } catch (e) {
    return { no: e instanceof Error ? e.message : String(e) };
  }
  const [was, now] = [work.plan.timeline, next.timeline];
  for (let i = 0; i <= at; i++) {
    for (const time of i === at ? [Infinity] : [0, Infinity]) {
      const [a, b] = [was.matrices(i, time), now.matrices(i, time)];
      const seen = was.steps[i]!.visible;
      if ([...seen].some((n) => !(i === at && ends.has(n)) && !alike(a.get(n)!, b.get(n)!))) {
        return { no: CANNOT };
      }
      if (i < at && now.steps[i]!.visible.size !== seen.size) {
        return { no: CANNOT };
      }
    }
  }
  const end = now.matrices(at, Infinity);
  const right = [...ends].every(([n, pose]) => now.steps[at]!.visible.has(n) && sameSpot(end.get(n)!, pose));
  return right ? { text, from: work.steps.map((_, i) => i) } : { no: CANNOT };
}

/** The things at the end of a step that can be taken as one: those that do not make up all there is, or do not stand where they belong. */
export function takeable(work: Work, at: number): { thing: Thing; taken: Taken }[] {
  const { things } = endOf(work, at);
  return things.flatMap((thing) => {
    const taken = thingTaken(work, at, thing);
    return taken && (things.length > 1 || !sameSpot(taken.from!, HOME)) ? [{ thing, taken }] : [];
  });
}
