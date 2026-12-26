/**
 * Whether a part can leave the finished product along a straight line, and what is in its way. Seen along the line, the
 * part's outline is a grid of rays; on every ray stands how deep in it each part begins and ends. What lies ahead of the part
 * on a ray would be run through. No part is moved for this, so one look along a line answers for every order.
 */
import type { Shape, V } from "./shapes.js";
import { across, dot } from "./shapes.js";
import { bored, without } from "./spans.js";

/** Two parts, seen along a line. `ahead` and `behind` are how wide the strip is that is in the way towards the line's end and its beginning. */
export interface Pair {
  ahead: number;
  behind: number /** the area where the other one lies right against it, or in it */;
  above: number;
  below: number;
  within: number /** how far it has to go to be past the other one */;
  out: number;
  back: number;
}
export interface Look {
  /** the area of its outline */ outline: number /** the share of it with something ahead */;
  hidden: number /** how fine it was looked at */;
  cell: number;
  pairs: Map<number, Pair>;
}

const MOST = 400;
/** The parts as a line sees them, x and y across it and z along it. */
export class Along {
  private seen = new Map<number, Float32Array>();
  private boxes: Float64Array[];
  private u: V;
  private v: V;
  constructor(
    private shapes: Shape[],
    readonly line: V,
    private touch: number,
  ) {
    [this.u, this.v] = across(line);
    const axes = [this.u, this.v, line];
    this.boxes = shapes.map((s, i) => {
      if (line.some((x) => Math.abs(x) > 0.9999)) {
        return this.box(this.points(i));
      }
      const c = s.low.map((l, k) => (l + s.high[k]!) / 2) as V;
      const h = s.low.map((l, k) => (s.high[k]! - l) / 2) as V;
      return Float64Array.from(
        axes.flatMap((a) => {
          const m = dot(a, c);
          const r = Math.abs(a[0] * h[0]) + Math.abs(a[1] * h[1]) + Math.abs(a[2] * h[2]);
          return [m - r, m + r];
        }),
      );
    });
  }
  private box(p: Float32Array): Float64Array {
    const b = Float64Array.of(Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity);
    for (let i = 0; i < p.length; i++) {
      const k = 2 * (i % 3);
      const x = p[i]!;
      if (x < b[k]!) {
        b[k] = x;
      }
      if (x > b[k + 1]!) {
        b[k + 1] = x;
      }
    }
    return b;
  }
  private points(i: number): Float32Array {
    let out = this.seen.get(i);
    if (out) {
      return out;
    }
    out = this.project(this.shapes[i]!.body.points);
    this.seen.set(i, out);
    return out;
  }

  private project(p: Float32Array): Float32Array {
    const { u, v, line: d } = this;
    const out = new Float32Array(p.length);
    for (let k = 0; k < p.length; k += 3) {
      const x = p[k]!;
      const y = p[k + 1]!;
      const z = p[k + 2]!;
      out[k] = x * u[0] + y * u[1] + z * u[2];
      out[k + 1] = x * v[0] + y * v[1] + z * v[2];
      out[k + 2] = x * d[0] + y * d[1] + z * d[2];
    }
    return out;
  }
  extent(i: number): number {
    const b = this.box(this.points(i));
    return b[5]! - b[4]!;
  }

  /** Look from a part in the set or from a moving part outside it. Only the set's projections are cached.
   * `fine` is how many rays its outline gets across, `only` names whom to look at, `shift` puts the part elsewhere.
   * `round`: the line is its axis, and it sits in the others as in a drilled hole. */
  look(
    part: number | { points: Float32Array; touch?: number },
    only?: (j: number) => boolean,
    fine = MOST,
    shift?: V,
    round: { thread: number; barbed: boolean } | null = null,
  ): Look {
    let own = typeof part === "number" ? this.points(part) : this.project(part.points);
    if (shift) {
      const m = [dot(shift, this.u), dot(shift, this.v), dot(shift, this.line)];
      own = own.map((x, k) => x + m[k % 3]!);
    }
    const b = this.box(own);
    const w = b[1]! - b[0]!;
    const h = b[3]! - b[2]!;
    const narrow = Math.min(w, h);
    const cell = Math.max(Math.max(w, h) / fine, Math.min(narrow, Math.max(w, h)) / 60, 1e-4);
    const W = Math.max(1, Math.ceil(w / cell));
    const H = Math.max(1, Math.ceil(h / cell));
    // The rays stand a little beside the grid, so that they do not run along the edges of what is drawn on round numbers.
    const x0 = b[0]! + 0.437 * cell;
    const y0 = b[2]! + 0.419 * cell;
    const rays = grid(own, x0, y0, cell, W, H);
    const pairs = new Map<number, Pair>();
    const first = new Float32Array(W * H).fill(Infinity);
    const last = new Float32Array(W * H).fill(-Infinity);
    const covered = new Uint8Array(W * H);
    let outline = 0;
    for (let c = 0; c < W * H; c++) {
      for (let k = rays.start[c]!; k < rays.start[c + 1]!; k++) {
        if (k === rays.start[c]) {
          outline++;
          first[c] = rays.depth[k]!;
        }
        last[c] = rays.depth[k]!;
      }
    }
    const touch = typeof part === "number" ? this.touch : (part.touch ?? this.touch);
    const thin = 0.02 + touch * 0.5;
    const near = Math.max(touch, 0.12 * narrow);
    const sides = Float64Array.of(b[0]! - near, b[1]! + near, b[2]! - near, b[3]! + near);
    for (let j = 0; j < this.shapes.length; j++) {
      const o = this.boxes[j]!;
      if (
        j === part ||
        (only && !only(j)) ||
        o[0]! > sides[1]! ||
        o[1]! < sides[0]! ||
        o[2]! > sides[3]! ||
        o[3]! < sides[2]!
      ) {
        continue;
      }
      const p = this.points(j);
      const other = grid(p, x0, y0, cell, W, H);
      const hole = round ? bored(rays, other, W, H, round.thread / cell, 0, round.barbed) : null;
      const up = new Uint8Array(W * H);
      const down = new Uint8Array(W * H);
      const pair: Pair = { ahead: 0, behind: 0, above: 0, below: 0, within: 0, out: 0, back: 0 };
      let some = false;
      let ups = 0;
      let downs = 0;
      for (let c = 0; c < W * H; c++) {
        const s = other.start[c]!;
        const e = other.start[c + 1]!;
        const os = rays.start[c]!;
        const oe = rays.start[c + 1]!;
        if (s === e || os === oe) {
          continue;
        }
        some = true;
        const near = first[c]!;
        const far = last[c]!;
        let above = false;
        let below = false;
        let within = false;
        const single = (e - s) % 2 !== 0;
        const ownSingle = (oe - os) % 2 !== 0;
        for (let k = s; k < e; k += single ? e - s : 2) {
          const a = other.depth[k]!;
          const z = other.depth[single ? e - 1 : k + 1]!;
          if (z > near) {
            pair.out = Math.max(pair.out, z - near);
          }
          if (a < far) {
            pair.back = Math.max(pair.back, far - a);
          }
          // What is left of the other part where this one is not: it sits in it as if there were a hole.
          let at = a;
          const left = (from: number, to: number) => {
            if (hole) {
              without([from, to], hole(c)).forEach(([a, z]) => mark(a, z));
            } else {
              mark(from, to);
            }
          };
          const mark = (from: number, to: number) => {
            if (to - from <= thin) {
              return;
            }
            if (to > near + thin) {
              up[c] = 1;
            }
            if (from < far - thin) {
              down[c] = 1;
            }
          };
          for (let q = os; q < oe; q += ownSingle ? oe - os : 2) {
            const oa = rays.depth[q]!;
            const oz = rays.depth[ownSingle ? oe - 1 : q + 1]!;
            if (Math.abs(a - oz) <= touch) {
              above = true;
            }
            if (Math.abs(z - oa) <= touch) {
              below = true;
            }
            if (Math.min(z, oz) - Math.max(a, oa) > touch) {
              within = true;
            }
            if (oz <= at) {
              continue;
            }
            if (oa >= z) {
              break;
            }
            left(at, Math.min(z, oa));
            at = Math.max(at, oz);
          }
          left(at, z);
        }
        pair.above += +above;
        pair.below += +below;
        pair.within += +within;
        ups += up[c]!;
        downs += down[c]!;
        covered[c]! |= up[c]!;
      }
      if (ups) {
        pair.ahead = width(up, W, H) * cell;
      }
      if (downs) {
        pair.behind = width(down, W, H) * cell;
      }
      pair.above *= cell * cell;
      pair.below *= cell * cell;
      pair.within *= cell * cell;
      // Walls beside it: it is seen apart only when it is past them too.
      for (let k = 0; k < p.length; k += 9) {
        if (
          Math.min(p[k]!, p[k + 3]!, p[k + 6]!) > sides[1]! ||
          Math.max(p[k]!, p[k + 3]!, p[k + 6]!) < sides[0]! ||
          Math.min(p[k + 1]!, p[k + 4]!, p[k + 7]!) > sides[3]! ||
          Math.max(p[k + 1]!, p[k + 4]!, p[k + 7]!) < sides[2]!
        ) {
          continue;
        }
        const far = Math.max(p[k + 2]!, p[k + 5]!, p[k + 8]!);
        const low = Math.min(p[k + 2]!, p[k + 5]!, p[k + 8]!);
        if (far > b[4]! && low < b[5]!) {
          pair.out = Math.max(pair.out, far - b[4]!);
          pair.back = Math.max(pair.back, b[5]! - low);
          some = true;
        }
      }
      // Inside another one, as in a box, it is seen only above the rim, however far the walls are.
      if (o[0]! <= b[0]! && o[1]! >= b[1]! && o[2]! <= b[2]! && o[3]! >= b[3]!) {
        if (o[5]! > b[4]!) {
          pair.out = Math.max(pair.out, o[5]! - b[4]!);
        }
        if (o[4]! < b[5]!) {
          pair.back = Math.max(pair.back, b[5]! - o[4]!);
        }
      }
      if (some) {
        pairs.set(j, pair);
      }
    }
    return { outline: outline * cell * cell, hidden: covered.reduce((n, x) => n + x, 0) / (outline || 1), cell, pairs };
  }
}

/** Where every ray meets a part, the nearest first. */
export function grid(
  p: Float32Array,
  x0: number,
  y0: number,
  cell: number,
  W: number,
  H: number,
): { start: Int32Array; depth: Float32Array } {
  let cells = new Int32Array(1024);
  let depths = new Float32Array(1024);
  let n = 0;
  const start = new Int32Array(W * H + 1);
  for (let i = 0; i < p.length; i += 9) {
    const ax = (p[i]! - x0) / cell;
    const ay = (p[i + 1]! - y0) / cell;
    const bx = (p[i + 3]! - x0) / cell;
    const by = (p[i + 4]! - y0) / cell;
    const cx = (p[i + 6]! - x0) / cell;
    const cy = (p[i + 7]! - y0) / cell;
    if (
      (ax < 0 && bx < 0 && cx < 0) ||
      (ay < 0 && by < 0 && cy < 0) ||
      (ax > W && bx > W && cx > W) ||
      (ay > H && by > H && cy > H)
    ) {
      continue;
    }
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 1e-9) {
      continue;
    }
    const az = p[i + 2]!;
    const gx = ((p[i + 5]! - az) * (cy - ay) - (p[i + 8]! - az) * (by - ay)) / det;
    const gy = ((p[i + 8]! - az) * (bx - ax) - (p[i + 5]! - az) * (cx - ax)) / det;
    const low = Math.min(az, p[i + 5]!, p[i + 8]!);
    const high = Math.max(az, p[i + 5]!, p[i + 8]!);
    for (
      let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))), end = Math.min(H - 1, Math.max(ay, by, cy));
      y <= end;
      y++
    ) {
      // Each edge is cut from its lower end, whichever part of it asks: neighbours agree on whose ray it is.
      let l = Infinity;
      let r = -Infinity;
      for (let e = 0; e < 3; e++) {
        let px = e === 0 ? ax : e === 1 ? bx : cx;
        let py = e === 0 ? ay : e === 1 ? by : cy;
        let qx = e === 0 ? bx : e === 1 ? cx : ax;
        let qy = e === 0 ? by : e === 1 ? cy : ay;
        if (py > qy) {
          let t = px;
          px = qx;
          qx = t;
          t = py;
          py = qy;
          qy = t;
        }
        if (py <= y && y < qy) {
          const x = px + (qx - px) * ((y - py) / (qy - py));
          if (x < l) {
            l = x;
          }
          if (x > r) {
            r = x;
          }
        }
      }
      for (let x = Math.max(0, Math.ceil(l)); x < r && x < W; x++) {
        if (n === cells.length) {
          const a = new Int32Array(2 * n);
          const b = new Float32Array(2 * n);
          a.set(cells);
          b.set(depths);
          cells = a;
          depths = b;
        }
        const c = y * W + x;
        cells[n] = c;
        depths[n++] = Math.min(high, Math.max(low, az + gx * (x - ax) + gy * (y - ay)));
        start[c + 1]!++;
      }
    }
  }
  for (let c = 0; c < W * H; c++) {
    start[c + 1]! += start[c]!;
  }
  const next = start.slice(0, W * H);
  const depth = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const c = cells[k]!;
    const z = depths[k]!;
    let at = next[c]!++;
    while (at > start[c]! && depth[at - 1]! > z) {
      depth[at] = depth[at - 1]!;
      at--;
    }
    depth[at] = z;
  }
  return { start, depth };
}
/** How wide a patch of cells is at its widest place. */
export function width(on: Uint8Array, W: number, H: number): number {
  const d = new Uint16Array(W * H);
  let most = 0;
  for (let y = 0, c = 0; y < H; y++) {
    for (let x = 0; x < W; x++, c++) {
      if (on[c]) {
        d[c] = x && y ? 1 + Math.min(d[c - 1]!, d[c - W]!, d[c - W - 1]!) : 1;
        if (d[c]! > most) {
          most = d[c]!;
        }
      }
    }
  }
  return most;
}
