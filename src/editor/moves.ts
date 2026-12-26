/** What the moves of a step bring, as they are written: every part with its way and its place in the file. */
import type { Leg, WrittenGuide } from "../format.js";
import { partsOf } from "../variant.js";
import type { Path } from "./text.js";

export type V = [number, number, number];
export type WrittenStep = WrittenGuide["steps"][number];
export type WrittenMove = NonNullable<WrittenStep["moves"]>[number];
export type WrittenTrack = Pick<WrittenMove, "what" | "wire" | "from" | "legs" | "path" | "bend" | "cut">;

/** One part, or one group, that a move brings. */
export interface Member {
  /** Which move of the step it is in, and which of its parts it is there: the first, then `with`, then `again`. */
  move: number;
  nth: number;
  what: string | null;
  track: WrittenTrack;
  /** Where its track stands. For a name alone in `again` that is the name; its way is the first one's. */
  path: Path;
  alone: boolean;
}

export function membersOf(move: WrittenMove, step: number, m: number): Member[] {
  const path = ["steps", step, "moves", m];
  const own = (track: WrittenTrack, at: Path, alone = false) => ({ what: track.what ?? null, track, path: at, alone });
  return [
    own(move, path),
    ...(move.with ?? []).map((t, i) => own(t, [...path, "with", i])),
    ...(move.again ?? []).map((t, i) => {
      const at = [...path, "again", i];
      return typeof t === "string" ? own({ ...wayOnly(move), what: t }, at, true) : own(t as WrittenTrack, at);
    }),
  ].map((x, nth) => ({ move: m, nth, ...x }));
}
export const inStep = (step: WrittenStep, at: number): Member[] =>
  (step.moves ?? []).flatMap((move, m) => membersOf(move, at, m));

export const WAYS = ["from", "legs", "path", "bend"] as const;
/** The way of a track without what goes it. */
export function wayOnly(track: WrittenTrack): Partial<WrittenTrack> {
  const key = WAYS.find((k) => track[k] !== undefined);
  return key ? { [key]: track[key] } : {};
}

/** One stage of a way as the hands do it: how far it goes, and what else the file says about it. */
export interface Stage {
  by: V;
  /** Turned round the line it goes along, as a screw: by how much, clockwise for who looks from where it comes. */
  turns?: number;
  leg?: Leg;
}
/** A way the editor changes, or why it only shows it. */
export type Way = { stages: Stage[] } | { kept: "bend" | "path" | "turned" | "points" | "cable" };

export const numbers = (v: unknown): v is V =>
  Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number");
export const long = (v: V): number => Math.hypot(...v);
export const times = (v: V, k: number): V => v.map((x) => x * k + 0) as V;
export const unit = (v: V): V => times(v, 1 / (long(v) || 1));
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const neat = (v: V, grid = 0.01): V =>
  v.map((x) => Math.round(Math.round(x / grid) * grid * 1e4) / 1e4 + 0) as V;

export function wayOf(track: WrittenTrack): Way {
  if (track.wire) {
    return { kept: "cable" };
  }
  if (track.bend) {
    return { kept: "bend" };
  }
  if (track.path) {
    return { kept: "path" };
  }
  if (track.from !== undefined) {
    return numbers(track.from)
      ? { stages: [{ by: times(track.from, -1) }] }
      : { kept: typeof track.from === "string" ? "points" : "turned" };
  }
  const stages: Stage[] = [];
  for (const leg of (track.legs ?? []) as Leg[]) {
    const { by, turn } = leg;
    if (typeof by === "string" || typeof turn?.axis === "string" || typeof turn?.at === "string") {
      return { kept: "points" };
    }
    if (!numbers(by)) {
      return { kept: "turned" };
    }
    if (!turn) {
      stages.push({ by, leg });
      continue;
    }
    const along = dot(unit(by), unit(turn.axis as V));
    if (Math.abs(along) < 0.999) {
      return { kept: "turned" };
    }
    stages.push({ by, turns: (Math.sign(along) * turn.degrees) / 360, leg });
  }
  return stages.length ? { stages } : { kept: "turned" };
}

/** Every part something stands for: itself, or what is in the group. */
export const partsIn = (guide: Pick<WrittenGuide, "groups">, names: Iterable<string>): string[] =>
  partsOf(guide as Parameters<typeof partsOf>[0], [...names]);
/** What the moves of a step bring, part by part. */
export const movedIn = (guide: WrittenGuide, step: WrittenStep): Set<string> =>
  new Set(
    partsIn(
      guide,
      inStep(step, 0).flatMap((m) => m.what ?? []),
    ),
  );
