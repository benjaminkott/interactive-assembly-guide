/** A guide's model files as one geometry and colour per part, z up. */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  Vector3,
  type Object3D,
} from "three";
import {
  glbJson,
  isZip,
  nodeNames,
  openPacked,
  readJson,
  type Gltf,
  type GuideSource,
  type Read,
  modelsIn,
} from "./archive.js";
import { cornersOf, forLoader, shapesIn, unitOf } from "./threemf.js";
import { clashes } from "./variant.js";
import { GuideError, parseGuide, partNames, Problem, unknownNames, type Guide } from "./format.js";

export interface LoadedPart {
  geometry: BufferGeometry;
  color: string;
}
const PLAIN = "#b8b2a7";

/** Fetches a guide.json, or a packed guide, and reads the files beside it. "#id" is a packed guide in the page itself, as base64 in the element of that id. */
export async function openUrl(src: string, signal?: AbortSignal, variant?: string): Promise<GuideSource> {
  if (src.startsWith("#")) {
    const held = document.getElementById(src.slice(1))?.textContent;
    if (!held) {
      throw new GuideError([`the page has no element ${src}`]);
    }
    return openPacked(
      Uint8Array.from(atob(held.trim()), (c) => c.charCodeAt(0)),
      variant,
    );
  }
  const base = new URL(src, document.baseURI);
  const get = async (url: URL) => {
    const res = await fetch(url, signal ? { signal } : {});
    if (!res.ok) {
      throw new Error(`${url.pathname}: ${res.status} ${res.statusText}`);
    }
    return new Uint8Array(await res.arrayBuffer());
  };
  const bytes = await get(base);
  if (isZip(bytes)) {
    return openPacked(bytes, variant);
  }
  return {
    guide: parseGuide(readJson(bytes), variant),
    read: (file) => get(new URL(file.split("/").map(encodeURIComponent).join("/"), base)),
  };
}

/** A .3mf where there is no browser to read it: every object that it lays out, corner by corner. */
export const plain3mf = (bytes: Uint8Array): Map<string, Float32Array> =>
  new Map([...shapesIn(modelsIn(bytes))].map(([name, shape]) => [name, cornersOf(shape)]));

/** `read3mf` stands in for three.js where there is no browser. */
export async function loadParts(
  guide: Guide,
  read: Read,
  read3mf?: (bytes: Uint8Array) => Map<string, Float32Array>,
): Promise<Map<string, LoadedPart>> {
  const files = new Map<string, Promise<Map<string, LoadedPart>>>();
  const objects = (file: string) => {
    let f = files.get(file);
    if (!f) {
      files.set(
        file,
        (f = read(file).then((b) =>
          read3mf && /\.3mf$/i.test(file)
            ? new Map(
                [...read3mf(b)].map(([n, p]) => [
                  n,
                  { geometry: new BufferGeometry().setAttribute("position", new BufferAttribute(p, 3)), color: PLAIN },
                ]),
              )
            : parse(file, b),
        )),
      );
    }
    return f;
  };
  const out = new Map<string, LoadedPart>();
  const upright = guide.up === "y" ? new Matrix4().makeRotationX(Math.PI / 2) : null;
  const problems: Problem[] = [];
  if (guide.model) {
    const all = await objects(guide.model);
    const own = partNames(guide, all.keys());
    for (const [name, p] of all) {
      if (own.has(name)) {
        out.set(name, p);
      }
    }
  }
  for (const [id, part] of Object.entries(guide.parts ?? {})) {
    if (part.box) {
      out.set(id, { geometry: block(...part.box), color: part.color ?? PLAIN });
    } else if (part.file || part.object) {
      const file = part.file ?? guide.model;
      const all = file ? await objects(file) : new Map<string, LoadedPart>();
      const found = part.object ? all.get(part.object) : [...all.values()][0];
      if (found) {
        out.set(id, { ...found, color: part.color ?? found.color });
      } else {
        problems.push(
          new Problem(
            ["parts", id],
            `${file ?? "the guide"} has no ${part.object ? `object "${part.object}"` : "mesh"}`,
            "file",
          ),
        );
      }
    } else if (out.has(id)) {
      out.set(id, { ...out.get(id)!, color: part.color ?? out.get(id)!.color });
    } else {
      problems.push(new Problem(["parts", id], "no file, no box, and the model has no object of this name", "file"));
    }
  }
  problems.push(...unknownNames(guide, out.keys()), ...(guide.choices ? [] : clashes(guide)));
  if (problems.length) {
    throw new GuideError(problems);
  }
  if (upright) {
    for (const geometry of new Set([...out.values()].map((p) => p.geometry))) {
      if (!(geometry instanceof BoxGeometry)) {
        geometry.applyMatrix4(upright);
      }
    }
  }
  return out;
}

function block(a: readonly number[], b: readonly number[]): BufferGeometry {
  const from = new Vector3(...(a as [number, number, number]));
  const to = new Vector3(...(b as [number, number, number]));
  const size = to.clone().sub(from);
  const mid = from.add(to).multiplyScalar(0.5);
  return new BoxGeometry(Math.abs(size.x), Math.abs(size.y), Math.abs(size.z)).translate(mid.x, mid.y, mid.z);
}

/** The loaders take a whole block of memory. A Buffer of Node may be a piece of one, and its own slice() copies nothing. */
async function parse(file: string, bytes: Uint8Array): Promise<Map<string, LoadedPart>> {
  let source = bytes;
  const kind = file.split(".").at(-1)!.toLowerCase();
  let unit = 1;
  try {
    if (kind === "glb" && !glbJson(bytes)) {
      throw new GuideError(["this is no GLB"]);
    } else if (kind === "3mf") {
      // The loader unpacks all of it and looks at no size.
      const files = modelsIn(bytes);
      unit = unitOf(files);
      source = forLoader(bytes, files);
    }
  } catch (e) {
    throw e instanceof GuideError ? new GuideError([`${file}: ${e.message}`]) : e;
  }
  const buffer = new Uint8Array(source).buffer;
  if (kind === "stl") {
    return new Map([
      [
        "",
        { geometry: new (await import("three/addons/loaders/STLLoader.js")).STLLoader().parse(buffer), color: PLAIN },
      ],
    ]);
  }
  const { root, nameOf } =
    kind === "3mf"
      ? { root: new (await import("three/addons/loaders/3MFLoader.js")).ThreeMFLoader().parse(buffer), nameOf: nearest }
      : await openGlb(bytes);
  // glTF is in metres with y up; a 3MF says its unit, which the loader reads and does not apply.
  root.updateMatrixWorld(true);
  const base =
    kind === "glb"
      ? new Matrix4().makeRotationX(Math.PI / 2).scale(new Vector3(1000, 1000, 1000))
      : new Matrix4().makeScale(unit, unit, unit);
  const found = new Map<string, { meshes: Mesh[] }>();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) {
      return;
    }
    const name = nameOf(o);
    const entry = found.get(name) ?? { meshes: [] };
    entry.meshes.push(o);
    found.set(name, entry);
  });
  return new Map(
    [...found].map(([name, { meshes }]) => [name, { geometry: merged(meshes, base), color: colorOf(meshes[0]!) }]),
  );
}

/** The name of a mesh in a 3MF, or of what it is a piece of. */
function nearest(mesh: Object3D): string {
  let named: Object3D | null = mesh;
  while (named && !named.name) {
    named = named.parent;
  }
  return named?.name ?? "";
}
/** A GLB with the names its nodes have in the file: which node a mesh came from, the loader remembers. */
export async function openGlb(
  bytes: Uint8Array,
): Promise<{ root: Object3D; nodeOf: (o: Object3D) => Object3D | null; nameOf: (o: Object3D) => string }> {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const { scene, parser } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, "");
  const names = nodeNames(parser.json as Gltf);
  const number = (o: Object3D) => (parser.associations.get(o) as { nodes?: number } | undefined)?.nodes;
  const nodeOf = (o: Object3D | null) => {
    while (o && number(o) === undefined) {
      o = o.parent;
    }
    return o;
  };
  const nameOf = (o: Object3D) => {
    const node = nodeOf(o);
    return node ? names[number(node)!]! : "";
  };
  return { root: scene ?? new Group(), nodeOf, nameOf };
}

/**
 * x, y, z of every triangle's corners, moved by the matrix. The corners are read one by one: a file may keep them between
 * other values, or as whole numbers that stand for a fraction. A matrix that mirrors turns each triangle inside out, so two
 * of its corners change places.
 */
export function trianglesOf(mesh: Mesh, matrix: Matrix4): Float32Array {
  const { index } = mesh.geometry;
  const position = mesh.geometry.getAttribute("position");
  const order = matrix.determinant() < 0 ? [0, 2, 1] : [0, 1, 2];
  const out = new Float32Array((index ?? position).count * 3);
  const v = new Vector3();
  for (let i = 0; i < out.length / 3; i++) {
    const corner = i - (i % 3) + order[i % 3]!;
    v.fromBufferAttribute(position, index ? index.getX(corner) : corner)
      .applyMatrix4(matrix)
      .toArray(out, 3 * i);
  }
  return out;
}
/** One mesh of positions alone: normals and edges are worked out for the drawing. */
function merged(meshes: Mesh[], base: Matrix4): BufferGeometry {
  const all = joined(meshes.map((m) => trianglesOf(m, base.clone().multiply(m.matrixWorld))));
  return new BufferGeometry().setAttribute("position", new BufferAttribute(all, 3));
}
export function joined(points: Float32Array[]): Float32Array {
  const all = new Float32Array(points.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of points) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}
function colorOf(mesh: Mesh): string {
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const color = (material as MeshStandardMaterial | undefined)?.color;
  return color instanceof Color ? `#${color.getHexString()}` : PLAIN;
}
