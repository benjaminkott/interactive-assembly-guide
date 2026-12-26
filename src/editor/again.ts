/**
 * The same again: what was done once with a part, or with all parts of a step, is done with the equal parts that are left.
 * An equal part stands somewhere else in the product, and often turned. The motion that brings the one part onto the other
 * also brings its movement there.
 */
import { Box3, Matrix4, Quaternion, Vector3 } from "three";
import type { WrittenGuide } from "../format.js";
import { comesIn, into, layerOf, poseOf, tried } from "./build.js";
import { membersOf, neat, WAYS, wayOnly, type Member, type V, type WrittenTrack } from "./moves.js";
import { equals, placesOf, sameSpot, type Place } from "./places.js";
import { isHome } from "./room.js";
import { settleShows } from "./shows.js";
import type { Outcome } from "./steps.js";
import { append, set, valueOf } from "./text.js";
import type { Work } from "./work.js";

const guideOf = (text: string): WrittenGuide => valueOf(text) as WrittenGuide;
const HOME = new Matrix4();

// ── How one part lies against an equal one ────────────────────────────────────────────────────────────────────────────

/** The turns that equal parts of a product have against each other: by quarters about each axis, and about the upright one also as the legs of a stool. None comes first. */
const TURNS: Matrix4[] = (() => {
  const out = [new Matrix4()];
  const add = (m: Matrix4) => {
    if (!out.some((o) => sameSpot(o, m))) {
      out.push(m);
    }
  };
  const about = (x: number, y: number, z: number, degrees: number) =>
    new Matrix4().makeRotationAxis(new Vector3(x, y, z), (degrees * Math.PI) / 180);
  add(about(0, 0, 1, 180));
  add(about(1, 0, 0, 180));
  add(about(0, 1, 0, 180));
  for (const part of [30, 45, 72]) {
    for (let n = part; n < 360; n += part) {
      add(about(0, 0, 1, n));
    }
  }
  for (let x = 0; x < 360; x += 90) {
    for (let y = 0; y < 360; y += 90) {
      for (let z = 0; z < 360; z += 90) {
        add(
          about(1, 0, 0, x)
            .multiply(about(0, 1, 0, y))
            .multiply(about(0, 0, 1, z)),
        );
      }
    }
  }
  return out;
})();
interface Motion {
  m: Matrix4;
  /** How far the points of the one part lie from those of the other then, at most. */
  off: number;
}
/** The motions that bring a part onto an equal one, the best first. A round dowel has many, a leg with its holes has one. */
function motions(work: Work, a: string, b: string): Motion[] {
  const { room } = work;
  const [p, q] = [new Vector3(...room.body(a).centre), new Vector3(...room.body(b).centre)];
  const all = TURNS.flatMap((turn) => {
    const m = new Matrix4().setPosition(q.clone().sub(p.clone().applyMatrix4(turn))).multiply(turn);
    const off = room.covers(a, b, m);
    return off === null ? [] : [{ m, off }];
  });
  return all.sort((x, y) => x.off - y.off);
}
/** The motions that are as good as the best one, in the order of the turns. */
function good(work: Work, all: Motion[]): Motion[] {
  const least = Math.min(...all.map((x) => x.off));
  return all.filter((x) => x.off <= least + 0.1 * work.room.near);
}

// ── The movement of the one, brought to the other ─────────────────────────────────────────────────────────────────────

const numbers = (v: unknown): v is V => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number");
/** The way of a part as an equal one goes it; null where the guide says it in a way that belongs to the one part alone. */
function moved(track: WrittenTrack, m: Matrix4): Partial<WrittenTrack> | null {
  const turn = new Quaternion().setFromRotationMatrix(m);
  const along = (v: V): V => neat(new Vector3(...v).applyQuaternion(turn).toArray() as V);
  const to = (v: V): V => neat(new Vector3(...v).applyMatrix4(m).toArray() as V);
  let fits = !track.bend && !track.wire;
  const one = (raw: unknown): unknown => {
    if (numbers(raw)) {
      return along(raw);
    }
    if (typeof raw !== "object" || raw === null) {
      fits = false;
      return raw;
    }
    const out: Record<string, unknown> = { ...raw };
    for (const key of ["move", "by"]) {
      if (out[key] !== undefined) {
        out[key] = one(out[key]);
      }
    }
    if (out.turn) {
      const { axis, at = [0, 0, 0], ...rest } = out.turn as Record<string, unknown>;
      if (numbers(axis) && numbers(at)) {
        // An axis is a direction: finer than a millimetre's hundredth.
        const line = new Vector3(...axis).applyQuaternion(turn).toArray();
        out.turn = { axis: line.map((x) => Math.round(x * 1e6) / 1e6 + 0), ...rest, at: to(at) };
      } else {
        fits = false;
      }
    }
    return out;
  };
  const key = WAYS.find((k) => track[k] !== undefined);
  const raw = key && track[key];
  const way = key && { [key]: key !== "from" && Array.isArray(raw) ? raw.map(one) : one(raw) };
  return way && fits ? way : null;
}
/** The last stretch of a way, as a direction from the place outwards. */
function leaves(way: Partial<WrittenTrack>): V | null {
  const last = way.from ?? way.legs?.at(-1) ?? way.path?.findLast((x) => !numbers(x) || x.some((k) => k !== 0));
  const by = numbers(last)
    ? last
    : ((last as { by?: unknown; move?: unknown })?.by ?? (last as { move?: unknown })?.move);
  if (!numbers(by) || by.every((x) => x === 0)) {
    return null;
  }
  const out = new Vector3(...by).normalize().toArray() as V;
  return way.legs ? (out.map((x) => -x + 0) as V) : out;
}
const isTurned = (way: Partial<WrittenTrack>) => /"(turn|degrees)"/.test(JSON.stringify(way));
/** As it stands in `again`: a name alone where it goes just the way of the first one. */
function written(what: string, way: Partial<WrittenTrack>, first: WrittenTrack): string | Record<string, unknown> {
  return !isTurned(way) && JSON.stringify(way) === JSON.stringify(wayOnly(first)) ? what : { what, ...way };
}
/** Adds parts to those that follow in a move, and brings what they need into the pictures of the steps. */
function follow(text: string, step: number, move: number, more: (string | Record<string, unknown>)[]): string {
  const path = ["steps", step, "moves", move, "again"];
  return guideOf(text).steps[step]!.moves![move]!.again
    ? append(
        text,
        path,
        more.map((value) => ({ value })),
      )
    : set(text, path, more);
}
const settled = (before: string, text: string): string => {
  const guide = guideOf(before);
  return settleShows(
    guide,
    text,
    guide.steps.map((_, i) => i),
  );
};
/** Glue is told by its places in the product: drops are put on the others, too, a line is not. */
function glued(text: string, step: number, move: number, by: Matrix4[]): string | null {
  const { glue } = guideOf(text).steps[step]!.moves![move]!;
  if (!glue || !(glue.at || glue.line || glue.on)) {
    return text;
  }
  const at = glue.at as unknown[] | undefined;
  if (!at || glue.line || glue.on || !at.every(numbers)) {
    return null;
  }
  const more = by.flatMap((m) => at.map((v) => neat(new Vector3(...v).applyMatrix4(m).toArray() as V)));
  return append(
    text,
    ["steps", step, "moves", move, "glue", "at"],
    more.map((value) => ({ value })),
  );
}
const GLUE = "The glue of this movement belongs to its own parts. Take the other parts one by one.";

// ── Equal parts in one go ─────────────────────────────────────────────────────────────────────────────────────────────

/** The free places of the parts that are equal to the one a movement brings, one for each part; from one to the next as a hand goes. */
export function moreOf(work: Work, step: number, member: Member | null): Place[] {
  const at = work.seenAs(step);
  const part = member?.what;
  if (at === null || !part || !work.parts.has(part) || !work.loose.length || member.track.bend || member.track.cut) {
    return [];
  }
  const all = new Map<string, Place>();
  for (const p of placesOf(work, at, part)) {
    if (p.part !== part && p.to && !all.has(p.part)) {
      all.set(p.part, p);
    }
  }
  const spot = (n: string, m: Matrix4) => new Vector3(...work.room.middle(n)).applyMatrix4(m);
  const pose = work.plan.timeline.matrices(at, Infinity).get(part);
  const out: Place[] = [];
  let from = pose ? spot(part, pose) : new Vector3();
  while (all.size) {
    const far = (p: Place) => spot(p.part, p.pose).distanceTo(from);
    const next = [...all.values()].reduce((a, b) => (far(b) < far(a) - 0.01 ? b : a));
    all.delete(next.part);
    out.push(next);
    from = spot(next.part, next.pose);
  }
  return out;
}
/** Brings them all in after the first one. */
export function bringMore(work: Work, step: number, member: Member, places: Place[]): Outcome {
  const at = work.seenAs(step)!;
  const part = member.what!;
  const first = work.steps[step]!.moves![member.move]!;
  let { text } = work;
  const by: Matrix4[] = [];
  const more: (string | Record<string, unknown>)[] = [];
  for (const p of places) {
    if (!p.carried) {
      const group = p.to!.group ?? layerOf(guideOf(text), p.to!.parts);
      if (!group) {
        return {
          no: `Give the ${p.to!.parts.length} joined parts a name first. Then other parts can be joined to them.`,
        };
      }
      text = into(text, group, p.part);
    }
    const there = new Set(p.to!.parts);
    const all = good(work, motions(work, part, p.part)).flatMap(({ m }) => {
      const way = moved(member.track, m);
      return way ? [{ m, way }] : [];
    });
    const free = all.find(({ way }) => {
      const out = leaves(way);
      return !out || !work.room.blocked(p.part, out, there).length;
    });
    // Where the way of the first one is not free, it comes from a side that is.
    const own = free?.way ?? { from: comesIn(work, p.part, there, p.pose) };
    by.push(free?.m ?? all[0]?.m ?? HOME);
    more.push(written(p.part, own, first));
  }
  const dropped = glued(text, step, member.move, by);
  if (dropped === null) {
    return { no: GLUE };
  }
  text = settled(work.text, follow(dropped, step, member.move, more));
  return tried(work, text, at, new Map(places.map((p) => [p.part, p.pose])));
}

// ── The other side ────────────────────────────────────────────────────────────────────────────────────────────────────

/** What a step can do once more: each of its parts with the equal one that is left, and the motion from here to there. */
export interface Twin {
  parts: Map<string, string>;
  m: Matrix4;
}
/** The equal parts that are left and lie to each other as those of this step do; null where there are none. */
export function twinOf(work: Work, step: number): Twin | null {
  const at = work.seenAs(step);
  const names = [...new Set(work.members(step).flatMap((m) => (m.what && work.parts.has(m.what) ? [m.what] : [])))];
  const cuts = work.members(step).some((m) => m.track.cut);
  if (at === null || !names.length || cuts || work.loose.length < names.length) {
    return null;
  }
  const left = new Map(names.map((n) => [n, equals(work, n).slice(1)]));
  if ([...left.values()].some((all) => !all.length)) {
    return null;
  }
  // The part with the fewest equal ones says most about where the others are.
  const [first, ...rest] = names.toSorted((a, b) => left.get(a)!.length - left.get(b)!.length);
  const { room } = work;
  let best: (Twin & { off: number }) | null = null;
  for (const other of left.get(first!)!) {
    for (const { m, off } of motions(work, first!, other)) {
      const parts = new Map([[first!, other]]);
      const used = new Set([other]);
      let worst = off;
      for (const n of rest) {
        const spot = new Vector3(...room.body(n).centre).applyMatrix4(m);
        const near = left
          .get(n)!
          .find((q) => !used.has(q) && spot.distanceTo(new Vector3(...room.body(q).centre)) < room.near);
        const fits = near === undefined ? null : room.covers(n, near, m);
        if (fits === null) {
          break;
        }
        parts.set(n, near!);
        used.add(near!);
        worst = Math.max(worst, fits);
      }
      if (parts.size === names.length && (!best || worst < best.off - 0.1 * room.near)) {
        best = { parts, m, off: worst };
      }
    }
  }
  return best;
}
/** Does a step once more with the equal parts: each of them follows the one it is equal to. What was laid on the floor gets another one beside it. */
export function bringTwin(work: Work, step: number, { parts, m }: Twin): Outcome {
  const at = work.seenAs(step)!;
  const { room } = work;
  const before = guideOf(work.text);
  const own = before.steps[step]!;
  const { timeline } = work.plan;
  const poses = timeline.matrices(at, Infinity);
  const visible = timeline.steps[at]!.visible;
  const back = m.clone().invert();
  let { text } = work;
  const ends = new Map<string, Matrix4>();
  const groups = new Map<string, string>();
  /** Where each new assembly lies. */
  const starts = new Map<string, unknown>();
  const laid = Object.keys(own.set ?? {}).filter((id) => before.groups?.[id]?.parts.some((n) => parts.has(n)));

  for (const id of laid) {
    const all = before.groups![id]!.parts;
    if (!all.every((n) => parts.has(n))) {
      return { no: "This assembly has other assemblies in it. Build the other one part by part." };
    }
    const taken = new Set([
      ...Object.keys(guideOf(text).groups ?? {}),
      ...Object.keys(before.parts ?? {}),
      ...work.parts.keys(),
    ]);
    let n = 1;
    while (taken.has(`assembly-${n}`)) {
      n++;
    }
    const other = `assembly-${n}`;
    groups.set(id, other);
    const lies = timeline.carrier(at, 0, all[0]!);
    const there = [...visible].filter((x) => work.parts.has(x)).map((x) => room.boxAt(x, poses.get(x)!));
    there.push(...[...ends].map(([x, p]) => room.boxAt(x, p)));
    const beside = clear(
      work,
      all.reduce((b, x) => b.union(room.boxAt(x, lies)), new Box3()),
      there,
    );
    const pose = beside.multiply(lies).multiply(back);
    const names = all.map((x) => parts.get(x)!);
    text = set(text, ["groups", other], { name: `Assembly ${n}`, parts: names });
    const start = poseOf(pose, middleOf(work, names));
    text = set(text, ["steps", step, "set", other], start);
    starts.set(other, start);
    // What the step stands up in its place ends there; else it lies where it was laid.
    all.forEach((x, i) => ends.set(names[i]!, isHome(poses.get(x)!) ? HOME : pose));
  }
  // What came into an assembly of an earlier step comes into the other one, if that is there.
  for (const [a, b] of parts) {
    if (ends.has(b)) {
      continue;
    }
    const group = Object.keys(before.groups ?? {}).find(
      (id) => before.groups![id]!.parts.includes(a) && before.steps.some((s, i) => i <= step && s.set?.[id]),
    );
    if (!group) {
      ends.set(b, HOME);
      continue;
    }
    const known = room.own(group).filter((n) => visible.has(n) && !parts.has(n));
    const other = Object.keys(before.groups!).find(
      (id) =>
        id !== group &&
        known.some((n) => room.own(id).some((q) => visible.has(q) && room.same(n, q) && room.covers(n, q, m) !== null)),
    );
    const one = other && room.own(other).find((n) => visible.has(n));
    if (!one) {
      return { no: "The other assembly is not there yet. Build it first." };
    }
    text = into(text, other, b);
    ends.set(b, poses.get(one)!);
  }
  const moves = own.moves ?? [];
  for (let k = 0; k < moves.length; k++) {
    const more: (string | Record<string, unknown>)[] = [];
    for (const x of membersOf(moves[k]!, step, k)) {
      const what = x.what && (parts.get(x.what) ?? groups.get(x.what));
      const way = what ? moved(x.track, m) : null;
      if (!what || !way) {
        return { no: "A movement of this step cannot be done the same way with other parts." };
      }
      const start = starts.get(what);
      // An assembly sets out from where it lies.
      if (start && way.path) {
        way.path = [start, ...way.path.slice(1)] as typeof way.path;
      } else if (start && way.from) {
        way.from = start as typeof way.from;
      }
      more.push(written(what, way, moves[k]!));
    }
    const dropped = glued(text, step, k, [m]);
    if (dropped === null) {
      return { no: GLUE };
    }
    text = follow(dropped, step, k, more);
  }
  return tried(work, settled(work.text, text), at, ends);
}
const middleOf = (work: Work, parts: string[]): V => {
  const box = parts.reduce((b, x) => b.union(work.room.box(x)), new Box3());
  return box.getCenter(new Vector3()).toArray() as V;
};
/** How far something has to go on the floor until it lies clear of all that is there. */
function clear(work: Work, box: Box3, there: Box3[]): Matrix4 {
  const { size } = work.room;
  const wide = box
    .clone()
    .expandByVector(new Vector3(1, 1, 0).multiplyScalar(size * 0.22))
    .expandByVector(new Vector3(0, 0, 10 * size));
  for (let far = 0.1; far < 10; far += 0.1) {
    for (const [x, y] of [
      [1, 0],
      [-1, 0],
      [0, -1],
      [0, 1],
    ] as const) {
      const by = new Vector3(x, y, 0).multiplyScalar(far * size);
      const own = wide.clone().translate(by);
      if (!there.some((b) => b.intersectsBox(own))) {
        return new Matrix4().setPosition(by);
      }
    }
  }
  return new Matrix4();
}
