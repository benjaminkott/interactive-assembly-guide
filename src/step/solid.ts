/** Solids out of a STEP file as triangles: shells, faces, loops and edges, and the geometry they stand on. */
import { ellipse, hyperbola, line, parabola, polyline, spline, steps, type Curve, type Fine } from "./curves.js";
import { fill, type Points } from "./face.js";
import { cone, extrusion, patch, plane, revolution, sphere, torus, type Surface } from "./surfaces.js";
import { Ref, StepError, type StepText, type Typed, type Value } from "./text.js";
import { add, cross, dot, far, frame, sub, type Frame, type Vec } from "./vec.js";

/** `color` is that of a face, where it has one of its own; `first` and `last` count triangles. */
export interface Face {
  id: number;
  first: number;
  last: number;
}
export interface Solid {
  points: Float64Array;
  index: Uint32Array;
  faces: Face[] /** faces that could not be read */;
  missing: number;
  closed: boolean;
}
export const SOLIDS = ["MANIFOLD_SOLID_BREP", "BREP_WITH_VOIDS", "FACETED_BREP", "TESSELLATED_SOLID"],
  SHEETS = ["SHELL_BASED_SURFACE_MODEL", "FACE_BASED_SURFACE_MODEL", "TESSELLATED_SHELL"];

type Edge = { id: number; along: boolean };
const refs = (v: Value | undefined): number[] =>
  Array.isArray(v) ? v.flatMap((x) => (x instanceof Ref ? [x.id] : [])) : [];
const numbers = (v: Value | undefined): number[] => {
  if (!Array.isArray(v) || !v.every((x) => Number.isFinite(x))) {
    throw new StepError("numbers");
  }
  return v as number[];
};
const number = (v: Value | undefined): number => {
  const x =
    Array.isArray(v) || v instanceof Ref || v === null || typeof v === "string" || v === undefined
      ? NaN
      : typeof v === "number"
        ? v
        : Number((v as Typed).args[0]);
  if (!Number.isFinite(x)) {
    throw new StepError("number");
  }
  return x;
};
const yes = (v: Value | undefined) => v !== ".F.";
/** A face as a shell has it. */
interface Use {
  id: number;
  flipped: boolean;
}

export class Shapes {
  readonly #points = new Map<number, Vec>();
  readonly #curves = new Map<number, Curve>();
  readonly #surfaces = new Map<number, Surface>();
  /** how many more points it may make inside faces */ room = 4e6;
  /** `length` makes millimetres of the file's unit, `angle` radians. */
  constructor(
    readonly text: StepText,
    readonly length: number,
    readonly angle: number,
  ) {}

  #kept<T>(store: Map<number, T>, of: Value | number | undefined, make: (id: number) => T): T {
    const id = of instanceof Ref ? of.id : typeof of === "number" ? of : NaN;
    let found = store.get(id);
    if (found === undefined) {
      store.set(id, (found = make(id)));
    }
    return found;
  }
  #need(of: Value | number | undefined, type: string): Value[] {
    const a = this.text.args(of, type);
    if (!a) {
      throw new StepError(type);
    }
    return a;
  }
  point(of: Value | number | undefined): Vec {
    return this.#kept(this.#points, of, (id) => {
      const c = numbers(this.#need(id, "CARTESIAN_POINT")[1]);
      return [(c[0] ?? 0) * this.length, (c[1] ?? 0) * this.length, (c[2] ?? 0) * this.length];
    });
  }
  direction(of: Value | number | undefined): Vec {
    const c = numbers(this.#need(of, "DIRECTION")[1]);
    return [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0];
  }
  frame(of: Value | number | undefined): Frame {
    const placement = this.text.args(of, "AXIS2_PLACEMENT_3D");
    const a = placement ?? this.#need(of, "AXIS1_PLACEMENT");
    const z: Vec = a[2] ? this.direction(a[2]) : [0, 0, 1];
    let x = a[3] ? this.direction(a[3]) : null;
    if (placement && !x) {
      // STEP first_proj_axis projects world X onto the plane, or world Y when Z is parallel to X.
      x = z[1] === 0 && z[2] === 0 ? [0, 1, 0] : [1, 0, 0];
    }
    return frame(this.point(a[1]), z, x);
  }

  curve(of: Value | number | undefined, depth = 0): Curve {
    if (depth > 20) {
      throw new StepError("curve");
    }
    return this.#kept(this.#curves, of, (id) => this.#curve(id, depth));
  }
  #curve(id: number, depth: number): Curve {
    const e = this.text.get(id);
    if (!e) {
      throw new StepError("curve");
    }
    const a = e.args;
    const mm = this.length;
    switch (e.type) {
      case "LINE":
        return line(this.point(a[1]), this.direction(this.#need(a[2], "VECTOR")[1]));
      case "CIRCLE": {
        const r = number(a[2]) * mm;
        return ellipse(this.frame(a[1]), r, r);
      }
      case "ELLIPSE":
        return ellipse(this.frame(a[1]), number(a[2]) * mm, number(a[3]) * mm);
      case "HYPERBOLA":
        return hyperbola(this.frame(a[1]), number(a[2]) * mm, number(a[3]) * mm);
      case "PARABOLA":
        return parabola(this.frame(a[1]), number(a[2]) * mm);
      case "POLYLINE":
        return polyline(refs(a[1]).map((p) => this.point(p)));
      case "SURFACE_CURVE":
      case "SEAM_CURVE":
      case "INTERSECTION_CURVE":
      case "BOUNDED_SURFACE_CURVE":
        return this.curve(a[1], depth + 1);
      case "TRIMMED_CURVE": {
        const [from, to, base] = this.#trimmed(id, depth);
        if (base.straight || !base.period) {
          return {
            ...base,
            from: Math.min(from, to),
            to: Math.max(from, to),
            breaks: [
              Math.min(from, to),
              ...base.breaks.filter((t) => t > Math.min(from, to) && t < Math.max(from, to)),
              Math.max(from, to),
            ],
          };
        }
        return base;
      }
      case "COMPOSITE_CURVE": {
        const all: Vec[] = [];
        for (const s of refs(a[1])) {
          const seg = this.#need(s, "COMPOSITE_CURVE_SEGMENT");
          const own = this.text.args(seg[2], "TRIMMED_CURVE") ? this.#trimmed((seg[2] as Ref).id, depth) : null;
          const c = own?.[2] ?? this.curve(seg[2], depth + 1);
          const [t0, t1] = own ?? [c.from, c.to];
          let p = steps(c, t0, t1, { off: 0.01, turn: 0.1 }).map((t) => c.at(inside(c, t)));
          if (!yes(seg[1])) {
            p = p.reverse();
          }
          all.push(...(all.length && far(all.at(-1)!, p[0]!) < 1e-4 ? p.slice(1) : p));
        }
        if (all.length < 2) {
          throw new StepError("curve");
        }
        return polyline(all);
      }
    }
    const basic =
      this.text.args(id, "B_SPLINE_CURVE") ??
      (/^(B_SPLINE|BEZIER|UNIFORM|QUASI_UNIFORM)_?(CURVE|CURVE_WITH_KNOTS)$/.test(e.type) ? a.slice(1) : null);
    if (!basic) {
      throw new StepError(e.type || "curve");
    }
    const degree = number(basic[0]);
    const own = refs(basic[1]).map((p) => this.point(p));
    const weights = this.text.args(id, "RATIONAL_B_SPLINE_CURVE")?.[0];
    const k = e.type === "B_SPLINE_CURVE_WITH_KNOTS" ? a.slice(6) : this.text.args(id, "B_SPLINE_CURVE_WITH_KNOTS");
    return spline(
      degree,
      knots(degree, own.length, k?.[0], k?.[1], e.type || e.records.map((r) => r.type).join()),
      weighted(own, weights ? numbers(weights) : null),
    );
  }
  /** Where a trimmed curve begins and ends on the curve below it, in its own direction. */
  #trimmed(id: number, depth: number): [number, number, Curve] {
    const a = this.#need(id, "TRIMMED_CURVE");
    const base = this.curve(a[1], depth + 1);
    const type = this.text.get(a[1])?.type;
    const forward = yes(a[4]);
    const at = (v: Value | undefined): number => {
      const all = Array.isArray(v) ? v : [];
      const p = all.find((x) => x instanceof Ref);
      if (p) {
        return base.near(this.point(p));
      }
      const t = number(all[0]);
      return type === "LINE"
        ? t * number(this.#need(this.text.args(a[1], "LINE")![2], "VECTOR")[2]) * this.length
        : /CIRCLE|ELLIPSE/.test(type ?? "")
          ? t * this.angle
          : t;
    };
    const t0 = at(a[2]);
    let t1 = at(a[3]);
    if (base.period) {
      const p = base.period;
      const d = forward ? t1 - t0 : t0 - t1;
      const on = d - Math.floor(d / p + 1e-9) * p;
      t1 = t0 + (forward ? 1 : -1) * (on > 1e-9 ? on : p);
    }
    return [t0, t1, base];
  }

  surface(of: Value | number | undefined, depth = 0): Surface {
    if (depth > 20) {
      throw new StepError("surface");
    }
    return this.#kept(this.#surfaces, of, (id) => this.#surface(id, depth));
  }
  #surface(id: number, depth: number): Surface {
    const e = this.text.get(id);
    if (!e) {
      throw new StepError("surface");
    }
    const a = e.args;
    const mm = this.length;
    switch (e.type) {
      case "PLANE":
        return plane(this.frame(a[1]));
      case "CYLINDRICAL_SURFACE":
        return cone(this.frame(a[1]), number(a[2]) * mm);
      case "CONICAL_SURFACE":
        return cone(this.frame(a[1]), number(a[2]) * mm, Math.tan(number(a[3]) * this.angle));
      case "SPHERICAL_SURFACE":
        return sphere(this.frame(a[1]), number(a[2]) * mm);
      case "TOROIDAL_SURFACE":
      case "DEGENERATE_TOROIDAL_SURFACE":
        return torus(this.frame(a[1]), number(a[2]) * mm, number(a[3]) * mm);
      case "SURFACE_OF_LINEAR_EXTRUSION":
        return extrusion(this.curve(a[1]), this.direction(this.#need(a[2], "VECTOR")[1]));
      case "SURFACE_OF_REVOLUTION":
        return revolution(this.curve(a[1]), this.frame(a[2]));
      case "RECTANGULAR_TRIMMED_SURFACE":
      case "CURVE_BOUNDED_SURFACE":
        return this.surface(a[1], depth + 1);
      case "OFFSET_SURFACE":
        return offset(this.surface(a[1], depth + 1), number(a[2]) * mm);
    }
    const basic =
      this.text.args(id, "B_SPLINE_SURFACE") ??
      (/^(B_SPLINE|BEZIER|UNIFORM|QUASI_UNIFORM)_SURFACE(_WITH_KNOTS)?$/.test(e.type) ? a.slice(1) : null);
    if (!basic || !Array.isArray(basic[2])) {
      throw new StepError(e.type || "surface");
    }
    const du = number(basic[0]);
    const dv = number(basic[1]);
    const rows = basic[2].map((r) => refs(r).map((p) => this.point(p)));
    const nu = rows.length;
    const nv = rows[0]?.length ?? 0;
    if (rows.some((r) => r.length !== nv)) {
      throw new StepError("surface");
    }
    const weights = this.text.args(id, "RATIONAL_B_SPLINE_SURFACE")?.[0];
    const k = e.type === "B_SPLINE_SURFACE_WITH_KNOTS" ? a.slice(8) : this.text.args(id, "B_SPLINE_SURFACE_WITH_KNOTS");
    const kind = e.type || e.records.map((r) => r.type).join();
    return patch(
      du,
      dv,
      knots(du, nu, k?.[0], k?.[2], kind),
      knots(dv, nv, k?.[1], k?.[3], kind),
      nu,
      nv,
      weighted(rows.flat(), Array.isArray(weights) ? weights.flatMap((w) => numbers(w)) : null),
    );
  }

  /** A solid or a sheet as triangles. It is several where a file calls solids beside the first one its hollows. */
  solids(id: number): Solid[] {
    const e = this.text.get(id)!;
    if (e.type.startsWith("TESSELLATED")) {
      return [this.#tessellated(id)];
    }
    if (!/^(MANIFOLD_SOLID_BREP|BREP_WITH_VOIDS|FACETED_BREP)$/.test(e.type)) {
      return [
        this.#shells(
          (Array.isArray(e.args[1]) ? e.args[1] : []).flatMap((s) => this.#faces(s)),
          false,
        ),
      ];
    }
    const outer = this.#shells(this.#faces(e.args[1]!), true);
    const hollow: Solid[] = [];
    const own: Solid[] = [];
    if (e.type === "BREP_WITH_VOIDS") {
      for (const v of refs(e.args[2])) {
        const made = this.#shells(this.#faces(v), true);
        (!made.index.length || holds(outer, made) ? hollow : own).push(made);
      }
    }
    return [hollow.reduce(hollowed, outer), ...own];
  }
  #faces(of: Value | number, flipped = false, depth = 0): Use[] {
    const s = this.text.get(of);
    if (!s || depth > 10) {
      throw new StepError("one of its solids has no surface");
    }
    if (/^ORIENTED_(CLOSED_SHELL|OPEN_SHELL|FACE)$/.test(s.type)) {
      return this.#faces(s.args[2]!, flipped !== !yes(s.args[3]), depth + 1);
    }
    return depth < 3 && /SHELL$|CONNECTED_FACE_SET$/.test(s.type)
      ? refs(s.args[1]).flatMap((f) => this.#faces(f, flipped, depth + 1))
      : [{ id: s.id, flipped }];
  }
  #shells(faces: Use[], closed: boolean): Solid {
    const work = new Faces(
      this,
      faces.map((f) => f.id),
    );
    const index: number[] = [];
    const out: Face[] = [];
    let missing = 0;
    for (const f of faces) {
      const count = work.points.length;
      let own: number[] | null = null;
      try {
        own = work.triangles(f.id);
      } catch (e) {
        if (!(e instanceof StepError || e instanceof TypeError || e instanceof RangeError)) {
          throw e;
        }
      }
      if (!own || own.some((i) => !Number.isFinite(work.points[i]![0] + work.points[i]![1] + work.points[i]![2]))) {
        missing++;
        work.points.length = Math.max(count, work.kept);
        continue;
      }
      const first = index.length / 3;
      for (let t = 0; t < own.length; t += 3) {
        index.push(own[t]!, own[t + (f.flipped ? 2 : 1)]!, own[t + (f.flipped ? 1 : 2)]!);
      }
      if (own.length) {
        out.push({ id: f.id, first, last: index.length / 3 - 1 });
      }
    }
    return finish(work.points, index, out, missing, closed && !missing);
  }

  #tessellated(id: number): Solid {
    const points: Vec[] = [];
    const index: number[] = [];
    const faces: Face[] = [];
    const lists = new Map<number, number>();
    let missing = 0;
    for (const f of refs(this.text.get(id)!.args[1])) {
      const e = this.text.get(f);
      const a = e?.args ?? [];
      const complex = e?.type.startsWith("COMPLEX_");
      if (!e || !/TRIANGULATED_(FACE|SURFACE_SET)$/.test(e.type)) {
        if (!/EDGE|VERTEX/.test(e?.type ?? "")) {
          missing++;
        }
        continue;
      }
      const list = (a[1] as Ref).id;
      let base = lists.get(list);
      if (base === undefined) {
        const all = this.#need(list, "COORDINATES_LIST");
        base = points.length;
        lists.set(list, base);
        for (const p of all.at(-1) as Value[]) {
          const c = numbers(p);
          points.push([c[0]! * this.length, c[1]! * this.length, c[2]! * this.length]);
        }
      }
      const face = e.type.endsWith("FACE");
      const named = a[face ? 5 : 4];
      const map = Array.isArray(named) && named.length ? numbers(named) : null;
      const at = (i: number) => base! + (map ? map[i - 1]! : i) - 1;
      const first = index.length / 3;
      const put = (i: number, j: number, k: number) => {
        const t = [at(i), at(j), at(k)];
        if (t.every((n) => n >= base! && n < points.length) && t[0] !== t[1] && t[1] !== t[2] && t[2] !== t[0]) {
          index.push(...t);
        }
      };
      const rest = a.slice(face ? 6 : 5);
      if (!complex) {
        for (const t of rest[0] as Value[]) {
          const [i, j, k] = numbers(t);
          put(i!, j!, k!);
        }
      } else {
        for (const s of (rest[0] ?? []) as Value[]) {
          const n = numbers(s);
          for (let i = 2; i < n.length; i++) {
            if (i % 2) {
              put(n[i - 1]!, n[i - 2]!, n[i]!);
            } else {
              put(n[i - 2]!, n[i - 1]!, n[i]!);
            }
          }
        }
        for (const s of (rest[1] ?? []) as Value[]) {
          const n = numbers(s);
          for (let i = 2; i < n.length; i++) {
            put(n[0]!, n[i - 1]!, n[i]!);
          }
        }
      }
      if (index.length / 3 > first) {
        faces.push({ id: f, first, last: index.length / 3 - 1 });
      }
    }
    return finish(points, index, faces, missing, this.text.get(id)!.type === "TESSELLATED_SOLID");
  }
}

/** The faces of one solid. They share the points of their edges, so that no gap is left between them. */
class Faces {
  readonly points: Points = []; /** points up to here belong to edges */
  kept = 0;
  readonly #edges = new Map<number, number[]>();
  readonly #vertices = new Map<number, number>();
  readonly #places = new Map<string, number>();
  readonly #same = new Map<string, number[][]>();
  readonly #names = new Map<number[], number>();
  readonly fine: Fine;
  constructor(
    readonly shapes: Shapes,
    faces: number[],
  ) {
    const low: Vec = [Infinity, Infinity, Infinity];
    const high: Vec = [-Infinity, -Infinity, -Infinity];
    const text = shapes.text;
    for (const f of faces) {
      for (const b of refs(text.get(f)?.args[1])) {
        for (const o of refs(text.args(text.get(b)?.args[1], "EDGE_LOOP")?.[1])) {
          for (const k of [1, 2]) {
            const v = text.args(text.args(text.args(o, "ORIENTED_EDGE")?.[3], "EDGE_CURVE")?.[k], "VERTEX_POINT");
            if (v) {
              try {
                const p = shapes.point(v[1]);
                for (const i of [0, 1, 2] as const) {
                  low[i] = Math.min(low[i], p[i]);
                  high[i] = Math.max(high[i], p[i]);
                }
              } catch {
                /* said where the face is read */
              }
            }
          }
        }
      }
    }
    const size = far(low, high);
    this.fine = {
      off: !(size > 0 && size < Infinity) ? 0.1 : size < 15 ? size / 150 : Math.max(0.1, size / 2000),
      turn: Math.PI / 12,
    };
  }
  #place(p: Vec): number {
    const key = p.map((x) => Math.round(x * 1e4)).join();
    let at = this.#places.get(key);
    if (at === undefined) {
      this.#places.set(key, (at = this.points.push(p) - 1));
    }
    return at;
  }
  #vertex(of: Value | undefined): number {
    const id = (of as Ref).id;
    let at = this.#vertices.get(id);
    if (at === undefined) {
      const v = this.shapes.text.args(id, "VERTEX_POINT");
      if (!v) {
        throw new StepError("vertex");
      }
      this.#vertices.set(id, (at = this.#place(this.shapes.point(v[1]))));
    }
    return at;
  }

  /** The points of an edge, made once. An edge that is there already under another number is that one. */
  #edge(id: number): number[] {
    const known = this.#edges.get(id);
    if (known) {
      return known;
    }
    const a = this.shapes.text.args(id, "EDGE_CURVE");
    if (!a) {
      throw new StepError("edge");
    }
    const v0 = this.#vertex(a[1]);
    const v1 = this.#vertex(a[2]);
    const p0 = this.points[v0]!;
    const p1 = this.points[v1]!;
    const c = this.shapes.curve(a[3]);
    const forward = yes(a[4]);
    let t0: number;
    let t1: number;
    if (v0 === v1) {
      if (c.period) {
        t0 = c.near(p0);
        t1 = t0 + (forward ? c.period : -c.period);
      } else {
        t0 = t1 = c.straight ? 0 : c.near(p0);
      }
    } else {
      t0 = c.near(p0);
      t1 = c.near(p1);
      if (c.period) {
        const slack = 1e-6 * c.period;
        if (
          forward
            ? t1 < t0 - slack || (t1 <= t0 && far(p0, p1) > 1e-3)
            : t1 > t0 + slack || (t1 >= t0 && far(p0, p1) > 1e-3)
        ) {
          t1 += forward ? c.period : -c.period;
        }
        if (Math.abs(t1 - t0) > c.period * (1 + 1e-9)) {
          t1 += forward ? -c.period : c.period;
        }
      }
    }
    const inner = steps(c, t0, t1, this.fine)
      .slice(1, -1)
      .map((t) => c.at(inside(c, t)));
    if (inner.some((p) => !Number.isFinite(p[0] + p[1] + p[2]))) {
      throw new StepError("edge");
    }
    const key = v0 < v1 ? `${v0} ${v1}` : `${v1} ${v0}`;
    const others = this.#same.get(key) ?? [];
    this.#same.set(key, others);
    for (const o of others) {
      const half = (q: Vec[]) => q[q.length >> 1];
      const m = half(inner);
      const way = o.map((i) => this.points[i]!);
      if (o.length === inner.length + 2 && (!m || way.some((q) => far(q, m) < 1e-3))) {
        const run =
          o[0] === v0 && (v0 !== v1 || !inner.length || far(way[1]!, inner[0]!) < 1e-3) ? o : [...o].reverse();
        this.#edges.set(id, run);
        this.#names.set(run, this.#names.get(o)!);
        return run;
      }
    }
    const out = [v0, ...inner.map((p) => this.points.push(p) - 1), v1];
    this.kept = this.points.length;
    others.push(out);
    this.#edges.set(id, out);
    this.#names.set(out, id);
    return out;
  }

  triangles(id: number): number[] | null {
    const text = this.shapes.text;
    const f = text.get(id);
    if (!f || !/^(ADVANCED_FACE|FACE_SURFACE|FACE)$/.test(f.type)) {
      throw new StepError("face");
    }
    const loops: number[][] = [];
    let edged = false;
    for (const b of refs(f.args[1])) {
      const bound = text.get(b)!;
      const forward = yes(bound.args[2]);
      const loop = text.get(bound.args[1])!;
      if (loop.type === "VERTEX_LOOP") {
        continue;
      }
      if (loop.type === "POLY_LOOP") {
        const own = refs(loop.args[1])
          .map((p) => this.#place(this.shapes.point(p)))
          .filter((p, i, all) => p !== all[(i + 1) % all.length]);
        this.kept = this.points.length;
        loops.push(forward ? own : own.reverse());
        continue;
      }
      if (loop.type !== "EDGE_LOOP") {
        throw new StepError("loop");
      }
      let edges = refs(loop.args[1]).map((o): Edge => {
        const a = text.args(o, "ORIENTED_EDGE");
        if (!a) {
          throw new StepError("edge");
        }
        return { id: (a[3] as Ref).id, along: yes(a[4]) };
      });
      if (!forward) {
        edges = edges.reverse().map((e) => ({ id: e.id, along: !e.along }));
      }
      const runs = edges
        .map((e) => {
          const p = this.#edge(e.id);
          return { name: this.#names.get(p)!, p: e.along ? p : [...p].reverse() };
        })
        .filter((r) => r.p.length > 2 || r.p[0] !== r.p[1]);
      edged ||=
        new Set(edges.map((e) => e.id)).size > 1 && new Set(runs.map((r) => r.name)).size === 1 && runs.length === 2;
      for (const ring of apart(runs)) {
        const own = ring.flatMap((r) => r.p.slice(0, -1));
        if (own.length > 1) {
          for (const [i, r] of ring.entries()) {
            if (r.p.at(-1) !== ring[(i + 1) % ring.length]!.p[0]) {
              throw new StepError("loop");
            }
          }
          loops.push(...simple(own));
        }
      }
    }
    this.kept = this.points.length;
    if (!loops.length && edged) {
      return []; // so thin that its two edges are one line
    }
    const surface =
      f.type === "FACE" ? plane(facing(loops[0]!.map((i) => this.points[i]!))) : this.shapes.surface(f.args[2]);
    if (surface.flat && !loops.length) {
      return null;
    }
    const seen = loops.filter((l) => l.length > 2 || surface.turns[0]);
    if (!seen.length && loops.length) {
      return [];
    }
    const before = this.points.length;
    const room = Math.min(60000, this.shapes.room);
    if (loops.reduce((n, l) => n + l.length, 0) > 50000) {
      return null;
    }
    const out = fill(
      surface,
      loops.filter((l) => l.length > 2 || surface.turns[0]),
      this.points,
      f.type === "FACE" || yes(f.args[3]),
      this.fine,
      room,
    );
    this.shapes.room -= this.points.length - before;
    return out;
  }
}

type Run = { name: number; p: number[] };
/** An edge that a loop runs along in both directions is a seam or a cut, no border: without it the loop falls into two. */
function apart(runs: Run[]): Run[][] {
  const seen = new Map<number, number>();
  for (const [j, r] of runs.entries()) {
    const i = seen.get(r.name);
    if (
      i !== undefined &&
      runs[i]!.p[0] === r.p.at(-1) &&
      runs[i]!.p.at(-1) === r.p[0] &&
      runs[i]!.p[1] === r.p.at(-2) &&
      (r.p.length > 2 || r.p[0] !== r.p[1])
    ) {
      return [...apart(runs.slice(i + 1, j)), ...apart([...runs.slice(j + 1), ...runs.slice(0, i)])];
    }
    seen.set(r.name, j);
  }
  return runs.length ? [runs] : [];
}
/** A loop that comes by one point twice, as where a hole touches the border, is two loops. */
function simple(loop: number[]): number[][] {
  const out: number[][] = [];
  const way: number[] = [];
  const at = new Map<number, number>();
  for (const id of loop) {
    const i = at.get(id);
    if (i !== undefined) {
      const ring = way.splice(i);
      for (const k of ring) {
        at.delete(k);
      }
      out.push(ring);
    }
    at.set(id, way.length);
    way.push(id);
  }
  return [...out, way].filter((l) => l.length > 1);
}
/** The plane of a polygon. */
function facing(p: Vec[]): Frame {
  let n: Vec = [0, 0, 0];
  for (let i = 1; i < p.length - 1; i++) {
    n = add(n, cross(sub(p[i]!, p[0]!), sub(p[i + 1]!, p[0]!)));
  }
  return frame(p[0]!, n);
}
function inside(c: Curve, t: number): number {
  return c.period
    ? t > c.to
      ? t - Math.ceil((t - c.to) / c.period) * c.period
      : t < c.from
        ? t + Math.ceil((c.from - t) / c.period) * c.period
        : t
    : t;
}

/** Knots written out, each as often as it counts; those a file leaves out as the standard says. */
function knots(
  degree: number,
  count: number,
  often: Value | undefined,
  at: Value | undefined,
  type: string,
): Float64Array {
  if (!Number.isInteger(degree) || degree < 1 || degree > 40 || count <= degree) {
    throw new StepError("spline");
  }
  const out: number[] = [];
  if (Array.isArray(often) && Array.isArray(at)) {
    const n = numbers(often);
    const k = numbers(at);
    for (let i = 0; i < k.length; i++) {
      for (let j = 0; j < Math.min(n[i] ?? 0, count); j++) {
        out.push(k[i]!);
      }
    }
  } else if (/QUASI_UNIFORM/.test(type)) {
    for (let i = 0; i <= count + degree; i++) {
      out.push(Math.min(count - degree, Math.max(0, i - degree)));
    }
  } else if (/BEZIER/.test(type)) {
    for (let i = 0; i <= count + degree; i++) {
      out.push(Math.min((count - 1) / degree, Math.max(0, Math.ceil(i / degree - 1e-9) - 1)));
    }
  } else if (/UNIFORM/.test(type)) {
    for (let i = 0; i <= count + degree; i++) {
      out.push(i - degree);
    }
  }
  if (
    out.length !== count + degree + 1 ||
    out.some((k, i) => i > 0 && k < out[i - 1]!) ||
    !(out[count]! > out[degree]!)
  ) {
    throw new StepError("spline");
  }
  return Float64Array.from(out);
}
function weighted(points: Vec[], weights: number[] | null): Float64Array {
  if (weights && (weights.length !== points.length || weights.some((w) => !(w > 0)))) {
    throw new StepError("spline");
  }
  const out = new Float64Array(4 * points.length);
  points.forEach((p, i) => {
    const w = weights?.[i] ?? 1;
    out.set([p[0] * w, p[1] * w, p[2] * w, w], 4 * i);
  });
  return out;
}
/** A surface at a distance from another. */
function offset(s: Surface, d: number): Surface {
  const at = (u: number, v: number) => add(s.at(u, v), s.normal(u, v), d);
  return {
    ...s,
    at,
    turned: undefined,
    poles: s.poles.map((p) => ({ ...p, p: p.of === "u" ? at(p.at, 0) : at(0, p.at) })),
    near(p, hint) {
      let uv = s.near(p, hint);
      for (let k = 0; k < 8; k++) {
        const q = at(...uv);
        if (far(q, p) < 1e-6) {
          break;
        }
        uv = s.near(add(p, s.normal(...uv), -d), uv);
      }
      return uv;
    },
  };
}

/** Whether a solid lies inside another: from each of its corners a line to one side leaves the other an odd number of times. */
function holds(a: Solid, b: Solid): boolean {
  const d: Vec = [0.5377, 0.6121, 0.5798];
  const { points: p, index: x } = a;
  const at = (i: number): Vec => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!];
  const count = b.points.length / 3;
  for (let k = 0; k < 12; k++) {
    const i = 3 * Math.floor((k * count) / 12);
    const o: Vec = [b.points[i]!, b.points[i + 1]!, b.points[i + 2]!];
    let hits = 0;
    for (let t = 0; t < x.length; t += 3) {
      const v = at(x[t]!);
      const e = sub(at(x[t + 1]!), v);
      const f = sub(at(x[t + 2]!), v);
      const h = cross(d, f);
      const det = dot(e, h);
      if (Math.abs(det) < 1e-14) {
        continue;
      }
      const s = sub(o, v);
      const u = dot(s, h) / det;
      const q = cross(s, e);
      const w = dot(d, q) / det;
      if (u >= 0 && w >= 0 && u + w <= 1 && dot(f, q) / det > 0) {
        hits++;
      }
    }
    if (hits % 2 === 0) {
      return false;
    }
  }
  return true;
}
/** A solid with another one taken out of its inside. */
function hollowed(a: Solid, b: Solid): Solid {
  const points = new Float64Array(a.points.length + b.points.length);
  const index = new Uint32Array(a.index.length + b.index.length);
  const start = a.points.length / 3;
  const first = a.index.length / 3;
  points.set(a.points);
  points.set(b.points, a.points.length);
  index.set(a.index);
  for (let t = 0; t < b.index.length; t += 3) {
    index[a.index.length + t] = b.index[t]! + start;
    index[a.index.length + t + 1] = b.index[t + 2]! + start;
    index[a.index.length + t + 2] = b.index[t + 1]! + start;
  }
  return {
    points,
    index,
    faces: [...a.faces, ...b.faces.map((f) => ({ ...f, first: f.first + first, last: f.last + first }))],
    missing: a.missing + b.missing,
    closed: a.closed && b.closed,
  };
}

/** Only the points in use, and all faces outwards. */
function finish(points: Vec[], index: number[], faces: Face[], missing: number, closed: boolean): Solid {
  if (closed && index.length) {
    const o = points[index[0]!]!;
    let volume = 0;
    for (let t = 0; t < index.length; t += 3) {
      volume += dot(sub(points[index[t]!]!, o), cross(sub(points[index[t + 1]!]!, o), sub(points[index[t + 2]!]!, o)));
    }
    if (volume < 0) {
      for (let t = 0; t < index.length; t += 3) {
        const k = index[t + 1]!;
        index[t + 1] = index[t + 2]!;
        index[t + 2] = k;
      }
    }
  }
  const place = new Int32Array(points.length).fill(-1);
  const used: number[] = [];
  const out = Uint32Array.from(index, (i) => {
    if (place[i]! < 0) {
      place[i] = used.length / 3;
      used.push(...points[i]!);
    }
    return place[i]!;
  });
  return { points: Float64Array.from(used), index: out, faces, missing, closed };
}
