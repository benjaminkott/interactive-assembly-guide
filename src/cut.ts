/**
 * Where something is cut. The model has what is cut off and what stays as parts of their own, which touch each other. The
 * line runs where both have a flat side in one plane and one begins where the other ends. A guide may name its points
 * instead.
 */
import { Vector3 } from "three";
import { across, faces, nearest, outline, planes, tiles, within, type Flat, type Solid } from "./glue.js";
import { looking } from "./layout.js";
import type { Run, Timeline } from "./timeline.js";

/** The lines of a cut, as they stand when it is made, each from the place where the knife begins. */
export interface Cut {
  lines: Vector3[][];
  /** The side of the sheet the reader looks at. */
  normal: Vector3;
  /** What is cut off, and what it was one sheet with. */
  off: Set<string>;
  stays: Set<string>;
}
/** How far beyond the edge of one part the other is looked for, the nearest first. A knife or a saw takes away up to half a millimetre, and a model may leave that out. */
const BESIDE = [0.1, 0.3, 0.55];
/** The two sides of a cut are never farther apart than this. */
export const APART = BESIDE.at(-1)!;
/** The cuts that were found, or why there is none, by everything they were found from. */
export type CutMemory = Map<string, Cut | string>;
/** Farther than this from the sheet, a point of the guide is a mistake. */
const OFF = 2;

export class Cuts {
  /** Moves without a line: what they cut off just goes. */
  readonly unclear: { step: number; move: number; why: string }[] = [];
  private known = new Map<number, Map<Run, Cut>>();

  constructor(
    private timeline: Timeline,
    private points: (part: string) => ArrayLike<number>,
    /** What was found for the last guide of the same parts, and where to keep what this one needs. */
    private memory: { last: CutMemory; next: CutMemory } | null = null,
  ) {}

  /** The moves that have no line: the timeline that is being built gives those no time for it. */
  unplaced(): [number, Run][] {
    return this.timeline.steps.flatMap((plan, step) => {
      const own = this.of(step);
      return plan.runs.filter((run) => run.cut && !own.has(run)).map((run): [number, Run] => [step, run]);
    });
  }

  of(step: number): ReadonlyMap<Run, Cut> {
    let own = this.known.get(step);
    if (!own) {
      this.known.set(step, (own = new Map()));
      for (const run of this.timeline.steps[step]?.runs ?? []) {
        if (run.cut) {
          const cut = this.find(step, run);
          if (typeof cut === "string") {
            this.unclear.push({ step, move: run.nth, why: cut });
          } else {
            own.set(run, cut);
          }
        }
      }
    }
    return own;
  }

  private find(step: number, run: Run): Cut | string {
    const { timeline } = this;
    const { visible, runs, cues } = timeline.steps[step]!;
    const poses = timeline.matrices(step, run.cut!.from);
    const off = new Set(run.ways.flatMap((w) => timeline.members(w.what)));
    const sheet = timeline.sheet(run);
    const later = new Set(
      runs
        .slice(runs.indexOf(run) + 1)
        .flatMap((r) => r.ways.flatMap((w) => timeline.members(w.what)))
        .filter(
          (n) =>
            !runs.slice(0, runs.indexOf(run)).some((r) => r.ways.some((w) => timeline.members(w.what).includes(n))),
        ),
    );
    // A group says what the sheet is. Without one it is whatever lies beside it.
    const rest = (sheet ? timeline.members(sheet) : [...visible].filter((n) => !later.has(n))).filter(
      (n) => visible.has(n) && !off.has(n),
    );
    const solid = (name: string): Solid => ({ name, points: this.points(name), m: poses.get(name)! });
    const { view } = cues.find((c) => c.cut === run)!;
    const search = () => this.search(run, off, rest, looking(view), solid);
    if (!this.memory) {
      return search();
    }
    const { last, next } = this.memory;
    const stands = [...off, ...rest].map((n) => [n, poses.get(n)!.elements]);
    const key = JSON.stringify([run.move.what, run.move.cut, view.turn, view.tilt, off.size, stands]);
    const found = next.get(key) ?? last.get(key) ?? search();
    next.set(key, found);
    return found;
  }

  private search(
    run: Run,
    off: Set<string>,
    rest: string[],
    { eye, up, right }: ReturnType<typeof looking>,
    solid: (name: string) => Solid,
  ): Cut | string {
    const said = run.move.cut;
    if (typeof said === "object") {
      const all = [...off, ...rest].map(solid).map(({ name, m }) => ({ name, points: placed(this.points(name), m) }));
      const spots = said.line.map((p) => ({ p, at: nearest(new Vector3(...p), all) }));
      // What lies on the sheet, such as a template, looks another way there.
      const goesOn = (n: string) =>
        spots.some(({ p, at }) => {
          const own = nearest(
            new Vector3(...p),
            all.filter((s) => s.name === n),
          );
          return at && own && own.off < OFF && own.normal.dot(at.normal) > 0.9;
        });
      const wrong = spots.find(({ at }) => !at || at.off > OFF);
      return wrong
        ? `[${wrong.p.join(", ")}] in cut.line is not on the sheet`
        : {
            lines: [spots.map(({ at }) => at!.at)],
            // On a round side the middle of all the ways that the surface looks there.
            normal: spots.reduce((sum, { at }) => sum.add(at!.normal), new Vector3()).normalize(),
            off,
            stays: new Set(rest.filter(goesOn)),
          };
    }
    const edge = sharedEdge([...off].map(solid), rest.map(solid), { eye, up, right });
    return edge
      ? { ...edge, off }
      : `no flat side of "${run.move.what}" goes on in another part, 0.5 mm away at most; let them touch, or say where with cut.line`;
  }
}

/** The edge at which one flat side goes on in other parts, on the side of the sheet that is seen best; null where there is none. */
export function sharedEdge(
  off: Solid[],
  rest: Solid[],
  { eye, up, right }: ReturnType<typeof looking>,
): Omit<Cut, "off"> | null {
  const beside = faces(rest, null);
  let best: Omit<Cut, "off"> | null = null;
  let most = 0;
  for (const side of planes(faces(off, null))) {
    const level = beside.filter((f) => f.n.dot(side.n) > 0.9995 && Math.abs(f.n.dot(f.a) - side.d) < 0.03);
    if (!level.length) {
      continue;
    }
    const [u, v] = across(side.n);
    const other = tiles(level, u, v);
    const stays = new Set<string>();
    const edges = outline(tiles(side.own, u, v)).flatMap(({ a, b, inward: [x, y] }): [Flat, Flat][] => {
      const at = (s: number): Flat => [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])];
      for (const gap of BESIDE) {
        const p: Flat = [a[0] - gap * x, a[1] - gap * y];
        const q: Flat = [b[0] - gap * x, b[1] - gap * y];
        const out: [number, number][] = [];
        const on = other.flatMap((t) => {
          const s = within(p, q, t);
          return s ? [{ s, part: t.f.part }] : [];
        });
        for (const [from, to] of on.map((o) => o.s).sort((m, n) => m[0] - n[0])) {
          const before = out.at(-1);
          if (before && from <= before[1] + 1e-3) {
            before[1] = Math.max(before[1], to);
          } else {
            out.push([from, to]);
          }
        }
        // At a corner the edge that is looked along beside this one ends a little too early or too late.
        const near = (2 * gap) / Math.hypot(b[0] - a[0], b[1] - a[1]);
        const own = out
          .map(([from, to]): [number, number] => [from < near ? 0 : from, to > 1 - near ? 1 : to])
          .filter(([from, to]) => to - from > near || to - from === 1);
        if (own.length) {
          for (const { part } of on) {
            stays.add(part);
          }
          return own.map(([from, to]) => [at(from), at(to)]);
        }
      }
      return [];
    });
    const long = edges.reduce((sum, [a, b]) => sum + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
    const worth = long * Math.max(0.02, side.n.dot(eye));
    if (worth > most) {
      most = worth;
      const lines = chains(edges).map((line) =>
        line.map(([x, y]) => new Vector3().addScaledVector(u, x).addScaledVector(v, y).addScaledVector(side.n, side.d)),
      );
      best = { lines: lines.map((l) => begun(l, up, right)), normal: side.n.clone(), stays };
    }
  }
  return best;
}

function placed(points: ArrayLike<number>, m: Solid["m"]): Float32Array {
  const out = Float32Array.from(points);
  const p = new Vector3();
  for (let i = 0; i < out.length; i += 3) {
    p.fromArray(out, i).applyMatrix4(m).toArray(out, i);
  }
  return out;
}
/** Edges one after the other, as far as they go on; a line that closes has its first point at its end once more. */
function chains(edges: [Flat, Flat][]): Flat[][] {
  const key = (p: Flat) => `${Math.round(p[0] * 20)},${Math.round(p[1] * 20)}`;
  const left = new Map<string, [Flat, Flat][]>();
  const ends = new Set(edges.map(([, b]) => key(b)));
  for (const e of edges) {
    left.set(key(e[0]), [...(left.get(key(e[0])) ?? []), e]);
  }
  const out: Flat[][] = [];
  // First the lines that begin somewhere, then the closed ones.
  const starts = [...edges.filter(([a]) => !ends.has(key(a))), ...edges];
  for (const first of starts) {
    if (!left.get(key(first[0]))?.includes(first)) {
      continue;
    }
    const line: Flat[] = [first[0]];
    let e: [Flat, Flat] | undefined = first;
    while (e) {
      const all: [Flat, Flat][] = left.get(key(e[0]))!;
      all.splice(all.indexOf(e), 1);
      line.push(e[1]);
      e = left.get(key(e[1]))?.[0];
    }
    out.push(line);
  }
  return out;
}
/** A closed line begins at the front, an open one on the left. */
function begun(line: Vector3[], up: Vector3, right: Vector3): Vector3[] {
  if (line[0]!.distanceTo(line.at(-1)!) > 0.1) {
    return line[0]!.dot(right) > line.at(-1)!.dot(right) ? line.reverse() : line;
  }
  const own = line.slice(0, -1);
  const low = own.reduce((k, p, i) => (p.dot(up) < own[k]!.dot(up) - 1e-6 ? i : k), 0);
  return [...own.slice(low), ...own.slice(0, low), own[low]!.clone()];
}
