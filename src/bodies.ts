/** What a guide's model files hold, read without a browser: every part's triangles, where it stands in the finished product. */
import { Matrix4, Vector3, type Mesh, type Object3D } from "three";
import { glbJson, isZip, modelsIn } from "./archive.js";
import { joined, openGlb, trianglesOf } from "./load.js";
import { cornersOf, shapesIn } from "./threemf.js";

/** One thing the hands take: a part, or several that are one product in the file. */
export interface Body {
  id: string;
  parts: string[] /** what the file calls it, where the id is not that */;
  label?: string /** the product in the file it is a piece of */;
  of?: string /** x, y, z of every triangle's corners */;
  points: Float32Array;
}

export async function bodiesOf(file: string, bytes: Uint8Array): Promise<Body[]> {
  if (/\.stl$/i.test(file)) {
    const { STLLoader } = await import("three/addons/loaders/STLLoader.js");
    const id = file.slice(0, -4);
    return [
      {
        id,
        parts: [id],
        points: Float32Array.from(new STLLoader().parse(Uint8Array.from(bytes).buffer).getAttribute("position").array),
      },
    ];
  }
  return isZip(bytes) ? from3mf(bytes) : fromGlb(bytes);
}

async function fromGlb(bytes: Uint8Array): Promise<Body[]> {
  glbJson(bytes);
  const { root, nodeOf, nameOf } = await openGlb(bytes);
  const base = new Matrix4().makeRotationX(Math.PI / 2).scale(new Vector3(1000, 1000, 1000));
  root.updateMatrixWorld(true);
  const found = new Map<string, { body: Omit<Body, "points">; points: Float32Array[] }>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) {
      return;
    }
    const part = nameOf(o);
    if (!part) {
      return;
    }
    let whole: Object3D | null = o;
    while (whole && !whole.userData.together) {
      whole = whole.parent;
    }
    const of = whole ?? nodeOf(o)!;
    const id = nameOf(of);
    const above = of.parent && nameOf(of.parent);
    let held = found.get(id);
    if (!held) {
      found.set(
        id,
        (held = {
          body: {
            id,
            parts: [],
            ...(typeof of.userData.label === "string" && { label: of.userData.label }),
            ...(above && { of: above }),
          },
          points: [],
        }),
      );
    }
    if (!held.body.parts.includes(part)) {
      held.body.parts.push(part);
    }
    held.points.push(trianglesOf(mesh, base.clone().multiply(mesh.matrixWorld)));
  });
  return [...found.values()].map(({ body, points }) => ({
    ...body,
    points: joined(points),
  }));
}

/** The objects with a name, as `new` puts them into steps. */
const from3mf = (bytes: Uint8Array): Body[] =>
  [...shapesIn(modelsIn(bytes))]
    .filter(([id]) => id)
    .map(([id, shape]) => ({ id, parts: [id], points: cornersOf(shape) }));
