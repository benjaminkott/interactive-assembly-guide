/**
 * Reads a STEP file (ISO 10303-21; AP203, AP214, AP242): its products with their names, colours and places, and their solids as triangles.
 * Everything in it is made here, without another package, and runs in Node and in a browser.
 */
import { SHEETS, SOLIDS, Shapes, type Solid } from "./solid.js";
import { Ref, StepError, StepText, type Value } from "./text.js";
import { STILL, inverse, matrix, times, upright, frame, type Matrix, type Vec } from "./vec.js";

export { StepError } from "./text.js";
export type Color = [number, number, number];
export interface StepMesh {
  name: string;
  /** red, green and blue from 0 to 1, linear as glTF has them; without a colour of its own a solid has that of most of its surface */ color: Color | null;
  /** x, y, z in millimetres, at its place in the product */ points: Float64Array;
  /** three points a triangle, against the clock seen from outside */ index: Uint32Array;
  /** how many of its faces could not be read: it has holes there */ missing: number;
  /** the same number for the copies of one solid */ shape: number;
  /** false for a sheet, a surface without an inside */ solid: boolean;
}
export interface StepNode {
  name: string;
  meshes: StepMesh[];
  children: StepNode[];
}
export interface StepModel {
  root: StepNode /** things that are left out, in words */;
  left: string[];
}

const MOST = 20000;
const NAMED: Record<string, Color> = {
  red: [1, 0, 0],
  green: [0, 1, 0],
  blue: [0, 0, 1],
  yellow: [1, 1, 0],
  magenta: [1, 0, 1],
  cyan: [0, 1, 1],
  black: [0, 0, 0],
  white: [1, 1, 1],
};
const refs = (v: Value | undefined): number[] => (v instanceof Ref ? [v.id] : Array.isArray(v) ? v.flatMap(refs) : []);
const word = (v: Value | undefined) => (typeof v === "string" ? v.trim() : "");

export function readModel(bytes: Uint8Array): StepModel {
  const text = new StepText(bytes);
  const model = new Model(text);
  return { root: model.tree(), left: model.left };
}

interface Made {
  solid: Solid;
  color: Color | null;
  shape: number;
}
interface Child {
  product: number;
  at: Matrix;
  use: number;
}

class Model {
  readonly left: string[] = [];
  readonly #colors = new Map<
    number,
    Color
  >(); /** colours that one copy alone has, by the relationship that places it */
  readonly #copies = new Map<number, Color>();
  readonly #shapes = new Map<string, Shapes>();
  readonly #solids = new Map<number, Made[]>();
  readonly #linked = new Map<number, number[]>();
  readonly #inside = new Map<number, { rep: number; at: Matrix }[]>();
  #count = 0;
  constructor(readonly text: StepText) {
    this.#paint();
  }

  tree(): StepNode {
    const t = this.text;
    const reps = new Map<number, number[]>();
    const kids = new Map<number, Child[]>();
    const below = new Set<number>();
    const used = new Set<number>();
    const into = <T>(m: Map<number, T[]>, k: number, v: T) => {
      const own = m.get(k);
      if (own) {
        own.push(v);
      } else {
        m.set(k, [v]);
      }
    };
    for (const id of t.all("SHAPE_DEFINITION_REPRESENTATION")) {
      const [of, rep] = t.args(id, "SHAPE_DEFINITION_REPRESENTATION") ?? [];
      const what = t.args(of, "PRODUCT_DEFINITION_SHAPE")?.[2];
      if (what instanceof Ref && this.#product(what.id) && rep instanceof Ref) {
        into(reps, what.id, rep.id);
      }
    }
    const uses = new Map<number, number>();
    for (const id of t.all("CONTEXT_DEPENDENT_SHAPE_REPRESENTATION")) {
      const [rel, of] = t.args(id, "CONTEXT_DEPENDENT_SHAPE_REPRESENTATION") ?? [];
      const use = t.args(of, "PRODUCT_DEFINITION_SHAPE")?.[2];
      if (rel instanceof Ref) {
        used.add(rel.id);
        if (use instanceof Ref && !uses.has(use.id)) {
          uses.set(use.id, rel.id);
        }
      }
    }
    for (const id of new Set(
      ["REPRESENTATION_RELATIONSHIP", "SHAPE_REPRESENTATION_RELATIONSHIP"].flatMap((k) => t.all(k)),
    )) {
      if (used.has(id)) {
        continue;
      }
      const a = t.args(id, "REPRESENTATION_RELATIONSHIP") ?? t.args(id, "SHAPE_REPRESENTATION_RELATIONSHIP") ?? [];
      const one = a[2];
      const two = a[3];
      if (!(one instanceof Ref && two instanceof Ref)) {
        continue;
      }
      const moved = t.args(id, "REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION");
      if (moved) {
        const at = this.#change(moved[0], one.id, two.id);
        if (at) {
          into(this.#inside, two.id, { rep: one.id, at });
        }
      } else {
        into(this.#linked, one.id, two.id);
        into(this.#linked, two.id, one.id);
      }
    }
    for (const id of t.all("NEXT_ASSEMBLY_USAGE_OCCURRENCE")) {
      const a = t.args(id, "NEXT_ASSEMBLY_USAGE_OCCURRENCE") ?? [];
      const over = a[3];
      const under = a[4];
      if (!(over instanceof Ref && under instanceof Ref) || over.id === under.id) {
        continue;
      }
      const rel = uses.get(id);
      let at: Matrix | null = STILL;
      if (rel !== undefined) {
        const r = t.args(rel, "REPRESENTATION_RELATIONSHIP") ?? t.args(rel, "SHAPE_REPRESENTATION_RELATIONSHIP");
        const by = t.args(rel, "REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION")?.[0];
        const one = refs(r?.[2])[0] ?? -1;
        const two = refs(r?.[3])[0] ?? -1;
        // The part comes first and the assembly second; some programs have it the other way round.
        const own = this.#family(reps.get(under.id) ?? []);
        const turned = !own.has(one) && own.has(two);
        at = turned ? this.#change(by, one, two, true) : this.#change(by, one, two);
      }
      if (!at) {
        this.left.push(`the place of ${this.#name(under.id) || "a part"} in ${this.#name(over.id) || "its assembly"}`);
        at = STILL;
      }
      below.add(under.id);
      into(kids, over.id, { product: under.id, at, use: id });
    }
    const all = [
      ...new Set([...t.all("PRODUCT_DEFINITION"), ...t.all("PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS")]),
    ];
    const seen = new Set<number>();
    const spent = new Set<number>();
    const grow = (product: number, at: Matrix, above: Set<number>, only: Color | null = null): StepNode => {
      if (++this.#count > MOST) {
        throw new StepError(`it has more than ${MOST} parts`);
      }
      const node: StepNode = { name: this.#name(product), meshes: [], children: [] };
      const within = new Set(above).add(product);
      seen.add(product);
      for (const rep of this.#family(reps.get(product) ?? [])) {
        spent.add(rep);
        this.#collect(rep, at, node, only, null, 0, spent);
      }
      for (const k of kids.get(product) ?? []) {
        if (!within.has(k.product)) {
          node.children.push(grow(k.product, times(at, k.at), within, this.#copies.get(uses.get(k.use) ?? -1) ?? only));
        }
      }
      return node;
    };
    let tops = all
      .filter((p) => !below.has(p))
      .map((p) => grow(p, STILL, new Set()))
      .filter(holds);
    // Files without products, and solids no product knows of.
    const loose: StepNode = { name: "", meshes: [], children: [] };
    for (const id of [...SOLIDS, ...SHEETS].flatMap((k) => t.all(k))) {
      if (this.#solids.has(id) || this.#hidden.has(id)) {
        continue;
      }
      const rep = this.#home(id);
      if (rep !== null || !tops.length) {
        if (rep !== null && spent.has(rep)) {
          continue;
        }
        if (rep !== null) {
          spent.add(rep);
          this.#collect(rep, STILL, loose, null, null, 0, spent);
        } else {
          this.#add(id, STILL, loose, 0, null, null);
        }
      }
    }
    if (loose.meshes.length) {
      tops = [...tops, loose];
    }
    const left = t.all("CSG_SOLID").length;
    if (left) {
      this.left.push(`${left} solid${left > 1 ? "s" : ""} made of blocks and balls (CSG)`);
    }
    return tops.length === 1 ? tops[0]! : { name: "", meshes: [], children: tops };
  }
  #product(id: number): boolean {
    return /^PRODUCT_DEFINITION(_WITH|$)/.test(this.text.get(id)?.type ?? "");
  }
  #name(product: number): string {
    const p = this.text.args(this.text.get(this.text.get(product)?.args[2])?.args[2], "PRODUCT");
    return word(p?.[1]) || word(p?.[0]);
  }
  /** Representations that show the same thing in the same place. */
  #family(reps: number[]): Set<number> {
    const out = new Set(reps);
    for (const r of out) {
      for (const k of this.#linked.get(r) ?? []) {
        out.add(k);
      }
    }
    return out;
  }
  #homes: Map<number, number> | null = null;
  /** The representation a solid is an item of. */
  #home(solid: number): number | null {
    if (!this.#homes) {
      this.#homes = new Map();
      for (const k of [
        "SHAPE_REPRESENTATION",
        "ADVANCED_BREP_SHAPE_REPRESENTATION",
        "FACETED_BREP_SHAPE_REPRESENTATION",
        "MANIFOLD_SURFACE_SHAPE_REPRESENTATION",
        "TESSELLATED_SHAPE_REPRESENTATION",
      ]) {
        for (const r of this.text.all(k)) {
          for (const i of refs(this.text.get(r)?.records.find((x) => x.args.length >= 3)?.args[1])) {
            if (!this.#homes.has(i)) {
              this.#homes.set(i, r);
            }
          }
        }
      }
    }
    return this.#homes.get(solid) ?? null;
  }
  readonly #hidden = new Set<number>();

  #units(rep: number): Shapes {
    const all = refs(this.#rep(rep)?.[2]).flatMap((c) => refs(this.text.args(c, "GLOBAL_UNIT_ASSIGNED_CONTEXT")?.[0]));
    let length = 1;
    let angle = 1;
    for (const u of all) {
      const size = this.#unit(u, 0);
      if (this.text.args(u, "LENGTH_UNIT")) {
        length = size * 1000;
      } else if (this.text.args(u, "PLANE_ANGLE_UNIT")) {
        angle = size;
      }
    }
    const key = `${length} ${angle}`;
    let own = this.#shapes.get(key);
    if (!own) {
      this.#shapes.set(key, (own = new Shapes(this.text, length, angle)));
    }
    return own;
  }
  /** A unit in metres or radians. */
  #unit(id: number, depth: number): number {
    const si = this.text.args(id, "SI_UNIT");
    const by = this.text.args(id, "CONVERSION_BASED_UNIT")?.[1];
    if (si) {
      return (
        {
          ".EXA.": 1e18,
          ".PETA.": 1e15,
          ".TERA.": 1e12,
          ".GIGA.": 1e9,
          ".MEGA.": 1e6,
          ".KILO.": 1e3,
          ".HECTO.": 100,
          ".DECA.": 10,
          ".DECI.": 0.1,
          ".CENTI.": 0.01,
          ".MILLI.": 1e-3,
          ".MICRO.": 1e-6,
          ".NANO.": 1e-9,
        }[String(si[0])] ?? 1
      );
    }
    const m = this.text.get(by)?.records.find((r) => r.args.length >= 2)?.args;
    const x = m?.[0];
    const n = typeof x === "number" ? x : Number(x && typeof x === "object" && "args" in x ? x.args[0] : NaN);
    const of = m?.[1];
    return depth < 5 && n > 0 && of instanceof Ref ? n * this.#unit(of.id, depth + 1) : 1;
  }
  #rep(id: number): Value[] | null {
    return (
      this.text.get(id)?.records.find((r) => /REPRESENTATION$|MODEL$/.test(r.type) && r.args.length >= 3)?.args ?? null
    );
  }
  #frame(of: Value | undefined, units: Shapes): Matrix | null {
    try {
      const op = this.text.args(of, "CARTESIAN_TRANSFORMATION_OPERATOR_3D");
      const a = this.text.args(of, "CARTESIAN_TRANSFORMATION_OPERATOR") ?? op;
      if (!a) {
        return matrix(units.frame(of));
      }
      const own = this.text.args(of, "CARTESIAN_TRANSFORMATION_OPERATOR") ? a : a.slice(a.length > 5 ? 2 : 0);
      const dir = (v: Value | undefined): Vec | null => (v instanceof Ref ? units.direction(v) : null);
      const x = dir(own[0]);
      const y = dir(own[1]);
      const z = dir(own.length > 4 ? own[4] : op?.[0]);
      const at = z
        ? frame(units.point(own[2]), z, x)
        : frame(
            units.point(own[2]),
            x && y ? [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]] : [0, 0, 1],
            x ?? [1, 0, 0],
          );
      return matrix(at, typeof own[3] === "number" && own[3] > 0 ? own[3] : 1);
    } catch (e) {
      if (e instanceof StepError || e instanceof TypeError) {
        return null;
      }
      throw e;
    }
  }
  /** The movement from the first representation into the second, or back. */
  #change(by: Value | undefined, one: number, two: number, turned = false): Matrix | null {
    const a = this.text.args(by, "ITEM_DEFINED_TRANSFORMATION");
    if (!a) {
      return by ? this.#frame(by, this.#units(two)) : STILL;
    }
    const from = this.#frame(a[2], this.#units(one));
    const to = this.#frame(a[3], this.#units(two));
    return from && to && (turned ? times(from, inverse(to)) : times(to, inverse(from)));
  }

  /** Puts the solids of a representation into a node; those of mapped ones at their place. */
  #collect(
    rep: number,
    at: Matrix,
    node: StepNode,
    only: Color | null,
    color: Color | null,
    depth: number,
    spent: Set<number>,
  ): void {
    if (++this.#count > 10 * MOST) {
      throw new StepError("it is nested without end");
    }
    if (depth > 20) {
      return;
    }
    const a = this.#rep(rep);
    const units = this.#units(rep);
    const own = this.#colors.get(rep) ?? color;
    for (const id of refs(a?.[1])) {
      const e = this.text.get(id);
      if (!e) {
        continue;
      }
      if (e.type === "MAPPED_ITEM") {
        const map = this.text.args(e.args[1], "REPRESENTATION_MAP");
        const from = map?.[1];
        if (!(from instanceof Ref)) {
          continue;
        }
        const o = this.#frame(map![0], this.#units(from.id));
        const to = this.#frame(e.args[2], units);
        if (!o || !to) {
          this.left.push("a copy without its place");
          continue;
        }
        spent.add(from.id);
        this.#collect(
          from.id,
          times(at, times(to, inverse(o))),
          node,
          only,
          this.#colors.get(id) ?? own,
          depth + 1,
          spent,
        );
      } else if (SOLIDS.includes(e.type) || SHEETS.includes(e.type)) {
        this.#add(id, at, node, rep, only, own);
      }
    }
    for (const k of this.#inside.get(rep) ?? []) {
      spent.add(k.rep);
      this.#collect(k.rep, times(at, k.at), node, only, own, depth + 1, spent);
    }
  }

  #add(id: number, at: Matrix, node: StepNode, rep: number, only: Color | null, above: Color | null): void {
    const t = this.text;
    const e = t.get(id);
    if (!e) {
      return void this.left.push("a solid that can't be read");
    }
    // Triangles that only repeat a solid of the file are not needed.
    if (e.type.startsWith("TESSELLATED") && e.args[2] instanceof Ref && SOLIDS.includes(t.get(e.args[2])?.type ?? "")) {
      this.#hidden.add(id);
      return;
    }
    let made = this.#solids.get(id);
    if (!made) {
      try {
        made = this.#units(rep)
          .solids(id)
          .map((solid) => ({ solid, color: this.#colorOf(id, solid), shape: this.#shape++ }));
      } catch (x) {
        if (!(x instanceof StepError || x instanceof TypeError)) {
          throw x;
        }
        made = [];
        this.left.push(`the solid "${word(e.args[0])}", which can't be read`);
      }
      this.#solids.set(id, made);
    }
    for (const m of made) {
      this.#put(m, word(e.args[0]), at, node, only ?? m.color ?? above, SOLIDS.includes(e.type));
    }
  }
  #shape = 0;
  #size = 0;
  #put(
    { solid: { points, index, missing }, shape }: Made,
    name: string,
    at: Matrix,
    node: StepNode,
    color: Color | null,
    solid: boolean,
  ): void {
    if (++this.#count > 10 * MOST) {
      throw new StepError(`it has more than ${MOST} parts`);
    }
    if (!index.length && !missing) {
      return;
    }
    if ((this.#size += points.length + index.length) > 2e8) {
      throw new StepError("it is too large with all its copies");
    }
    const out = new Float64Array(points.length);
    for (let i = 0; i < points.length; i += 3) {
      for (let r = 0; r < 3; r++) {
        out[i + r] =
          at[4 * r]! * points[i]! + at[4 * r + 1]! * points[i + 1]! + at[4 * r + 2]! * points[i + 2]! + at[4 * r + 3]!;
      }
    }
    let turned = index;
    if (!upright(at)) {
      turned = index.slice();
      for (let i = 0; i < turned.length; i += 3) {
        turned[i + 1] = index[i + 2]!;
        turned[i + 2] = index[i + 1]!;
      }
    }
    node.meshes.push({ name, color, points: out, index: turned, missing, shape, solid });
  }

  #colorOf(id: number, solid: Solid): Color | null {
    const own =
      this.#colors.get(id) ??
      refs(this.text.get(id)!.args.slice(1))
        .map((s) => this.#colors.get(s))
        .find((c) => c) ??
      null;
    const areas = new Map<string, { c: Color; area: number }>();
    const { points: p, index: x } = solid;
    let bare = 0;
    for (const f of solid.faces) {
      let area = 0;
      for (let t = f.first * 3; t < f.last * 3 + 3; t += 3) {
        const [a, b, c] = [x[t]! * 3, x[t + 1]! * 3, x[t + 2]! * 3] as [number, number, number];
        const ux = p[b]! - p[a]!;
        const uy = p[b + 1]! - p[a + 1]!;
        const uz = p[b + 2]! - p[a + 2]!;
        const vx = p[c]! - p[a]!;
        const vy = p[c + 1]! - p[a + 1]!;
        const vz = p[c + 2]! - p[a + 2]!;
        area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      }
      const c = this.#colors.get(f.id);
      if (!c) {
        bare += area;
        continue;
      }
      const key = c.join();
      const sum = areas.get(key);
      if (sum) {
        sum.area += area;
      } else {
        areas.set(key, { c, area });
      }
    }
    const most = [...areas.values()].sort((a, b) => b.area - a.area)[0];
    return most && (!own || most.area > bare) ? most.c : own;
  }
  #paint(): void {
    const t = this.text;
    const linear = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    const known = new Map<number, Color | null>();
    // From a style down to its first colour; that of the surface comes before that of lines.
    const find = (id: number, depth: number): Color | null => {
      const e = t.get(id);
      if (!e || depth > 12) {
        return null;
      }
      const old = known.get(id);
      if (old !== undefined) {
        return old;
      }
      let c: Color | null = null;
      const rgb = t.args(id, "COLOUR_RGB");
      if (rgb) {
        const x = rgb.slice(1).filter((v) => typeof v === "number") as number[];
        c = x.length === 3 ? (x.map((v) => linear(Math.min(1, Math.max(0, v)))) as Color) : null;
      } else if (/PRE_DEFINED_COLOUR$/.test(e.type)) {
        c = NAMED[word(e.args[0]).toLowerCase()] ?? null;
      } else if (
        !/^(CURVE_STYLE|POINT_STYLE|TEXT_STYLE|SURFACE_STYLE_(BOUNDARY|PARAMETER_LINE|CONTROL_GRID|SEGMENTATION_CURVE|SILHOUETTE))/.test(
          e.type,
        )
      ) {
        for (const r of e.records) {
          for (const k of refs(r.args)) {
            if (!c) {
              c = find(k, depth + 1);
            }
          }
        }
      }
      known.set(id, c);
      return c;
    };
    for (const id of t.all("STYLED_ITEM")) {
      const a = t.args(id, "STYLED_ITEM") ?? [];
      const of = a[2];
      if (of instanceof Ref && !this.#colors.has(of.id)) {
        const c = refs(a[1])
          .map((s) => find(s, 0))
          .find((x) => x);
        if (c) {
          this.#colors.set(of.id, c);
        }
      }
    }
    for (const id of t.all("CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM")) {
      const a = t.args(id, "CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM") ?? [];
      const [of, ...more] = refs(a[4]);
      const c = refs(a[1])
        .map((s) => find(s, 0))
        .find((x) => x);
      if (of !== undefined && !more.length && c) {
        this.#copies.set(
          this.text.get(of)?.type === "CONTEXT_DEPENDENT_SHAPE_REPRESENTATION"
            ? (refs(t.get(of)!.args[0])[0] ?? -1)
            : of,
          c,
        );
      }
    }
    for (const id of t.all("OVER_RIDING_STYLED_ITEM")) {
      const a = t.args(id, "OVER_RIDING_STYLED_ITEM") ?? [];
      const over = t.get(a[3]);
      const of = a.length > 3 ? a[2] : over?.args[2];
      if (of instanceof Ref) {
        const c = refs(a[1])
          .map((s) => find(s, 0))
          .find((x) => x);
        if (c) {
          this.#colors.set(of.id, c);
        }
      }
    }
  }
}
const holds = (n: StepNode): boolean => n.meshes.length > 0 || n.children.some(holds);
