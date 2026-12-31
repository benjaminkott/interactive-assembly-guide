/** What stands where at any moment of a step, worked out from the guide alone. */
import { MathUtils, Matrix4, Vector3 } from "three";
import { Bends, type Bent, type Shape } from "./bend.js";
import { matrix, on, piecesOf, type Piece, type Place } from "./turning.js";
import { cableOf, hands, stood, type Cable, type End, type Phases } from "./wires.js";
import { endLength, FINISHED, LIT, LOOK_UP, TABLE } from "./ending.js";
import { chapterOf, namesIn, type Guide, type Leg, type Move, type Pose, type Track, type View } from "./format.js";
import { rowOf, wiresOf } from "./pins.js";
import { partsOf } from "./variant.js";

export type { Place } from "./turning.js";
/** Where a part is; a part that bends is bent first and then put there. */
export class Stand extends Matrix4 {
  bent: Bent | null = null;
  /** How far its loose bodies lie apart, from 0 as in the product to 1 as on the table. */
  spread = 0;
}
/** A corner of a way that a part does not turn sharply: from `before` it to `after` it the way is a curve. */
export interface Corner {
  at: Vector3;
  /** The directions in which the way comes and goes. */
  comes: Vector3;
  goes: Vector3;
  before: number;
  after: number;
}
/** A place where a part goes slower, and how far before and behind it that begins and ends. */
export interface Slow {
  at: number;
  wide: number;
}
/** One stretch without a stop. Its times are seconds from the move's beginning. */
export interface Stretch {
  places: Place[];
  /** What lies between them, where they turn about more than one axis. */
  pieces?: Piece[];
  lengths: number[];
  total: number;
  from: number;
  to: number;
  snap: boolean;
  /** How fast it goes at its beginning and at its end, 1 as fast as on average; without them it begins and ends at rest. */
  pace?: [number, number];
  /** Where it goes slower for a moment, as it goes over into another movement: shares of the way. */
  slow?: Slow[];
  /** A turn on it counts as far as the rim goes, and not less. */
  rims?: boolean;
  /** How far it is taken up in the middle of it, to be turned over clear of the table. */
  lift?: Vector3;
  /** The part changes its shape on it. */
  bends?: boolean;
  do?: Leg["do"] | "bend";
}
export interface Way {
  what: string;
  /** The corners it goes round, by the piece that ends there, counted through all stretches. */
  corners?: Map<number, Corner>;
  stretches: Stretch[];
}
/** Cables that a move puts on: `marked` is when both ends are shown, before the first plug comes. */
export interface Wiring {
  cables: Cable[];
  marked: { from: number; to: number };
  phases: Phases /** the camera goes near to each end by itself */;
  near: boolean;
}
/** `glue` is when the glue goes on, before the part comes; `still` is how long the end is told. A move of cables has no ways. */
export interface Run {
  move: Move;
  ways: Way[];
  from: number;
  to: number;
  glue?: { from: number; to: number };
  /** When the line is cut along which the part comes off. */
  cut?: { from: number; to: number };
  /** Cut off and never needed again: it is gone at the end of its way. */
  waste?: boolean;
  wiring?: Wiring;
  still: number /** which of the guide's moves of the step it is */;
  nth: number /** one of several equal parts that go in one after the other: which it is, and all of their runs */;
  round?: Round;
}
export interface Round {
  index: number;
  all: Run[];
}
/** A run and the equal ones that belong to it. */
export const equals = (run: Run): Run[] => run.round?.all ?? [run];
/** `glue` is the move whose glue the camera shows from then on; where that is seen from, the drawing finds out. */
export interface Cue {
  from: number;
  view: View;
  glue?: Run;
  /** The move whose cut is shown from then on; the drawing finds out from where all of the line is seen. */
  cut?: Run /** the ends of cables the camera shows from then on; which side they are seen from, the drawing finds out */;
  ends?: Shot;
}
/** Ends of cables that are in one picture. */
export type Shot = { cable: Cable; ends: (0 | 1)[] }[];
/** A cable that is there now, with where it leaves its plugs' pins. `near` says how far each plug is on, `run` is the move that puts it on in this step. */
export interface Strung {
  cable: Cable;
  ends: [End, End];
  near: [number, number];
  run: Run | null;
}
export interface StepPlan {
  /** The support already in place when work on an assembly begins. */
  base?: string;
  runs: Run[];
  length: number;
  visible: Set<string>;
  held: Map<string, Place>;
  cues: Cue[] /** the page of a chapter that is no step of the guide */;
  mark: Mark /** what its chapter is about: the camera looks there */;
  near: ReadonlySet<string> | null;
  /** The page whose picture it shows: a chapter that brings nothing begins with what stands at its end. */
  like: number | null;
  /** No step has shown anything of the group yet that is built alone here, so all of it is seen. */
  ahead: boolean;
  /** The view that the step itself has in the guide: it counts for its cables, where their move has none. */
  said?: View;
}
/** What is built already: the parts, and the steps whose cables hang there. */
export interface Built {
  parts: ReadonlySet<string>;
  steps: ReadonlySet<number>;
}
/** The first page of a chapter, with its parts on the table, and its last one, with what is built. */
export type Mark = "start" | "end" | null;

const FRONT: View = { turn: 32, tilt: 20 };
const LEAD = 0.3;
const REST = 0.35;
const HOLD = 0.3;
const FLIGHT = 0.8;
/** Glue: how long it takes to go on, how long the end is held in the picture, and how long the step is seen before all of it. */
const LAID = 2.2;
/** How long a cut takes. */
const CUTTING = 3.4;
const PRESSED = 1.1;
const LOOK = 0.9;
/** Cables: how long their ends are marked before they come, how long a plug and the way between take, how far apart ends may be to be told apart in one picture, in steps from pin to pin. */
const MARKED = 1.5;
const PLUGGED = 1;
const CARRIED = 1.3;
const APART = 17;
const PITCH = 2.54;
/** Equal parts that follow the first: how much of its time each takes, at least and at most, the pause between them, and how long all of them may take before each gets less. */
const QUICK = 0.4;
const QUICKEST = 0.6;
const SLOWEST = 1.5;
const BREATH = 0.15;
const ENOUGH = 14;
const SEEN = 0.45;
/** The way that is left when a snap begins to resist, as a share of the model's radius. */
const RESIST = 0.04;

function place(pose: Pose): Place {
  const { move = [0, 0, 0], turn } = Array.isArray(pose) ? { move: pose } : (pose as Exclude<Pose, number[]>);
  return {
    move: new Vector3(...move),
    axis: new Vector3(...(turn?.axis ?? [0, 0, 1])).normalize(),
    degrees: turn?.degrees ?? 0,
    at: new Vector3(...(turn?.at ?? [0, 0, 0])),
  };
}
/** Where a way ends. */
export const last = (way: Way): Place => way.stretches.at(-1)!.places.at(-1)!;
/** A piece of a stretch: the place it begins at and the one it ends at, told about one axis. */
export const pieceAt = (s: Stretch, i: number): Piece => s.pieces?.[i] ?? [s.places[i]!, s.places[i + 1]!];
/** How far a piece turns, in degrees. */
export const turns = ([a, b]: Piece): number => b.degrees - a.degrees;
/** The axis of a stretch and how far it turns about it, in degrees with their sign; from TURN on the reader is told. One that turns about several axes, one after the other, has no such angle. */
export const angle = (s: Stretch): number =>
  s.pieces ? together(s.pieces) : s.places.at(-1)!.degrees - s.places[0]!.degrees;
const together = (pieces: Piece[]): number => {
  const own = pieces.filter((p) => turns(p));
  return own.every((p) => p[1].axis.dot(own[0]![1].axis) > 1 - 1e-9) ? own.reduce((sum, p) => sum + turns(p), 0) : 0;
};
export const axisOf = (s: Stretch): Vector3 =>
  (s.pieces?.find((p) => turns(p)) ?? pieceAt(s, s.places.length - 2))[1].axis;
export const TURN = 10;
const lasts = (way: Way): number => way.stretches.at(-1)!.to;
/** The places between stages, from the last one, which ends at home, back to the first. */
function backwards(legs: Leg[]): Place[] {
  const out = [place([0, 0, 0])];
  for (const leg of [...legs].reverse()) {
    const next = out[0]!;
    const by = place({ ...(leg.by && { move: leg.by }), ...(leg.turn && { turn: leg.turn }) });
    const first = by.degrees ? by : next;
    out.unshift({
      move: next.move.clone().sub(by.move),
      degrees: next.degrees - by.degrees,
      axis: first.axis.clone(),
      at: first.at.clone(),
    });
  }
  return out;
}
/** The share of its time after which a snap has come to the catch. */
const CATCH = 0.6;
/** Runs up to the catch, is held there, and jumps home. `left` is the share of the way the catch takes. */
export const snap = (x: number, left: number): number =>
  x < CATCH
    ? (1 - left) * ease(x / CATCH)
    : x < 0.88
      ? 1 - left + (left * 0.35 * (x - 0.6)) / 0.28
      : 1 - left * 0.65 * (1 - ((x - 0.88) / 0.12) ** 2);
export const ease = (x: number): number => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
/** For a part that bends: a hand rolls it round at an even pace, and `ease` would rush through the middle of it. */
const evenly = (x: number): number => (1 - Math.cos(Math.PI * x)) / 2;

/** From 0 to 1, with the speed at both ends. Up to 3 each it never goes back. */
const paced = (x: number, a: number, b: number): number => x * (a + x * (3 - 2 * a - b + x * (a + b - 2)));

/** How many times slower a part is in the middle of a slow place. */
const SLOWER = 2.5;
/** How far along its stretch a part is after a share of its time at an even pace, with its slow places. */
function slowed(slow: Slow[], share: number): number {
  const all = 1 + longer(slow);
  const spent = (far: number) =>
    slow.reduce((sum, { at, wide }) => {
      const d = MathUtils.clamp(far - at, -wide, wide);
      return sum + ((SLOWER - 1) / 2) * (d + wide + (wide / Math.PI) * Math.sin((Math.PI * d) / wide));
    }, far);
  let [a, b] = [0, 1];
  for (let r = 0; r < 40; r++) {
    const far = (a + b) / 2;
    [a, b] = spent(far) < share * all ? [far, b] : [a, far];
  }
  return share >= 1 ? 1 : share <= 0 ? 0 : (a + b) / 2;
}
/** How much more time slow places take, as a share of what the way takes without them. */
const longer = (slow: Slow[]): number => slow.reduce((sum, { wide }) => sum + (SLOWER - 1) * wide, 0);

/** How far along its stretch a part is, `x` of its time through. */
function gone(s: Stretch, size: number, x: number): number {
  return s.slow ? slowed(s.slow, eased(s, size, x)) : eased(s, size, x);
}
function eased(s: Stretch, size: number, x: number): number {
  // Between its slow places a part is faster than on average, and its pace at the ends counts for that.
  const [a, b] = (s.pace ?? [0, 0]).map((p) => p / (1 + longer(s.slow ?? []))) as [number, number];
  if (s.snap) {
    const left = Math.min(0.3, (RESIST * size) / (s.total || 1));
    return a && x < CATCH ? (1 - left) * paced(x / CATCH, (a * CATCH) / (1 - left), 0) : snap(x, left);
  }
  return a || b ? paced(x, a, b) : s.bends ? evenly(x) : ease(x);
}

/** What turns by a degree goes as far as its rim: how much more that is than the length the piece counts for. */
const RIM = 2 * Math.PI;
/** How much slower a part is where it goes over from straight on to a turn. */
const SWING = 0.5;
/** The share of the shorter neighbour that a corner takes of the way. */
const ROUNDED = 0.35;
/** How much the stages of parts that move together may differ, so that one pace is right for all. */
const UNEVEN = 1.25;
/** How far two directions are apart at least and at most for a corner that is gone round, as their cosines. Further than that the part comes back, and stops there. */
const STRAIGHT = 0.999;
const BACK = -0.5;

/** Whether two pieces of ways are the same movement. */
function same(p: Piece, q: Piece): boolean {
  const by = (x: Piece) => x[1].move.clone().sub(x[0].move);
  return (
    by(p).distanceTo(by(q)) < 1e-6 &&
    Math.abs(turns(p) - turns(q)) < 1e-6 &&
    (!turns(p) || (p[1].axis.distanceTo(q[1].axis) < 1e-6 && p[1].at.distanceTo(q[1].at) < 1e-6))
  );
}
/** Whether two ways go through as many stages, each in the same time and as far in each as the other one in proportion. */
const abreast = (a: Way, b: Way): boolean => {
  const scale = (b.stretches[0]!.total || 1) / (a.stretches[0]!.total || 1);
  return (
    a.stretches.length === b.stretches.length &&
    a.stretches.every((s, i) => {
      const o = b.stretches[i]!;
      const far = s.total ? o.total / s.total / scale : o.total ? Infinity : 1;
      return Math.abs(s.to - s.from - o.to + o.from) < 1e-3 && far > 1 / UNEVEN && far < UNEVEN;
    })
  );
};
/**
 * Joins the stretches of a move, so that a part goes to its place in one go: it does not stop between them, and it goes round
 * the corners. It still stops where the camera goes somewhere else first, where it comes back, and at the shapes of a bend.
 * Parts that move together have one pace, so those that touch stay together. Where it cannot be right for all, all stop.
 */
function join(ways: Way[], stops: (stretch: number) => boolean): void {
  const main = ways[0]!;
  if (ways.some((w) => w.stretches[0]!.places[0]!.bent || !abreast(main, w))) {
    return;
  }
  const every = ways.map(({ stretches }) =>
    stretches.flatMap((s) =>
      s.lengths.map((length, k) => {
        const piece = pieceAt(s, k);
        const by = piece[1].move.clone().sub(piece[0].move);
        const far = by.length() > 1e-6;
        return { s, length, piece, far, heading: turns(piece) || s.pieces || !far ? null : by.normalize() };
      }),
    ),
  );
  type On = (typeof every)[number][number];
  const cosine = (a: On, b: On) => (a.heading && b.heading ? a.heading.dot(b.heading) : null);
  const back = (a: On, b: On) => (cosine(a, b) ?? 1) < BACK;
  const speed = ({ s, piece, far }: On) => ((turns(piece) && !far && !s.rims ? RIM : 1) * s.total) / (s.to - s.from);

  let early = 0;
  /** The pieces of each way where one stretch goes over into the next. */
  const seams = main.stretches.slice(1).map((_, i) =>
    every.map((all, w): [On, On] => {
      const at = all.findIndex((p) => p.s === ways[w]!.stretches[i + 1]);
      return [all[at - 1]!, all[at]!];
    }),
  );
  const flows = new Set(
    seams.flatMap((around, i) => {
      const [now, next] = around[0]!;
      const goes = !stops(i + 1) && speed(now) > 0 && speed(next) > 0 && !around.some(([p, q]) => back(p, q));
      return goes ? [i + 1] : [];
    }),
  );
  // A stretch that also begins or ends at rest has to be faster at its other end than on average, or it slows down there.
  const fast = (i: number) => (flows.has(i) && flows.has(i + 1) ? 1 : 1.5);
  seams.forEach((around, i) => {
    const [now, next] = around[0]!;
    const [a, b] = [speed(now), speed(next)];
    const goes = flows.has(i + 1);
    if (goes) {
      early += next.s.from - early - now.s.to;
    }
    // Between both speeds, and never more than three times the slower average: beyond that a part would go back.
    const [p, q] = [a * fast(i), b * fast(i + 1)];
    const over = goes ? ((2 * p * q) / (p + q)) * (cosine(now, next) === null ? SWING : 1) : 0;
    for (const [before, after] of around) {
      after.s.from -= early;
      after.s.to -= early;
      if (goes) {
        before.s.pace = [before.s.pace?.[0] ?? 0, over / a];
        after.s.pace = [over / b, 0];
      }
    }
  });

  ways.forEach((way, w) => {
    const all = every[w]!;
    const corners = new Map<number, Corner>();
    all.slice(1).forEach((next, i) => {
      const now = all[i]!;
      const turned = cosine(now, next);
      const halts = now.s !== next.s && !flows.has(way.stretches.indexOf(next.s));
      // Parts that have come together and then part would do so too early on a curve.
      const parts = every.some((o) => o[i + 1] && same(o[i]!.piece, now.piece) && !same(o[i + 1]!.piece, next.piece));
      if (halts || parts || turned === null || turned > STRAIGHT || turned < BACK) {
        return;
      }
      const r = ROUNDED * Math.min(now.length, next.length);
      // The last piece goes into the hole and stays straight from its beginning on: the curve is all before it, and longer for that.
      const [before, after] = i + 2 === all.length ? [Math.min(now.length / 2, next.length), 0] : [r, r];
      corners.set(i, { at: now.piece[1].move, comes: now.heading!, goes: next.heading!, before, after });
    });
    if (corners.size) {
      way.corners = corners;
    }
  });
}
/** How much the movement of two pieces has to differ for the part to slow down between them: 0 is the same, 2 is back again. */
const OTHER = 0.5;
/** Finds where a part goes slower inside its stretches. All that move together do so at the same moment, or those that touch would part. */
function slow(ways: Way[], size: number): void {
  const main = ways[0]!;
  let nth = 0;
  main.stretches.forEach((s, i) => {
    const first = nth;
    nth += s.lengths.length;
    if (s.bends || !s.total) {
      return;
    }
    const by = s.lengths.map((length, k) => {
      const piece = pieceAt(s, k);
      const share = 1 / (length || 1);
      const round = ((Math.PI * size) / 180 / 2) * turns(piece) * share;
      return {
        length,
        move: piece[1].move.clone().sub(piece[0].move).multiplyScalar(share),
        turn: piece[1].axis.clone().multiplyScalar(round),
      };
    });
    const out: Slow[] = [];
    let far = 0;
    by.slice(1).forEach((next, k) => {
      const now = by[k]!;
      far += now.length;
      if (!now.length || !next.length || now.move.distanceTo(next.move) + now.turn.distanceTo(next.turn) < OTHER) {
        return;
      }
      if (main.corners?.has(first + k)) {
        return; // it goes round that one, at its own pace
      }
      // In a shorter place than this it would jerk and not slow down.
      const wide = Math.max(0.3 * Math.min(now.length, next.length), 0.15 * s.total);
      out.push({ at: far / s.total, wide: Math.min(wide, far, s.total - far) / s.total });
    });
    if (out.length) {
      for (const way of ways) {
        const own = way.stretches[i];
        if (own && !own.bends && way.stretches.length === main.stretches.length) {
          own.slow = out;
        }
      }
    }
  });
}
/** Where a curve round a corner is, `u` of its parameter through. It comes and goes in the direction of the way. */
function curve({ at, comes, goes, before, after }: Corner, u: number): Vector3 {
  const all = before + after;
  const [u2, u3] = [u * u, u * u * u];
  const end = 3 * u2 - 2 * u3;
  return at
    .clone()
    .addScaledVector(comes, -before * (1 - end) + all * (u3 - 2 * u2 + u))
    .addScaledVector(goes, after * end + all * (u3 - u2));
}
/** Into how many short lines a curve is cut to measure it. */
const CUTS = 48;
const measured = new WeakMap<Corner, number[]>();
/** Where a part is that goes round a corner, `far` behind it, or before it where that is less than 0. It comes and goes as fast as on the straight way, and is a little faster or slower between, as the curve is longer or shorter. */
function round(corner: Corner, far: number): Vector3 {
  let lengths = measured.get(corner);
  if (!lengths) {
    lengths = [0];
    let last = curve(corner, 0);
    for (let i = 1; i <= CUTS; i++) {
      const next = curve(corner, i / CUTS);
      lengths.push(lengths.at(-1)! + next.distanceTo(last));
      last = next;
    }
    measured.set(corner, lengths);
  }
  const all = corner.before + corner.after;
  const u = (corner.before + far) / all;
  const gone = all * u + (lengths.at(-1)! - all) * u * u * (3 - 2 * u);
  const i = MathUtils.clamp(lengths.findIndex((l) => l >= gone) - 1, 0, CUTS - 1);
  const k = (gone - lengths[i]!) / (lengths[i + 1]! - lengths[i]! || 1);
  return curve(corner, (i + MathUtils.clamp(k, 0, 1)) / CUTS);
}
/** When a part has gone so far along its stretch, in seconds from the beginning of the move. */
function when(s: Stretch, size: number, far: number): number {
  let [a, b] = [0, 1];
  for (let r = 0; r < 30; r++) {
    const x = (a + b) / 2;
    [a, b] = gone(s, size, x) < far / s.total ? [x, b] : [a, x];
  }
  return s.from + (s.to - s.from) * b;
}
/** How far a part may turn between two moments, in degrees; what goes all the way round is a screw, and only its end counts. */
const APIECE = 5;
/** How many moments there are at least where several parts move at once, each at its own pace. */
const TOGETHER = 40;
/** The moments of a run, in seconds from the step's beginning, between which each part goes straight or turns only a little. */
export function moments(run: Run, size: number): number[] {
  const all = run.to - run.from;
  const out = new Set([0, all]);
  for (const s of run.ways.flatMap((w) => w.stretches)) {
    out.add(s.from).add(s.to);
    let sum = 0;
    s.lengths.forEach((length, i) => {
      const far = Math.abs(turns(pieceAt(s, i)));
      const n = far < 360 ? Math.max(1, Math.ceil(far / APIECE)) : 1;
      for (let k = 1; k <= n && s.total; k++) {
        out.add(when(s, size, sum + (length * k) / n));
      }
      sum += length;
    });
  }
  for (let k = 1; k < TOGETHER && run.ways.length > 1; k++) {
    out.add((all * k) / TOGETHER);
  }
  return [...out].sort((a, b) => a - b).map((t) => run.from + t);
}

/** The glued moves of which nobody knows where the glue goes, each with its step. Asked while the timeline is built. */
export type Unplaced = (timeline: Timeline) => Iterable<[step: number, run: Run]>;

/** Once built, with `begin` and `close` for who shows chapters and the end, it never changes: whoever reads it first gets the same as who reads it last. */
export class Timeline {
  readonly steps: StepPlan[];
  /** Cables that belong to parts. */
  readonly fixed: Cable[];

  /** Parts go to the very corners of their ways: for who takes single moments and draws straight lines between them. */
  sharp = false;

  /** `marks` says which of the steps are the pages of chapters. What lies on the table there, the player says. `size` is the model's radius: a way as long as that takes the same time on every model. With `glue`, glued moves begin with the glue going on; where it can be found out that there is no place for it, say so here, and those have no time for it. */
  constructor(
    private guide: Guide,
    private parts: ReadonlySet<string>,
    private size: number,
    private glue: boolean | Unplaced = false,
    marks: Mark[] = [],
  ) {
    const chapters = this.chaptered(marks);
    const held = new Map<string, Place>();
    let seen = new Set<string>();
    const { wasted } = this;
    let shown: ReadonlySet<string> = seen;
    let view = FRONT;
    this.fixed = (guide.wires ?? []).map((w) => cableOf(guide, w));
    this.steps = guide.steps.map((step, i) => {
      const mark = marks[i] ?? null;
      const near = chapters?.near[i] ?? null;
      // A group that is built alone is seen whole until a step shows something of it.
      const whole = (own: string[]) => (own.length ? own : (chapters?.alone[i] ?? []));
      if (mark) {
        return {
          runs: [],
          length: mark === "end" ? LIT + LEAD : 0,
          visible: new Set(
            mark === "end"
              ? whole(chapters!.apart[i]!(seen).filter((n) => guide.parts?.[n]?.kind !== "context" || shown.has(n)))
              : [],
          ),
          held: new Map(held),
          cues: [{ from: -Infinity, view: mark === "end" ? FINISHED : TABLE }],
          mark,
          near,
          like: null,
          ahead: false,
        };
      }
      for (const [name, pose] of Object.entries(step.set ?? {})) {
        held.set(name, place(pose));
      }
      view = step.view ?? view;
      const before = new Map(held);
      const runs = (step.moves ?? []).flatMap((move, nth): Run[] => {
        if (move.wire) {
          return [
            {
              move,
              nth,
              ways: [],
              from: 0,
              to: 0,
              still: 0,
              wiring: this.wiring(
                [move, ...(move.with ?? [])].map((t) => cableOf(guide, t.wire!)),
                held,
              ),
            },
          ];
        }
        const run = (move: Move, seconds: (way: Way) => number): Run => {
          const ways = [move, ...(move.with ?? [])].map((track) => this.way(track, move.end === "click", move));
          join(ways, (i) => move.legs?.[i]?.view !== undefined);
          slow(ways, this.size);
          const to = seconds(ways[0]!);
          for (const way of ways) {
            const k = to / lasts(way);
            for (const s of way.stretches) {
              s.from *= k;
              s.to *= k;
            }
            held.set(way.what, last(way));
          }
          const waste = move.cut !== undefined && this.isWaste(ways, i, nth);
          return { move, nth, ways, from: 0, to, still: 0, ...(waste && { waste }) };
        };
        const first = run(move, (way) => move.seconds ?? lasts(way));
        if (!move.again?.length) {
          return [first];
        }
        // The reader knows the movement from the first one; the others only show where they go. Glue is laid for all of them before the first.
        const most = Math.max(SEEN, Math.min(SLOWEST, ENOUGH / move.again.length));
        const all = [
          first,
          ...move.again.map((t) =>
            run({ ...t, ...(move.end !== undefined && move.end !== "glue" && { end: move.end }) }, () =>
              MathUtils.clamp(first.to * QUICK, Math.min(QUICKEST, most), most),
            ),
          ),
        ];
        all.forEach((r, index) => {
          r.round = { index, all };
        });
        return all;
      });
      const moved = runs.flatMap((r) => r.ways.flatMap((w) => this.members(w.what)));
      const own = step.show
        ? step.show.flatMap((n) => this.members(n))
        : chapters
          ? chapters.apart[i]!(new Set([...seen, ...moved]))
          : [...seen, ...moved];
      const visible = new Set((step.show ? own : whole(own)).filter((n) => !wasted.has(n)));
      const ahead = !own.length && visible.size > 0;
      const plan: StepPlan = {
        runs,
        length: 0,
        visible,
        held: before,
        cues: [{ from: -Infinity, view }],
        mark,
        near,
        like: null,
        ahead,
        ...(step.view && { said: step.view }),
      };
      // A new assembly can start with one stationary support. An explicit set and show
      // distinguish that choice from a part that appears without explanation.
      if (step.set && step.show && moved.length && !ahead) {
        const moving = new Set(moved);
        const still = new Set(
          [...visible].filter(
            (n) => !moving.has(n) && guide.parts?.[n]?.kind !== "context" && !guide.parts?.[n]?.optional,
          ),
        );
        if (still.size && [...still].every((n) => !seen.has(n))) {
          for (const name of Object.keys(step.set)) {
            const own = this.members(name);
            if (step.show.includes(name) && own.length === still.size && own.every((n) => still.has(n))) {
              plan.base = name;
              break;
            }
          }
        }
      }
      this.time(plan);
      for (const n of runs.filter((r) => r.waste).flatMap((r) => r.ways.flatMap((w) => this.members(w.what)))) {
        wasted.add(n);
      }
      if (!ahead) {
        seen = new Set([...seen, ...visible].filter((n) => !wasted.has(n)));
      }
      shown = visible;
      view = plan.cues.findLast((c) => !c.ends)!.view;
      return plan;
    });
    if (typeof glue === "function") {
      for (const [step, run] of glue(this)) {
        this.plain.add(run);
        this.time(this.steps[step]!);
      }
    }
  }

  /** What was cut off and is needed nowhere: no step after that names it. */
  readonly wasted = new Set<string>();
  /** Whether nothing after this move names what it cuts off. A group that has more in it does not count: the rest of the sheet goes on. */
  private isWaste(ways: Way[], step: number, nth: number): boolean {
    const own = new Set(ways.flatMap((w) => this.members(w.what)));
    const { steps, finish } = this.guide;
    // Of its own step only the moves after it count: all else is there before the cut.
    const names = steps
      .slice(step)
      .flatMap((s, i) =>
        namesIn(s).flatMap(({ name, path }) => (i || (path[0] === "moves" && Number(path[1]) > nth) ? name : [])),
      );
    for (const { step: at, move, wire } of wiresOf(this.guide).put) {
      if (at > step || (at === step && move > nth)) {
        names.push(
          ...[wire.from, wire.to].flatMap((ref) =>
            typeof ref === "string" ? (rowOf(this.guide, ref)?.part ?? []) : [],
          ),
        );
      }
    }
    names.push(...(finish?.add ?? []).map((x) => (typeof x === "string" ? x : x.what)));
    return !names.some((name) => {
      const all = this.members(name);
      return all.length > 0 && all.every((n) => own.has(n));
    });
  }
  /** The sheet that a move cuts something off: the smallest group that has it and more. Until then it is one piece. */
  sheet(run: Run): string | null {
    const own = new Set(run.ways.flatMap((w) => this.members(w.what)));
    const all = Object.keys(this.guide.groups ?? {})
      .map((name) => ({ name, parts: new Set(this.members(name)) }))
      .filter(({ parts }) => parts.size > own.size && [...own].every((n) => parts.has(n)));
    return all.sort((a, b) => a.parts.size - b.parts.size)[0]?.name ?? null;
  }

  /** Glued moves of which nobody knows where the glue goes, and cuts without a line: they have no time for it. */
  private plain = new Set<Run>();
  /** The end, once `close` has added it: the plan after the last step's, what comes when the product is lit, what is there that is not the product's, and what the hands take in the order they take it. */
  end: { step: number; added: Set<string>; around: Set<string>; pieces: string[][] } | null = null;
  /** What lies on the table on the first page of a chapter. Where that is nothing, the page shows what stands at the chapter's end, without what is not the product's. */
  begin(step: number, lies: string[]): void {
    const plan = this.steps[step]!;
    if (lies.length) {
      plan.visible = new Set(lies);
      return;
    }
    const like = this.steps.findIndex((s, i) => i > step && s.mark === "end");
    const { visible, held } = this.steps[like]!;
    Object.assign(plan, {
      visible: new Set([...visible].filter((n) => this.guide.parts?.[n]?.kind !== "context")),
      held,
      like,
      cues: [{ from: -Infinity, view: FINISHED }],
    });
  }
  /** Adds the end: the finished product, and what shows it in use. */
  close(): void {
    const { finish, parts = {} } = this.guide;
    const last = this.steps.findLastIndex((s) => !s.mark);
    const before = this.steps[last]!;
    const places = this.places(last, Infinity);
    const stands = this.compose(places);
    const ever = new Set(this.steps.flatMap((s) => (s.ahead ? [] : [...s.visible])).filter((n) => !this.wasted.has(n)));
    const added = new Set((finish?.add ?? []).flatMap((x) => this.members(typeof x === "string" ? x : x.what)));
    // What stands beside the product at the end was for others to choose.
    const home = (n: string) => new Vector3().setFromMatrixPosition(stands.get(n)!).length() < 1e-3;
    const own = [...ever].filter(
      (n) =>
        !added.has(n) &&
        (before.visible.has(n) ? !parts[n]?.optional || home(n) : !parts[n]?.optional && parts[n]?.kind !== "context"),
    );
    const around = new Set(own.filter((n) => parts[n]?.kind === "context"));
    const pieces = this.pieces()
      .map((name) => this.members(name).filter((n) => own.includes(n) && !around.has(n)))
      .filter((p) => p.length);
    const order = [...ever];
    pieces.sort((a, b) => order.indexOf(a[0]!) - order.indexOf(b[0]!));
    this.end = { step: this.steps.length, added, around, pieces };
    this.steps.push({
      runs: [],
      length: endLength(added.size > 0),
      visible: new Set([...own, ...added]),
      held: places,
      cues: [
        { from: -Infinity, view: TABLE },
        { from: LOOK_UP, view: finish?.view ?? FINISHED },
      ],
      mark: null,
      near: null,
      like: null,
      ahead: false,
    });
  }
  /** The shape a part has before it is built in, or on its way from there; null for one that does not bend. */
  shaped(name: string, share: number): Bent | null {
    for (const step of this.steps) {
      for (const run of step.runs) {
        for (const way of run.ways) {
          if (way.stretches[0]!.places[0]!.bent && this.members(way.what).includes(name)) {
            return this.along(way, share * lasts(way)).bent ?? null;
          }
        }
      }
    }
    return null;
  }

  /** Lays the moves of a step one after the other, and the camera's turns between them. */
  private time(plan: StepPlan): void {
    let t = LEAD;
    const cues = (plan.cues = [plan.cues[0]!]);
    for (const run of plan.runs) {
      if (run.wiring) {
        t = this.string(plan, run, t);
        continue;
      }
      const { move, ways } = run;
      const seconds = run.to - run.from;
      const glued = this.glue && move.end === "glue" && !this.plain.has(run);
      delete run.glue;
      delete run.cut;
      const cutting = this.glue && move.cut !== undefined && !this.plain.has(run);
      if (glued) {
        // Whether the camera moves for the glue is not known here, so there is time for it.
        // Before the first glue the step is seen whole for a moment.
        const view = move.view ?? cues.findLast((c) => !c.ends)!.view;
        const first = t === LEAD;
        if (first) {
          t += LOOK;
          if (move.view) {
            cues.push({ from: 0, view });
          }
        }
        const from = t + FLIGHT;
        const to = from + LAID;
        run.glue = { from, to };
        cues.push({ from: t - LEAD, view, glue: run }, { from: to + REST, view });
        t = to + REST + FLIGHT;
      } else if (cutting) {
        // The camera goes near to the sheet, and back before the part comes off.
        const view = move.view ?? cues.findLast((c) => !c.ends)!.view;
        if (t === LEAD) {
          t += LOOK;
        }
        const from = t + FLIGHT;
        const to = from + CUTTING;
        run.cut = { from, to };
        cues.push({ from: t - LEAD, view, cut: run }, { from: to + REST, view });
        t = to + REST + FLIGHT;
      } else if (move.view || cues.at(-1)!.ends) {
        cues.push({ from: t - LEAD, view: move.view ?? cues.findLast((c) => !c.ends)!.view });
        if (t > LEAD) {
          t += FLIGHT - (run.round?.index ? 0 : LEAD);
        }
      } // a quick part is not missed while the camera flies      // back from the pins of a cable
      move.legs?.forEach((l, i) => {
        if (l.view) {
          cues.push({ from: i ? t + ways[0]!.stretches[i - 1]!.to : t - LEAD, view: l.view });
        }
      });
      run.from = t;
      run.to = t + seconds;
      const more = run.round && run !== run.round.all.at(-1);
      run.still = run.round?.index ? 0 : glued ? PRESSED : 0.7;
      t = run.to + (more && run.round!.index ? BREATH : glued ? PRESSED + REST / 2 : REST * (move.end ? 2 : 1));
    }
    plan.length = plan.runs.length ? t + LEAD : 0;
  }
  /** Whether the ends of cables can be told apart in one picture; asked with their parts where they stand then. */
  private together(cables: Cable[], poses: Map<string, Stand>): boolean {
    const at = cables.flatMap((c) => [c.a, c.b].filter((p) => p.part).map((p) => stood(p, poses.get(p.part!)).at));
    const steps = cables.flatMap((c) => [c.a, c.b].flatMap((p) => (p.row ? [p.row.length()] : [])));
    return at.every((p) => at.every((q) => p.distanceTo(q) < 2 * APART * Math.min(PITCH * 2, ...steps)));
  }
  private one = new Map<Wiring, { alone: boolean; before: Map<string, Stand> }>();
  private wiring(cables: Cable[], held: Map<string, Place>): Wiring {
    const before = this.compose(held);
    const alone = this.together(cables, before);
    const first = cables.every((c) => c.a.kind === "fixed") ? 0 : PLUGGED;
    const second = cables.every((c) => c.b.kind === "fixed") ? 0 : PLUGGED;
    const carried = CARRIED + (alone ? 0 : FLIGHT / 2);
    const all = first + carried + second;
    const own: Wiring = {
      cables,
      marked: { from: 0, to: 0 },
      near: false,
      phases: {
        first: [0, first / all],
        run: [first / all, (first + carried) / all],
        second: [(first + carried) / all, 1],
      },
    };
    this.one.set(own, { alone, before });
    return own;
  }
  /**
   * The times of a move of cables. The camera shows both ends, the marked pins among their neighbours. Where they are too
   * far apart for that it goes near to each end while its plug goes on. Cables of a step that fit into one picture share it.
   */
  private string(plan: StepPlan, run: Run, t: number): number {
    const own = run.wiring!;
    const { alone, before } = this.one.get(own)!;
    const { phases } = own;
    const said = run.move.view ?? plan.said;
    const among = plan.runs.filter((r) => r.wiring && !(r.move.view ?? plan.said));
    const shared =
      !said &&
      among.length > 1 &&
      this.together(
        among.flatMap((r) => r.wiring!.cables),
        before,
      );
    const base = plan.cues.findLast((c) => !c.ends)!.view;
    const shot = (cables: Cable[], ends: (0 | 1)[]): Shot =>
      cables.map((cable) => ({ cable, ends: ends.filter((e) => (e ? cable.b : cable.a).part) }));
    const length =
      run.move.seconds ??
      ((phases.first[1] ? 1 : 0) + (phases.second[0] < 1 ? 1 : 0)) * PLUGGED + CARRIED + (alone ? 0 : FLIGHT / 2);
    if (said) {
      // The camera of a step is there from its beginning: it flies only where something has moved it.
      const last = plan.cues.at(-1)!;
      if (run.move.view || last.view !== said || last.ends) {
        plan.cues.push({ from: t - LEAD, view: said });
        t += FLIGHT;
      }
    } else if (!shared || run === among[0]) {
      plan.cues.push({
        from: t - LEAD,
        view: base,
        ends: shot(shared ? among.flatMap((r) => r.wiring!.cables) : own.cables, [0, 1]),
      });
      t += FLIGHT;
    }
    own.marked = { from: t - LEAD, to: t + MARKED };
    t += MARKED;
    const near = !said && !alone && !shared;
    own.near = near;
    if (near) {
      plan.cues.push({ from: t, view: base, ends: shot(own.cables, [0]) });
      t += FLIGHT + LEAD;
    }
    run.from = t;
    run.to = t + length;
    run.still = REST;
    if (near) {
      plan.cues.push(
        { from: t + length * phases.run[0], view: base, ends: shot(own.cables, [1]) },
        { from: run.to + REST, view: base, ends: shot(own.cables, [0, 1]) },
      );
      return run.to + REST + FLIGHT + REST;
    }
    return run.to + REST * 2;
  }
  /** The cables of a moment: those that belong to parts, those of earlier steps, and those this step has put on so far. With `only` just those between these parts, and of the steps just these. */
  strung(step: number, time: number, poses = this.matrices(step, time), only?: Built): Strung[] {
    const { visible, runs } = this.steps[step]!;
    const there = ({ a, b }: Cable) =>
      [a, b].every((p) => !p.part || (visible.has(p.part) && (only?.parts.has(p.part) ?? true)));
    const stand = (c: Cable): [End, End] =>
      [c.a, c.b].map((p) => stood(p, p.part ? poses.get(p.part) : undefined)) as [End, End];
    const out: Strung[] = this.fixed
      .filter(there)
      .map((cable) => ({ cable, ends: stand(cable), near: [1, 1], run: null }));
    for (const [i, plan] of this.steps.slice(0, step).entries()) {
      if (only?.steps.has(i) ?? true) {
        for (const run of plan.runs) {
          for (const cable of run.wiring?.cables ?? []) {
            if (there(cable)) {
              out.push({ cable, ends: stand(cable), near: [1, 1], run: null });
            }
          }
        }
      }
    }
    for (const run of runs) {
      if (run.wiring && time >= run.wiring.marked.to) {
        for (const cable of run.wiring.cables) {
          if (there(cable)) {
            out.push({
              cable,
              ...hands(
                cable,
                stand(cable),
                MathUtils.clamp((time - run.from) / (run.to - run.from), 0, 1),
                run.wiring.phases,
              ),
              run,
            });
          }
        }
      }
    }
    return out;
  }

  /**
   * For every page the parts its chapter is about, and what is seen there of all that was seen so far. A group that a chapter makes
   * is alone until a step moves it, or one it is in, or to the chapter's end; from there it waits out of sight, if a later step moves it.
   */
  private chaptered(marks: Mark[]): {
    near: ReadonlySet<string>[];
    alone: (string[] | null)[];
    apart: ((seen: ReadonlySet<string>) => string[])[];
  } | null {
    const { steps } = this.guide;
    if (!steps.some((s) => s.chapter !== undefined)) {
      return null;
    }
    const moved = steps.map((s) =>
      (s.moves ?? []).flatMap((m) =>
        [m, ...(m.with ?? []), ...(m.again ?? [])].flatMap((t) =>
          typeof t === "string" ? [this.members(t)] : "what" in t && t.what !== undefined ? [this.members(t.what)] : [],
        ),
      ),
    );
    const moves = (i: number, own: string[]) => moved[i]!.some((all) => own.every((n) => all.includes(n)));
    const near: Set<string>[] = [];
    const each: (string[] | null)[] = [];
    const apart: ((seen: ReadonlySet<string>) => string[])[] = [];
    let about = new Set<string>();
    let alone: string[] | null = null;
    let waiting: string[][] = [];
    steps.forEach((step, i) => {
      const own = chapterOf(step);
      const begins = marks.length ? marks[i] === "start" : own !== null;
      if (begins) {
        about = new Set();
        if (alone) {
          waiting.push(alone);
        }
        alone = null;
      }
      if (own?.makes !== undefined) {
        const all = this.members(own.makes);
        if (all.length) {
          alone = all;
        }
      }
      if (alone && moves(i, alone)) {
        alone = null;
      }
      waiting = waiting.filter((all) => !moves(i, all) && steps.some((_, k) => k > i && moves(k, all)));
      for (const n of moved[i]!.flat()) {
        about.add(n);
      }
      near.push(about);
      each.push(alone);
      const here = alone;
      const hidden = new Set(waiting.flat());
      const now = moved[i]!.flat();
      apart.push((seen) =>
        here ? [...new Set([...here.filter((n) => seen.has(n)), ...now])] : [...seen].filter((n) => !hidden.has(n)),
      );
    });
    return { near, alone: each, apart };
  }
  /** What moves at `time`, or is just about to or has just done so. */
  static active(plan: StepPlan, time: number): Run | undefined {
    return (
      plan.runs.find((r) => time >= r.from && time < r.to) ??
      plan.runs.find((r) => time >= r.from - 0.3 && time < r.to + 0.35)
    );
  }

  /** The parts that something is made of, each once, in the order the guide names them. */
  members(name: string): string[] {
    return partsOf(this.guide, [name]).filter((n) => this.parts.has(n));
  }

  /** The stages of what moves along stop with those of the `main` one. */
  private way(track: Track, click: boolean, main: Track): Way {
    const places = track.bend
      ? []
      : track.legs
        ? backwards(track.legs)
        : (track.path ?? [track.from!, [0, 0, 0] as Pose]).map(place);
    if (track.bend) {
      return this.bending(track.bend, track.what!, click);
    }
    // A pose without a turn stands on its neighbour's axis, or the turn would swing round to another one.
    const turned = places.find((p) => p.degrees);
    // Around more than one axis each piece has its own.
    const pieces = track.path ? piecesOf(places) : null;
    if (turned && !pieces) {
      for (const p of places) {
        if (!p.degrees) {
          p.axis.copy(turned.axis);
          p.at.copy(turned.at);
        }
      }
    }
    const stretches: Stretch[] = [];
    let t = 0;
    const add = (own: Place[], leg?: Leg, mine?: Piece[]) => {
      const all = own.slice(1).map((b, i) => mine?.[i] ?? ([own[i]!, b] satisfies Piece));
      const parts = all.map(
        (p) => [p[1].move.distanceTo(p[0].move), (Math.abs(turns(p)) / 360) * this.size * 0.5] as const,
      );
      const counted = parts.map(([far, turned]) => Math.max(far, turned)).reduce((a, b) => a + b, 0);
      // Where a turn and a straight way follow each other without a stop, both are measured alike, or the pace would jump between them.
      const rims = parts.some(([far]) => far > 0) && parts.some(([, turned]) => turned > 0);
      const lengths = parts.map(([far, turned]) => (rims ? Math.hypot(far, turned * RIM) : Math.max(far, turned)));
      const total = lengths.reduce((a, b) => a + b, 0);
      if (stretches.length && !track.path) {
        t += main.legs?.[stretches.length]?.view ? FLIGHT : HOLD;
      }
      const seconds =
        leg?.seconds ?? MathUtils.clamp(0.5 + 0.35 * lengths.length + (0.6 * counted) / this.size, 0.6, 3);
      stretches.push({
        places: own,
        ...(mine && { pieces: mine }),
        lengths,
        total,
        ...(rims && { rims }),
        from: t,
        to: (t += seconds),
        snap: false,
        ...(leg?.do === undefined ? {} : { do: leg.do }),
      });
      const s = stretches.at(-1)!;
      if (s.do === undefined && (Math.abs(angle(s)) >= TURN || s.pieces?.some((p) => Math.abs(turns(p)) >= TURN))) {
        s.do = "turn";
      }
    };
    if (track.legs) {
      track.legs.forEach((leg, i) => add(places.slice(i, i + 2), leg));
    } else if (track.path) {
      // It flows on through its poses; where one brings a word, the next stage begins.
      const words = track.path.map((p) => (Array.isArray(p) ? undefined : (p as { do?: Leg["do"] }).do));
      const begins = [0, ...words.flatMap((word, i) => (i && word !== undefined ? [i] : []))];
      begins.forEach((from, i) => {
        const word = words[from];
        const to = begins[i + 1] ?? places.length - 1;
        add(places.slice(from, to + 1), word === undefined ? {} : { do: word }, pieces?.slice(from, to));
      });
    } else {
      add(places);
    }
    stretches.at(-1)!.snap = click;
    return { what: track.what!, stretches };
  }

  private bending(bend: NonNullable<Track["bend"]>, what: string, click: boolean): Way {
    const bends = new Bends(bend, what);
    const still = { axis: new Vector3(0, 0, 1), degrees: 0, at: new Vector3() };
    let t = 0;
    const stand = (s: Shape, i: number): Place => ({
      move: s.move,
      ...still,
      ...(i < bends.shapes.length - 1 && { bent: { bend: bends, a: s, b: s, k: 0 } }),
    });
    const places = bends.shapes.map(stand);
    return {
      what,
      stretches: bend.from.map((shape, i) => {
        const a = bends.shapes[i]!;
        const b = bends.shapes[i + 1]!;
        const bent = a.line !== b.line;
        const total = a.move.distanceTo(b.move) + Math.abs(a.slide - b.slide) + (bent ? this.size * 0.4 : 0);
        const from = i ? t + HOLD : t;
        const word = shape.do ?? (bent && a.slide === b.slide ? "bend" : undefined);
        t = from + (shape.seconds ?? MathUtils.clamp(0.85 + (0.9 * total) / this.size, 0.6, 3.5));
        return {
          places: [places[i]!, places[i + 1]!],
          lengths: [total],
          total,
          from,
          to: t,
          snap: click && i === bend.from.length - 1,
          ...(bent && { bends: true }),
          ...(word !== undefined && { do: word }),
        };
      }),
    };
  }

  /** Where the part of a way is, `time` seconds after its move began. */
  along(way: Way, time: number): Place {
    const now = way.stretches.findLast((s) => time >= s.from) ?? way.stretches[0]!;
    const x = MathUtils.clamp((time - now.from) / (now.to - now.from), 0, 1);
    let s = gone(now, this.size, x) * now.total;
    let i = 0;
    while (i < now.lengths.length - 1 && s > now.lengths[i]!) {
      s -= now.lengths[i++]!;
    }
    const piece = pieceAt(now, i);
    const [a, b] = piece;
    const k = now.lengths[i] ? Math.min(1, s / now.lengths[i]!) : 1;
    const place = on(piece, k);
    if (way.corners && !this.sharp) {
      let nth = i;
      for (const before of way.stretches) {
        if (before === now) {
          break;
        }
        nth += before.lengths.length;
      }
      const [behind, ahead] = [way.corners.get(nth - 1), way.corners.get(nth)];
      const left = now.lengths[i]! - s;
      if (behind && s < behind.after) {
        place.move = round(behind, s);
      } else if (ahead && left < ahead.before) {
        place.move = round(ahead, -left);
      }
    }
    if (now.lift) {
      place.move = place.move.clone().addScaledVector(now.lift, Math.sin(Math.PI * gone(now, this.size, x)));
    }
    const start = a.bent;
    const end = b.bent ?? (start && { ...start, a: start.bend.shapes.at(-1)! });
    return {
      ...(start && end && k < 1 && { bent: { bend: start.bend, a: start.a, b: end.a, k } }),
      ...(k === 1 && b.bent && { bent: b.bent }),
      ...place,
    };
  }

  /** When a part has a share of a stretch behind it, in seconds from the beginning of the move. */
  reached(s: Stretch, share: number): number {
    return s.total ? when(s, this.size, share * s.total) : s.to;
  }
  /** When a part has a share of a piece of its stretch behind it, in seconds from the beginning of the move. */
  reaches(s: Stretch, piece: number, share: number): number {
    const before = s.lengths.slice(0, piece).reduce((a, b) => a + b, 0);
    return s.total ? when(s, this.size, before + s.lengths[piece]! * share) : s.to;
  }
  /** The straight piece of its way that a part is on: its two places, and when it is in the middle of it. `time` counts from the move's beginning. */
  leg(way: Way, time: number): { a: Place; b: Place; index: number; middle: number; stretch: Stretch } | null {
    const stretch = way.stretches.find((s) => time < s.to);
    if (!stretch) {
      return null;
    }
    const on = (t: number) => {
      const x = MathUtils.clamp((t - stretch.from) / (stretch.to - stretch.from), 0, 1);
      let s = gone(stretch, this.size, x) * stretch.total;
      let i = 0;
      while (i < stretch.lengths.length - 1 && s >= stretch.lengths[i]!) {
        s -= stretch.lengths[i++]!;
      }
      return i;
    };
    const index = on(time);
    const times = Array.from({ length: 41 }, (_, i) => stretch.from + ((stretch.to - stretch.from) * i) / 40).filter(
      (t) => on(t) === index,
    );
    return {
      a: pieceAt(stretch, index)[0],
      b: pieceAt(stretch, index)[1],
      index: way.stretches.indexOf(stretch) * 100 + index,
      middle: times[times.length >> 1] ?? time,
      stretch,
    };
  }

  /** Every part's matrix at `time` of a step. A group's motion carries the ones inside it. */
  matrices(index: number, time: number, only?: ReadonlySet<string>): Map<string, Stand> {
    return this.compose(this.places(index, time, only), only);
  }

  /** How the groups round a part or a group stand at that moment. Its own way is told as in the finished product, this puts it where it is seen. */
  carrier(index: number, time: number, what: string): Matrix4 {
    const own = this.members(what);
    const out = new Matrix4();
    for (const { name, members, m } of this.outerFirst(this.places(index, time))) {
      if (name === what) {
        break;
      }
      if (own.every((n) => members.includes(n))) {
        out.multiply(m);
      }
    }
    return out;
  }

  /** With `only`, no more than what moves one of these parts. */
  private places(index: number, time: number, only?: ReadonlySet<string>): Map<string, Place> {
    const step = this.steps[index]!;
    const told = (what: string) => !only || this.members(what).some((n) => only.has(n));
    const now = new Map(only ? [...step.held].filter(([what]) => told(what)) : step.held);
    const begun = new Set<string>();
    for (const run of step.runs) {
      for (const way of run.ways) {
        if ((time < run.from && begun.has(way.what)) || !told(way.what)) {
          continue;
        }
        begun.add(way.what);
        now.set(way.what, this.along(way, time - run.from));
      }
    }
    return now;
  }

  /** The parts pulled apart along the beginnings of their ways: the side each is put on from. */
  apart(): Map<string, Stand> {
    const first = new Map<string, Place>();
    for (const step of this.steps) {
      for (const run of step.runs) {
        for (const way of run.ways) {
          if (!first.has(way.what)) {
            const from = way.stretches[0]!.places[0]!.move.clone().sub(last(way).move);
            first.set(way.what, { move: from, degrees: 0, axis: new Vector3(0, 0, 1), at: new Vector3() });
          }
        }
      }
    }
    return this.compose(first);
  }

  /** How many groups are inside each other in it. Two may have the same parts, and then the outer one carries. */
  private depth(name: string): number {
    const { groups = {} } = this.guide;
    return Object.hasOwn(groups, name) ? 1 + Math.max(0, ...groups[name]!.parts.map((n) => this.depth(n))) : 0;
  }
  private outerFirst(
    places: Map<string, Place>,
  ): { name: string; members: string[]; m: Matrix4; bent: Bent | undefined }[] {
    return [...places]
      .map(([name, p]) => ({ name, members: this.members(name), m: matrix(p), bent: p.bent }))
      .sort((a, b) => b.members.length - a.members.length || this.depth(b.name) - this.depth(a.name));
  }
  private compose(places: Map<string, Place>, only: Iterable<string> = this.parts): Map<string, Stand> {
    const out = new Map([...only].map((n) => [n, new Stand()]));
    for (const { members, m, bent } of this.outerFirst(places)) {
      for (const n of members) {
        const own = out.get(n);
        own?.multiply(m);
        if (own && bent) {
          own.bent = bent;
        }
      }
    }
    return out;
  }

  /** What a step moves, by the names the guide uses; what is cut off is still its whole sheet. */
  moved(index: number): string[] {
    return [
      ...new Set(this.steps[index]!.runs.flatMap((r) => (r.move.cut && this.sheet(r)) || r.ways.map((w) => w.what))),
    ];
  }

  /** A stationary base belongs on the parts list, but has no movement or highlight. */
  needed(index: number): string[] {
    const { base } = this.steps[index]!;
    return base === undefined ? this.moved(index) : [base, ...this.moved(index)];
  }

  /**
   * The parts a step puts in their places, to be told from those that stand there. Where nothing stands there yet, the
   * first of several moves lays down what the others go on: a base plate is not new beside the bricks on it.
   */
  brought(index: number): ReadonlySet<string> {
    let own = this.putOn.get(index);
    if (!own) {
      const { runs, visible } = this.steps[index]!;
      const of = (some: Run[]) =>
        some.flatMap((r) => r.ways.flatMap((w) => this.members(w.what))).filter((n) => visible.has(n));
      own = new Set(of(runs));
      const later = new Set(of(runs.filter((r) => r.nth > 0)));
      if (own.size === visible.size && later.size) {
        own = later;
      }
      this.putOn.set(index, own);
    }
    return own;
  }
  private putOn = new Map<number, ReadonlySet<string>>();

  /** The side the guide lays a piece on: a group's own word goes before that of its parts. */
  down(piece: string, parts: string[]): [number, number, number] | undefined {
    const { groups = {}, parts: own = {} } = this.guide;
    const said = Object.hasOwn(groups, piece) ? groups[piece]!.down : undefined;
    return said ?? parts.map((n) => own[n]?.down).find((d) => d !== undefined);
  }
  /** The product's pieces as one holds them: the smallest groups that move, and the parts that never do. */
  pieces(): string[] {
    const all = [...new Set(this.steps.flatMap((_, i) => this.needed(i)))].map((name) => ({
      name,
      parts: this.members(name),
    }));
    const small = all.filter(
      (a) =>
        !all.some(
          (b) => b.parts.length < a.parts.length && b.parts.length > 0 && b.parts.every((n) => a.parts.includes(n)),
        ),
    );
    // A sheet that is cut later is one piece, whatever is done with what is cut out of it.
    const sheets = new Set(this.steps.flatMap((s) => s.runs.flatMap((r) => (r.move.cut && this.sheet(r)) || [])));
    const cut = new Set([...sheets].flatMap((name) => this.members(name)));
    const own = small.filter((a) => sheets.has(a.name) || !a.parts.every((n) => cut.has(n)));
    const covered = new Set([...cut, ...own.flatMap((a) => a.parts)]);
    return [...[...this.parts].filter((n) => !covered.has(n)), ...new Set([...sheets, ...own.map((a) => a.name)])];
  }
}
