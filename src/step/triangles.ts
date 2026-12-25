/**
 * Triangles for a face. Its border is a polygon in the plane of the parameters. The first triangles use the border's points alone and each of
 * its edges exactly once, whatever the polygon looks like: so neighbouring faces always fit together. Then edges inside are turned and cut
 * until the triangles are close to the surface. The border is never touched.
 */

/** Corners in the plane, and which point in space each is. The same point may be several corners, as along a seam. */
export interface Polygon {
  x: number[];
  y: number[];
  id: number[];
}
const turn = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
  (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);

/** Cuts ears off a polygon that runs against the clock, until nothing is left: always corners - 2 triangles. */
export function ears({ x, y }: Polygon): number[] {
  const n = x.length;
  const out: number[] = [];
  if (n < 3) {
    return out;
  }
  const next = new Int32Array(n);
  const prev = new Int32Array(n);
  const gone = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    next[i] = (i + 1) % n;
    prev[i] = (i + n - 1) % n;
  }
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    x0 = Math.min(x0, x[i]!);
    x1 = Math.max(x1, x[i]!);
    y0 = Math.min(y0, y[i]!);
    y1 = Math.max(y1, y[i]!);
  }
  const w = x1 - x0 || 1;
  const h = y1 - y0 || 1;
  const tiny = w * h * 1e-13;
  const side = Math.max(1, Math.min(200, Math.round(Math.sqrt(n / 3))));
  const cells: number[][] = Array.from({ length: side * side }, () => []);
  const col = (v: number) => Math.min(side - 1, Math.max(0, Math.floor(((v - x0) / w) * side)));
  const row = (v: number) => Math.min(side - 1, Math.max(0, Math.floor(((v - y0) / h) * side)));
  for (let i = 0; i < n; i++) {
    cells[row(y[i]!) * side + col(x[i]!)]!.push(i);
  }
  const area = (i: number) => {
    const a = prev[i]!;
    const c = next[i]!;
    return turn(x[a]!, y[a]!, x[i]!, y[i]!, x[c]!, y[c]!);
  };
  const free = (i: number): boolean => {
    const a = prev[i]!;
    const c = next[i]!;
    const ax = x[a]!;
    const ay = y[a]!;
    const bx = x[i]!;
    const by = y[i]!;
    const cx = x[c]!;
    const cy = y[c]!;
    for (let r = row(Math.min(ay, by, cy)), r1 = row(Math.max(ay, by, cy)); r <= r1; r++) {
      for (let k = col(Math.min(ax, bx, cx)), k1 = col(Math.max(ax, bx, cx)); k <= k1; k++) {
        for (const p of cells[r * side + k]!) {
          if (gone[p] || p === a || p === i || p === c) {
            continue;
          }
          const px = x[p]!;
          const py = y[p]!;
          if ((px === ax && py === ay) || (px === bx && py === by) || (px === cx && py === cy)) {
            continue;
          }
          if (
            turn(ax, ay, bx, by, px, py) >= 0 &&
            turn(bx, by, cx, cy, px, py) >= 0 &&
            turn(cx, cy, ax, ay, px, py) >= 0 &&
            area(p) <= tiny
          ) {
            return false;
          }
        }
      }
    }
    return true;
  };
  // First true ears; then what lies on a line; then, where a polygon crosses itself, anything.
  let left = n;
  let i = 0;
  let tried = 0;
  let mild = 0;
  while (left > 3) {
    const s = area(i);
    if (mild === 0 ? s > tiny && free(i) : mild === 1 ? Math.abs(s) <= tiny : mild === 2 ? s > tiny : true) {
      const a = prev[i]!;
      const c = next[i]!;
      out.push(a, i, c);
      gone[i] = 1;
      next[a] = c;
      prev[c] = a;
      left--;
      tried = 0;
      mild = 0;
      i = next[c]!;
    } else {
      i = next[i]!;
      if (++tried > left) {
        tried = 0;
        mild++;
      }
    }
  }
  out.push(prev[i]!, i, next[i]!);
  return out;
}

export interface Shape {
  /** makes the point at a place in the plane, and gives its number */ make(x: number, y: number): number;
  /** how far the surface is off an edge between two points, 0 where that is fine */ off(
    a: number,
    b: number,
    ax: number,
    ay: number,
    bx: number,
    by: number,
  ): number;
  /** the same for a whole triangle */ bulge(a: number, b: number, c: number, x: number, y: number): boolean;
}

export class Triangles {
  readonly v: number[];
  readonly x: number[];
  readonly y: number[];
  readonly n: number[];
  readonly #flat: number;
  constructor(polygon: Polygon, corners: number[]) {
    this.v = corners.map((c) => polygon.id[c]!);
    this.x = corners.map((c) => polygon.x[c]!);
    this.y = corners.map((c) => polygon.y[c]!);
    this.n = new Array<number>(corners.length).fill(-1);
    let size = 0;
    for (let i = 0; i < polygon.x.length; i++) {
      size = Math.max(size, Math.abs(polygon.x[i]! - polygon.x[0]!), Math.abs(polygon.y[i]! - polygon.y[0]!));
    }
    this.#flat = size * size * 1e-12;
    // Inside, two triangles meet between the same two corners; at a seam two edges of the border run between the same points, in opposite directions.
    const count = polygon.x.length;
    const inner = new Map<number, number>();
    const seams = new Map<number, number>();
    const most = polygon.id.reduce((a, b) => Math.max(a, b), 0) + 1;
    for (let e = 0; e < corners.length; e++) {
      const i = corners[e]!;
      const j = corners[next(e)]!;
      const border = j === (i + 1) % count;
      const a = border ? polygon.id[i]! : i;
      const b = border ? polygon.id[j]! : j;
      const open = border ? seams : inner;
      const size = border ? most : count;
      if (border && a === b) {
        continue;
      }
      const twin = open.get(b * size + a);
      if (twin !== undefined) {
        open.delete(b * size + a);
        this.#join(e, twin);
      } else if (!open.has(a * size + b)) {
        open.set(a * size + b, e);
      }
    }
  }
  #join(a: number, b: number): void {
    if (a >= 0) {
      this.n[a] = b;
    }
    if (b >= 0) {
      this.n[b] = a;
    }
  }

  /** The corner across an edge, seen from this side; null at the border and where the two sides do not match, as at a pole. */
  #across(e: number): [number, number, number, number] | null {
    const { x, y } = this;
    const o = this.n[e]!;
    if (o < 0) {
      return null;
    }
    const a = next(o);
    const dx = x[e]! - x[a]!;
    const dy = y[e]! - y[a]!;
    const b = next(e);
    const slack = 1e-7 * (1 + Math.abs(x[b]!) + Math.abs(y[b]!));
    if (Math.abs(x[o]! + dx - x[b]!) > slack || Math.abs(y[o]! + dy - y[b]!) > slack) {
      return null;
    }
    const d = next(a);
    return [x[d]! + dx, y[d]! + dy, dx, dy];
  }
  /** Turns the edges of a list, and those around them, where that makes better triangles. */
  settle(list: number[]): void {
    const { v, x, y, n } = this;
    let left = 40 * v.length + 1000;
    while (list.length && left-- > 0) {
      const h = list.pop()!;
      const far = this.#across(h);
      if (!far) {
        continue;
      }
      const h1 = next(h);
      const h2 = next(h1);
      const [dx, dy] = far;
      const ax = x[h]!;
      const ay = y[h]!;
      const bx = x[h1]!;
      const by = y[h1]!;
      const cx = x[h2]!;
      const cy = y[h2]!;
      const s1 = (ax - cx) * (by - cy) - (ay - cy) * (bx - cx);
      const c1 = (ax - cx) * (bx - cx) + (ay - cy) * (by - cy);
      const s2 = (bx - dx) * (ay - dy) - (by - dy) * (ax - dx);
      const c2 = (bx - dx) * (ax - dx) + (by - dy) * (ay - dy);
      if (s1 * c2 + c1 * s2 >= -1e-10 * (Math.abs(s1 * c2) + Math.abs(c1 * s2)) - 1e-300) {
        continue;
      }
      if (turn(ax, ay, dx, dy, cx, cy) <= this.#flat || turn(dx, dy, bx, by, cx, cy) <= this.#flat) {
        continue;
      }
      const o = n[h]!;
      const o1 = next(o);
      const o2 = next(o1);
      const ad = n[o1]!;
      const db = n[o2]!;
      const bc = n[h1]!;
      const b = v[h1]!;
      const c = v[h2]!;
      const d = v[o2]!;
      if (c === d) {
        continue;
      }
      v[h1] = d;
      x[h1] = dx;
      y[h1] = dy;
      v[o] = c;
      x[o] = cx;
      y[o] = cy;
      v[o1] = d;
      x[o1] = dx;
      y[o1] = dy;
      v[o2] = b;
      x[o2] = bx;
      y[o2] = by;
      n[h] = n[h1] = n[o] = n[o1] = n[o2] = -1;
      this.#join(h, ad);
      this.#join(h1, o);
      this.#join(o1, db);
      this.#join(o2, bc);
      list.push(h, h2, o1, o2);
    }
  }
  #put(e: number, v: number, x: number, y: number): void {
    this.v[e] = v;
    this.x[e] = x;
    this.y[e] = y;
    if (this.n[e] === undefined) {
      this.n[e] = -1;
    }
  }

  /** Cuts an edge inside in two, and with it the triangles on both sides. */
  #cut(h: number, m: number, mx: number, my: number, dx: number, dy: number): number[] {
    const { v, x, y, n } = this;
    const h1 = next(h);
    const h2 = next(h1);
    const o = n[h]!;
    const o1 = next(o);
    const o2 = next(o1);
    const bc = n[h1]!;
    const ad = n[o1]!;
    const s = v.length;
    const t = s + 3;
    this.#put(s, m, mx, my);
    this.#put(s + 1, v[h1]!, x[h1]!, y[h1]!);
    this.#put(s + 2, v[h2]!, x[h2]!, y[h2]!);
    this.#put(t, m, mx - dx, my - dy);
    this.#put(t + 1, v[o1]!, x[o1]!, y[o1]!);
    this.#put(t + 2, v[o2]!, x[o2]!, y[o2]!);
    this.#put(h1, m, mx, my);
    this.#put(o1, m, mx - dx, my - dy);
    n[h] = n[h1] = n[o] = n[o1] = -1;
    this.#join(h, t);
    this.#join(o, s);
    this.#join(s + 1, bc);
    this.#join(t + 1, ad);
    this.#join(h1, s + 2);
    this.#join(o1, t + 2);
    return [h, h1, h2, o, o1, o2, s, s + 1, t, t + 1];
  }
  /** Whether an edge is too far off the surface. */
  rough(shape: Shape): boolean {
    const { v, x, y, n } = this;
    for (let e = 0; e < v.length; e++) {
      const f = next(e);
      if (n[e]! > e && this.#across(e) && shape.off(v[e]!, v[f]!, x[e]!, y[e]!, x[f]!, y[f]!) > 0) {
        return true;
      }
    }
    return false;
  }
  /** Lays a net of points inside, `w` by `h`, so that a round surface shows even bands. Only before `settle`: every triangle has to be where the polygon has it. */
  net(shape: Shape, w: number, h: number): void {
    const { v, x, y, n } = this;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < x.length; i++) {
      x0 = Math.min(x0, x[i]!);
      x1 = Math.max(x1, x[i]!);
      y0 = Math.min(y0, y[i]!);
      y1 = Math.max(y1, y[i]!);
    }
    const cols = Math.ceil((x1 - x0) / w - 0.01);
    const rows = Math.ceil((y1 - y0) / h - 0.01);
    if (!(cols * rows * v.length < 6e6)) {
      return;
    }
    w = (x1 - x0) / cols;
    h = (y1 - y0) / rows;
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const px = x0 + c * w;
        const py = y0 + r * h;
        let t = 0;
        for (; t < v.length; t += 3) {
          if (
            turn(x[t]!, y[t]!, x[t + 1]!, y[t + 1]!, px, py) >= 0 &&
            turn(x[t + 1]!, y[t + 1]!, x[t + 2]!, y[t + 2]!, px, py) >= 0 &&
            turn(x[t + 2]!, y[t + 2]!, x[t]!, y[t]!, px, py) >= 0
          ) {
            break;
          }
        }
        if (t >= v.length) {
          continue;
        }
        // Not close to a corner or to the border.
        let close = false;
        for (let e = t; e < t + 3; e++) {
          const f = next(e);
          const dx = (x[f]! - x[e]!) / w;
          const dy = (y[f]! - y[e]!) / h;
          const qx = (px - x[e]!) / w;
          const qy = (py - y[e]!) / h;
          const l = dx * dx + dy * dy;
          const k = n[e]! < 0 && l > 0 ? Math.min(1, Math.max(0, (qx * dx + qy * dy) / l)) : 0;
          if (Math.hypot(qx, qy) < 0.5 || Math.hypot(qx - k * dx, qy - k * dy) < 0.4) {
            close = true;
          }
        }
        if (close) {
          continue;
        }
        let on = -1;
        for (let e = t; e < t + 3; e++) {
          const f = next(e);
          if (turn(x[e]!, y[e]!, x[f]!, y[f]!, px, py) < 1e-6 * w * h) {
            on = e;
          }
        }
        // A point on an edge cuts it; three triangles would leave one without any height.
        const over = on < 0 ? null : this.#across(on);
        if (over) {
          this.#cut(on, shape.make(px, py), px, py, over[2], over[3]);
        } else if (on < 0) {
          this.#add(t, shape.make(px, py), px, py);
        }
      }
    }
  }
  /** Puts a point into a triangle, which makes three of it. */
  #add(t: number, m: number, mx: number, my: number): number[] {
    const { v, x, y, n } = this;
    const s = v.length;
    const r = s + 3;
    const n1 = n[t + 1]!;
    const n2 = n[t + 2]!;
    this.#put(s, v[t + 1]!, x[t + 1]!, y[t + 1]!);
    this.#put(s + 1, v[t + 2]!, x[t + 2]!, y[t + 2]!);
    this.#put(s + 2, m, mx, my);
    this.#put(r, v[t + 2]!, x[t + 2]!, y[t + 2]!);
    this.#put(r + 1, v[t]!, x[t]!, y[t]!);
    this.#put(r + 2, m, mx, my);
    this.#put(t + 2, m, mx, my);
    n[t + 1] = n[t + 2] = -1;
    this.#join(s, n1);
    this.#join(r, n2);
    this.#join(t + 1, s + 2);
    this.#join(s + 1, r + 2);
    this.#join(r + 1, t + 2);
    return [t, t + 1, t + 2, s, s + 1, s + 2, r, r + 1, r + 2];
  }
  /** Adds points until the surface is met, `most` at the most. */
  refine(shape: Shape, most: number): void {
    const { v, x, y, n } = this;
    const fine = new Set<number>();
    let list = v.map((_, i) => i);
    for (let round = 0; round < 24 && list.length && most > 0; round++) {
      // The worst first, each edge once, and none again that was fine before.
      const bad: { e: number; a: number; b: number; off: number }[] = [];
      const again: number[] = [];
      for (const e of list) {
        const f = next(e);
        const a = v[e]!;
        const b = v[f]!;
        if (n[e]! <= e || fine.has(a * 2 ** 26 + b) || !this.#across(e)) {
          continue;
        }
        const off = shape.off(a, b, x[e]!, y[e]!, x[f]!, y[f]!);
        if (off > 0) {
          bad.push({ e, a, b, off });
        } else {
          fine.add(a * 2 ** 26 + b).add(b * 2 ** 26 + a);
        }
      }
      const worst = bad.sort((p, q) => q.off - p.off);
      for (const { e, a, b } of worst) {
        const f = next(e);
        if (v[e] !== a || v[f] !== b || most-- <= 0) {
          continue;
        }
        const far = this.#across(e);
        if (!far) {
          continue;
        }
        const mx = (x[e]! + x[f]!) / 2;
        const my = (y[e]! + y[f]!) / 2;
        const near = this.#cut(e, shape.make(mx, my), mx, my, far[2], far[3]);
        this.settle(near.slice());
        again.push(...near);
      }
      if (!worst.length) {
        for (let t = 0, end = v.length; t < end && most > 0; t += 3) {
          const mx = (x[t]! + x[t + 1]! + x[t + 2]!) / 3;
          const my = (y[t]! + y[t + 1]! + y[t + 2]!) / 3;
          if (
            v[t] === v[t + 1] ||
            v[t + 1] === v[t + 2] ||
            v[t + 2] === v[t] ||
            !shape.bulge(v[t]!, v[t + 1]!, v[t + 2]!, mx, my)
          ) {
            continue;
          }
          most--;
          const near = this.#add(t, shape.make(mx, my), mx, my);
          this.settle(near.slice());
          again.push(...near);
        }
      }
      // Turned edges are looked at again too: all of them, which is cheap beside the points.
      list = again.length ? v.map((_, i) => i) : [];
    }
  }
}
const next = (e: number) => (e % 3 === 2 ? e - 2 : e + 1);
