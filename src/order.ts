/**
 * An order to build a product in, found by taking it apart: what can leave the finished product without running through
 * another part goes in last. Where no single part gets out, several that hold each other leave as one: a subassembly.
 */
import { Along, type Look, type Pair } from "./ways.js";
import { dot, minus, times, twins, type Shape, type V } from "./shapes.js";

/** What goes in at once: one part, or a subassembly with an order of its own. */
export interface Unit {
  parts: number[];
  inner: Plan | null /** the direction it leaves in, so it comes from there */;
  out: V /** how far out it is seen apart from everything */;
  far: number /** `tight`: it squeezes past something; `stuck`: no way was found, this one goes through others */;
  way: "free" | "tight" | "stuck";
  against: number[] /** nothing it touches is there yet: it hangs in the air */;
  loose: boolean;
}
export interface Plan {
  base: number /** units of one shape go in together */;
  batches: Unit[][];
}
/** `before`: parts that can only go in after it. `after`: parts it waits for, because no way was found for it. */
interface Taken {
  unit: Unit;
  w: Way;
  before: Set<number>;
  after: Set<number>;
}
interface Way {
  line: number;
  sign: 1 | -1;
}

const RANK = { part: 0, washer: 1, pin: 1, screw: 2, nut: 3 } as const;

export class Order {
  readonly plan: Plan;
  readonly size: number;
  private lines: V[] = [];
  private common: number;
  private looks: (Look | undefined)[][] = [];
  private own: number[][];
  private near: Map<number, number>[];
  private low: number;
  private high: number;

  constructor(readonly shapes: Shape[]) {
    const span = [0, 1, 2].map(
      (k) => Math.max(...shapes.map((s) => s.high[k]!)) - Math.min(...shapes.map((s) => s.low[k]!)),
    );
    this.size = Math.hypot(...span);
    this.low = Math.min(...shapes.map((s) => s.low[2]));
    this.high = Math.max(...shapes.map((s) => s.high[2]));
    const line = (d: V) => {
      let i = this.lines.findIndex((l) => Math.abs(dot(l, d)) > 0.9995);
      if (i < 0) {
        i = this.lines.push(d) - 1;
      }
      return i;
    };
    for (const d of [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ] as V[]) {
      line(d);
    }
    // The product's own directions for every part; what else its sides and its axis say, for itself, and for all where many say the same.
    this.own = shapes.map((s) => [
      ...new Set([0, 1, 2, ...(s.axis ? [line(s.axis)] : []), ...(s.kind === "part" ? s.slants.map(line) : [])]),
    ]);
    const often = this.lines
      .map((_, i) => ({ i, n: this.own.filter((o) => o.includes(i)).length }))
      .slice(3)
      .filter((x) => x.n > 1)
      .sort((a, b) => b.n - a.n)
      .slice(0, 3)
      .map((x) => x.i);
    this.common = 3;
    this.own = this.own.map((o) => [...new Set([...o, ...often])]);
    const touch = Math.min(0.4, Math.max(0.05, this.size * 0.001));
    this.lines.forEach((d, l) => {
      const along = new Along(shapes, d, touch);
      this.looks[l] = shapes.map((_, i) => (this.own[i]!.includes(l) ? along.look(i) : undefined));
    });
    this.near = shapes.map(() => new Map());
    shapes.forEach((_, i) => {
      for (const l of this.own[i]!) {
        const look = this.looks[l]![i]!;
        for (const [j, p] of look.pairs) {
          const area = p.above + p.below + p.within;
          if (area > 4 * look.cell ** 2) {
            this.near[i]!.set(j, Math.max(area, this.near[i]!.get(j) ?? 0));
            this.near[j]!.set(i, Math.max(area, this.near[j]!.get(i) ?? 0));
          }
        }
      }
    });
    this.plan = this.order(shapes.map((_, i) => i));
  }
  /** Which parts lie against each other. */
  touches(i: number, j: number): boolean {
    return this.near[i]!.has(j);
  }

  private dir({ line, sign }: Way): V {
    return times(this.lines[line]!, sign);
  }
  private pair(i: number, j: number, w: Way): { block: number; under: number; far: number } | null {
    const p: Pair | undefined = this.looks[w.line]![i]?.pairs.get(j);
    return p
      ? w.sign > 0
        ? { block: p.ahead, under: p.below, far: p.out }
        : { block: p.behind, under: p.above, far: p.back }
      : null;
  }
  /** A strip narrower than this is no wall: a rounding of the drawing, a thread, or, where it may be tight, a catch that gives way. */
  private slack(i: number, w: Way, tight: boolean): number {
    const s = this.shapes[i]!;
    const thin = s.size[2];
    const cell = this.looks[w.line]![i]!.cell;
    if (s.kind !== "part" && s.axis && Math.abs(dot(s.axis, this.lines[w.line]!)) > 0.99) {
      // Its thread cuts in and its ribs squeeze in; as in the editor, the grid may see them a tenth wider.
      return Math.max(s.play, 1.1 * s.notch, 1.5 * cell);
    }
    return tight ? Math.max(3 * cell, Math.min(1.6, 0.25 * thin)) : Math.max(1.5 * cell, Math.min(0.4, 0.08 * thin));
  }
  private blockers(i: number, w: Way, there: Set<number>, tight = false): number[] {
    const limit = this.slack(i, w, tight);
    const out: number[] = [];
    for (const [j] of this.looks[w.line]![i]!.pairs) {
      if (there.has(j) && this.pair(i, j, w)!.block > limit) {
        out.push(j);
      }
    }
    return out;
  }
  private ways(i: number): Way[] {
    const s = this.shapes[i]!;
    if (s.kind === "screw" && s.headed) {
      const line = this.lines.findIndex((l) => Math.abs(dot(l, s.axis!)) > 0.9995);
      return [{ line, sign: dot(this.lines[line]!, s.axis!) > 0 ? 1 : -1 }];
    }
    return this.own[i]!.flatMap(
      (line) =>
        [
          { line, sign: 1 },
          { line, sign: -1 },
        ] as Way[],
    );
  }

  /** How well a way suits: away from what the part lies on, a screw along itself, rather from above than from below. */
  private suits(parts: number[], w: Way, there: Set<number>): number {
    const d = this.dir(w);
    let on = 0;
    let outline = 0;
    let far = 0;
    for (const i of parts) {
      const look = this.looks[w.line]![i];
      if (!look) {
        continue;
      }
      outline += look.outline;
      for (const [j] of look.pairs) {
        if (there.has(j)) {
          const p = this.pair(i, j, w)!;
          on += p.under;
          far = Math.max(far, p.far);
        }
      }
    }
    const s = this.shapes[parts[0]!]!;
    const alone = parts.length === 1 && s.kind !== "part" && s.axis;
    const along = alone ? dot(s.axis!, d) : 0;
    return (
      Math.min(1, on / (outline || 1)) +
      (alone ? (Math.abs(along) > 0.99 ? 3 : 0) + (s.kind === "screw" && along > 0.99 ? 1 : 0) : 0) +
      (d[2] > 0.5 ? 0.25 : d[2] < -0.5 ? -0.3 : d[1] < -0.5 ? 0.05 : 0) -
      far / this.size -
      (w.line >= this.common ? 0.02 : 0)
    );
  }
  /** How far it goes until it is past all that is there. */
  private far(parts: number[], w: Way, there: Iterable<number>): number {
    let far = 0;
    const all = [...there];
    for (const i of parts) {
      for (const j of all) {
        far = Math.max(far, this.pair(i, j, w)?.far ?? 0);
      }
    }
    return far;
  }

  /** What the work may begin with, the best first: large, low, and with much on it. */
  private bases(parts: number[]): { i: number; worth: number }[] {
    const value = (i: number) => {
      const s = this.shapes[i]!;
      const box = s.low.reduce((v, l, k) => v * Math.max(s.high[k]! - l, 1e-3), 1);
      const own = parts.filter((j) => this.near[i]!.has(j)).length;
      return (
        Math.sqrt(s.volume * box) *
        (1.15 - (s.centre[2] - this.low) / (this.high - this.low || 1)) *
        (1 + Math.min(own, 8) / 4) *
        (s.kind === "part" ? 1 : 0.01)
      );
    };
    const all = parts.map((i) => ({ i, worth: value(i) }));
    const most = Math.max(...all.map((x) => x.worth));
    return all
      .map(({ i, worth }) => ({ i, worth: worth / most }))
      .sort((a, b) => (Math.abs(b.worth - a.worth) < 1e-3 ? a.i - b.i : b.worth - a.worth));
  }
  private distances(base: number, parts: number[]): Map<number, number> {
    const out = new Map([[base, 0]]);
    const queue = [base];
    const own = new Set(parts);
    for (const i of queue) {
      for (const j of this.near[i]!.keys()) {
        if (own.has(j) && !out.has(j)) {
          out.set(j, out.get(i)! + 1);
          queue.push(j);
        }
      }
    }
    return out;
  }

  /** Several beginnings are tried, and the one that goes together best is kept: without force, in few steps, on short ways. */
  private order(parts: number[], tries = parts.length > 90 ? 3 : 8): Plan {
    let best: { plan: Plan; value: number } | null = null;
    const seen: Shape[] = [];
    for (const { i, worth } of this.bases(parts)) {
      if (seen.length >= tries || (worth < 0.05 && best)) {
        break;
      }
      if (seen.some((s) => twins(s, this.shapes[i]!))) {
        continue;
      }
      seen.push(this.shapes[i]!);
      // Where parts only come off in groups, the smallest groups and the largest ones give different guides: two finished sides, or one part after the other.
      for (const large of [false, true]) {
        this.grouped = false;
        const plan = this.from(i, parts, Math.min(3, tries), large);
        const value = this.trouble(plan) - 6 * worth;
        if (!best || value < best.value - 1e-6) {
          best = { plan, value };
        }
        if (!this.grouped) {
          break;
        }
      }
    }
    return best!.plan;
  }
  private grouped = false;
  private trouble(plan: Plan): number {
    let sum = plan.batches.length;
    for (const u of plan.batches.flat()) {
      sum +=
        (u.way === "stuck" ? 30 : u.way === "tight" ? 5 : 0) +
        (1.5 * u.far) / this.size +
        (u.out[2] < -0.5 && this.shapes[u.parts[0]!]!.kind === "part" ? 0.5 : 0) +
        (u.loose ? 3 : 0) +
        (u.inner ? this.trouble(u.inner) : 0);
    }
    return sum;
  }

  private from(base: number, parts: number[], tries: number, large: boolean): Plan {
    const there = new Set(parts);
    const away = this.distances(base, parts);
    const deepest = Math.max(1, ...away.values());
    const units: Taken[] = [];
    const first = Math.max(...parts.map((i) => this.shapes[i]!.volume));
    const take = (own: number[], w: Way, way: Unit["way"], against: number[]) => {
      for (const i of own) {
        there.delete(i);
      }
      // What is in its way goes in after it. Where nothing gave way, everything that is still there comes before it.
      const later = new Set(
        way === "stuck"
          ? []
          : own.flatMap((i) => this.blockers(i, w, new Set(parts), way === "tight").filter((j) => !own.includes(j))),
      );
      units.push({
        unit: {
          parts: own,
          inner: own.length > 1 ? this.order(own, tries) : null,
          out: this.dir(w),
          far: 0,
          way,
          against,
          loose: false,
        },
        w,
        before: later,
        after: new Set(),
      });
    };
    const single = (tight: boolean): boolean => {
      let best: { i: number; w: Way; value: number } | null = null;
      for (const i of there) {
        if (i === base) {
          continue;
        }
        const s = this.shapes[i]!;
        let own: { w: Way; value: number } | null = null;
        for (const w of this.ways(i)) {
          if (this.blockers(i, w, there, tight).length) {
            continue;
          }
          const value = this.suits([i], w, there);
          if (!own || value > own.value + 1e-6) {
            own = { w, value };
          }
        }
        if (!own) {
          continue;
        }
        const value =
          4 * RANK[s.kind] +
          (1.5 * (away.get(i) ?? deepest + 1)) / deepest +
          (s.centre[2] - this.low) / (this.high - this.low || 1) -
          (0.5 * s.volume) / first +
          2 * own.value;
        if (!best || value > best.value + 1e-6) {
          best = { i, w: own.w, value };
        }
      }
      if (!best) {
        return false;
      }
      take([best.i], best.w, tight ? "tight" : "free", []);
      // Its twins leave with it where they can, so that a product with two sides is taken apart evenly.
      const twin = this.shapes[best.i]!;
      const lead = this.dir(best.w);
      const like = (w: Way) => {
        const k = dot(this.dir(w), lead);
        return k > 0.99 ? 0.6 : k < -0.99 ? 0.4 : 0;
      };
      for (const i of [...there]) {
        if (i !== base && twins(twin, this.shapes[i]!)) {
          const own = this.ways(i)
            .filter((w) => !this.blockers(i, w, there, tight).length)
            .map((w) => ({ w, value: this.suits([i], w, there) + like(w) }));
          if (own.length) {
            take([i], own.reduce((a, b) => (b.value > a.value + 1e-6 ? b : a)).w, tight ? "tight" : "free", []);
          }
        }
      }
      return true;
    };
    const several = (tight: boolean): boolean => {
      let best: { own: number[]; w: Way; value: number } | null = null;
      const most = Math.max(2, there.size / 2);
      for (let line = 0; line < this.lines.length; line++) {
        if ([...there].every((i) => this.looks[line]![i])) {
          for (const sign of [1, -1] as const) {
            const w: Way = { line, sign };
            const block = new Map([...there].map((i) => [i, this.blockers(i, w, there, tight)]));
            for (const i of there) {
              const own = new Set([i]);
              for (const x of own) {
                for (const j of block.get(x)!) {
                  own.add(j);
                }
                if (own.has(base) || own.size > most) {
                  break;
                }
              }
              if (own.has(base) || own.size > most || own.size < 2 || !this.together([...own])) {
                continue;
              }
              const value =
                (large ? 1 : -1) * own.size + this.suits([...own], w, new Set([...there].filter((j) => !own.has(j))));
              if (!best || value > best.value + 1e-6) {
                best = { own: [...own], w, value };
              }
            }
          }
        }
      }
      if (!best) {
        return false;
      }
      this.grouped = true;
      take(best.own, best.w, tight ? "tight" : "free", []);
      this.grouped = true;
      return true;
    };
    while (there.size > 1) {
      if (single(false) || several(false) || single(true) || several(true)) {
        continue;
      }
      // Nothing gets out: the one with least in its way, said to be so.
      let best: { i: number; w: Way; against: number[]; value: number } | null = null;
      for (const i of there) {
        if (i !== base) {
          for (const w of this.ways(i)) {
            const against = this.blockers(i, w, there);
            const value =
              against.reduce((s, j) => s + 1 + this.pair(i, j, w)!.block / (this.shapes[i]!.size[1] || 1), 0) -
              0.3 * this.suits([i], w, there) +
              (this.shapes[i]!.kind === "part" ? 0 : 2);
            if (!best || value < best.value) {
              best = { i, w, against, value };
            }
          }
        }
      }
      take([best!.i], best!.w, "stuck", best!.against);
      units.at(-1)!.after = new Set(there);
    }
    return { base, batches: this.schedule(base, units, parts, away) };
  }
  /** Do they hang together, each lying against another? */
  private together(own: number[]): boolean {
    return this.distances(own[0]!, own).size === own.length;
  }

  /** Forward again: the parts near the first one first, screws as soon as what they hold is there, twins at once. */
  private schedule(base: number, units: Taken[], parts: number[], away: Map<number, number>): Unit[][] {
    const unitOf = new Map(units.flatMap((u) => u.unit.parts.map((i) => [i, u] as const)));
    const first = new Map(units.map((u) => [u, new Set<Taken>()]));
    for (const u of units) {
      for (const j of u.before) {
        const v = unitOf.get(j);
        if (v && v !== u) {
          first.get(v)!.add(u);
        }
      }
      for (const j of u.after) {
        const v = unitOf.get(j);
        if (v) {
          first.get(u)!.add(v);
        }
      }
    }
    const later = new Map<object, Set<object>>();
    const follow = (u: Taken): Set<object> => {
      let s = later.get(u);
      if (s) {
        return s;
      }
      later.set(u, (s = new Set()));
      for (const v of units) {
        if (first.get(v)!.has(u)) {
          s.add(v);
          for (const x of follow(v)) {
            s.add(x);
          }
        }
      }
      return s;
    };
    for (const u of units) {
      follow(u);
    }
    const rank = (u: Taken) => (u.unit.parts.length > 1 ? 0 : RANK[this.shapes[u.unit.parts[0]!]!.kind]);
    const placed = new Set([base]);
    const done = new Set<object>();
    const left = new Set(units);
    const out: Unit[][] = [];
    const meets = (u: Taken) =>
      [...new Set(u.unit.parts.flatMap((i) => [...this.near[i]!.keys()]))].filter(
        (j) => !u.unit.parts.includes(j) && parts.includes(j),
      );
    while (left.size) {
      const ready = [...left].filter((u) => [...first.get(u)!].every((v) => done.has(v)));
      const pool = ready.length ? ready : [...left];
      const value = (u: Taken) => {
        const r = rank(u);
        const next = meets(u);
        const holds = next.some((j) => placed.has(j));
        const s = this.shapes[u.unit.parts[0]!]!;
        // Ready means the way is open; a screw also wants everything it goes through to be there, unless that comes later anyway.
        if (r) {
          const waiting = next.some((j) => {
            const v = unitOf.get(j);
            return v && !done.has(v) && rank(v) < r && !later.get(u)!.has(v);
          });
          return !holds || waiting ? -10 : 20 - r;
        }
        return (
          (holds ? 10 : 0) -
          Math.min(...u.unit.parts.map((i) => away.get(i) ?? 99)) -
          (1.5 * (s.centre[2] - this.low)) / (this.high - this.low || 1) +
          0.5 * Math.min(1, s.volume / (this.shapes[base]!.volume || 1)) -
          (u.unit.way === "stuck" ? 5 : 0)
        );
      };
      const rated = pool.map((u) => ({ u, value: value(u) }));
      const best = rated.reduce((a, b) => (b.value > a.value + 1e-6 ? b : a));
      const lead = best.u;
      const s = this.shapes[lead.unit.parts[0]!]!;
      const span = (u: Taken) => this.far(u.unit.parts, u.w, placed);
      const way = span(lead);
      const near = (u: Taken) => Math.abs(span(u) - way) < 0.15 * this.size;
      const batch = [
        lead,
        ...rated
          .filter(
            ({ u, value }) =>
              u !== lead &&
              u.unit.parts.length === 1 &&
              lead.unit.parts.length === 1 &&
              lead.unit.way === u.unit.way &&
              value > best.value - 4 &&
              twins(s, this.shapes[u.unit.parts[0]!]!) &&
              near(u),
          )
          .map(({ u }) => u),
      ].slice(0, RANK[s.kind] ? 40 : 14);
      const own = batch.flatMap((u) => u.unit.parts);
      // They come from equally far, so that they keep apart on their way.
      const far = Math.max(...batch.map((u) => this.far(u.unit.parts, u.w, placed)));
      for (const u of batch) {
        u.unit.far = far;
        u.unit.loose = !meets(u).some((j) => placed.has(j));
        done.add(u);
        left.delete(u);
      }
      for (const i of own) {
        placed.add(i);
      }
      out.push(batch.map((u) => u.unit));
    }
    return out;
  }
  /** How long a unit is along a direction. */
  long(parts: number[], d: V): number {
    let a = Infinity;
    let b = -Infinity;
    for (const i of parts) {
      const s = this.shapes[i]!;
      const c = dot(s.low.map((l, k) => (l + s.high[k]!) / 2) as V, d);
      const r = minus(s.high, s.low).reduce((x, h, k) => x + Math.abs(h * d[k]!) / 2, 0);
      a = Math.min(a, c - r);
      b = Math.max(b, c + r);
    }
    return b - a;
  }
}
