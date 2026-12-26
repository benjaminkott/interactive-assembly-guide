/** Parts that bend on their way: a roller fed round a corner, a strip printed flat. Lengths along the line stay what they are. */
import { Box3, Vector3, type BufferAttribute } from "three";
import { GuideError, type Bend } from "./format.js";

/** A straight or turning piece of a line: its length, and its direction at both ends. */
interface Piece {
  length: number;
  from: number;
  to: number;
}
interface Flat {
  x: number;
  y: number;
  pieces: Piece[];
}
/** A line a part lies on for a moment: `slide` is how far along it, `move` how far off as a whole. */
export interface Shape {
  line: Flat;
  slide: number;
  move: Vector3;
}
/** A shape between two others. */
export interface Bent {
  bend: Bends;
  a: Shape;
  b: Shape;
  k: number;
}
/** A curve as short straight ones: node i at `s[i]`, and the direction from it to the next. */
interface Curve {
  s: number[];
  x: number[];
  y: number[];
  angle: number[];
}
/** Where a point is, seen from the line: how far along, and its offset there; `z` is across. */
export interface Coords {
  s: Float64Array;
  along: Float32Array;
  off: Float32Array;
  z: Float32Array;
  home: Float32Array;
}

const FINE = (2 * Math.PI) / 180;
const EPS = 1e-4;
/** mm between the ends of a line that count as a ring. */
const CLOSED = 0.5;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const near = (angle: number, to: number) => angle - 2 * Math.PI * Math.round((angle - to) / (2 * Math.PI));

function flat(points: { x: number; y: number }[], round: number): Flat {
  const own = points.filter((p, i) => !i || Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y) > EPS);
  const pieces: Piece[] = [];
  const parts = own.slice(1).map((p, i) => ({
    length: Math.hypot(p.x - own[i]!.x, p.y - own[i]!.y),
    angle: Math.atan2(p.y - own[i]!.y, p.x - own[i]!.x),
  }));
  for (let i = 1; i < parts.length; i++) {
    parts[i]!.angle = near(parts[i]!.angle, parts[i - 1]!.angle);
  }
  const cut = parts.slice(1).map((p, i) => {
    const t = Math.tan(Math.abs(p.angle - parts[i]!.angle) / 2);
    return Math.min(round * t, parts[i]!.length / 2, p.length / 2);
  });
  parts.forEach((p, i) => {
    pieces.push({ length: p.length - (cut[i - 1] ?? 0) - (cut[i] ?? 0), from: p.angle, to: p.angle });
    const next = parts[i + 1];
    if (next && cut[i]! > EPS) {
      const turn = Math.abs(next.angle - p.angle);
      pieces.push({ length: (cut[i]! / Math.tan(turn / 2)) * turn, from: p.angle, to: next.angle });
    }
  });
  return { x: own[0]!.x, y: own[0]!.y, pieces };
}
/** The lengths at which a line changes its direction. */
function nodes(line: Flat): number[] {
  const out = [0];
  let s = 0;
  for (const p of line.pieces) {
    const n = Math.max(1, Math.ceil(Math.abs(p.to - p.from) / FINE));
    for (let i = 1; i <= n; i++) {
      out.push(s + (p.length * i) / n);
    }
    s += p.length;
  }
  return out;
}
/** Beyond its ends a line goes on straight. */
function angleAt(line: Flat, s: number): number {
  if (s < 0) {
    return line.pieces[0]!.from;
  }
  for (const p of line.pieces) {
    if (s < p.length) {
      return mix(p.from, p.to, s / p.length);
    }
    s -= p.length;
  }
  return line.pieces.at(-1)!.to;
}
const FAR = 1e4;
function curve(
  line: Flat,
  extra: number[] = [],
  angle = (s: number) => angleAt(line, s),
  start = { x: line.x, y: line.y },
): Curve {
  const s = [...new Set([-FAR, ...nodes(line), ...extra, FAR])]
    .sort((a, b) => a - b)
    .filter((v, i, all) => !i || v - all[i - 1]! > EPS);
  const angles = s.map((v, i) => (i < s.length - 1 ? angle((v + s[i + 1]!) / 2) : 0));
  angles[s.length - 1] = angles[s.length - 2]!;
  const x = [0];
  const y = [0];
  for (let i = 1; i < s.length; i++) {
    const d = s[i]! - s[i - 1]!;
    x.push(x[i - 1]! + d * Math.cos(angles[i - 1]!));
    y.push(y[i - 1]! + d * Math.sin(angles[i - 1]!));
  }
  const at = point({ s, x, y, angle: angles }, 0);
  const dx = start.x - at.x;
  const dy = start.y - at.y;
  return { s, x: x.map((v) => v + dx), y: y.map((v) => v + dy), angle: angles };
}
/** The place at `s`; at a corner it looks half way between both sides. */
function point(c: Curve, s: number): { x: number; y: number; angle: number } {
  let low = 0;
  let high = c.s.length - 2;
  while (low < high) {
    const m = (low + high + 1) >> 1;
    if (c.s[m]! <= s + EPS / 2) {
      low = m;
    } else {
      high = m - 1;
    }
  }
  const d = s - c.s[low]!;
  const a = c.angle[low]!;
  const corner = Math.abs(d) <= EPS && low > 0;
  return {
    x: c.x[low]! + d * Math.cos(a),
    y: c.y[low]! + d * Math.sin(a),
    angle: corner ? (a + c.angle[low - 1]!) / 2 : a,
  };
}

export class Bends {
  /** From the flat part's first shape to the finished one. */
  readonly shapes: Shape[];
  private origin: Vector3;
  private u: Vector3;
  private v: Vector3;
  private n: Vector3;
  private home: Curve;
  /** The finished line ends where it began, as a band round a drum: neither end goes on. */
  private closed: boolean;

  constructor(bend: Bend, what: string) {
    const lines = [bend.line, ...bend.from.map((f) => f.line ?? bend.line)].map((l) => l.map((p) => new Vector3(...p)));
    const first = lines[0]!;
    const steps = lines.flatMap((l) => l.slice(1).map((p, i) => p.clone().sub(l[i]!))).filter((d) => d.length() > EPS);
    const u = steps[0]?.normalize();
    const n = steps
      .map((d) => d.clone().cross(u!).negate())
      .find((c) => c.length() > EPS)
      ?.normalize();
    if (!u || !n) {
      throw new GuideError([`"${what}": the lines of bend are all straight; use from, legs or path`]);
    }
    if (lines.some((l) => l.some((p) => Math.abs(p.clone().sub(first[0]!).dot(n)) > 0.01))) {
      throw new GuideError([`"${what}": the lines of bend do not lie in one plane`]);
    }
    this.origin = first[0]!;
    this.u = u;
    this.n = n;
    this.v = n.clone().cross(u);
    const flats = lines.map((l) =>
      flat(
        l.map((p) => this.into(p)),
        bend.round ?? 0,
      ),
    );
    for (const f of flats) {
      const turn = near(f.pieces[0]!.from, 0) - f.pieces[0]!.from;
      for (const p of f.pieces) {
        p.from += turn;
        p.to += turn;
      }
    }
    const keys = [bend.line, ...bend.from.map((f) => f.line ?? bend.line)].map((l) => JSON.stringify(l));
    this.home = curve(flats[0]!);
    this.closed = first.length > 3 && first[0]!.distanceTo(first.at(-1)!) < CLOSED;
    this.shapes = [
      ...bend.from.map((f, i) => ({
        line: flats[keys.indexOf(keys[i + 1]!)]!,
        slide: f.slide ?? 0,
        move: new Vector3(...(f.move ?? [0, 0, 0])),
      })),
      { line: flats[0]!, slide: 0, move: new Vector3() },
    ];
  }
  private into(p: Vector3): { x: number; y: number } {
    const d = p.clone().sub(this.origin);
    return { x: d.dot(this.u), y: d.dot(this.v) };
  }

  /** Every point of a finished part, seen from the finished line. */
  coords(points: BufferAttribute): Coords {
    const c = this.home;
    const count = points.count;
    const out: Coords = {
      s: new Float64Array(count),
      along: new Float32Array(count),
      off: new Float32Array(count),
      z: new Float32Array(count),
      home: new Float32Array(count),
    };
    const p = new Vector3();
    for (let i = 0; i < count; i++) {
      p.fromBufferAttribute(points, i);
      const { x, y } = this.into(p);
      let best = Infinity;
      let s = 0;
      // In a ring each end would run on across the other one and take its points.
      const beyond = this.closed ? 1 : 0;
      for (let k = beyond; k < c.s.length - 1 - beyond; k++) {
        const ca = Math.cos(c.angle[k]!);
        const sa = Math.sin(c.angle[k]!);
        const t = Math.min(Math.max((x - c.x[k]!) * ca + (y - c.y[k]!) * sa, 0), c.s[k + 1]! - c.s[k]!);
        const d = Math.hypot(x - c.x[k]! - t * ca, y - c.y[k]! - t * sa);
        if (d < best - 1e-6) {
          best = d;
          s = c.s[k]! + t;
        }
      }
      const at = point(c, s);
      const ca = Math.cos(at.angle);
      const sa = Math.sin(at.angle);
      out.s[i] = s;
      out.along[i] = (x - at.x) * ca + (y - at.y) * sa;
      out.off[i] = (y - at.y) * ca - (x - at.x) * sa;
      out.z[i] = p.clone().sub(this.origin).dot(this.n);
      out.home[i] = at.angle;
    }
    return out;
  }

  /** Between two lines the directions are mixed and the length kept. It is held where both lines are nearest to each other. */
  private between({ a, b, k }: Bent, low: number, high: number): { curve: Curve; slide: number } {
    const slide = mix(a.slide, b.slide, k);
    if (a.line === b.line) {
      return { curve: curve(a.line), slide };
    }
    const one = curve(a.line);
    const two = curve(b.line);
    const mixed = curve(a.line, nodes(b.line), (s) => mix(angleAt(a.line, s), angleAt(b.line, s), k));
    const n = 60;
    const apart = Array.from({ length: n + 1 }, (_, i) => {
      const s = slide + mix(low, high, i / n);
      const p = point(one, s);
      const q = point(two, s);
      return { s, d: Math.hypot(p.x - q.x, p.y - q.y), x: mix(p.x, q.x, k), y: mix(p.y, q.y, k) };
    });
    const least = Math.min(...apart.map((p) => p.d));
    const close = apart.filter((p) => p.d < least + 0.05);
    const hold = close[close.length >> 1]!;
    const now = point(mixed, hold.s);
    return {
      curve: { ...mixed, x: mixed.x.map((v) => v + hold.x - now.x), y: mixed.y.map((v) => v + hold.y - now.y) },
      slide,
    };
  }

  /** Writes the points as they are now, and their normals. `range` is the part's room along the line. */
  apply(
    bent: Bent,
    c: Coords,
    range: readonly [number, number],
    points: Float32Array,
    normals?: { from: Float32Array; to: Float32Array },
  ): void {
    const { curve: line, slide } = this.between(bent, ...range);
    const { origin: o, u, v, n } = this;
    for (let i = 0; i < c.s.length; i++) {
      const at = point(line, c.s[i]! + slide);
      const ca = Math.cos(at.angle);
      const sa = Math.sin(at.angle);
      const x = at.x + c.along[i]! * ca - c.off[i]! * sa;
      const y = at.y + c.along[i]! * sa + c.off[i]! * ca;
      const z = c.z[i]!;
      const j = 3 * i;
      points[j] = o.x + x * u.x + y * v.x + z * n.x;
      points[j + 1] = o.y + x * u.y + y * v.y + z * n.y;
      points[j + 2] = o.z + x * u.z + y * v.z + z * n.z;
      if (!normals) {
        continue;
      }
      const f = normals.from;
      const turn = at.angle - c.home[i]!;
      const ct = Math.cos(turn);
      const st = Math.sin(turn);
      const nx = f[j]! * u.x + f[j + 1]! * u.y + f[j + 2]! * u.z;
      const ny = f[j]! * v.x + f[j + 1]! * v.y + f[j + 2]! * v.z;
      const nz = f[j]! * n.x + f[j + 1]! * n.y + f[j + 2]! * n.z;
      const rx = nx * ct - ny * st;
      const ry = nx * st + ny * ct;
      normals.to[j] = rx * u.x + ry * v.x + nz * n.x;
      normals.to[j + 1] = rx * u.y + ry * v.y + nz * n.y;
      normals.to[j + 2] = rx * u.z + ry * v.z + nz * n.z;
    }
  }
}
export const range = (c: Coords): [number, number] => {
  let low = Infinity;
  let high = -Infinity;
  for (const s of c.s) {
    low = Math.min(low, s);
    high = Math.max(high, s);
  }
  return [low, high];
};
export const boxOf = (points: Float32Array): Box3 => new Box3().setFromArray(points);
