/** Surfaces: a point for u and v, and u and v for a point. The normal is the one of the standard: along u, then along v, right-handed. */
import { arc, basis, searched, steps, stretch, type Curve, type Fine } from "./curves.js";
import { add, cross, dot, far, long, place, sub, unit, within, type Frame, type Vec } from "./vec.js";

/** A line of the parameters that is one point in space, such as the tip of a cone. */
export interface Pole {
  of: "u" | "v";
  at: number;
  p: Vec;
}
export interface Surface {
  at(u: number, v: number): Vec;
  normal(u: number, v: number): Vec;
  near(p: Vec, hint?: [number, number]): [number, number];
  /** after how much u and v begin again; 0 where they do not */ turns: [number, number];
  /** how long one step of u and v is, about; less where the surface is straight */ scale: [number, number];
  poles: Pole[];
  /** the steps of u and v that cut it finely enough, where it is round both ways */ cell?: (
    fine: Fine,
  ) => [number, number];
  flat?: boolean;
  /** it crosses itself, so no face is all of it */ crossed?: boolean;
  /** the same surface with its poles elsewhere */ turned?: () => Surface;
}
const FULL = 2 * Math.PI;
const STRAIGHT = 0.3;

export function plane(f: Frame): Surface {
  return {
    at: (u, v) => place(f, u, v, 0),
    normal: () => f.z,
    near: (p) => {
      const [u, v] = within(f, p);
      return [u, v];
    },
    turns: [0, 0],
    scale: [1, 1],
    poles: [],
    flat: true,
  };
}
/** A cylinder, or with `slope`, the tangent of its angle, a cone. */
export function cone(f: Frame, r: number, slope = 0): Surface {
  const tip = slope ? -r / slope : 0;
  const l = Math.hypot(1, slope);
  return {
    at: (u, v) => {
      const s = r + v * slope;
      return place(f, s * Math.cos(u), s * Math.sin(u), v);
    },
    normal: (u) => sub(place(f, Math.cos(u) / l, Math.sin(u) / l, -slope / l), f.o),
    near: (p) => {
      const [x, y, z] = within(f, p);
      return [r + z * slope < 0 ? Math.atan2(-y, -x) : Math.atan2(y, x), z];
    },
    turns: [FULL, 0],
    scale: [r || 1, STRAIGHT],
    poles: slope ? [{ of: "v", at: tip, p: place(f, 0, 0, tip) }] : [],
  };
}
export function sphere(f: Frame, r: number): Surface {
  return {
    at: (u, v) => place(f, r * Math.cos(v) * Math.cos(u), r * Math.cos(v) * Math.sin(u), r * Math.sin(v)),
    normal: (u, v) => sub(place(f, Math.cos(v) * Math.cos(u), Math.cos(v) * Math.sin(u), Math.sin(v)), f.o),
    near: (p) => {
      const [x, y, z] = within(f, p);
      return [Math.atan2(y, x), Math.atan2(z, Math.hypot(x, y))];
    },
    turns: [FULL, 0],
    scale: [r, r],
    poles: [
      { of: "v", at: -Math.PI / 2, p: place(f, 0, 0, -r) },
      { of: "v", at: Math.PI / 2, p: place(f, 0, 0, r) },
    ],
    turned: () => sphere({ o: f.o, x: f.y, y: f.z, z: f.x }, r),
    cell: (fine) => [arc(r, fine), arc(r, fine)],
  };
}
export function torus(f: Frame, big: number, small: number): Surface {
  return {
    at: (u, v) => {
      const s = big + small * Math.cos(v);
      return place(f, s * Math.cos(u), s * Math.sin(u), small * Math.sin(v));
    },
    normal: (u, v) => sub(place(f, Math.cos(v) * Math.cos(u), Math.cos(v) * Math.sin(u), Math.sin(v)), f.o),
    near: (p) => {
      const [x, y, z] = within(f, p);
      const s = Math.hypot(x, y);
      const other = small > big && Math.abs(Math.hypot(s + big, z) - small) < Math.abs(Math.hypot(s - big, z) - small);
      return other ? [Math.atan2(-y, -x), Math.atan2(z, -s - big)] : [Math.atan2(y, x), Math.atan2(z, s - big)];
    },
    turns: [FULL, FULL],
    scale: [big, small],
    poles: [],
    ...(small > big && { crossed: true }),
    cell: (fine) => [arc(big + small, fine), arc(small, fine)],
  };
}
const slant = (s: Pick<Surface, "at">, u: number, v: number, a: number, b: number): Vec =>
  unit(cross(sub(s.at(u + a, v), s.at(u - a, v)), sub(s.at(u, v + b), s.at(u, v - b))));
const middle = (c: Curve): [number, number] => [
  Number.isFinite(c.from) ? c.from : -1,
  Number.isFinite(c.to) ? c.to : 1,
];

/** A curve pushed along a direction: u is the curve's, v the way. */
export function extrusion(c: Curve, d: Vec): Surface {
  const z = unit(d);
  const [a, b] = middle(c);
  const ts = [0, 0.13, 0.31, 0.5, 0.77, 1].map((k) => a + (b - a) * k);
  const o = c.at(a);
  const level = ts.every((t) => Math.abs(dot(sub(c.at(t), o), z)) < 1e-6);
  const down = (p: Vec) => add(p, z, -dot(sub(p, o), z));
  // Seen along the direction the surface is a curve; that is where the nearest point is looked for.
  const seen = level
    ? c
    : c.straight
      ? {
          near: (p: Vec) => {
            const e = down(c.at(1));
            const way = sub(e, o);
            return dot(sub(p, o), way) / (dot(way, way) || 1);
          },
        }
      : searched({
          ...c,
          at: (t) => down(c.at(t)),
          d: (t) => {
            const g = c.d(t);
            return add(g, z, -dot(g, z));
          },
          breaks: c.breaks.length > 1 ? c.breaks : ts,
        });
  const at = (u: number, v: number) => add(c.at(inside(c, u)), z, v);
  let length = 0;
  for (let i = 0; i < 16; i++) {
    length += far(c.at(a + ((b - a) * i) / 16), c.at(a + ((b - a) * (i + 1)) / 16));
  }
  return {
    at,
    normal: (u) => unit(cross(c.d(inside(c, u)), z)),
    near: (p, hint) => {
      const u = seen.near(down(p), hint && inside(c, hint[0]));
      return [u, dot(sub(p, c.at(u)), z)];
    },
    turns: [c.period, 0],
    scale: [length / (b - a) || 1, STRAIGHT],
    poles: [],
    ...(c.straight && { flat: true }),
  };
}
/** A parameter brought back to where a closed curve has it. */
function inside(c: { from: number; to: number; period: number }, t: number): number {
  return c.period
    ? t >= c.from && t <= c.to
      ? t
      : t - Math.floor((t - c.from) / c.period) * c.period
    : Math.min(c.to, Math.max(c.from, t));
}

/** A curve turned around an axis: u is the angle, v the curve's. */
export function revolution(c: Curve, f: Frame): Surface {
  const spin = (p: Vec, u: number): Vec => {
    const [x, y, z] = within(f, p);
    const s = Math.sin(u);
    const k = Math.cos(u);
    return place(f, x * k - y * s, x * s + y * k, z);
  };
  const angle = (p: Vec) => {
    const [x, y] = within(f, p);
    return Math.atan2(y, x);
  };
  const wide = (p: Vec) => {
    const [x, y] = within(f, p);
    return Math.hypot(x, y);
  };
  const [a, b] = middle(c);
  const at = (u: number, v: number) => spin(c.at(inside(c, v)), u);
  const samples = Array.from({ length: 17 }, (_, i) => c.at(a + ((b - a) * i) / 16));
  const most = Math.max(...samples.map(wide));
  const lead = angle(samples.find((p) => wide(p) > most * 0.5) ?? samples[0]!);
  let length = 0;
  for (let i = 0; i < 16; i++) {
    length += far(samples[i]!, samples[i + 1]!);
  }
  const poles = [c.from, c.to]
    .filter((v) => Number.isFinite(v) && !c.period && wide(c.at(v)) < 1e-6 * (1 + most))
    .map((v): Pole => ({ of: "v", at: v, p: c.at(v) }));
  if (c.straight) {
    const p = c.at(0);
    const d = c.d(0);
    const [x, y] = within(f, p);
    const g = within(f, add(f.o, d));
    const l = g[0] * g[0] + g[1] * g[1];
    if (l > 1e-12) {
      const v = -(x * g[0] + y * g[1]) / l;
      if (wide(c.at(v)) < 1e-6 * (1 + most)) {
        poles.push({ of: "v", at: v, p: c.at(v) });
      }
    }
  }
  const surface: Surface = {
    at,
    normal: (u, v) => {
      const t = inside(c, v);
      const p = c.at(t);
      const w = wide(p);
      if (w < 1e-7) {
        return slant(surface, u, v, 1e-3, 1e-4 * (b - a));
      }
      return unit(cross(cross(f.z, sub(spin(p, u), f.o)), sub(spin(add(f.o, c.d(t)), u), f.o)));
    },
    near(p, hint) {
      const own = angle(p);
      let best: [number, number] = [0, 0];
      let least = Infinity;
      for (const half of [0, Math.PI]) {
        let u = own - lead + half;
        let v = 0;
        for (let k = 0; k < 6; k++) {
          v = c.near(spin(p, -u), hint?.[1]);
          const q = c.at(v);
          const next = wide(q) > 1e-7 ? own - angle(q) : u;
          const step = Math.abs(Math.sin((next - u) / 2));
          if (step > 0.99) {
            break;
          }
          u = next;
          if (step < 1e-9) {
            break;
          }
        }
        const off = far(at(u, v), p);
        if (off < least - 1e-9) {
          least = off;
          best = [Math.atan2(Math.sin(u), Math.cos(u)), v];
        }
        if (off < 1e-5) {
          break;
        }
      }
      return best;
    },
    turns: [FULL, c.period],
    scale: [most || 1, c.straight ? STRAIGHT : length / (b - a) || 1],
    poles,
    ...(!c.straight && {
      cell: (fine: Fine): [number, number] => [arc(most, fine), (b - a) / (steps(c, a, b, fine).length - 1)],
    }),
  };
  return surface;
}

/** `poles`: x, y, z, weight, the first three multiplied by it; v runs fastest. */
export function patch(
  du: number,
  dv: number,
  ku: Float64Array,
  kv: Float64Array,
  nu: number,
  nv: number,
  poles: Float64Array,
): Surface {
  const U = { from: ku[du]!, to: ku[nu]!, period: 0 };
  const V = { from: kv[dv]!, to: kv[nv]!, period: 0 };
  const Nu = new Float64Array(du + 1);
  const Du = new Float64Array(du + 1);
  const Nv = new Float64Array(dv + 1);
  const Dv = new Float64Array(dv + 1);
  /** The point, and how it moves with u and with v. */
  const all = (u: number, v: number): [Vec, Vec, Vec] => {
    u = inside(U, u);
    v = inside(V, v);
    const iu = stretch(ku, du, nu, u);
    const iv = stretch(kv, dv, nv, v);
    basis(ku, du, iu, u, Nu, Du);
    basis(kv, dv, iv, v, Nv, Dv);
    let x = 0;
    let y = 0;
    let z = 0;
    let w = 0;
    let ax = 0;
    let ay = 0;
    let az = 0;
    let aw = 0;
    let bx = 0;
    let by = 0;
    let bz = 0;
    let bw = 0;
    for (let i = 0; i <= du; i++) {
      let px = 0;
      let py = 0;
      let pz = 0;
      let pw = 0;
      let qx = 0;
      let qy = 0;
      let qz = 0;
      let qw = 0;
      let k = 4 * ((iu - du + i) * nv + iv - dv);
      for (let j = 0; j <= dv; j++, k += 4) {
        const n = Nv[j]!;
        const d = Dv[j]!;
        const X = poles[k]!;
        const Y = poles[k + 1]!;
        const Z = poles[k + 2]!;
        const W = poles[k + 3]!;
        px += n * X;
        py += n * Y;
        pz += n * Z;
        pw += n * W;
        qx += d * X;
        qy += d * Y;
        qz += d * Z;
        qw += d * W;
      }
      const n = Nu[i]!;
      const d = Du[i]!;
      x += n * px;
      y += n * py;
      z += n * pz;
      w += n * pw;
      ax += d * px;
      ay += d * py;
      az += d * pz;
      aw += d * pw;
      bx += n * qx;
      by += n * qy;
      bz += n * qz;
      bw += n * qw;
    }
    x /= w;
    y /= w;
    z /= w;
    return [
      [x, y, z],
      [(ax - aw * x) / w, (ay - aw * y) / w, (az - aw * z) / w],
      [(bx - bw * x) / w, (by - bw * y) / w, (bz - bw * z) / w],
    ];
  };
  const at = (u: number, v: number) => all(u, v)[0];
  const wu = U.to - U.from;
  const wv = V.to - V.from;
  const some = [0, 0.17, 0.39, 0.5, 0.68, 0.9, 1];
  // How big it is, whether its sides meet, and which side is one point.
  let along = 0;
  let across = 0;
  const G = 9;
  for (let i = 0; i < G; i++) {
    for (let j = 0; j < G; j++) {
      const [, a, b] = all(U.from + (wu * (i + 0.5)) / G, V.from + (wv * (j + 0.5)) / G);
      along += (long(a) * wu) / (G * G);
      across += (long(b) * wv) / (G * G);
    }
  }
  const size = along + across;
  const same = 1e-6 * size + 1e-6;
  const pointed: Pole[] = [];
  for (const u of [U.from, U.to]) {
    const p = at(u, V.from);
    if (some.every((k) => far(at(u, V.from + k * wv), p) < same)) {
      pointed.push({ of: "u", at: u, p });
    }
  }
  for (const v of [V.from, V.to]) {
    const p = at(U.from, v);
    if (some.every((k) => far(at(U.from + k * wu, v), p) < same)) {
      pointed.push({ of: "v", at: v, p });
    }
  }
  if (along > same && some.every((k) => far(at(U.from, V.from + k * wv), at(U.to, V.from + k * wv)) < same)) {
    U.period = wu;
  }
  if (across > same && some.every((k) => far(at(U.from + k * wu, V.from), at(U.from + k * wu, V.to)) < same)) {
    V.period = wv;
  }
  const bound = (s: typeof U, t: number) => (s.period ? inside(s, t) : Math.min(s.to, Math.max(s.from, t)));
  const closer = (p: Vec, u: number, v: number): [number, number, number] => {
    let off = Infinity;
    let a = u;
    let b = v;
    for (let k = 0; k < 24; k++) {
      const [q, su, sv] = all(u, v);
      const r = sub(p, q);
      const o = long(r);
      if (o < off) {
        off = o;
        a = u;
        b = v;
      }
      if (o < 1e-7) {
        break;
      }
      const E = dot(su, su);
      const F = dot(su, sv);
      const H = dot(sv, sv);
      const ru = dot(r, su);
      const rv = dot(r, sv);
      const det = E * H - F * F;
      let x: number;
      let y: number;
      if (det > 1e-10 * E * H) {
        x = (ru * H - rv * F) / det;
        y = (rv * E - ru * F) / det;
      } else {
        x = E > 0 ? ru / E / 2 : 0;
        y = H > 0 ? rv / H / 2 : 0;
      }
      let nu = bound(U, u + x);
      let nv = bound(V, v + y);
      // At a border the way along it is a search of its own.
      if (!U.period && nu !== u + x && H > 0) {
        nv = bound(V, v + (rv - F * (nu - u)) / H);
      } else if (!V.period && nv !== v + y && E > 0) {
        nu = bound(U, u + (ru - F * (nv - v)) / E);
      }
      const step = Math.abs(nu - u) / wu + Math.abs(nv - v) / wv;
      u = nu;
      v = nv;
      if (step < 1e-10) {
        const l = far(at(u, v), p);
        if (l < off) {
          off = l;
          a = u;
          b = v;
        }
        break;
      }
    }
    return [a, b, off];
  };
  let grid: { u: number[]; v: number[]; p: Vec[] } | null = null;
  // Two places at least on every stretch between knots: a thread goes around many times.
  const lines = (knots: Float64Array, degree: number, count: number, most: number): number[] => {
    const k = [...new Set(knots.slice(degree, count + 1))];
    const each = Math.max(2, Math.ceil(8 / (k.length - 1)));
    const out: number[] = [];
    for (let i = 0; i < k.length - 1; i++) {
      for (let j = 0; j < each; j++) {
        out.push(k[i]! + ((k[i + 1]! - k[i]!) * j) / each);
      }
    }
    out.push(k.at(-1)!);
    const thin = Math.ceil(out.length / most);
    return thin > 1 ? out.filter((_, i) => i % thin === 0 || i === out.length - 1) : out;
  };
  return {
    at,
    normal: (u, v) => {
      const [, a, b] = all(u, v);
      const n = cross(a, b);
      const l = long(n);
      if (l > 1e-9 * long(a) * long(b) && l > 0) {
        return unit(n);
      }
      const e = 1e-3;
      return unit(
        cross(
          sub(
            at(Math.min(U.to, u + e * wu), bound(V, v + (v > V.from + wv / 2 ? -e : e) * wv)),
            at(Math.max(U.from, u - e * wu), bound(V, v + (v > V.from + wv / 2 ? -e : e) * wv)),
          ),
          sub(
            at(bound(U, u + (u > U.from + wu / 2 ? -e : e) * wu), Math.min(V.to, v + e * wv)),
            at(bound(U, u + (u > U.from + wu / 2 ? -e : e) * wu), Math.max(V.from, v - e * wv)),
          ),
        ),
      );
    },
    near(p, hint) {
      if (hint) {
        const [u, v, off] = closer(p, inside(U, hint[0]), inside(V, hint[1]));
        if (off < 1e-3) {
          return [u, v];
        }
      }
      if (!grid) {
        const u = lines(ku, du, nu, nu < nv ? 40 : 400);
        const v = lines(kv, dv, nv, nu < nv ? 400 : 40);
        grid = { u, v, p: u.flatMap((x) => v.map((y) => at(x, y))) };
      }
      const g = grid;
      const w = g.v.length;
      const offs = g.p.map((q) => far(q, p));
      const low: number[] = [];
      for (let i = 0; i < offs.length; i++) {
        const o = offs[i]!;
        const col = i % w;
        if (
          (col === 0 || offs[i - 1]! >= o) &&
          (col === w - 1 || offs[i + 1]! >= o) &&
          (offs[i - w] ?? Infinity) >= o &&
          (offs[i + w] ?? Infinity) >= o
        ) {
          low.push(i);
        }
      }
      low.sort((a, b) => offs[a]! - offs[b]!);
      let best: [number, number] = [U.from, V.from];
      let least = Infinity;
      for (const i of low.slice(0, 6)) {
        const [u, v, off] = closer(p, g.u[Math.floor(i / w)]!, g.v[i % w]!);
        if (off < least - 1e-9) {
          least = off;
          best = [u, v];
        }
        if (least < 1e-5) {
          break;
        }
      }
      return best;
    },
    turns: [U.period, V.period],
    scale: [along / wu || 1, across / wv || 1],
    poles: pointed,
  };
}
