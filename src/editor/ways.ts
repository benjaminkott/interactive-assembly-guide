/** A straight way in the text: another side, the turning of a screw, and the equal parts that do the same. */
import type { WrittenGuide } from "../format.js";
import { dot, long, membersOf, neat, times, unit, wayOf, type Member, type Stage, type V } from "./moves.js";
import type { Kept, Route } from "./route.js";
import { find, remove, set, valueOf } from "./text.js";

/** The six sides a part can come from, as whoever looks at the front of the product calls them. */
export const SIDES = [
  { key: "front", from: "the front", to: "to the front", d: [0, -1, 0] },
  { key: "back", from: "behind", to: "to the back", d: [0, 1, 0] },
  { key: "left", from: "the left", to: "to the left", d: [-1, 0, 0] },
  { key: "right", from: "the right", to: "to the right", d: [1, 0, 0] },
  { key: "above", from: "above", to: "up", d: [0, 0, 1] },
  { key: "below", from: "below", to: "down", d: [0, 0, -1] },
] as const satisfies readonly { key: string; from: string; to: string; d: V }[];
export type Side = (typeof SIDES)[number];

/** The side a direction points to; `slant` where it is none of the six. */
export function sideOf(v: V): Side & { slant: boolean } {
  const u = unit(v);
  const best = SIDES.reduce<Side>((a, b) => (dot(b.d as V, u) > dot(a.d as V, u) ? b : a), SIDES[0]);
  return { ...best, slant: dot(best.d as V, u) < 0.999 };
}
export const mm = (x: number) => `${Math.round(x * 10) / 10} mm`;
/** A movement in a few words: "from the front, 107 mm". */
export function told(way: Route | { kept: Kept }): string {
  if ("kept" in way) {
    return {
      bend: "bends into place",
      turned: "turns about more than one axis",
      points: "moves between named points",
      cable: "is plugged in",
    }[way.kept];
  }
  const { nodes, screws } = way;
  const first = nodes[0]!.move.map((x, k) => x - nodes.at(-1)!.move[k]!) as V;
  const far = long(first);
  const side = sideOf(first);
  const stops = nodes.length - 2;
  const turns = nodes.some((n) => n.line) ? 0 : Math.round(Math.abs(nodes[0]!.degrees - nodes.at(-1)!.degrees));
  return [
    far > 0.05 ? `${side.slant ? "at a slant, " : ""}from ${side.from}` : "",
    stops ? `${stops} ${stops === 1 ? "stop" : "stops"}` : far > 0.05 ? mm(far) : "",
    turns ? `turns ${turns}°` : nodes.some((n) => n.line) ? "turns about more than one axis" : "",
    screws.size ? "turned in" : "",
  ]
    .filter(Boolean)
    .join(", ");
}

// ── Stages ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The word and the time a stage gets where nobody chose one. */
const wordOf = (turned: boolean, i: number) => (turned ? "turn" : i === 0 ? "insert" : "push");
const TURNING = 2.5;
/** Whether the file says more about a stage than its way and what the editor writes by itself. */
const saysMore = ({ leg, turns }: Stage, i: number): boolean =>
  Object.entries(leg ?? {}).some(
    ([key, value]) =>
      value !== undefined &&
      key !== "by" &&
      key !== "turn" &&
      !(key === "do" && value === wordOf(Boolean(turns), i)) &&
      !(key === "seconds" && turns && value === TURNING),
  );
/**
 * A screw comes to its hole and is turned in for the last part of its way. What was said about the stage stays with the way
 * to the hole: its camera is there from the same moment on and holds while the screw turns, and its word was not about turning.
 * Not turned any more, the two are one again if they go the same way, unless something is said about the turned one, here or
 * in the ways of the parts that follow, `also`.
 */
export function setTurned(stages: Stage[], turns: number | null, deep: number, also: Stage[][] = []): Stage[] {
  const last = stages.at(-1)!;
  const before = stages.slice(0, -1);
  if (turns === null) {
    if (!last.turns) {
      return stages;
    }
    const ahead = before.at(-1);
    const more = [stages, ...also].some((all) => all.some((x, i) => i >= before.length && saysMore(x, i)));
    if (ahead && !ahead.turns && !more && dot(unit(ahead.by), unit(last.by)) > 0.999) {
      const one = { ...ahead, by: neat(last.by.map((x, k) => x + ahead.by[k]!) as V, 1e-4) };
      return before.length === 1 ? [plain(one)] : [...before.slice(0, -1), one];
    }
    const { turn: _, do: word, ...rest } = last.leg ?? {};
    return [...before, { by: last.by, leg: { ...rest, ...(word && word !== "turn" && { do: word }) } }];
  }
  if (last.turns) {
    return [...before, { ...last, turns }];
  }
  const own = Math.min(deep, 0.6 * long(last.by));
  const by = neat(times(unit(last.by), Math.round(own * 10) / 10 || own));
  // Both together are as long as before, to the last digit.
  return [...before, { ...last, by: neat(last.by.map((x, k) => x - by[k]!) as V, 1e-4) }, { by, turns }];
}
/** The only stage of a way, without what the editor wrote by itself: `from` says it all then. */
const plain = (only: Stage): Stage => (saysMore(only, 0) ? only : { by: only.by });

// ── Into the text ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** Where things are in the finished product. */
export interface Places {
  /** The middle of a part, or of a group. */
  middle(name: string): V;
  /** The middle of the product, and its radius. */
  centre: V;
  size: number;
}

/** What to write for stages: `from` where that says it all. */
function valueFor(stages: Stage[], middle: V): { from: V } | { legs: Record<string, unknown>[] } {
  const only = stages[0]!;
  if (stages.length === 1 && !only.turns && !(only.leg && Object.keys(only.leg).some((k) => k !== "by"))) {
    return { from: times(only.by, -1) };
  }
  return {
    legs: stages.map((s, i) => {
      const { by: _, turn, do: word, ...rest } = s.leg ?? {};
      const own = { by: s.by } as Record<string, unknown>;
      if (s.turns) {
        // Seen from where the part comes, a screw turns clockwise.
        const axis = neat(times(unit(s.by), -1), 1e-4);
        const as = turn && dot(axis, turn.axis as V) < -0.999 ? { axis: times(axis, -1), k: 1 } : { axis, k: -1 };
        own.turn = {
          ...turn,
          axis: as.axis,
          degrees: Math.round(as.k * s.turns * 360) + 0,
          at: turn?.at ?? neat(middle),
        };
      }
      // A stage of the file without a word stays without one.
      const said = s.leg ? word : wordOf(Boolean(s.turns), i);
      if (said && !(said === "turn" && turn && !s.turns)) {
        own.do = said;
      }
      if (s.turns && !s.leg) {
        own.seconds = TURNING;
      }
      return Object.assign(own, rest);
    }),
  };
}

/** A twin stands on the other side of the product: what is outwards for one is outwards for the other. Where the ways they have say how they lie, that counts. */
export function mirrored(lead: Member, twin: Member, places: Places): (v: V) => V {
  const [a, b] = [lead, twin].map((m) => wayOf(m.track));
  const [p, q] = [lead, twin].map((m) => places.middle(m.what!));
  const small = 0.02 * places.size;
  const signs = [0, 1, 2].map((k) => {
    if (a && b && "stages" in a && "stages" in b && a.stages.length === b.stages.length) {
      const i = a.stages.findIndex((s) => Math.abs(s.by[k]!) > 1e-6);
      if (i >= 0) {
        const [x, y] = [a.stages[i]!.by[k]!, b.stages[i]!.by[k]!];
        if (Math.abs(Math.abs(x) - Math.abs(y)) < 1e-6) {
          return Math.sign(x * y);
        }
      }
    }
    const apart = Math.abs(p![k]! - q![k]!) > small;
    return k < 2 && apart && Math.abs(p![k]! + q![k]! - 2 * places.centre[k]!) < small ? -1 : 1;
  });
  return (v) => v.map((x, k) => x * signs[k]! + 0) as V;
}

/** Writes a way where a member of a move has its own. Values that are there already are changed alone. */
function writeWay(text: string, at: Member, stages: Stage[], middle: V): string {
  const old = wayOf(at.track);
  const value = valueFor(stages, middle);
  if (at.alone) {
    return set(text, at.path, { what: at.what, ...value });
  }
  if ("legs" in value && at.track.legs && "stages" in old && old.stages.length === stages.length) {
    stages.forEach((s, i) => {
      const leg = [...at.path, "legs", i];
      const was = old.stages[i]!;
      if (String(was.by) !== String(s.by)) {
        text = set(text, [...leg, "by"], s.by);
      }
      const turn = value.legs[i]!.turn;
      if (turn && (was.turns !== s.turns || String(was.by) !== String(s.by))) {
        text = set(text, [...leg, "turn"], turn);
      }
      if (was.turns && !s.turns) {
        text = remove(text, [...leg, "turn"]);
        text = was.leg?.do === "turn" ? remove(text, [...leg, "do"]) : text;
      }
    });
    return text;
  }
  const key = "from" in value ? "from" : "legs";
  return set(text, [...at.path, key], "from" in value ? value.from : value.legs, at.track.from ? "from" : "legs");
}
const sameStages = (a: Stage[], b: Stage[]) =>
  a.length === b.length && a.every((s, i) => String(s.by) === String(b[i]!.by) && !s.turns && !b[i]!.turns);

/**
 * Gives one part of a move another way; with `follow` the equal ones do the same, mirrored where they stand on the other
 * side. Without it they stay as they are, also those that had their way from the first one by their name alone.
 */
export function setWay(
  text: string,
  step: number,
  m: number,
  nth: number,
  stages: Stage[],
  follow: boolean,
  places: Places,
): string {
  const guide = valueOf(text) as WrittenGuide;
  const all = membersOf(guide.steps[step]!.moves![m]!, step, m);
  const own = all[nth]!;
  const straight = (x: Member) => {
    const way = wayOf(x.track);
    return "stages" in way ? way.stages : null;
  };
  const wanted = all.map((x) => {
    const has = straight(x);
    if (x === own) {
      return stages;
    }
    if (!follow || !has) {
      return has;
    }
    const as = mirrored(own, x, places);
    const next = stages.map((s, i): Stage => {
      // What its own stages say stays, also where the way gets one more or one less.
      const leg = i < has.length ? has[i]!.leg : s.leg && withoutPlace(s.leg);
      return { by: as(s.by), ...(s.turns && { turns: s.turns }), ...(leg && { leg }) };
    });
    return next.length === 1 && has.length > 1 ? [plain(next[0]!)] : next;
  });
  all.forEach((x, i) => {
    const next = wanted[i];
    if (!next || (x !== own && !follow && !x.alone)) {
      return;
    }
    // A name alone goes the first one's way, and stays a name as long as that is its way.
    if (x.alone && wanted[0] && sameStages(next, wanted[0])) {
      return;
    }
    text = writeWay(text, x, next, places.middle(x.what!));
  });
  return text;
}
/** What a stage says, without where a screw stands: its twin stands elsewhere. */
function withoutPlace(leg: NonNullable<Stage["leg"]>): NonNullable<Stage["leg"]> {
  const { turn: _, view: __, ...rest } = leg;
  return rest;
}

/** How a move ends. What says how it is glued goes when it is not glued any more. */
export function setEnd(
  text: string,
  step: number,
  m: number,
  end: string | null,
  remove: (t: string, p: (string | number)[]) => string,
): string {
  const path = ["steps", step, "moves", m];
  const next = end !== "glue" && find(text, [...path, "glue"]) ? remove(text, [...path, "glue"]) : text;
  return end === null ? remove(next, [...path, "end"]) : set(next, [...path, "end"], end);
}
