/** A STEP assembly as a GLB for a guide: every solid a named, coloured part at its place in the finished product. */
import { GuideError } from "./format.js";
import { StepError, readModel, type StepMesh, type StepNode } from "./step/model.js";

export interface StepResult {
  glb: Uint8Array;
  /** the parts' ids, in the file's order */ parts: string[];
  /** how many different shapes they have */ shapes: number;
  /** parts whose solids have no name in the file */ unnamed: string[];
  /** bought things and the like: one product of several solids, which stays together */ products: {
    id: string;
    parts: string[];
  }[];
  /** parts with faces that could not be read, which have holes there, and how many */ missing: {
    id: string;
    faces: number;
  }[];
  /** what else is left out, in words */ left: string[];
}
interface Solid {
  mesh: StepMesh;
  id: string;
  label: string;
  product: string | null /** the assembly it is part of, by its number in the file */;
  leaf: number;
}

/** What CAD programs write where nobody gave a name. */
const NAMELESS =
  /^(|solid|shell|compound|compsolid|body|part|product|assembly|unnamed|none|noname|open cascade.*|(solid|body|part|shape|component)[ _.-]?\d*)$/i;
/** "Kopf/Fuß v12" becomes "kopf-fuss": letters, digits and hyphens are the same in every program that reads the file. */
export function partId(name: string): string {
  const plain = tidy(name)
    .replace(/ß/g, "ss")
    .replace(/[øØ]/g, "o")
    .replace(/[æÆ]/g, "ae")
    .replace(/[łŁ]/g, "l")
    .replace(/×/g, "x")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return plain.length <= 40
    ? plain
    : plain
        .slice(0, 41)
        .replace(/-[^-]*$/, "")
        .slice(0, 40);
}
/** A name without what only the CAD program needs: a version, a file's ending, underscores. */
const tidy = (name: string) =>
  name
    .trim()
    .replace(/\.(step|stp|sldprt|sldasm|ipt|iam|prt|asm|f3d)$/i, "")
    .replace(/\s+v\d+$/i, "")
    .replace(/_+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** What SolidWorks calls a body: the last thing that was done to it. */
const DONE =
  /^((cut|boss|base)-(extrude|sweep|revolve|loft)|extrude|revolve|sweep|loft|fillet|chamfer|imported|mirror|[lc]ir?pattern|split|combine|shell|thread|body-[a-z/]+)[ -]?\d*(\[\d+\])*$/i;
/** What stands right below the product as a whole: a part, or an assembly with all that is in it. */
interface Leaf {
  name: string;
  meshes: { mesh: StepMesh; name: string }[];
}
function leavesOf(root: StepNode): Leaf[] {
  let top = root;
  while (!top.meshes.length && top.children.length === 1) {
    top = top.children[0]!;
  }
  // A solid that is all of its product is called like that.
  const own = (n: StepNode) =>
    n.meshes.map((mesh) => ({
      mesh,
      name:
        n.meshes.length === 1 && !NAMELESS.test(n.name.trim()) ? n.name : DONE.test(mesh.name.trim()) ? "" : mesh.name,
    }));
  const within = (n: StepNode): Leaf["meshes"] => [...own(n), ...n.children.flatMap(within)];
  return [
    { name: top.name, meshes: own(top) },
    ...top.children.map((n) => ({ name: n.name, meshes: within(n) })),
  ].filter((l) => l.meshes.length);
}

/** Every solid with what it is called. Solids without names that are one product in the file, such as the insides of a motor, are named after it. */
function solids(root: StepNode): { all: Solid[]; assembly: (leaf: number) => { id: string; label: string } } {
  const leaves = leavesOf(root);
  const out: { mesh: StepMesh; label: string; product: Leaf | null; leaf: number }[] = [];
  for (const [at, leaf] of leaves.entries()) {
    const own = leaf.meshes.filter(({ mesh }) => mesh.index.length);
    const named = !NAMELESS.test(leaf.name.trim());
    const together = leaves.length > 1 && own.length > 1 && own.some((m) => NAMELESS.test(m.name.trim()));
    for (const { mesh, name } of own) {
      out.push({
        mesh,
        label: together
          ? named
            ? tidy(leaf.name)
            : ""
          : !NAMELESS.test(name.trim())
            ? tidy(name)
            : named
              ? tidy(leaf.name)
              : "",
        product: together ? leaf : null,
        leaf: leaves.length > 1 && own.length > 1 ? at : -1,
      });
    }
  }
  // A name that several have is counted; one that is left empty is just a part.
  const taken = new Set<string>();
  const count = new Map<string, number>();
  const keys = out.map((s) => partId(s.label) || "part");
  const products = new Map<Leaf, string>();
  for (const [i, k] of keys.entries()) {
    if (!out[i]!.product) {
      count.set(k, (count.get(k) ?? 0) + 1);
    }
  }
  const free = (base: string, many: boolean) => {
    let n = 1;
    let id = many ? `${base}-1` : base;
    while (taken.has(id)) {
      id = `${base}-${++n}`;
    }
    taken.add(id);
    return id;
  };
  const boxes = new Map<string, number>();
  for (const n of new Set(out.flatMap((s) => (s.product ? [s.product] : [])))) {
    const k = partId(n.name) || "part";
    boxes.set(k, (boxes.get(k) ?? 0) + 1);
  }
  const all = out.map((s, i): Solid => {
    const key = keys[i]!;
    if (!s.product) {
      return {
        mesh: s.mesh,
        label: s.label,
        product: null,
        leaf: s.leaf,
        id: free(key, count.get(key)! > 1 || boxes.has(key)),
      };
    }
    let product = products.get(s.product);
    if (!product) {
      products.set(s.product, (product = free(key, boxes.get(key)! > 1 || count.has(key))));
    }
    return { mesh: s.mesh, label: s.label, product, leaf: s.leaf, id: free(`${product}-piece`, true) };
  });
  const names = new Map<number, { id: string; label: string }>();
  return {
    all,
    assembly: (leaf) => {
      let own = names.get(leaf);
      if (!own) {
        const label = tidy(leaves[leaf]!.name);
        names.set(leaf, (own = { label, id: free(`${partId(label) || "part"}-set`, false) }));
      }
      return own;
    },
  };
}

type Vec = [number, number, number];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const long = (a: Vec) => Math.hypot(...a);
const unit = (a: Vec): Vec => {
  const l = long(a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** Three corners of a mesh that lie well apart, and the frame they give. */
function corners(p: Float64Array): [number, number, number] | null {
  const at = (i: number): Vec => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!];
  const n = p.length / 3;
  const a = at(0);
  let j = 0;
  let k = 0;
  let best = 0;
  for (let i = 1; i < n; i++) {
    const d = long(sub(at(i), a));
    if (d > best + 1e-9) {
      best = d;
      j = i;
    }
  }
  if (!best) {
    return null;
  }
  const u = unit(sub(at(j), a));
  best = 0;
  for (let i = 1; i < n; i++) {
    const d = long(cross(u, sub(at(i), a)));
    if (d > best + 1e-9) {
      best = d;
      k = i;
    }
  }
  return best > 1e-6 ? [0, j, k] : null;
}
function frame(p: Float64Array, [i, j, k]: [number, number, number]): { o: Vec; axes: [Vec, Vec, Vec] } {
  const at = (n: number): Vec => [p[3 * n]!, p[3 * n + 1]!, p[3 * n + 2]!];
  const o = at(i);
  const x = unit(sub(at(j), o));
  const z = unit(cross(x, sub(at(k), o)));
  return { o, axes: [x, cross(z, x), z] };
}
/** The movement that brings one mesh onto another, where both come from one shape in the file: column by column, as glTF has it. */
function moved(from: Float64Array, to: Float64Array, index: Uint32Array, other: Uint32Array): number[] | null {
  if (from.length !== to.length || index.length !== other.length || index.some((x, i) => x !== other[i])) {
    return null;
  }
  const pick = corners(from);
  if (!pick || !corners(to)) {
    return null;
  }
  const a = frame(from, pick);
  const b = frame(to, pick);
  const r = [0, 1, 2].map((row) =>
    [0, 1, 2].map((col) => a.axes.reduce((s, x, n) => s + b.axes[n]![row]! * x[col]!, 0)),
  );
  const t = [0, 1, 2].map((row) => b.o[row]! - r[row]!.reduce((s, x, c) => s + x * a.o[c]!, 0));
  for (let i = 0; i < from.length; i += 3) {
    for (let row = 0; row < 3; row++) {
      if (
        Math.abs(
          r[row]![0]! * from[i]! + r[row]![1]! * from[i + 1]! + r[row]![2]! * from[i + 2]! + t[row]! - to[i + row]!,
        ) > 0.01
      ) {
        return null;
      }
    }
  }
  return [0, 1, 2]
    .flatMap((col) => [r[0]![col]!, r[1]![col]!, r[2]![col]!, 0])
    .concat(t, 1)
    .map((x) => Number(x.toFixed(9)) + 0);
}

const GREY: Vec = [0.72, 0.7, 0.66];
export async function readStep(bytes: Uint8Array, options: { up?: "y" | "z" } = {}): Promise<StepResult> {
  if (!new TextDecoder("latin1").decode(bytes.subarray(0, 4096)).includes("ISO-10303")) {
    throw new GuideError(["this is not a STEP file: it does not begin with ISO-10303-21"]);
  }
  let read: ReturnType<typeof readModel>;
  try {
    read = readModel(bytes);
  } catch (e) {
    if (e instanceof StepError) {
      throw new GuideError([
        `the STEP reader does not understand this file: ${e.message}; export it again, as AP214 or AP242`,
      ]);
    }
    throw e;
  }
  const { all, assembly } = solids(read.root);
  if (!all.some((s) => s.mesh.solid)) {
    throw new GuideError([
      all.length
        ? "the file holds surfaces, but no solid: export the parts as solids"
        : ["the file holds no solids: nothing to make parts of", ...read.left].join("; left out: "),
    ]);
  }

  const chunks: Uint8Array[] = [];
  let size = 0;
  const views: object[] = [];
  const accessors: object[] = [];
  const materials: object[] = [];
  const shapes: object[] = [];
  const nodes: Record<string, unknown>[] = [{ children: [] as number[] }];
  const paints = new Map<string, number>();
  const known: { solid: Solid; mesh: number }[] = [];
  const put = (data: Uint8Array, target: number) => {
    views.push({ buffer: 0, byteOffset: size, byteLength: data.length, target });
    chunks.push(data);
    size += data.length;
    const pad = -size & 3;
    if (pad) {
      chunks.push(new Uint8Array(pad));
      size += pad;
    }
    return views.length - 1;
  };
  const paint = (m: StepMesh) => {
    const color = m.color ?? GREY;
    const key = color.map((c) => c.toFixed(4)).join();
    let i = paints.get(key);
    if (i === undefined) {
      paints.set(
        key,
        (i =
          materials.push({
            pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: 0, roughnessFactor: 0.8 },
          }) - 1),
      );
    }
    return i;
  };
  const top = nodes[0]!.children as number[];
  const products = new Map<string, { node: number; parts: string[] }>();
  const sets = new Map<number, number>();
  for (const s of all) {
    const { points: p, index } = s.mesh;
    const look = paint(s.mesh);
    let mesh = -1;
    let matrix: number[] | null = null;
    for (const k of known) {
      if (
        k.solid.label === s.label &&
        k.solid.mesh.points.length === p.length &&
        paint(k.solid.mesh) === look &&
        (matrix = moved(k.solid.mesh.points, p, k.solid.mesh.index, index))
      ) {
        mesh = k.mesh;
        break;
      }
    }
    if (mesh < 0) {
      const low = [Infinity, Infinity, Infinity];
      const high = [-Infinity, -Infinity, -Infinity];
      p.forEach((x, i) => {
        const v = Math.fround(x);
        low[i % 3] = Math.min(low[i % 3]!, v);
        high[i % 3] = Math.max(high[i % 3]!, v);
      });
      const wide = p.length / 3 > 65535;
      accessors.push(
        {
          bufferView: put(new Uint8Array(Float32Array.from(p).buffer), 34962),
          componentType: 5126,
          count: p.length / 3,
          type: "VEC3",
          min: low,
          max: high,
        },
        {
          bufferView: put(new Uint8Array((wide ? Uint32Array.from(index) : Uint16Array.from(index)).buffer), 34963),
          componentType: wide ? 5125 : 5123,
          count: index.length,
          type: "SCALAR",
        },
      );
      mesh =
        shapes.push({
          primitives: [
            { attributes: { POSITION: accessors.length - 2 }, indices: accessors.length - 1, material: look },
          ],
        }) - 1;
      known.push({ solid: s, mesh });
    }
    const node =
      nodes.push({ name: s.id, mesh, ...(matrix && { matrix }), ...(s.label && { extras: { label: s.label } }) }) - 1;
    if (!s.product && s.leaf < 0) {
      top.push(node);
    } else if (!s.product) {
      let set = sets.get(s.leaf);
      if (set === undefined) {
        const { id, label } = assembly(s.leaf);
        sets.set(s.leaf, (set = nodes.push({ name: id, children: [], extras: { label } }) - 1));
        top.push(set);
      }
      (nodes[set]!.children as number[]).push(node);
    } else {
      let held = products.get(s.product);
      if (!held) {
        held = {
          node:
            nodes.push({
              name: s.product,
              children: [],
              extras: { together: true, ...(s.label && { label: s.label }) },
            }) - 1,
          parts: [],
        };
        products.set(s.product, held);
        top.push(held.node);
      }
      (nodes[held.node]!.children as number[]).push(node);
      held.parts.push(s.id);
    }
  }
  // glTF is in metres with y up; the STEP file is in millimetres with z up, as a rule.
  nodes[0]!.matrix =
    options.up === "y"
      ? [0.001, 0, 0, 0, 0, 0.001, 0, 0, 0, 0, 0.001, 0, 0, 0, 0, 1]
      : [0.001, 0, 0, 0, 0, 0, -0.001, 0, 0, 0.001, 0, 0, 0, 0, 0, 1];
  const json = new TextEncoder().encode(
    JSON.stringify({
      asset: { version: "2.0", generator: "assembly-guide" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes,
      meshes: shapes,
      materials,
      accessors,
      bufferViews: views,
      buffers: [{ byteLength: size }],
    }),
  );
  const spaces = new Uint8Array(-json.length & 3).fill(32);
  const long = json.length + spaces.length;
  const word = (...n: number[]) => {
    const b = new DataView(new ArrayBuffer(4 * n.length));
    n.forEach((x, i) => b.setUint32(4 * i, x, true));
    return new Uint8Array(b.buffer);
  };
  const glb = new Uint8Array(28 + long + size);
  let at = 0;
  for (const b of [
    word(0x46546c67, 2, glb.length, long, 0x4e4f534a),
    json,
    spaces,
    word(size, 0x004e4942),
    ...chunks,
  ]) {
    glb.set(b, at);
    at += b.length;
  }
  return {
    glb,
    parts: all.map((s) => s.id),
    shapes: shapes.length,
    unnamed: all.filter((s) => !s.label).map((s) => s.id),
    products: [...products].map(([id, p]) => ({ id, parts: p.parts })),
    missing: all.filter((s) => s.mesh.missing).map((s) => ({ id: s.id, faces: s.mesh.missing })),
    left: read.left,
  };
}
