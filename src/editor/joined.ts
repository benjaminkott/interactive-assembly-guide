/** What holds together when a step ends: the things that lie there, what they are called, and what is not joined yet. */
import { Vector3 } from "three";
import type { WrittenGuide } from "../format.js";
import { alike, wasteOf } from "./floor.js";
import type { Room } from "./room.js";
import { listed } from "./shown.js";
import { set, valueOf } from "./text.js";
import type { Work } from "./work.js";
import { setText } from "./words.js";

/** Parts that are joined, or one that lies alone. */
export interface Thing {
  parts: string[];
  /** The group that stands for it, where the guide has one. It may still get parts in later steps. */
  group: string | null;
  /** What it is made of, by names of the guide: groups where there are any, and the parts beside them. */
  of: string[];
  /** The parts can get a name of their own as one thing. */
  open: boolean;
}

const known = new WeakMap<Room, Map<string, string[]>>();
/** The parts that a part lies against in the finished product. */
function besides(room: Room, names: Iterable<string>): Map<string, string[]> {
  let own = known.get(room);
  if (!own) {
    const boxes = [...names].map((n) => [n, room.box(n)] as const);
    own = new Map(boxes.map(([n, a]) => [n, boxes.flatMap(([m, b]) => (m !== n && room.touch(a, b) ? [m] : []))]));
    known.set(room, own);
  }
  return own;
}

/** What lies there when a step of the picture ends. Parts are joined that belong together in the product and are together now. */
export function thingsAt(work: Work, at: number): Thing[] {
  const { timeline } = work.plan;
  const plan = timeline.steps[at]!;
  const { room } = work;
  const { guide } = work.shown;
  const poses = timeline.matrices(at, Infinity);
  const beside = besides(room, work.parts.keys());
  // What stands around the product is no part of it: what lies on it is not joined to it.
  const waste = wasteOf(plan, timeline);
  const rest = new Set(
    [...plan.visible].filter((n) => beside.has(n) && !waste.has(n) && guide.parts?.[n]?.kind !== "context"),
  );
  const there = new Set(rest);
  const together = (a: string, b: string) => {
    const [p, q] = [poses.get(a)!, poses.get(b)!];
    if (alike(p, q) || (p.bent ?? q.bent)) {
      return true;
    }
    // A dowel that is only halfway in is joined. Two things that lie side by side on the floor are not, though they may touch.
    const off = (n: string) => {
      const at = new Vector3(...room.middle(n));
      return at.clone().applyMatrix4(p).distanceTo(at.applyMatrix4(q));
    };
    return Math.min(off(a), off(b)) < 0.15 * room.size && room.touch(room.boxAt(a, p), room.boxAt(b, q));
  };
  const out: Thing[] = [];
  for (const first of there) {
    if (!rest.delete(first)) {
      continue;
    }
    const parts = [first];
    for (const n of parts) {
      for (const m of beside.get(n)!) {
        if (rest.has(m) && together(n, m)) {
          rest.delete(m);
          parts.push(m);
        }
      }
    }
    out.push({ parts, ...named(guide, room, parts, there) });
  }
  return out;
}
/** Which groups of the guide stand for these parts. What a group gets only later does not count. */
function named(
  guide: Pick<WrittenGuide, "groups">,
  room: Room,
  parts: string[],
  there: ReadonlySet<string>,
): Omit<Thing, "parts"> {
  if (parts.length < 2) {
    return { group: null, of: parts, open: false };
  }
  const own = new Set(parts);
  const groups = Object.keys(guide.groups ?? {}).map((id) => {
    const all = room.own(id);
    const now = all.filter((n) => there.has(n));
    return { id, all, now, inside: now.length > 0 && now.every((n) => own.has(n)) };
  });
  const whole = groups.filter((g) => g.inside && g.now.length === own.size).sort((a, b) => a.all.length - b.all.length);
  const smaller = groups.filter((g) => g.inside && g.now.length < own.size).sort((a, b) => b.now.length - a.now.length);
  const of: string[] = [];
  const left = new Set(parts);
  for (const g of smaller) {
    if (g.now.every((n) => left.has(n))) {
      of.push(g.id);
      g.now.forEach((n) => void left.delete(n));
    }
  }
  // A group that has only some of these parts, and others that lie elsewhere, cannot be inside a new one.
  const torn = groups.some((g) => !g.inside && g.now.some((n) => own.has(n)) && !parts.every((n) => g.all.includes(n)));
  return { group: whole[0]?.id ?? null, of: [...of, ...left], open: !torn };
}
/** What a thing is called; null where nobody has named it. */
export const thingName = (work: Work, t: Thing): string | null =>
  t.group ? work.name(t.group) : t.parts.length === 1 ? work.name(t.parts[0]!) : null;
/** What it is made of, in words. */
export const madeOf = (work: Work, t: Thing): string =>
  listed(
    t.of.map((n) => work.name(n)),
    3,
  );

/** Gives joined parts a name: the group they have is renamed, or they become one, with the groups they are made of inside. */
export function nameThing(text: string, t: Thing, value: string, language: string): string {
  const name = value.trim();
  if (t.group) {
    return setText(text, ["groups", t.group, "name"], name, language);
  }
  const { groups = {}, parts = {} } = valueOf(text) as WrittenGuide;
  const taken = new Set([...Object.keys(groups), ...Object.keys(parts), ...t.parts]);
  const plain = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const base = plain || "assembly";
  let id = base;
  for (let i = 2; taken.has(id); i++) {
    id = `${base}-${i}`;
  }
  return set(text, ["groups", id], { name, parts: t.of });
}

const told = new WeakMap<object, Map<number, { things: Thing[]; state: State }>>();
/** The same, worked out once for each plan: the list of steps asks for every step again and again. */
export function endOf(work: Work, at: number): { things: Thing[]; state: State } {
  const all = told.get(work.plan) ?? new Map<number, { things: Thing[]; state: State }>();
  told.set(work.plan, all);
  let own = all.get(at);
  if (!own) {
    const things = thingsAt(work, at);
    all.set(at, (own = { things, state: stateOf(work, at, things) }));
  }
  return own;
}

export interface State {
  kind: "empty" | "loose" | "placed" | "joined";
  text: string;
  /** The parts that are not joined. */
  loose: string[];
}
/** Where a step stands. Whether it is finished is what the person says. */
export function stateOf(work: Work, at: number, things = thingsAt(work, at)): State {
  const { runs } = work.plan.timeline.steps[at]!;
  const { parts } = work.shown.guide;
  if (!runs.length) {
    return { kind: "empty", text: "No part moves in this step", loose: [] };
  }
  const beside = besides(work.room, work.parts.keys());
  const there = new Set(things.flatMap((t) => t.parts));
  const alone = things.filter((t) => t.parts.length === 1).map((t) => t.parts[0]!);
  const loose = alone.filter((n) => !parts?.[n]?.optional && beside.get(n)!.some((m) => there.has(m)));
  if (loose.length) {
    const text =
      loose.length === 1 ? `${work.name(loose[0]!)} is not joined yet` : `${loose.length} parts are not joined yet`;
    return { kind: "loose", text, loose };
  }
  return alone.length
    ? { kind: "placed", text: "All parts are in place", loose }
    : { kind: "joined", text: "All parts are joined", loose };
}
