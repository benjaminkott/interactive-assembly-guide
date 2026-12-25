/** Curves in space: a point for a parameter, and the parameter for a point. */
import { add, dot, far, place, sub, unit, within, type Frame, type Vec } from "./vec.js";

export interface Curve {
  at(t: number): Vec;
  /** where it goes, not of length one */ d(t: number): Vec;
  /** the parameter of the nearest point; `hint` is one close by */ near(p: Vec, hint?: number): number;
  /** the parameters it has; a line has all */ from: number;
  to: number;
  /** after how much it begins again; 0 for an open one */ period: number;
  /** between these it is smooth */ breaks: number[];
  straight?: boolean /** all points of a circle turn alike */;
  radius?: number;
}
/** How finely round things are cut: the way off the true shape, in mm, and the turn from one piece to the next. */
export interface Fine {
  off: number;
  turn: number;
}

export function line(o: Vec, d: Vec): Curve {
  const u = unit(d);
  return {
    at: (t) => add(o, u, t),
    d: () => u,
    near: (p) => dot(sub(p, o), u),
    from: -Infinity,
    to: Infinity,
    period: 0,
    breaks: [],
    straight: true,
  };
}
const eighths = Array.from({ length: 9 }, (_, i) => (i * Math.PI) / 4);
export function ellipse(f: Frame, a: number, b: number): Curve {
  return {
    at: (t) => place(f, a * Math.cos(t), b * Math.sin(t), 0),
    d: (t) => sub(place(f, -a * Math.sin(t), b * Math.cos(t), 0), f.o),
    near: (p) => {
      const [x, y] = within(f, p);
      return Math.atan2(y / b, x / a);
    },
    from: 0,
    to: 2 * Math.PI,
    period: 2 * Math.PI,
    breaks: eighths,
    ...(a === b && { radius: a }),
  };
}
export function hyperbola(f: Frame, a: number, b: number): Curve {
  return {
    at: (t) => place(f, a * Math.cosh(t), b * Math.sinh(t), 0),
    d: (t) => sub(place(f, a * Math.sinh(t), b * Math.cosh(t), 0), f.o),
    near: (p) => Math.asinh(within(f, p)[1] / b),
    from: -20,
    to: 20,
    period: 0,
    breaks: [0],
  };
}
export function parabola(f: Frame, a: number): Curve {
  return {
    at: (t) => place(f, a * t * t, 2 * a * t, 0),
    d: (t) => sub(place(f, 2 * a * t, 2 * a, 0), f.o),
    near: (p) => within(f, p)[1] / (2 * a),
    from: -Infinity,
    to: Infinity,
    period: 0,
    breaks: [0],
  };
}

/** Points joined by straight lines; the parameter counts them. */
export function polyline(points: Vec[]): Curve {
  const last = points.length - 1;
  const part = (t: number) => Math.min(last - 1, Math.max(0, Math.floor(t)));
  const closed = far(points[0]!, points[last]!) < 1e-6;
  return {
    at: (t) => {
      const i = part(t);
      const a = points[i]!;
      return add(a, sub(points[i + 1]!, a), t - i);
    },
    d: (t) => {
      const i = part(t);
      return sub(points[i + 1]!, points[i]!);
    },
    near: (p) => {
      let best = Infinity;
      let at = 0;
      for (let i = 0; i < last; i++) {
        const a = points[i]!;
        const d = sub(points[i + 1]!, a);
        const k = Math.min(1, Math.max(0, dot(sub(p, a), d) / (dot(d, d) || 1)));
        const off = far(add(a, d, k), p);
        if (off < best) {
          best = off;
          at = i + k;
        }
      }
      return at;
    },
    from: 0,
    to: last,
    period: closed ? last : 0,
    breaks: points.map((_, i) => i),
  };
}

/** Which stretch of the knots holds t, for `count` control points. */
export function stretch(knots: Float64Array, degree: number, count: number, t: number): number {
  let low = degree;
  let high = count;
  if (t >= knots[count]!) {
    let i = count - 1;
    while (i > degree && knots[i]! >= knots[count]!) {
      i--;
    }
    return i;
  }
  if (t <= knots[degree]!) {
    let i = degree;
    while (i < count - 1 && knots[i + 1]! <= knots[degree]!) {
      i++;
    }
    return i;
  }
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (t < knots[mid]!) {
      high = mid;
    } else {
      low = mid;
    }
  }
  return low;
}
/** The weights of the degree + 1 control points that count at t, and how they change. */
export function basis(
  knots: Float64Array,
  degree: number,
  at: number,
  t: number,
  value: Float64Array,
  change: Float64Array,
): void {
  value[0] = 1;
  change[0] = 0;
  for (let p = 1; p <= degree; p++) {
    if (p === degree) {
      for (let j = 0; j <= p; j++) {
        const i = at - p + j;
        const left = j > 0 ? value[j - 1]! / (knots[i + p]! - knots[i]! || 1) : 0;
        const right = j < p ? value[j]! / (knots[i + p + 1]! - knots[i + 1]! || 1) : 0;
        change[j] = p * (left - right);
      }
    }
    let saved = 0;
    for (let j = 0; j < p; j++) {
      const right = knots[at + j + 1]!;
      const left = knots[at + 1 - p + j]!;
      const part = value[j]! / (right - left || 1);
      value[j] = saved + (right - t) * part;
      saved = (t - left) * part;
    }
    value[p] = saved;
  }
}

/** `poles`: x, y, z, weight of every control point, the first three multiplied by the weight. */
export function spline(degree: number, knots: Float64Array, poles: Float64Array): Curve {
  const count = poles.length / 4;
  const from = knots[degree]!;
  const to = knots[count]!;
  const N = new Float64Array(degree + 1);
  const D = new Float64Array(degree + 1);
  const breaks = [...new Set(knots.slice(degree, count + 1))];
  const both = (t: number): [Vec, Vec] => {
    const i = stretch(knots, degree, count, t);
    basis(knots, degree, i, t, N, D);
    let x = 0;
    let y = 0;
    let z = 0;
    let w = 0;
    let a = 0;
    let b = 0;
    let c = 0;
    let e = 0;
    for (let j = 0; j <= degree; j++) {
      const k = 4 * (i - degree + j);
      const n = N[j]!;
      const d = D[j]!;
      const X = poles[k]!;
      const Y = poles[k + 1]!;
      const Z = poles[k + 2]!;
      const W = poles[k + 3]!;
      x += n * X;
      y += n * Y;
      z += n * Z;
      w += n * W;
      a += d * X;
      b += d * Y;
      c += d * Z;
      e += d * W;
    }
    x /= w;
    y /= w;
    z /= w;
    return [
      [x, y, z],
      [(a - e * x) / w, (b - e * y) / w, (c - e * z) / w],
    ];
  };
  const at = (t: number) => both(t)[0];
  const closed = far(at(from), at(to)) < 1e-5;
  return searched({ at, d: (t) => both(t)[1], from, to, period: closed ? to - from : 0, breaks }, degree, both);
}

/** Gives a curve the search for the nearest point: from samples, then closer step by step. */
export function searched(
  c: Omit<Curve, "near">,
  degree = 3,
  both = (t: number): [Vec, Vec] => [c.at(t), c.d(t)],
): Curve {
  let grid: { t: number; p: Vec }[] | null = null;
  const closer = (p: Vec, start: number): [number, number] => {
    let t = start;
    for (let k = 0; k < 20; k++) {
      const [q, d] = both(t);
      const r = sub(p, q);
      const l = dot(d, d);
      if (!(l > 0)) {
        break;
      }
      let next = t + dot(r, d) / l;
      if (c.period) {
        next = next < c.from ? next + c.period : next > c.to ? next - c.period : next;
      }
      next = Math.min(c.to, Math.max(c.from, next));
      const step = Math.abs(next - t);
      t = next;
      if (step <= 1e-10 * (c.to - c.from)) {
        break;
      }
    }
    return [t, far(c.at(t), p)];
  };
  return {
    ...c,
    near(p, hint) {
      if (hint !== undefined) {
        const [t, off] = closer(p, Math.min(c.to, Math.max(c.from, hint)));
        if (off < 1e-4) {
          return t;
        }
      }
      if (!grid) {
        grid = [];
        const parts = Math.min(400, Math.max(2, c.breaks.length - 1));
        const each = Math.max(2, Math.ceil(Math.max(12, parts * (degree + 1)) / parts));
        for (let i = 0; i < c.breaks.length - 1; i++) {
          for (let k = 0; k < each; k++) {
            const t = c.breaks[i]! + ((c.breaks[i + 1]! - c.breaks[i]!) * k) / each;
            grid.push({ t, p: c.at(t) });
          }
        }
        grid.push({ t: c.to, p: c.at(c.to) });
      }
      const offs = grid.map((g) => far(g.p, p));
      const low = offs
        .map((_, i) => i)
        .filter((i) => offs[i]! <= (offs[i - 1] ?? Infinity) && offs[i]! <= (offs[i + 1] ?? Infinity))
        .sort((a, b) => offs[a]! - offs[b]!)
        .slice(0, 4);
      let best = c.from;
      let least = Infinity;
      for (const i of low) {
        const [t, off] = closer(p, grid[i]!.t);
        if (off < least - 1e-9) {
          least = off;
          best = t;
        }
        if (least < 1e-6) {
          break;
        }
      }
      return best;
    },
  };
}

const MOST = 4000;
/** The parameters of a chain of points between two, both included, that stays close to the curve. */
export function steps(c: Curve, a: number, b: number, fine: Fine): number[] {
  if (c.straight || a === b) {
    return [a, b];
  }
  const span = b - a;
  if (c.radius) {
    const n = Math.max(1, Math.min(MOST, Math.ceil(Math.abs(span) / arc(c.radius, fine) - 1e-6)));
    return Array.from({ length: n + 1 }, (_, i) => (i === n ? b : a + (span * i) / n));
  }
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  const stops = [low];
  for (const turn of c.period ? [-1, 0, 1] : [0]) {
    for (const k of c.breaks) {
      const t = k + turn * c.period;
      if (t > low + 1e-9 * (high - low) && t < high - 1e-9 * (high - low)) {
        stops.push(t);
      }
    }
  }
  stops.push(high);
  stops.sort((x, y) => x - y);
  const wrap = (t: number) => (c.period && t > c.to ? t - c.period : c.period && t < c.from ? t + c.period : t);
  const sample = (t: number) => ({ t, p: c.at(wrap(t)), d: unit(c.d(wrap(t))) });
  type Sample = ReturnType<typeof sample>;
  const all: Sample[] = [sample(low)];
  const cut = Math.cos(fine.turn * 0.55);
  const between = (x: Sample, y: Sample, depth: number) => {
    const m = sample((x.t + y.t) / 2);
    if (
      depth < 9 &&
      all.length < MOST &&
      (depth < 1 || (far(x.p, y.p) > fine.off * 0.1 && (dot(x.d, y.d) < cut || away(m.p, x.p, y.p) > fine.off * 0.4)))
    ) {
      between(x, m, depth + 1);
      all.push(m);
      between(m, y, depth + 1);
    }
  };
  for (let i = 1; i < stops.length; i++) {
    const next = sample(stops[i]!);
    between(all.at(-1)!, next, 0);
    all.push(next);
  }
  // Leave out what the line through the others shows as well.
  const kept = [low];
  const limit = Math.cos(fine.turn);
  const n = all.length;
  let i = 0;
  while (i < n - 1) {
    let j = i + 1;
    while (j < n - 1 && j - i < 200) {
      const next = all[j + 1]!;
      const tiny = far(all[i]!.p, next.p) < fine.off * 0.5;
      let fits = tiny || dot(all[i]!.d, next.d) >= limit;
      for (let k = i + 1; fits && k <= j; k++) {
        if (away(all[k]!.p, all[i]!.p, next.p) > fine.off || (!tiny && dot(all[i]!.d, all[k]!.d) < limit)) {
          fits = false;
        }
      }
      if (!fits) {
        break;
      }
      j++;
    }
    kept.push(all[j]!.t);
    i = j;
  }
  // A ring needs three corners at least.
  if (kept.length < 4 && c.period && high - low > 0.9 * c.period) {
    return [0, 1, 2, 3, 4].map((k) => a + (span * k) / 4);
  }
  return a < b ? kept : kept.reverse();
}
/** The turn that cuts a circle of this radius finely enough. */
export const arc = (radius: number, fine: Fine): number =>
  Math.min(fine.turn, 2 * Math.acos(Math.max(0, 1 - fine.off / Math.max(radius, 1e-9))) || fine.turn);
/** How far a point lies off the line between two others. */
export function away(p: Vec, a: Vec, b: Vec): number {
  const d = sub(b, a);
  const l = dot(d, d);
  const k = l > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), d) / l)) : 0;
  return far(p, add(a, d, k));
}
