/**
 * Where glue goes. A guide may name places for drops or a line; else it is an area: when the glued part is in its place,
 * some of its faces lie on faces of others, and what touches is glued, in its true outline. All of it is worked out when a
 * step is first shown, and for glued moves alone.
 */
import { Box3, BufferAttribute, Matrix3, Matrix4, Vector3 } from "three";
import { range } from "./bend.js";
import type { Guide } from "./format.js";
import { equals, type Run, type Stand, type Timeline } from "./timeline.js";

/** A place on a part, told as in its file. */
export interface Anchor {
  part: string;
  at: Vector3;
  normal: Vector3;
}
/** One drop, a corner of a line, or a place on a film the reader should see. */
export interface Spot extends Anchor {
  /** Its radius as it would be in the hand, and the largest it may be drawn: nothing hangs over an edge. */ r: number;
  most: number;
  /** The place that comes to lie on it. */ meets: Anchor | null /** The film it is on. */;
  film: number;
}
/**
 * A face that is glued all over, told as in its part's file. `points` are its triangles and `rim` its outline, two triangles
 * for each edge with the way `inward` at every corner; `way` tells for each corner how far along the face it is, from 0 to 1,
 * and how far to its side, from -1 to 1. `path` runs along its middle, with half its width there.
 */
export interface Film {
  part: string;
  normal: Vector3;
  area: number;
  points: Float32Array;
  way: Float32Array;
  rim: Float32Array;
  inward: Float32Array;
  rimWay: Float32Array;
  path: { at: Vector3; side: Vector3 }[];
  long: number;
  wide: number;
}
/** What the reader does: glue a whole face, put drops on, or draw a line. */
export interface Glue {
  kind: "area" | "drops" | "line";
  spots: Spot[];
  films: Film[];
}
/** A part as it stands: its triangles, corner by corner, and its pose. */
export interface Solid {
  name: string;
  points: ArrayLike<number>;
  m: Matrix4;
}

/** How far apart two faces may be and still be glued to each other: a printed part has some play in its seat. */
const PLAY = 0.4;

export interface Face {
  a: Vector3;
  b: Vector3;
  c: Vector3;
  n: Vector3;
  area: number;
  part: string;
  box: Box3;
}
export function faces(solids: Solid[], near: Box3 | null): Face[] {
  const out: Face[] = [];
  const u = new Vector3();
  const v = new Vector3();
  for (const { name, points, m } of solids) {
    for (let i = 0; i + 8 < points.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map((k) =>
        new Vector3(points[i + k], points[i + k + 1], points[i + k + 2]).applyMatrix4(m),
      ) as [Vector3, Vector3, Vector3];
      const box = new Box3().setFromPoints([a, b, c]);
      if (near && !near.intersectsBox(box)) {
        continue;
      }
      const n = u.subVectors(b, a).clone().cross(v.subVectors(c, a));
      const twice = n.length();
      if (twice > 1e-7) {
        out.push({ a, b, c, n: n.divideScalar(twice), area: twice / 2, part: name, box });
      }
    }
  }
  return out;
}
export interface Plane {
  n: Vector3;
  d: number;
  area: number;
  own: Face[];
}
/** The flat sides of a part, the largest first. */
export function planes(all: Face[]): Plane[] {
  const out: Plane[] = [];
  for (const f of [...all].sort((a, b) => b.area - a.area)) {
    const d = f.n.dot(f.a);
    const known = out.find((p) => p.n.dot(f.n) > 0.9995 && Math.abs(p.d - d) < 0.03);
    if (known) {
      known.own.push(f);
      known.area += f.area;
    } else if (out.length < 400) {
      out.push({ n: f.n, d, area: f.area, own: [f] });
    }
  }
  return out.sort((a, b) => b.area - a.area);
}
export const across = (n: Vector3): [Vector3, Vector3] => {
  const u = (Math.abs(n.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).cross(n).normalize();
  return [u, n.clone().cross(u)];
};

export type Flat = [number, number];
/** A triangle seen from the front of its plane. */
export interface Tile {
  f: Face;
  p: [Flat, Flat, Flat];
  x: number;
  y: number;
  X: number;
  Y: number /** the piece of its side it hangs together with */;
  piece: number;
}
const turn = (a: Flat, b: Flat, c: Flat) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export function tiles(all: Face[], u: Vector3, v: Vector3): Tile[] {
  const known = new Map<string, number>();
  const up: number[] = [];
  const top = (i: number): number => {
    while (up[i] !== i) {
      i = up[i]!;
    }
    return i;
  };
  const out = all.map((f, i): Tile => {
    up.push(i);
    for (const c of [f.a, f.b, f.c]) {
      const key = `${f.part}|${c
        .toArray()
        .map((x) => Math.round(x * 100))
        .join()}`;
      const other = known.get(key);
      if (other === undefined) {
        known.set(key, i);
      } else {
        up[top(i)] = top(other);
      }
    }
    const p = [f.a, f.b, f.c].map((c): Flat => [c.dot(u), c.dot(v)]) as Tile["p"];
    if (turn(...p) < 0) {
      p.reverse();
    }
    const xs = p.map((c) => c[0]);
    const ys = p.map((c) => c[1]);
    return { f, p, x: Math.min(...xs), y: Math.min(...ys), X: Math.max(...xs), Y: Math.max(...ys), piece: 0 };
  });
  out.forEach((t, i) => {
    t.piece = top(i);
  });
  return out;
}
/** What two triangles share. */
function shared(a: Tile, b: Tile): Flat[] {
  let own: Flat[] = a.p;
  for (let k = 0; k < 3 && own.length; k++) {
    const from = b.p[k]!;
    const to = b.p[(k + 1) % 3]!;
    const next: Flat[] = [];
    own.forEach((p, i) => {
      const q = own[(i + 1) % own.length]!;
      const d = turn(from, to, p);
      const e = turn(from, to, q);
      if (d >= 0) {
        next.push(p);
      }
      if (d >= 0 !== e >= 0) {
        const s = d / (d - e);
        next.push([p[0] + s * (q[0] - p[0]), p[1] + s * (q[1] - p[1])]);
      }
    });
    own = next;
  }
  return own;
}
const extent = (p: Flat[]) =>
  p.reduce((s, a, i) => {
    const b = p[(i + 1) % p.length]!;
    return s + a[0] * b[1] - a[1] * b[0];
  }, 0) / 2;
/** The part of a stretch that runs inside a triangle, from 0 to 1. */
export function within(a: Flat, b: Flat, t: Tile): [number, number] | null {
  if (
    Math.max(a[0], b[0]) < t.x ||
    Math.min(a[0], b[0]) > t.X ||
    Math.max(a[1], b[1]) < t.y ||
    Math.min(a[1], b[1]) > t.Y
  ) {
    return null;
  }
  let from = 0;
  let to = 1;
  for (let k = 0; k < 3; k++) {
    const p = t.p[k]!;
    const q = t.p[(k + 1) % 3]!;
    const d = turn(p, q, a);
    const e = turn(p, q, b);
    if (d < 0 && e < 0) {
      return null;
    }
    if (d < 0) {
      from = Math.max(from, d / (d - e));
    } else if (e < 0) {
      to = Math.min(to, d / (d - e));
    }
  }
  return to - from > 1e-9 ? [from, to] : null;
}
/** The outline of a side: its edges, each with the way inward. */
export function outline(all: Tile[]): { a: Flat; b: Flat; inward: Flat; t: Tile }[] {
  const key = (p: Flat) => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
  const open = new Map<string, { a: Flat; b: Flat; inward: Flat; t: Tile }>();
  for (const t of all) {
    t.p.forEach((a, k) => {
      const b = t.p[(k + 1) % 3]!;
      const from = key(a);
      const to = key(b);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (from === to || open.delete(`${to} ${from}`)) {
        return;
      }
      open.set(`${from} ${to}`, { a, b, inward: [(a[1] - b[1]) / l, (b[0] - a[0]) / l], t });
    });
  }
  // Where the side goes on beyond an edge, between triangles that do not share their corners, is no outline.
  return [...open.values()].flatMap((e) => {
    const {
      a,
      b,
      inward: [x, y],
    } = e;
    const at = (s: number): Flat => [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])];
    const p: Flat = [a[0] - 2e-3 * x, a[1] - 2e-3 * y];
    const q: Flat = [b[0] - 2e-3 * x, b[1] - 2e-3 * y];
    const out: (typeof e)[] = [];
    let from = 0;
    for (const [low, high] of [
      ...all
        .flatMap((t) => {
          const s = within(p, q, t);
          return s ? [s] : [];
        })
        .sort((m, n) => m[0] - n[0]),
      [1, 1],
    ] as const) {
      if (low - from > 1e-3) {
        out.push({ ...e, a: at(from), b: at(low) });
      }
      from = Math.max(from, high);
    }
    return out;
  });
}
interface Patch {
  area: number;
  tile: Tile;
  pieces: { at: Flat[]; on: Face }[];
  edges: { a: Flat; b: Flat; inward: Flat; on: Face }[];
}
/** What two sides share, piece by piece: the feet of a table are four. The glue lies on the triangles of `glued`. */
function patches(glued: Tile[], other: Tile[]): { all: Patch[]; rim: () => void } {
  const out = new Map<string, Patch>();
  const of = (a: Tile, b: Tile) => `${a.piece} ${b.piece}`;
  for (const a of glued) {
    for (const b of other) {
      if (a.X <= b.x || b.X <= a.x || a.Y <= b.y || b.Y <= a.y) {
        continue;
      }
      const at = shared(a, b);
      const area = at.length > 2 ? extent(at) : 0;
      if (area < 1e-6) {
        continue;
      }
      const key = of(a, b);
      const own = out.get(key);
      if (own) {
        own.area += area;
        own.pieces.push({ at, on: a.f });
      } else {
        out.set(key, { area, tile: a, pieces: [{ at, on: a.f }], edges: [] });
      }
    }
  }
  // The outline of what is shared is the outline of each side, as far as it runs inside the other one.
  const cut = (edges: ReturnType<typeof outline>, against: Tile[], mine: boolean) => {
    for (const { a, b, inward, t } of edges) {
      const p: Flat = [a[0] + 1e-3 * inward[0], a[1] + 1e-3 * inward[1]];
      const q: Flat = [b[0] + 1e-3 * inward[0], b[1] + 1e-3 * inward[1]];
      const at = (s: number): Flat => [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])];
      const found = against
        .flatMap((o) => {
          const s = within(p, q, o);
          return s ? [{ s, o }] : [];
        })
        .sort((x, y) => x.s[0] - y.s[0]);
      for (const { s, o } of found) {
        const patch = out.get(mine ? of(t, o) : of(o, t));
        if (patch) {
          patch.edges.push({ a: at(s[0]), b: at(s[1]), inward, on: mine ? t.f : o.f });
        }
      }
    }
  };
  // The outlines take longest and only drawing needs them: whether there is a place for the glue is known without.
  const rim = () => {
    cut(outline(glued), other, true);
    cut(outline(other), glued, false);
  };
  return { all: [...out.values()], rim };
}
/** Steps of a film's path. */
const STEPS = 24;
/** A patch as it is drawn. `lift` gives a place on the plane its place in the part's file. */
function film({ area, tile, pieces, edges }: Patch, lift: (p: Flat, on: Face) => Vector3, normal: Vector3): Film {
  const corners = pieces.flatMap((p) => p.at);
  const span = ([x, y]: Flat) => {
    let low = Infinity;
    let high = -Infinity;
    for (const p of corners) {
      const d = p[0] * x + p[1] * y;
      low = Math.min(low, d);
      high = Math.max(high, d);
    }
    return [low, high] as const;
  };
  // It is covered along its longest side, whichever way it lies.
  const ways = [...edges]
    .sort((p, q) => Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]) - Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]))
    .slice(0, 40)
    .flatMap(({ inward: [x, y] }): Flat[] => [
      [x, y],
      [-y, x],
    ]);
  if (!ways.length) {
    ways.push([1, 0], [0, 1]);
  }
  const side = ways
    .map((d) => {
      const [low, high] = span(d);
      return { d, wide: high - low };
    })
    .reduce((a, b) => (b.wide < a.wide - 1e-3 ? b : a)).d;
  const along: Flat = [side[1], -side[0]];
  const [s0, s1] = span(along);
  const [c0, c1] = span(side);
  const long = s1 - s0 || 1;
  const wide = c1 - c0 || 1;
  const way = (p: Flat): Flat => [
    (p[0] * along[0] + p[1] * along[1] - s0) / long,
    (2 * (p[0] * side[0] + p[1] * side[1]) - c0 - c1) / wide,
  ];
  const points: number[] = [];
  const ways2: number[] = [];
  const rim: number[] = [];
  const inward: number[] = [];
  const rimWay: number[] = [];
  const on = tile.f;
  for (const p of pieces) {
    for (let k = 1; k + 1 < p.at.length; k++) {
      for (const c of [p.at[0]!, p.at[k]!, p.at[k + 1]!]) {
        points.push(...lift(c, p.on).toArray());
        ways2.push(...way(c));
      }
    }
  }
  for (const e of edges) {
    const from = lift(e.a, e.on);
    const to = lift(e.b, e.on);
    const d = lift([e.a[0] + e.inward[0], e.a[1] + e.inward[1]], e.on)
      .sub(from)
      .toArray();
    for (const [p, w, k] of [
      [from, e.a, 0],
      [to, e.b, 0],
      [to, e.b, 1],
      [from, e.a, 0],
      [to, e.b, 1],
      [from, e.a, 1],
    ] as const) {
      rim.push(...p.toArray());
      inward.push(...d.map((x) => x * k));
      rimWay.push(...way(w));
    }
  }
  let was = null as [number, number] | null;
  const path: Film["path"] = [];
  const flat = (s: number, c: number): Flat => [along[0] * s + side[0] * c, along[1] * s + side[1] * c];
  for (let i = 0; i <= STEPS; i++) {
    const s = s0 + long * (0.02 + (0.96 * i) / STEPS);
    const runs: [number, number][] = [];
    for (const { at } of pieces) {
      let low = Infinity;
      let high = -Infinity;
      at.forEach((p, k) => {
        const q = at[(k + 1) % at.length]!;
        const d = p[0] * along[0] + p[1] * along[1] - s;
        const e = q[0] * along[0] + q[1] * along[1] - s;
        if (d >= 0 === e >= 0) {
          return;
        }
        const t = d / (d - e);
        const c = (p[0] + t * (q[0] - p[0])) * side[0] + (p[1] + t * (q[1] - p[1])) * side[1];
        low = Math.min(low, c);
        high = Math.max(high, c);
      });
      if (high > low) {
        runs.push([low, high]);
      }
    }
    runs.sort((a, b) => a[0] - b[0]);
    const own: [number, number][] = [];
    for (const r of runs) {
      const last = own.at(-1);
      if (last && r[0] <= last[1] + 1e-3 * wide) {
        last[1] = Math.max(last[1], r[1]);
      } else {
        own.push([...r]);
      }
    }
    // Where a face has arms the hand stays on the one it is on.
    const before: [number, number] | null = was;
    const near: [number, number][] = !before ? [] : own.filter((r) => r[0] < before[1] && r[1] > before[0]);
    const is: [number, number] | null =
      (near.length ? near : own).reduce<[number, number] | null>(
        (a, b) => (a && a[1] - a[0] >= b[1] - b[0] ? a : b),
        null,
      ) ?? before;
    if (!is) {
      continue;
    }
    was = is;
    const mid = lift(flat(s, (is[0] + is[1]) / 2), on);
    path.push({ at: mid, side: lift(flat(s, is[1]), on).sub(mid) });
  }
  return {
    part: on.part,
    normal,
    area,
    points: Float32Array.from(points),
    way: Float32Array.from(ways2),
    rim: Float32Array.from(rim),
    inward: Float32Array.from(inward),
    rimWay: Float32Array.from(rimWay),
    path,
    long,
    wide,
  };
}
/** The order a hand would go in: from one end always to the nearest one left. */
export function inOrder<T extends { at: Vector3 }>(all: T[]): T[] {
  if (all.length < 3) {
    return all;
  }
  const mid = all.reduce((s, p) => s.add(p.at), new Vector3()).divideScalar(all.length);
  const left = [...all];
  const out: T[] = [];
  let next = left.reduce((a, b) => (b.at.distanceTo(mid) > a.at.distanceTo(mid) + 1e-3 ? b : a));
  while (left.length) {
    left.splice(left.indexOf(next), 1);
    out.push(next);
    const from = next.at;
    if (left.length) {
      next = left.reduce((a, b) => (b.at.distanceTo(from) < a.at.distanceTo(from) - 1e-3 ? b : a));
    }
  }
  return out;
}

const apply = (d: Vector3, m: Matrix4) => d.clone().applyMatrix3(new Matrix3().setFromMatrix4(m)).normalize();
/**
 * Where a part that is in its place lies on others, as films of glue; empty when it lies on nothing clearly. `toward` is
 * the way it comes, which tells the face it is pressed on from the walls it slides along. With `own` the glue is on the
 * part itself, else on what it goes on.
 */
export function contact(moving: Solid[], still: Solid[], toward: Vector3 | null, own = false, play = PLAY): Film[] {
  const box = (all: Solid[]) => {
    const b = new Box3();
    const p = new Vector3();
    for (const { points, m } of all) {
      for (let i = 0; i + 2 < points.length; i += 3) {
        b.expandByPoint(p.set(points[i]!, points[i + 1]!, points[i + 2]!).applyMatrix4(m));
      }
    }
    return b.expandByScalar(play);
  };
  const theirs = faces(still, box(moving));
  if (!theirs.length) {
    return [];
  }
  const ours = planes(
    faces(
      moving,
      box(theirs.map((f) => ({ name: "", points: [f.a, f.b, f.c].flatMap((p) => p.toArray()), m: new Matrix4() }))),
    ),
  );
  if (!ours.length) {
    return [];
  }
  const pose = new Map([...moving, ...still].map((s) => [s.name, s.m.clone().invert()]));
  const found: { weight: number; area: number; side: number; films: () => Film[] }[] = [];
  const widest = ours[0]!.area;
  for (const { n, d, own: mine, area: side } of ours) {
    if (side < 0.03 * widest) {
      break;
    }
    const against = theirs.filter((f) => f.n.dot(n) < -0.9995 && Math.abs(f.n.dot(f.a) + d) <= play);
    if (!against.length) {
      continue;
    }
    const [u, v] = across(n);
    const a = tiles(mine, u, v);
    const b = tiles(against, u, v);
    const { all, rim } = own ? patches(a, b) : patches(b, a);
    const area = all.reduce((s, p) => s + p.area, 0);
    if (!all.length) {
      continue;
    }
    const most = Math.max(...all.map((p) => p.area));
    const lift = (p: Flat, on: Face) =>
      u
        .clone()
        .multiplyScalar(p[0])
        .addScaledVector(v, p[1])
        .addScaledVector(on.n, on.n.dot(on.a))
        .applyMatrix4(pose.get(on.part)!);
    // Crumbs beside a face are no place of their own.
    found.push({
      area,
      side,
      weight: area * (1 + 2 * Math.max(0, toward ? n.dot(toward) : 0)),
      films: () => {
        rim();
        return all
          .filter((p) => p.area > 0.03 * most)
          .map((p) => film(p, lift, apply(p.tile.f.n, pose.get(p.tile.f.part)!)))
          .filter((f) => f.path.length > 1);
      },
    });
  }
  found.sort((a, b) => b.weight - a.weight);
  const best = found[0];
  if (!best || best.area < 0.02 * widest) {
    return [];
  }
  if (ours.filter((p) => p.area > 0.8 * best.side && p.area < 1.25 * best.side).length > 12) {
    return []; // a round pin in its hole: one of many narrow facets is not the place
  }
  // A strap round a corner is glued on every side of it.
  return found
    .filter((f) => f.weight >= 0.25 * best.weight)
    .slice(0, 5)
    .flatMap((f) => f.films());
}

/** The place on some parts, as their files have them, that is nearest to a point. */
export function nearest(
  p: Vector3,
  solids: { name: string; points: ArrayLike<number> }[],
): (Anchor & { off: number }) | null {
  let best: (Anchor & { off: number }) | null = null;
  let size = 0;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const q = new Vector3();
  const n = new Vector3();
  const e = new Vector3();
  for (const { name, points } of solids) {
    for (let i = 0; i + 8 < points.length; i += 9) {
      a.set(points[i]!, points[i + 1]!, points[i + 2]!);
      b.set(points[i + 3]!, points[i + 4]!, points[i + 5]!);
      c.set(points[i + 6]!, points[i + 7]!, points[i + 8]!);
      onTriangle(p, a, b, c, q);
      const off = q.distanceTo(p);
      if (best && off > best.off + 1e-3) {
        continue;
      }
      n.subVectors(b, a).cross(e.subVectors(c, a));
      const area = n.length();
      if (area < 1e-9 || (best && off > best.off - 1e-3 && area <= size)) {
        continue;
      }
      size = area;
      best = { part: name, at: q.clone(), normal: n.clone().divideScalar(area), off };
    }
  }
  return best;
}
/** The point of a triangle nearest to p. */
function onTriangle(p: Vector3, a: Vector3, b: Vector3, c: Vector3, out: Vector3): void {
  const ab = b.clone().sub(a);
  const ac = c.clone().sub(a);
  const ap = p.clone().sub(a);
  const d1 = ab.dot(ap);
  const d2 = ac.dot(ap);
  if (d1 <= 0 && d2 <= 0) {
    return void out.copy(a);
  }
  const bp = p.clone().sub(b);
  const d3 = ab.dot(bp);
  const d4 = ac.dot(bp);
  if (d3 >= 0 && d4 <= d3) {
    return void out.copy(b);
  }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    return void out.copy(a).addScaledVector(ab, d1 / (d1 - d3 || 1));
  }
  const cp = p.clone().sub(c);
  const d5 = ab.dot(cp);
  const d6 = ac.dot(cp);
  if (d6 >= 0 && d5 <= d6) {
    return void out.copy(c);
  }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    return void out.copy(a).addScaledVector(ac, d2 / (d2 - d6 || 1));
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    return void out.copy(b).addScaledVector(c.clone().sub(b), (d4 - d3) / (d4 - d3 + (d5 - d6) || 1));
  }
  const k = 1 / (va + vb + vc);
  out
    .copy(a)
    .addScaledVector(ab, vb * k)
    .addScaledVector(ac, vc * k);
}

/** How far a place on a side is from the side's edge. Where the surface goes on round a curve there is none. */
function toEdge({ at, normal }: Anchor, points: ArrayLike<number>): number {
  const edges = new Map<string, [Vector3, Vector3] | null>();
  const n = new Vector3();
  const key = (p: Vector3) =>
    p
      .toArray()
      .map((x) => Math.round(x * 100))
      .join();
  const beside: [Vector3, Vector3, Vector3][] = [];
  for (let i = 0; i + 8 < points.length; i += 9) {
    const own = [0, 3, 6].map((k) => new Vector3(points[i + k], points[i + k + 1], points[i + k + 2])) as [
      Vector3,
      Vector3,
      Vector3,
    ];
    const flat = own.filter((p) => Math.abs(p.clone().sub(at).dot(normal)) <= 0.03).length;
    if (flat < 2) {
      continue;
    }
    if (n.subVectors(own[1], own[0]).cross(own[2].clone().sub(own[0])).normalize().dot(normal) < 0.85) {
      continue;
    }
    if (flat < 3) {
      beside.push(own);
      continue;
    }
    own.forEach((p, k) => {
      const q = own[(k + 1) % 3]!;
      const there = `${key(q)}|${key(p)}`;
      if (edges.get(there)) {
        edges.set(there, null);
      } else {
        edges.set(`${key(p)}|${key(q)}`, [p, q]);
      }
    });
  }
  for (const own of beside) {
    own.forEach((p, k) => {
      const there = `${key(own[(k + 1) % 3]!)}|${key(p)}`;
      if (edges.has(there)) {
        edges.set(there, null);
      }
    });
  }
  let least = Infinity;
  for (const e of edges.values()) {
    if (e) {
      const d = e[1].clone().sub(e[0]);
      const k = Math.min(1, Math.max(0, at.clone().sub(e[0]).dot(d) / (d.lengthSq() || 1)));
      least = Math.min(least, e[0].clone().addScaledVector(d, k).distanceTo(at));
    }
  }
  return least;
}

/** Farther than this from the part it is on, a point of the guide is a mistake. */
const OFF = 2;
/** The glue that was found, or why there is none, by everything it was found from. */
export type GlueMemory = Map<string, Glue | string>;

export class Glues {
  /** Moves whose glue has no clear place: they show the word alone. */
  readonly unclear: { step: number; move: number; why: string }[] = [];
  private known = new Map<number, Map<Run, Glue>>();
  constructor(
    private guide: Guide,
    private timeline: Timeline,
    private points: (part: string) => ArrayLike<number>,
    /** What was found for the last guide of the same parts, and where to keep what this one needs. */
    private memory: { last: GlueMemory; next: GlueMemory } | null = null,
  ) {}

  /** All glue at once, and the moves that turn out to have no clear place for it: the timeline that is being built gives those no time. */
  unplaced(): [number, Run][] {
    return this.timeline.steps.flatMap((plan, step) => {
      const own = this.of(step);
      return plan.runs.filter((run) => run.glue && !own.has(run)).map((run): [number, Run] => [step, run]);
    });
  }

  /** The glue of a step's moves; those with no clear place are not among them. */
  of(step: number): ReadonlyMap<Run, Glue> {
    let own = this.known.get(step);
    if (own) {
      return own;
    }
    this.known.set(step, (own = new Map()));
    for (const run of this.timeline.steps[step]?.runs ?? []) {
      if (run.glue) {
        const g = this.find(step, run);
        if (typeof g === "string") {
          this.unclear.push({ step, move: this.guide.steps[step]!.moves!.indexOf(run.move), why: g });
        } else {
          own.set(run, g);
        }
      }
    }
    return own;
  }

  private find(step: number, run: Run): Glue | string {
    const { move } = run;
    const { visible, runs } = this.timeline.steps[step]!;
    const set = equals(run);
    const all = set.flatMap((r) => r.ways);
    const done = set.at(-1)!;
    const stands = this.timeline.matrices(step, done.to);
    const solid = (name: string): Solid => ({ name, points: this.points(name), m: stands.get(name)! });
    const mine = new Set(all.flatMap((w) => this.timeline.members(w.what)));
    const on = move.glue?.on === undefined ? null : new Set(this.timeline.members(move.glue.on));
    const own = on !== null && [...on].some((n) => mine.has(n));
    // What comes later in the step is not there yet: a place the guide names is on something else.
    const later = new Set(
      runs.slice(runs.indexOf(done) + 1).flatMap((r) => r.ways.flatMap((w) => this.timeline.members(w.what))),
    );
    const still = [...visible].filter((n) => !mine.has(n));
    // The way each part comes, where its film is looked for by that.
    const named = move.glue?.at ?? move.glue?.line;
    const ways = (named ? [] : all).map((w) => {
      const s = w.stretches.at(-1)!;
      const d = s.places.at(-1)!.move.clone().sub(s.places.at(-2)!.move);
      return !s.places[0]!.bent && d.length() > 1e-6 ? apply(d, this.timeline.carrier(step, done.to, w.what)) : null;
    });
    const search = () => this.search(move, all, ways, { mine, on, own, later, still }, solid);
    if (!this.memory) {
      return search();
    }
    const { last, next } = this.memory;
    const key = JSON.stringify([
      move.what,
      move.glue,
      all.map((w) => this.timeline.members(w.what)),
      ways,
      on && [...on],
      still.map((n) => [n, later.has(n)]),
      [...new Set([...mine, ...still, ...(on ?? [])])].map((n) => [n, stands.get(n)!.elements]),
    ]);
    const found = next.get(key) ?? last.get(key) ?? search();
    next.set(key, found);
    return found;
  }

  private search(
    move: Run["move"],
    all: Run["ways"],
    ways: (Vector3 | null)[],
    {
      mine,
      on,
      own,
      later,
      still,
    }: { mine: Set<string>; on: Set<string> | null; own: boolean; later: Set<string>; still: string[] },
    solid: (name: string) => Solid,
  ): Glue | string {
    const places = move.glue?.at ?? move.glue?.line;
    if (places) {
      const among = (on ? [...on] : still.filter((n) => !later.has(n))).map(solid);
      const first = this.timeline.members(all[0]!.what);
      const others = own ? still : [...mine];
      const spots = places.map((p): Spot | string => {
        const at = new Vector3(...p);
        const a = nearest(at, among);
        if (!a || a.off > OFF) {
          return `the glue at [${p.join(", ")}] is ${a ? `${Math.round(a.off * 10) / 10} away from "${a.part}"` : "on nothing"}`;
        }
        const { off: _, ...anchor } = a;
        const m = nearest(at, others.map(solid)) ?? { part: first[0]!, at, normal: anchor.normal };
        return {
          ...anchor,
          meets: { part: m.part, at: anchor.at.clone(), normal: m.normal },
          r: 0,
          most: 0,
          film: 0,
        };
      });
      const wrong = spots.find((s) => typeof s === "string");
      if (wrong !== undefined) {
        return wrong as string;
      }
      const drops = spots as Spot[];
      const line = move.glue?.line !== undefined;
      const near = line
        ? Infinity
        : drops.reduce(
            (m, a, i) => drops.slice(i + 1).reduce((k, b) => Math.min(k, a.at.distanceTo(b.at)), m),
            Infinity,
          );
      const size = Math.max(...all.map((w) => this.width(w.what)));
      // A real drop is small: a third as wide as the face it sits on, and a few millimetres at most.
      for (const s of drops) {
        const room = toEdge(s, this.points(s.part));
        s.r = line ? Math.min(1, 0.018 * size, 0.25 * room) : Math.min(2.5, 0.06 * size, 0.33 * room, 0.25 * near);
        s.most = Math.min(0.9 * room, 0.4 * near);
      }
      if (line) {
        const r = Math.min(...drops.map((s) => s.r));
        const most = Math.min(...drops.map((s) => s.most));
        for (const s of drops) {
          Object.assign(s, { r, most });
        }
      }
      return { kind: line ? "line" : "drops", spots: line ? drops : inOrder(drops), films: [] };
    }
    const films = all.flatMap((w, i) =>
      contact(
        this.timeline.members(w.what).map(solid),
        (on && !own ? [...on].filter((n) => still.includes(n)) : still).map(solid),
        ways[i]!,
        own,
      ),
    );
    if (!films.length) {
      return `no flat face of "${move.what}" lies on another part; say where with glue.at or glue.line`;
    }
    return {
      kind: "area",
      films,
      spots: films.flatMap((f, film) =>
        [0.1, 0.3, 0.5, 0.7, 0.9].map(
          (k): Spot => ({
            part: f.part,
            at: f.path[Math.round(k * (f.path.length - 1))]!.at,
            normal: f.normal,
            r: 0,
            most: 0,
            meets: null,
            film,
          }),
        ),
      ),
    };
  }
  private width(what: string): number {
    const b = new Box3();
    const p = new Vector3();
    for (const n of this.timeline.members(what)) {
      const at = this.points(n);
      for (let i = 0; i + 2 < at.length; i += 3) {
        b.expandByPoint(p.set(at[i]!, at[i + 1]!, at[i + 2]!));
      }
    }
    return b.isEmpty()
      ? 1
      : b
          .getSize(p)
          .toArray()
          .sort((x, y) => y - x)[1]!;
  }

  /** Where a place on a part is when the part stands so; a part that is bent takes it along. */
  seen(a: Anchor, stand: Stand): { at: Vector3; normal: Vector3 } {
    const at = a.at.clone();
    const normal = a.normal.clone();
    if (stand.bent) {
      const { bend } = stand.bent;
      const own = bend.coords(new BufferAttribute(Float32Array.from(at.toArray()), 3));
      const to = new Float32Array(3);
      const up = new Float32Array(3);
      bend.apply(stand.bent, own, this.reach(bend, a.part), to, { from: Float32Array.from(normal.toArray()), to: up });
      at.fromArray(to);
      normal.fromArray(up);
    }
    return { at: at.applyMatrix4(stand), normal: apply(normal, stand) };
  }
  private reaches = new Map<string, [number, number]>();
  private reach(bend: NonNullable<Stand["bent"]>["bend"], part: string): [number, number] {
    let r = this.reaches.get(part);
    if (!r) {
      this.reaches.set(part, (r = range(bend.coords(new BufferAttribute(Float32Array.from(this.points(part)), 3)))));
    }
    return r;
  }
}
