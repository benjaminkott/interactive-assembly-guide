/** Parts that go through another part on their way: hands cannot do that. */
import { Box3, Matrix4, Vector3 } from "three";
import { chosen, placesOf, someAnswers } from "./choices.js";
import type { Guide } from "./format.js";
import { Problem } from "./problem.js";
import { shapesOf, type Shape, type V } from "./shapes.js";
import { inside, without, type Span } from "./spans.js";
import { turned } from "./sweep.js";
import { moments, Timeline, type Run } from "./timeline.js";
import { placeOf } from "./variant.js";
import { grid, width } from "./ways.js";

/**
 * How wide what is in the way has to be, in mm: half as wide as the thinner of the two parts is thin, but not less than LEAST,
 * and MOST is enough for any part. This tells a fault from a lip, a thread or a tight fit. The limits come from 39 real guides:
 * hooks, cams, racks and press fits overlap by up to 2.5 mm there, less than a third of the thinner part. The narrowest
 * fault was a flat connector 2 mm thin that went through a wall with all of it.
 */
const LEAST = 1.5;
const MOST = 4;
const HALF = 0.5;
/** Of a large product this share of its size, as models of furniture are less exact. */
const SHARE = 0.003;
/** How thick the material has to be on both sides, in mm: a skin that is thinner is paint or a slip of the drawing. */
const THICK = 0.6;
/** How many rays look at one pair, how many look again where they met something too small to be sure of, and how many fit into the least width at most. */
const RAYS = 6000;
const AGAIN = 60000;
const FINE = 6;
/** How many parts a remark lists before it only counts them. */
const NAMED = 3;
/** What gives way is drawn stiff in its last shape, so nothing can be said about its way. */
const SOFT =
  /cable|cord\b|wire|lead\b|rope|string|strap|rubber|elastic|\bband|hose|ribbon|foam|felt|fabric|cloth|\btape|sticker|\btpu\b|kabel|litze|draht|schnur|seil|gummi|schlauch|schaum|filz|stoff|klebeband|c[âa]ble|cuerda|goma/i;

const AXES: V[] = [
  [0, 0, 1],
  [1, 0, 0],
  [0, 1, 0],
];
const HOME = new Matrix4();

/** A part as this file looks at it, with what was worked out about it already. */
class Solid {
  readonly box: Box3;
  readonly points: Float32Array;
  private seen = new Map<string, Float32Array>();
  constructor(points: ArrayLike<number>) {
    this.points = Float32Array.from(points);
    this.box = new Box3().setFromArray(this.points);
  }
  /** Its points where it belongs, with a direction as their third axis. */
  along(out: V): Float32Array {
    const key = out.map((x) => x.toFixed(4)).join();
    let own = this.seen.get(key);
    if (!own) {
      this.seen.set(key, (own = turned(this.points, out)));
    }
    return own;
  }
}

const turnsAlike = (a: Matrix4, b: Matrix4) =>
  a.elements.every((x, i) => i >= 12 || Math.abs(x - b.elements[i]!) < 1e-5);
const at = (m: Matrix4) => new Vector3().setFromMatrixPosition(m);
const alike = (a: Matrix4, b: Matrix4) => turnsAlike(a, b) && at(a).distanceTo(at(b)) < 1e-3;

/**
 * What a move takes through a part that stands there at that moment. What the two share in the finished product anyway does
 * not count, nor does a screw in what it holds, a part that bends, or one that is soft by its name.
 */
export function passing(guide: Guide, points: Map<string, ArrayLike<number>>, most: number): Problem[] {
  const solids = new Map([...points].map(([n, p]) => [n, new Solid(p)]));
  const whole = [...solids.values()].reduce((all, s) => all.union(s.box), new Box3());
  const size = whole.min.distanceTo(whole.max);
  const least = Math.max(LEAST, SHARE * size);
  let made: Map<string, Shape> | null = null;
  // Working this out takes a moment, so it waits until something is in the way.
  const shapeOf = (name: string) => {
    made ??= new Map(
      shapesOf([...solids].map(([id, s]) => ({ id, parts: [id], points: s.points }))).map((s) => [s.body.id, s]),
    );
    return made.get(name)!;
  };
  const soft = (n: string) => {
    const { name, object } = guide.parts?.[n] ?? {};
    const words = typeof name === "object" ? Object.values(name) : [name];
    return [n, object, ...words].some((x) => x !== undefined && SOFT.test(x));
  };
  const firm = new Set([...points.keys()].filter((n) => !soft(n)));
  const known = new Map<string, number>();
  const wideOf = (a: string, b: string, ways: Matrix4[]): number => {
    const key = [a, b, ...ways.flatMap((m) => m.elements.map((x) => x.toFixed(3)))].join();
    let wide = known.get(key);
    if (wide === undefined) {
      wide = crossed(solids.get(a)!, solids.get(b)!, ways, least);
      if (wide) {
        const [p, q] = [shapeOf(a), shapeOf(b)];
        const limit = Math.max(least, Math.min(MOST, HALF * Math.min(p.size[2], q.size[2])));
        wide = wide > limit ? wide : 0;
      }
      known.set(key, wide);
    }
    return wide;
  };
  const found = new Map<string, { problem: (others: string[]) => Problem; others: Map<string, number> }>();
  const places = placesOf(guide);
  for (const picks of someAnswers(guide, most)) {
    const { guide: own, gone } = chosen(guide, picks, places);
    const timeline = new Timeline(own, new Set([...points.keys()].filter((n) => !gone.has(n))), size / 2);
    // Between its corners a part goes straight; the player rounds them where the way is free.
    timeline.sharp = true;
    timeline.steps.forEach((plan, i) => {
      for (const run of plan.runs) {
        const stands = moments(run, size / 2).map((t) => timeline.matrices(i, t));
        const there = [...plan.visible].filter((n) => firm.has(n) && !stands.some((m) => m.get(n)!.bent));
        const moves = new Map(run.ways.flatMap((w) => timeline.members(w.what).map((n) => [n, w.what])));
        for (const [b, other] of there.entries()) {
          const back = stands.map((m) => m.get(other)!.clone().invert());
          for (const [a, part] of there.entries()) {
            // Of two that move, one look is enough.
            if (a === b || !moves.has(part) || (moves.has(other) && a < b)) {
              continue;
            }
            const ways = stands.map((m, k) => back[k]!.clone().multiply(m.get(part)!));
            const wide = held(run, part, other) ? 0 : wideOf(part, other, ways);
            if (wide) {
              const what = moves.get(part)!;
              const path = placeOf(own, ["steps", i, "moves", run.nth]);
              const key = `${path.join()} ${what}`;
              const one = found.get(key) ?? {
                problem: (others) => new Problem(path, says(what, others), "look"),
                others: new Map(),
              };
              one.others.set(other, Math.max(wide, one.others.get(other) ?? 0));
              found.set(key, one);
            }
          }
        }
      }
    });
  }
  /** A screw cuts its way into what it holds. */
  function held(run: Run, a: string, b: string): boolean {
    const near = solids.get(a)!.box.clone().expandByScalar(THICK).intersectsBox(solids.get(b)!.box);
    return near && (run.move.end === "screw" || [a, b].some((n) => ["screw", "nut"].includes(shapeOf(n).kind)));
  }
  return [...found.values()].map(({ problem, others }) =>
    problem([...others].sort((a, b) => b[1] - a[1]).map(([name]) => name)),
  );
}

function says(what: string, others: string[]): string {
  const listed = others.slice(0, NAMED).map((n) => `"${n}"`);
  if (others.length > NAMED) {
    listed.push(`${others.length - NAMED} more`);
  }
  const last = listed.pop()!;
  return `"${what}" goes through ${listed.length ? `${listed.join(", ")} and ${last}` : last} on its way; let it come from another side, or add a point to its path that leads round`;
}

/** How wide the widest thing is that a part goes through; `ways` is where it stands seen from the other one, moment by moment. */
function crossed(a: Solid, b: Solid, ways: Matrix4[], least: number): number {
  const stops = ways.filter((m, k) => !k || !alike(m, ways[k - 1]!));
  if (stops.length < 2) {
    return 0;
  }
  let most = 0;
  let home: number | null = null;
  const note = (wide: number) => {
    // Where the model has no hole for what sits in it, the way there cannot say anything either.
    if (wide > least && wide - (home ??= shared(a, b, HOME, least, false)) > least) {
      most = Math.max(most, wide);
    }
  };
  const boxes = stops.map((m) => a.box.clone().applyMatrix4(m));
  const meets = (box: Box3) => {
    const s = box
      .clone()
      .intersect(b.box)
      .getSize(new Vector3())
      .toArray()
      .sort((x, y) => x - y);
    return !box.clone().intersect(b.box).isEmpty() && s[0]! > THICK && s[1]! > least;
  };
  for (let k = 0; k < stops.length - 1; ) {
    let e = k + 1;
    if (!turnsAlike(stops[k]!, stops[e]!)) {
      if (meets(boxes[e]!)) {
        note(shared(a, b, stops[e]!, least, true));
      }
      k = e;
      continue;
    }
    const from = at(stops[k]!);
    const line = at(stops[e]!).sub(from).normalize();
    const far = (i: number) => at(stops[i]!).sub(from);
    while (
      e < stops.length - 1 &&
      turnsAlike(stops[k]!, stops[e + 1]!) &&
      far(e + 1)
        .cross(line)
        .length() < 1e-2 &&
      far(e + 1).dot(line) > far(e).dot(line)
    ) {
      e++;
    }
    if (meets(boxes[k]!.clone().union(boxes[e]!))) {
      note(swept(a, b, stops[e]!, line.negate().toArray() as V, far(e).length(), least));
    }
    k = e;
  }
  return most;
}

/** Rays through the part of a picture that both are in. */
function rays(p: Float32Array, q: Float32Array, least: number, more: Float32Array | null, count = RAYS) {
  const edges = [p, q].map((points) => {
    const e = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < points.length; i += 3) {
      e[0] = Math.min(e[0]!, points[i]!);
      e[1] = Math.min(e[1]!, points[i + 1]!);
      e[2] = Math.max(e[2]!, points[i]!);
      e[3] = Math.max(e[3]!, points[i + 1]!);
    }
    return e;
  });
  const [x, y] = [0, 1].map((k) => Math.max(edges[0]![k]!, edges[1]![k]!)) as [number, number];
  const [w, h] = [Math.min(edges[0]![2]!, edges[1]![2]!) - x, Math.min(edges[0]![3]!, edges[1]![3]!) - y];
  if (w < THICK || h < THICK) {
    return null;
  }
  const cell = Math.max(Math.sqrt((w * h) / count), least / FINE);
  const [W, H] = [Math.ceil(w / cell), Math.ceil(h / cell)];
  // They stand a little beside the grid, so that they do not run along the edges of what is drawn on round numbers.
  const seen = (own: Float32Array) => grid(own, x + 0.437 * cell, y + 0.419 * cell, cell, W, H);
  return { cell, W, H, mine: seen(p), theirs: seen(q), home: more && seen(more) };
}
/** The width that is there for certain: what a few rays meet may be one ray narrower than they stand apart. */
const sure = (on: Uint8Array, W: number, H: number, cell: number) => Math.max(0, width(on, W, H) - 1) * cell;
const thick = ([a, z]: Span) => z - a > THICK;

/** What a straight way that ends at `end` runs through, beside what the part is in there and in the finished product. */
function swept(a: Solid, b: Solid, end: Matrix4, out: V, far: number, least: number, count = RAYS): number {
  const seen = rays(turned(a.points, out, end), b.along(out), least, a.along(out), count);
  if (!seen) {
    return 0;
  }
  const { cell, W, H, mine, theirs, home } = seen;
  const on = new Uint8Array(W * H);
  for (let c = 0; c < W * H; c++) {
    if (mine.start[c] === mine.start[c + 1] || theirs.start[c] === theirs.start[c + 1]) {
      continue;
    }
    const own = inside(mine, c, true);
    const moves = own.filter(thick);
    const other = inside(theirs, c, true);
    if (!moves.some(([p, q]) => other.some(([x, z]) => Math.min(z, q + far) - Math.max(x, p) > THICK))) {
      continue;
    }
    const left = other.flatMap((span) => without(span, own)).flatMap((span) => without(span, inside(home!, c, true)));
    on[c] = +left.some(([x, z]) => moves.some(([p, q]) => Math.min(z, q + far) - Math.max(x, p) > THICK));
  }
  const wide = sure(on, W, H, cell);
  const again = wide <= MOST && count < AGAIN && cell > least / FINE && on.includes(1);
  return again ? swept(a, b, end, out, far, least, AGAIN) : wide;
}

/**
 * How wide what two parts share is where one stands at `m`: the cube that fits into it, or a wall that is all inside the
 * other part. With `late`, without what they share in the finished product.
 */
function shared(a: Solid, b: Solid, m: Matrix4, least: number, late: boolean): number {
  let cube = Infinity;
  let wall = 0;
  for (const out of AXES) {
    const seen = rays(turned(a.points, out, m), b.along(out), least, late ? a.along(out) : null);
    if (!seen) {
      return 0;
    }
    const { cell, W, H, mine, theirs, home } = seen;
    const deep = new Float32Array(W * H);
    const all = new Uint8Array(W * H);
    for (let c = 0; c < W * H; c++) {
      if (mine.start[c] === mine.start[c + 1] || theirs.start[c] === theirs.start[c + 1]) {
        continue;
      }
      const [own, other] = [inside(mine, c, true), inside(theirs, c, true)];
      if (!own.some(([p, q]) => other.some(([x, z]) => Math.min(z, q) - Math.max(x, p) > THICK))) {
        continue;
      }
      const past = home ? inside(home, c, true) : [];
      for (const span of other) {
        for (const [x, z] of without(span, past)) {
          for (const [p, q] of own) {
            const d = Math.min(z, q) - Math.max(x, p);
            deep[c] = Math.max(deep[c]!, d);
            const whole = (p < x && q > z && x === span[0] && z === span[1]) || (x < p && z > q);
            all[c] ||= +(whole && d > THICK);
          }
        }
      }
    }
    wall = Math.max(wall, sure(all, W, H, cell));
    let [lo, hi] = [
      0,
      Math.min(
        cube,
        deep.reduce((x, y) => Math.max(x, y), 0),
      ),
    ];
    for (let r = 0; r < 6 && hi > least; r++) {
      const t = (lo + hi) / 2;
      const fits =
        sure(
          Uint8Array.from(deep, (d) => +(d >= t)),
          W,
          H,
          cell,
        ) >= t;
      [lo, hi] = fits ? [t, hi] : [lo, t];
    }
    cube = Math.min(cube, lo);
  }
  return Math.max(cube, wall);
}
