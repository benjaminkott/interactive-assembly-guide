/** What a part runs through while it goes along a line: only as far as it goes, and nothing beyond. */
import { Vector3, type Matrix4 } from "three";
import { across, type V } from "./shapes.js";
import { grid, width } from "./ways.js";

export interface Hit {
  /** How wide the strip is that is in the way, and how fine it was looked at. */
  wide: number;
  cell: number;
  /** The middle of what is in the way, as the part's own place has it. */
  at: V;
}

/** Points with a direction as their third axis. */
export function turned(points: Float32Array, out: V, m?: Matrix4): Float32Array {
  const [u, v] = across(out);
  const next = new Float32Array(points.length);
  const p = new Vector3();
  for (let i = 0; i < points.length; i += 3) {
    p.fromArray(points, i);
    if (m) {
      p.applyMatrix4(m);
    }
    next[i] = p.x * u[0] + p.y * u[1] + p.z * u[2];
    next[i + 1] = p.x * v[0] + p.y * v[1] + p.z * v[2];
    next[i + 2] = p.x * out[0] + p.y * out[1] + p.z * out[2];
  }
  return next;
}
/** A stretch of a ray, from where to where. */
export type Span = [number, number];
/** From where to where a ray is inside a part. A surface that is not closed is as deep as it reaches; with `sure` nothing is said about it. */
export function inside(rays: ReturnType<typeof grid>, c: number, sure = false): Span[] {
  const { start, depth } = rays;
  const [from, to] = [start[c]!, start[c + 1]!];
  if ((to - from) % 2) {
    return sure ? [] : [[depth[from]!, depth[to - 1]!]];
  }
  const out: Span[] = [];
  for (let k = from; k < to; k += 2) {
    out.push([depth[k]!, depth[k + 1]!]);
  }
  return out;
}
/** What is left of a stretch where none of the others is; those come the nearest first. */
export function without([a, z]: Span, others: readonly (readonly [number, number])[]): Span[] {
  const left: Span[] = [];
  let at = a;
  for (const [oa, oz] of others) {
    if (oa > at && at < z) {
      left.push([at, Math.min(z, oa)]);
    }
    at = Math.max(at, oz);
  }
  if (at < z) {
    left.push([at, z]);
  }
  return left;
}

/**
 * `own` and `other` as `turned` gives them for `out`, the direction the part would leave in. Its stretch ends at `end`, away
 * from its place, and is `far` long. Where both share a place at the end, one sits in the other as if there were a hole.
 */
export function sweep(
  own: Float32Array,
  other: Float32Array,
  out: V,
  end: V,
  far: number,
  fine: number,
  touch: number,
): Hit | null {
  const [u, v] = across(out);
  const [ex, ey, ez] = [u, v, out].map((a) => a[0] * end[0] + a[1] * end[1] + a[2] * end[2]) as V;
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < own.length; i += 3) {
    x0 = Math.min(x0, own[i]!);
    x1 = Math.max(x1, own[i]!);
    y0 = Math.min(y0, own[i + 1]!);
    y1 = Math.max(y1, own[i + 1]!);
  }
  const [w, h] = [x1 - x0, y1 - y0];
  const cell = Math.max(Math.max(w, h) / fine, Math.min(w, h) / 60, 1e-4);
  const [W, H] = [w, h].map((s) => Math.max(1, Math.ceil(s / cell))) as [number, number];
  // The rays stand a little beside the grid, so that they do not run along the edges of what is drawn on round numbers.
  x0 += 0.437 * cell;
  y0 += 0.419 * cell;
  const mine = grid(own, x0, y0, cell, W, H);
  const theirs = grid(other, x0 + ex, y0 + ey, cell, W, H);
  const thin = 0.02 + touch * 0.5;
  const on = new Uint8Array(W * H);
  const sum = [0, 0, 0];
  let count = 0;
  for (let c = 0; c < W * H; c++) {
    if (mine.start[c] === mine.start[c + 1] || theirs.start[c] === theirs.start[c + 1]) {
      continue;
    }
    const mineHere = inside(mine, c).map(([a, b]) => [a + ez, b + ez] as const);
    for (const span of inside(theirs, c)) {
      // What is left of the other part where this one is not.
      for (const [from, to] of without(span, mineHere)) {
        const run = mineHere.find(([oa, oz]) => Math.min(to, oz + far) - Math.max(from, oa) > thin);
        if (run) {
          on[c] = 1;
          count++;
          sum[0]! += x0 + ex + (c % W) * cell;
          sum[1]! += y0 + ey + Math.floor(c / W) * cell;
          sum[2]! += (Math.min(to, run[1] + far) + Math.max(from, run[0])) / 2;
        }
      }
    }
  }
  if (!count) {
    return null;
  }
  const [a, b, d] = sum.map((s) => s / count) as V;
  return {
    wide: width(on, W, H) * cell,
    cell,
    at: [0, 1, 2].map((k) => a * u[k]! + b * v[k]! + d * out[k]!) as V,
  };
}
