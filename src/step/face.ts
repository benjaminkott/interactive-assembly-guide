/** One face: its loops laid out in the plane of the surface's parameters, joined to one polygon, and filled with triangles. */
import { arc, away, type Fine } from "./curves.js";
import type { Pole, Surface } from "./surfaces.js";
import { Triangles, ears, type Polygon } from "./triangles.js";
import { cross, dot, far, sub, unit, type Vec } from "./vec.js";

/** All points of a solid, by their numbers. */
export type Points = Vec[];
/** A loop laid out: `wind` says whether it runs around the surface, and which way. */
interface Loop extends Polygon {
  wind: [number, number];
  area: number;
}

/** The face's triangles, as numbers of points; new points are added. Null: this face can't be read. `same`: its normal is that of the surface; `most`: how many points it may add. */
export function fill(
  surface: Surface,
  loops: number[][],
  points: Points,
  same: boolean,
  fine: Fine,
  most: number,
): number[] | null {
  let laid = layOut(surface, loops, points, same);
  // A border that runs too close by a pole jumps from side to side there: put the poles elsewhere.
  for (let k = 0; k < 2 && !laid && surface.turned; k++) {
    laid = layOut((surface = surface.turned()), loops, points, same);
  }
  if (!laid) {
    return null;
  }
  let hand = same ? 1 : -1;
  const polygons =
    join(laid, surface, hand, points, fine) ?? join(laid.map(mirrored), surface, (hand = -hand), points, fine);
  if (!polygons) {
    return null;
  }
  const out: number[] = [];
  for (const { polygon, swapped } of polygons) {
    const corners = ears(polygon);
    const about = shape(surface, hand, swapped, points, fine);
    let mesh = new Triangles(polygon, corners);
    mesh.settle(mesh.v.map((_, i) => i));
    if (!surface.flat) {
      if (surface.cell && mesh.rough(about)) {
        const [u, v] = surface.cell({ ...fine, off: fine.off * 0.7 });
        const w = u * surface.scale[0];
        const h = v * surface.scale[1];
        mesh = new Triangles(polygon, corners);
        mesh.net(about, swapped ? h : w, swapped ? w : h);
        mesh.settle(mesh.v.map((_, i) => i));
      }
      mesh.refine(about, most);
    }
    for (let t = 0; t < mesh.v.length; t += 3) {
      const a = mesh.v[t]!;
      const b = mesh.v[t + 1]!;
      const c = mesh.v[t + 2]!;
      if (a !== b && b !== c && c !== a) {
        out.push(a, b, c);
      }
    }
  }
  return out;
}
const mirrored = (l: Loop): Loop => ({ ...l, x: l.x.map((x) => -x), area: -l.area, wind: [-l.wind[0], l.wind[1]] });

/** From the plane back to the surface. `hand` is -1 where the plane is seen from behind, `swapped` where x runs along v. */
const back =
  (s: Surface, hand: number, swapped: boolean) =>
  (x: number, y: number): [number, number] =>
    swapped ? [(-y * hand) / s.scale[0], x / s.scale[1]] : [(x * hand) / s.scale[0], y / s.scale[1]];
function shape(s: Surface, hand: number, swapped: boolean, points: Points, fine: Fine) {
  const uv = back(s, hand, swapped);
  const normals = new Map<number, Vec>();
  const poles = s.poles.map((p) => p.p);
  const limit = Math.cos(fine.turn * 1.5);
  const normal = (id: number, x: number, y: number) => {
    let n = normals.get(id);
    if (!n) {
      normals.set(id, (n = s.normal(...uv(x, y))));
    }
    return n;
  };
  const pole = (id: number) => poles.some((p) => far(p, points[id]!) < 1e-6);
  return {
    make: (x: number, y: number) => points.push(s.at(...uv(x, y))) - 1,
    off(a: number, b: number, ax: number, ay: number, bx: number, by: number) {
      const p = points[a]!;
      const q = points[b]!;
      const l = far(p, q);
      if (a !== b && l < fine.off * 0.5) {
        return 0;
      }
      const o = away(s.at(...uv((ax + bx) / 2, (ay + by) / 2)), p, q);
      if (o > fine.off * 1.5) {
        return o; // the net bends both ways, so its diagonals may be off by both
      }
      return l > fine.off * 2 && !pole(a) && !pole(b) && dot(normal(a, ax, ay), normal(b, bx, by)) < limit
        ? o + 1e-9
        : 0;
    },
    bulge(a: number, b: number, c: number, x: number, y: number) {
      const p = points[a]!;
      const n = unit(cross(sub(points[b]!, p), sub(points[c]!, p)));
      return Math.abs(dot(sub(s.at(...uv(x, y)), p), n)) > fine.off * 1.5;
    },
  };
}

function layOut(s: Surface, loops: number[][], points: Points, same: boolean): Loop[] | null {
  const out: Loop[] = [];
  const hand = same ? 1 : -1;
  for (const ids of loops) {
    const n = ids.length;
    if (n < 2) {
      continue;
    }
    const at: [number, number][] = [];
    const poles: (Pole | undefined)[] = ids.map((id) => s.poles.find((p) => far(p.p, points[id]!) < 1e-5));
    const start = poles.findIndex((p) => !p);
    if (start < 0) {
      return null;
    }
    let hint: [number, number] | undefined;
    for (let k = 0; k < n; k++) {
      const i = (start + k) % n;
      if (!poles[i]) {
        hint = at[i] = s.near(points[ids[i]!]!, hint);
      }
    }
    // Goes along the loop and keeps every step short, over the seam too.
    const loop: Loop = { x: [], y: [], id: [], wind: [0, 0], area: 0 };
    const now: [number, number] = [...at[start]!];
    const put = (id: number) => {
      loop.x.push(now[0]);
      loop.y.push(now[1]);
      loop.id.push(id);
    };
    const go = (to: [number, number], over?: Pole): boolean => {
      for (const k of [0, 1] as const) {
        let d = to[k] - now[k];
        const turn = s.turns[k];
        if (turn) {
          d -= Math.round(d / turn) * turn;
          // Along a pole the way is the one that leaves the face on its left.
          if (over && over.of === (k ? "u" : "v")) {
            const high = over.at > at[start]![k ? 0 : 1];
            const sign = (high ? -1 : 1) * hand * (k ? -1 : 1);
            if (d * sign < -1e-9 * turn) {
              d += sign * turn;
            }
          } else if (!over && Math.abs(d) > turn * 0.4 && s.turned) {
            return false;
          }
        }
        now[k] += d;
      }
      return true;
    };
    put(ids[start]!);
    for (let k = 1; k <= n; k++) {
      const i = (start + k) % n;
      const pole = poles[i];
      if (!pole) {
        if (!go(at[i]!)) {
          return null;
        }
        if (k < n) {
          put(ids[i]!);
        }
        continue;
      }
      const free = pole.of === "v" ? 1 : 0;
      now[free] = pole.at;
      put(ids[i]!);
      let j = k;
      while (poles[(start + j + 1) % n]) {
        j++;
      }
      const to = at[(start + j + 1) % n]!;
      const step: [number, number] = [...to];
      step[free] = pole.at;
      go(step, pole);
      put(ids[i]!);
      k = j;
    }
    loop.wind = [0, 1].map((k) =>
      s.turns[k as 0 | 1] ? Math.round((now[k]! - at[start]![k as 0 | 1]) / s.turns[k as 0 | 1]) : 0,
    ) as [number, number];
    loop.x = loop.x.map((u) => u * hand * s.scale[0]);
    loop.y = loop.y.map((v) => v * s.scale[1]);
    loop.wind[0] *= hand;
    loop.area = area(loop);
    out.push(loop);
  }
  return out;
}
function area({ x, y }: Polygon): number {
  let a = 0;
  for (let i = 0, j = x.length - 1; i < x.length; j = i++) {
    a += (x[j]! - x[0]!) * (y[i]! - y[0]!) - (x[i]! - x[0]!) * (y[j]! - y[0]!);
  }
  return a / 2;
}

/** Makes simple polygons of the loops: rings around a surface are cut open, holes tied to the outside. */
function join(
  loops: Loop[],
  s: Surface,
  hand: number,
  points: Points,
  fine: Fine,
): { polygon: Polygon; swapped: boolean }[] | null {
  let across = s.turns[0] * s.scale[0];
  let up = s.turns[1] * s.scale[1];
  let swapped = false;
  if (loops.some((l) => l.wind[1]) || (!s.turns[0] && s.turns[1] && !loops.some((l) => l.area > 0))) {
    // The rings run along v: turn the plane, so that they run along x.
    if (loops.some((l) => l.wind[0])) {
      return null;
    }
    swapped = true;
    [across, up] = [up, across];
    loops = loops.map((l) => ({ ...l, x: l.y, y: l.x.map((x) => -x), wind: [l.wind[1], 0] }));
  }
  const rings = loops.filter((l) => l.wind[0]);
  const rest = loops.filter((l) => !l.wind[0]);
  const outer = rest.filter((l) => l.area > 0);
  const holes = rest.filter((l) => l.area <= 0);
  if (rings.some((l) => Math.abs(l.wind[0]) !== 1)) {
    return null;
  }
  if (!rings.length && !outer.length) {
    const whole = around(s, hand, swapped, holes, points, fine);
    if (!whole) {
      return null;
    }
    rings.push(...whole);
  }
  const polygons: Polygon[] = outer.map(({ x, y, id }) => ({ x: [...x], y: [...y], id: [...id] }));
  const middle = (l: Polygon) => l.y.reduce((a, b) => a + b, 0) / l.y.length;
  if (rings.length) {
    const below = rings.filter((l) => l.wind[0] > 0);
    const above = rings.filter((l) => l.wind[0] < 0);
    const tip = (l: Loop, top: boolean): Loop | null => {
      // One ring alone: the face closes at a pole.
      const of = swapped ? "u" : "v";
      const y0 = middle(l);
      const pole = s.poles
        .filter((p) => p.of === of)
        .map((p) => ({ p, y: swapped ? -p.at * hand * s.scale[0] : p.at * s.scale[1] }))
        .filter((p) => (top ? p.y > y0 : p.y < y0))
        .sort((a, b) => Math.abs(a.y - y0) - Math.abs(b.y - y0))[0];
      if (!pole) {
        return null;
      }
      const id = points.push(pole.p.p) - 1;
      const x = [...l.x].reverse();
      return { x, y: x.map(() => pole.y), id: x.map(() => id), wind: [top ? -1 : 1, 0], area: 0 };
    };
    if (below.length + above.length === 1) {
      const other = below.length ? tip(below[0]!, true) : tip(above[0]!, false);
      if (!other) {
        return null;
      }
      (below.length ? above : below).push(other);
    }
    if (below.length !== above.length) {
      return null;
    }
    for (const a of below.sort((p, q) => middle(p) - middle(q))) {
      const y0 = middle(a);
      const lift = (l: Loop) => {
        const d = middle(l) - y0;
        return up ? d - Math.floor(d / up + 1e-9) * up || up : d;
      };
      const b = above.filter((l) => up || lift(l) > -1e-9 * across).sort((p, q) => lift(p) - lift(q))[0];
      if (!b) {
        return null;
      }
      above.splice(above.indexOf(b), 1);
      const shift = up ? lift(b) - (middle(b) - y0) : 0;
      polygons.push(open(a, shift ? { ...b, y: b.y.map((y) => y + shift) } : b, across, up, holes));
    }
  }
  // Every hole goes to the polygon around it, moved by whole turns where that is needed.
  const own = polygons.map(() => [] as Polygon[]);
  for (const hole of holes) {
    if (hole.x.length < 3) {
      continue;
    }
    let found = false;
    for (const [i, p] of polygons.entries()) {
      const [px0, px1, py0, py1] = span(p);
      const [hx0, hx1, hy0, hy1] = span(hole);
      const xs = across ? turns((px0 - hx1) / across, (px1 - hx0) / across) : [0];
      const ys = up ? turns((py0 - hy1) / up, (py1 - hy0) / up) : [0];
      for (const kx of xs) {
        for (const ky of ys) {
          if (found) {
            continue;
          }
          const x = hole.x.map((v) => v + kx * across);
          const y = hole.y.map((v) => v + ky * up);
          let hits = 0;
          const every = Math.max(1, Math.floor(x.length / 5));
          let asked = 0;
          for (let k = 0; k < x.length; k += every) {
            asked++;
            if (holds(p, x[k]!, y[k]!)) {
              hits++;
            }
          }
          if (hits * 2 > asked) {
            own[i]!.push({ x, y, id: hole.id });
            found = true;
          }
        }
      }
      if (found) {
        break;
      }
    }
    if (!found) {
      if (!polygons.length) {
        return null;
      }
      own[0]!.push(hole);
    }
  }
  return polygons.map((p, i) => ({ polygon: tie(p, own[i]!), swapped }));
}
const turns = (a: number, b: number): number[] => {
  const out: number[] = [];
  for (let k = Math.ceil(a - 1e-9); k <= b + 1e-9 && out.length < 9; k++) {
    out.push(k);
  }
  return out;
};
function span({ x, y }: Polygon): [number, number, number, number] {
  let a = Infinity;
  let b = -Infinity;
  let c = Infinity;
  let d = -Infinity;
  for (let i = 0; i < x.length; i++) {
    a = Math.min(a, x[i]!);
    b = Math.max(b, x[i]!);
    c = Math.min(c, y[i]!);
    d = Math.max(d, y[i]!);
  }
  return [a, b, c, d];
}
function holds({ x, y }: Polygon, px: number, py: number): boolean {
  let inside = false;
  for (let i = 0, j = x.length - 1; i < x.length; j = i++) {
    if (y[i]! > py !== y[j]! > py && px < ((x[j]! - x[i]!) * (py - y[i]!)) / (y[j]! - y[i]!) + x[i]!) {
      inside = !inside;
    }
  }
  return inside;
}

/** A closed surface without an outer border, such as a ball: rings at its two poles, or, for a torus, one ring that is both. */
function around(s: Surface, hand: number, swapped: boolean, holes: Loop[], points: Points, fine: Fine): Loop[] | null {
  const k = swapped ? 1 : 0;
  const across = s.turns[k] * s.scale[k];
  const up = s.turns[(1 - k) as 0 | 1] * s.scale[(1 - k) as 0 | 1];
  if (!across || s.crossed) {
    return null;
  }
  const count = Math.max(8, Math.min(200, Math.ceil(s.turns[k] / arc(s.scale[k], fine))));
  const xs = Array.from({ length: count }, (_, i) => (i * across) / count);
  const ring = (y: number, id: (i: number) => number, wind: number): Loop => ({
    x: wind > 0 ? xs : xs.map((_, i) => xs[count - 1 - i]!),
    y: xs.map(() => y),
    id: xs.map((_, i) => id(wind > 0 ? i : count - 1 - i)),
    wind: [wind, 0],
    area: 0,
  });
  const poles = s.poles
    .filter((p) => p.of === (swapped ? "u" : "v"))
    .map((p) => ({ y: swapped ? -p.at * hand * s.scale[0] : p.at * s.scale[1], p: p.p }))
    .sort((a, b) => a.y - b.y);
  if (poles.length === 2) {
    const [a, b] = poles.map((p) => points.push(p.p) - 1) as [number, number];
    return [ring(poles[0]!.y, () => a, 1), ring(poles[1]!.y, () => b, -1)];
  }
  if (!up) {
    return null;
  }
  const uv = back(s, hand, swapped);
  const busy = holes.map((h) => {
    const [, , a, b] = span(h);
    return [a, b] as const;
  });
  let y = 0;
  for (let k = 0; k < 40; k++) {
    const at = (k * up) / 40;
    if (
      !busy.some(([a, b]) => {
        const d = at - a;
        return d - Math.floor(d / up) * up < b - a;
      })
    ) {
      y = at;
      break;
    }
  }
  const first = points.length;
  for (const x of xs) {
    points.push(s.at(...uv(x, y)));
  }
  return [ring(y, (i) => first + i, 1), ring(y, (i) => first + i, -1)];
}

const side = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
  (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
/** Whether the line from a to b crosses a loop, its own ends aside. */
function crosses(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  { x, y }: Polygon,
  dx: number,
  dy: number,
  turn: number,
): boolean {
  for (let i = 0, j = x.length - 1; i < x.length; j = i++) {
    const gap = turn && Math.abs(x[i]! - x[j]!) > turn / 2 ? Math.sign(x[i]! - x[j]!) * turn : 0;
    const cx = x[j]! + dx + gap;
    const cy = y[j]! + dy;
    const ex = x[i]! + dx;
    const ey = y[i]! + dy;
    const p = side(ax, ay, bx, by, cx, cy);
    const q = side(ax, ay, bx, by, ex, ey);
    if (p > 0 === q > 0) {
      continue;
    }
    const r = side(cx, cy, ex, ey, ax, ay);
    const t = side(cx, cy, ex, ey, bx, by);
    if (r > 0 !== t > 0 && r !== 0 && t !== 0) {
      return true;
    }
  }
  return false;
}
/** Cuts the band between two rings open, at a short line that meets no hole. */
function open(a: Loop, b: Loop, across: number, up: number, holes: Loop[]): Polygon {
  const n = a.x.length;
  const m = b.x.length;
  const pairs: { i: number; j: number; x: number; l: number }[] = [];
  for (let i = 0, every = Math.max(1, Math.floor(n / 120)); i < n; i += every) {
    let best = { i, j: 0, x: 0, l: Infinity };
    for (let j = 0; j < m; j++) {
      const d = b.x[j]! - a.x[i]!;
      const x = d - Math.round(d / across) * across;
      const l = Math.hypot(x, b.y[j]! - a.y[i]!);
      if (l < best.l) {
        best = { i, j, x: a.x[i]! + x, l };
      }
    }
    pairs.push(best);
  }
  pairs.sort((p, q) => p.l - q.l);
  const shifts = [-2, -1, 0, 1, 2].map((k) => k * across);
  const ups = up ? [-1, 0, 1].map((k) => k * up) : [0];
  const clear =
    pairs.find(({ i, j, x }) =>
      shifts.every(
        (dx) =>
          !crosses(a.x[i]!, a.y[i]!, x, b.y[j]!, a, dx, 0, across) &&
          !crosses(a.x[i]!, a.y[i]!, x, b.y[j]!, b, dx, 0, across) &&
          holes.every((h) => ups.every((dy) => !crosses(a.x[i]!, a.y[i]!, x, b.y[j]!, h, dx, dy, 0))),
      ),
    ) ?? pairs[0]!;
  const out: Polygon = { x: [], y: [], id: [] };
  const ring = (l: Loop, from: number, x0: number) => {
    let x = x0;
    let last = l.x[from]!;
    const k = l.x.length;
    for (let i = 0; i <= k; i++) {
      const at = (from + i) % k;
      let d = l.x[at]! - last;
      if (at === 0 && i) {
        d += l.wind[0] * across;
      }
      x += d;
      last = l.x[at]!;
      out.x.push(x);
      out.y.push(l.y[at]!);
      out.id.push(l.id[at]!);
    }
  };
  ring(a, clear.i, a.x[clear.i]!);
  ring(b, clear.j, clear.x + across);
  return out;
}

/** Ties holes to the polygon around them, each by a line from its rightmost corner. */
function tie(polygon: Polygon, holes: Polygon[]): Polygon {
  let { x, y, id } = polygon;
  const all = holes
    .map((h) => {
      let at = 0;
      for (let i = 1; i < h.x.length; i++) {
        if (h.x[i]! > h.x[at]!) {
          at = i;
        }
      }
      return { h, at };
    })
    .sort((p, q) => q.h.x[q.at]! - p.h.x[p.at]!);
  for (const { h, at } of all) {
    const mx = h.x[at]!;
    const my = h.y[at]!;
    const n = x.length;
    let hit = Infinity;
    let best = -1;
    // Straight to the right, where the first border is met.
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ay = y[j]!;
      const by = y[i]!;
      if (ay === by || ay > my || by < my) {
        continue;
      }
      const px = x[j]! + ((x[i]! - x[j]!) * (my - ay)) / (by - ay);
      if (px >= mx - 1e-12 * Math.abs(mx) && px < hit) {
        hit = px;
        best = x[i]! > x[j]! ? i : j;
      }
    }
    if (best < 0) {
      let least = Infinity;
      for (let i = 0; i < n; i++) {
        const d = Math.hypot(x[i]! - mx, y[i]! - my);
        if (d < least) {
          least = d;
          best = i;
        }
      }
    } else {
      // A corner inside the triangle up to that border hides it: take the one seen under the smallest angle.
      const cx = x[best]!;
      const cy = y[best]!;
      const up = cy >= my;
      const s = up ? 1 : -1;
      let least = Infinity;
      let near = Infinity;
      const see = (i: number) => {
        const p = (i + n - 1) % n;
        const q = (i + 1) % n;
        const ax = x[p]!;
        const ay = y[p]!;
        const bx = x[i]!;
        const by = y[i]!;
        const ex = x[q]!;
        const ey = y[q]!;
        const one = side(ax, ay, bx, by, mx, my);
        const two = side(bx, by, ex, ey, mx, my);
        return side(ax, ay, bx, by, ex, ey) > 0 ? one > 0 && two > 0 : one > 0 || two > 0;
      };
      if (cy !== my || cx !== mx) {
        for (let i = 0; i < n; i++) {
          const px = x[i]!;
          const py = y[i]!;
          if (
            px < mx ||
            (py - my) * s < 0 ||
            side(mx, my, hit, my, px, py) * s < 0 ||
            side(hit, my, cx, cy, px, py) * s < -1e-12 * Math.abs(hit - mx) ||
            side(cx, cy, mx, my, px, py) * s < -1e-12 * Math.abs(cx - mx)
          ) {
            continue;
          }
          const angle = Math.abs(py - my) / (px - mx || 1e-300);
          const d = Math.hypot(px - mx, py - my);
          if ((angle < least - 1e-12 || (angle <= least + 1e-12 && d < near)) && see(i)) {
            least = angle;
            near = d;
            best = i;
          }
        }
      }
    }
    const k = h.x.length;
    const ring = (v: number[]) => [...v.slice(at), ...v.slice(0, at), v[at]!];
    const put = (v: number[], own: number[]) => [...v.slice(0, best + 1), ...ring(own), ...v.slice(best)];
    if (k < 1) {
      continue;
    }
    x = put(x, h.x);
    y = put(y, h.y);
    id = put(id, h.id);
  }
  return { x, y, id };
}
