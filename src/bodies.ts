/** What a guide's model files hold, read without a browser: every part's triangles, where it stands in the finished product. */
import { Matrix4, Vector3, type Mesh, type Object3D } from "three";
import { strFromU8 } from "fflate";
import { attribute, glbJson, isZip, modelsIn, unitOf } from "./archive.js";
import { openGlb } from "./load.js";
import { GuideError } from "./format.js";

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
  const found = new Map<string, { body: Omit<Body, "points">; points: number[][] }>();
  const v = new Vector3();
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
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const at = g.getAttribute("position");
    const m = base.clone().multiply(mesh.matrixWorld);
    const out = new Array<number>(at.count * 3);
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i)
        .applyMatrix4(m)
        .toArray(out, 3 * i);
    }
    held.points.push(out);
  });
  return [...found.values()].map(({ body, points }) => ({
    ...body,
    points: Float32Array.from(points.length === 1 ? points[0]! : points.flat()),
  }));
}

const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const placed = (tag: string) => {
  const t = attr(tag, "transform")?.trim().split(/\s+/).map(Number);
  return t?.length === 12
    ? new Matrix4().set(
        t[0]!,
        t[3]!,
        t[6]!,
        t[9]!,
        t[1]!,
        t[4]!,
        t[7]!,
        t[10]!,
        t[2]!,
        t[5]!,
        t[8]!,
        t[11]!,
        0,
        0,
        0,
        1,
      )
    : new Matrix4();
};
function from3mf(bytes: Uint8Array): Body[] {
  const files = modelsIn(bytes);
  const objects = new Map<string, { name: string | undefined; xml: string }>();
  const main = Object.keys(files).find((f) => /^3D\/3dmodel\.model$/i.test(f)) ?? Object.keys(files)[0];
  if (!main) {
    throw new GuideError(["the .3mf holds no model"]);
  }
  const items: { key: string; m: Matrix4 }[] = [];
  for (const [path, data] of Object.entries(files)) {
    const xml = strFromU8(data);
    for (const [own, head] of xml.matchAll(/(<object\s(?:[^>"]|"[^"]*")*>)[\s\S]*?<\/object>/g)) {
      objects.set(`${path}#${attr(head!, "id")}`, { name: attribute(head!, "name") || undefined, xml: own });
    }
    if (path === main) {
      for (const [tag] of xml.matchAll(/<item\s[^>]*>/g)) {
        items.push({ key: `${path}#${attr(tag, "objectid")}`, m: placed(tag) });
      }
    }
  }
  const found = new Map<string, number[]>();
  const add = (key: string, m: Matrix4, above: string, depth: number) => {
    const o = objects.get(key);
    if (!o || depth > 20) {
      return;
    }
    const name = o.name ?? above;
    const v = new Vector3();
    const points: number[] = [];
    for (const [t] of o.xml.matchAll(/<vertex\s[^>]*>/g)) {
      v.set(Number(attr(t, "x")), Number(attr(t, "y")), Number(attr(t, "z")))
        .applyMatrix4(m)
        .toArray(points, points.length);
    }
    if (points.length && name) {
      let out = found.get(name);
      if (!out) {
        found.set(name, (out = []));
      }
      for (const [t] of o.xml.matchAll(/<triangle\s[^>]*>/g)) {
        for (const c of ["v1", "v2", "v3"]) {
          const i = 3 * Number(attr(t, c));
          out.push(points[i]!, points[i + 1]!, points[i + 2]!);
        }
      }
    }
    for (const [t] of o.xml.matchAll(/<component\s[^>]*>/g)) {
      add(
        `${attr(t, "p:path")?.replace(/^\//, "") ?? key.split("#")[0]}#${attr(t, "objectid")}`,
        m.clone().multiply(placed(t)),
        name,
        depth + 1,
      );
    }
  };
  const unit = unitOf(files);
  const scaled = new Matrix4().makeScale(unit, unit, unit);
  for (const { key, m } of items.length ? items : [...objects.keys()].map((key) => ({ key, m: new Matrix4() }))) {
    add(key, scaled.clone().multiply(m), "", 0);
  }
  return [...found].map(([id, points]) => ({ id, parts: [id], points: Float32Array.from(points) }));
}
