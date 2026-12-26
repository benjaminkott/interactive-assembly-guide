/**
 * What a 3MF lays out: its named objects, each where the file puts it. One reading for the names, the draft, the check and
 * the converter; it needs no browser. The player draws with the loader of three.js, which follows the same places.
 */
import { strFromU8, strToU8, zipSync } from "fflate";
import { Matrix4, Vector3 } from "three";
import { GuideError } from "./format.js";

export type Triangle = [number, number, number];
export interface Shape {
  points: Vector3[];
  faces: Triangle[] /** the triangles as the file has them, with their paint */;
  raw: string[];
}
type Files = Record<string, Uint8Array>;

// ── XML ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The tags of one name in an XML file, one after the other. It goes through the text once, whatever is in it. */
function* tags(xml: string, name: string): Generator<{ tag: string; at: number; end: number }> {
  for (let at = 0; ; ) {
    at = xml.indexOf(`<${name}`, at);
    if (at < 0) {
      return;
    }
    let end = at + name.length + 1;
    if (!/[\s/>]/.test(xml[end] ?? "")) {
      at = end;
      continue;
    }
    for (let quote = ""; end < xml.length && (quote || xml[end] !== ">"); end++) {
      const c = xml[end]!;
      quote = quote ? (c === quote ? "" : quote) : c === '"' || c === "'" ? c : "";
    }
    if (end === xml.length) {
      return;
    }
    yield { tag: xml.slice(at, end + 1), at, end: end + 1 };
    at = end + 1;
  }
}
/** An attribute of a tag, as the text it stands for. */
export function attribute(tag: string, name: string): string | undefined {
  const own = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
  const text = own?.[1] ?? own?.[2];
  return text?.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (all, hex, code, word) => {
    const n = hex ? Number.parseInt(hex, 16) : Number(code);
    return word
      ? { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" }[(word as string).toLowerCase()]!
      : n <= 0x10ffff
        ? String.fromCodePoint(n)
        : all;
  });
}
/** The objects of a model file, as they stand in it. */
export function objectsOf(xml: string): { head: string; xml: string }[] {
  const out: { head: string; xml: string }[] = [];
  let done = 0;
  for (const { tag, at, end } of tags(xml, "object")) {
    if (at < done || tag.endsWith("/>")) {
      continue;
    }
    const to = xml.indexOf("</object>", end);
    if (to < 0) {
      break;
    }
    done = to + "</object>".length;
    out.push({ head: tag, xml: xml.slice(at, done) });
  }
  return out;
}
/** The mesh of an object, as the file has it. */
export function meshOf(xml: string): Shape {
  const number = (tag: string, name: string) => Number(attribute(tag, name));
  const points = [...xml.matchAll(/<vertex\s[^>]*>/g)].map(
    ([v]) => new Vector3(number(v, "x"), number(v, "y"), number(v, "z")),
  );
  const raw = [...xml.matchAll(/<triangle\s[^>]*>/g)].map(([t]) => t);
  return { points, raw, faces: raw.map((t) => [number(t, "v1"), number(t, "v2"), number(t, "v3")]) };
}
/** Where a component or an item puts its object. */
export function transformOf(tag: string): Matrix4 {
  const t = attribute(tag, "transform")?.trim().split(/\s+/).map(Number) ?? [];
  const [a, b, c, d, e, f, g, h, i, x, y, z] = t as [...Triangle, ...Triangle, ...Triangle, ...Triangle];
  return t.length === 12 ? new Matrix4().set(a, d, g, x, b, e, h, y, c, f, i, z, 0, 0, 0, 1) : new Matrix4();
}
/** The object a component or an item means: the file it is in, and its number there. */
const objectOf = (tag: string, path: string): string =>
  `${attribute(tag, "p:path")?.replace(/^\//, "") ?? path}#${attribute(tag, "objectid")}`;

// ── The file ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const RELATIONS = "_rels/.rels";
/** Whether a file in a 3MF is needed to read its objects. */
export const isOf3mf = (name: string): boolean => /\.model$/i.test(name) || name === RELATIONS;
const modelNames = (files: Files) => Object.keys(files).filter((f) => /\.model$/i.test(f));

/** The model that lays the others out: the one the archive names, else the one with the usual name, else the first. */
function mainOf(files: Files): string | undefined {
  const models = modelNames(files);
  const relations = files[RELATIONS] ? [...tags(strFromU8(files[RELATIONS]), "Relationship")] : [];
  const target = relations
    .filter(({ tag }) => /\/3dmodel$/i.test(attribute(tag, "Type") ?? ""))
    .map(({ tag }) => attribute(tag, "Target")?.replace(/^\//, "").toLowerCase())[0];
  return (
    models.find((f) => f.toLowerCase() === target) ?? models.find((f) => /^3D\/3dmodel\.model$/i.test(f)) ?? models[0]
  );
}

/** The main model and every model that it takes objects from, each after those it needs itself. */
function usedIn(files: Files, main: string): string[] {
  const seen = new Set<string>();
  const used: string[] = [];
  const add = (path: string): void => {
    seen.add(path);
    const xml = strFromU8(files[path]!);
    for (const { tag } of [...tags(xml, "component"), ...tags(xml, "item")]) {
      const other = attribute(tag, "p:path")?.replace(/^\//, "");
      if (other !== undefined && files[other] && !seen.has(other)) {
        add(other);
      }
    }
    used.push(path);
  };
  add(main);
  return used;
}
/** Whether two of these models have an object of the same number. */
function shareNumbers(files: Files, paths: string[]): boolean {
  const all = paths.flatMap((path) => [
    ...new Set([...tags(strFromU8(files[path]!), "object")].map(({ tag }) => attribute(tag, "id"))),
  ]);
  return new Set(all).size < all.length;
}
/** A model whose objects, and what means them, have the numbers that `numberOf` gives for a file and a number in it. */
function renumbered(xml: string, path: string, numberOf: (key: string) => number): string {
  const change = (name: string, id: string, keyOf: (tag: string) => string): void => {
    let out = "";
    let done = 0;
    for (const { tag, at, end } of tags(xml, name)) {
      const own = new RegExp(`(\\s${id}\\s*=\\s*)(?:"[^"]*"|'[^']*')`);
      out += xml.slice(done, at) + tag.replace(own, (_, start: string) => `${start}"${numberOf(keyOf(tag))}"`);
      done = end;
    }
    xml = out + xml.slice(done);
  };
  change("object", "id", (tag) => `${path}#${attribute(tag, "id")}`);
  change("component", "objectid", (tag) => objectOf(tag, path));
  change("item", "objectid", (tag) => objectOf(tag, path));
  return xml;
}
/**
 * A 3MF for the loader of three.js. That one takes the first relationship to any model for the main one, and reads only the last
 * model that lies in 3D/ itself. It finds objects by their number alone, whichever file they are in, and colours by their number
 * in the same file. A file that it would read otherwise than `check` is packed again, with the usual names, without the models
 * that nothing uses, and with a number of its own for each object if two models share one; every other file stays as it is.
 */
export function forLoader(bytes: Uint8Array, files: Files): Uint8Array {
  const main = mainOf(files);
  if (main === undefined) {
    return bytes;
  }
  const used = usedIn(files, main);
  const others = used.slice(0, -1);
  const first = [...tags(strFromU8(files[RELATIONS] ?? new Uint8Array()), "Relationship")]
    .map(({ tag }) => attribute(tag, "Target") ?? "")
    .find((target) => /\.model$/i.test(target));
  const top = Object.keys(files).filter((f) => /^3D\/[^/]*\.model$/.test(f));
  // The loader reads all of these, also those that nothing uses.
  const below = Object.keys(files).filter((f) => /^3D\/.*\/[^/]*\.model$/.test(f));
  if (
    first === `/${main}` &&
    top.at(-1) === main &&
    others.every((f) => below.includes(f)) &&
    !shareNumbers(files, [...below, main])
  ) {
    return bytes;
  }
  const numbers = new Map<string, number>();
  const numberOf = (key: string): number => {
    numbers.set(key, numbers.get(key) ?? numbers.size + 1);
    return numbers.get(key)!;
  };
  const shared = shareNumbers(files, used);
  const model = (f: string) => (shared ? strToU8(renumbered(strFromU8(files[f]!), f, numberOf)) : files[f]!);
  const out: Files = {
    [RELATIONS]: strToU8('<Relationships><Relationship Target="/3D/3dmodel.model"/></Relationships>'),
  };
  // The loader looks at no path of an object, so the files may have other names.
  others.forEach((f, i) => {
    out[`3D/Objects/${i}.model`] = model(f);
  });
  out["3D/3dmodel.model"] = model(main);
  return zipSync(out, { level: 0 });
}

/** The units a 3MF may be in, in millimetres. */
const UNITS: Record<string, number> = {
  micron: 0.001,
  millimeter: 1,
  centimeter: 10,
  inch: 25.4,
  foot: 304.8,
  meter: 1000,
};
/** How many millimetres one of a 3MF's numbers is, by its main model; millimetres where it names no unit. */
export function unitOf(files: Files): number {
  const main = mainOf(files);
  const root = main === undefined ? undefined : tags(strFromU8(files[main]!), "model").next().value;
  return UNITS[(root && attribute(root.tag, "unit")) ?? "millimeter"] ?? 1;
}

interface Laid {
  /** the object it is */
  key: string;
  /** its own, or that of what it is a piece of; "" for none */
  name: string;
  xml: string;
  at: Matrix4;
}
/** More than this is no model: a few lines can put an object together out of itself millions of times. */
const MOST = 100_000;
/**
 * Every mesh that a 3MF lays out, once for each time it does, in its own unit. `loose` takes a file that lays nothing out for
 * one that lays out all it has.
 */
function laidOut(files: Files, loose = false): Laid[] {
  const objects = new Map<
    string,
    { name: string; xml: string; mesh: boolean; parts: { key: string; at: Matrix4 }[] }
  >();
  for (const path of modelNames(files)) {
    for (const { head, xml } of objectsOf(strFromU8(files[path]!))) {
      objects.set(`${path}#${attribute(head, "id")}`, {
        name: attribute(head, "name") ?? "",
        xml,
        mesh: /<mesh[\s>]/.test(xml),
        parts: [...tags(xml, "component")].map(({ tag }) => ({ key: objectOf(tag, path), at: transformOf(tag) })),
      });
    }
  }
  const main = mainOf(files);
  let items = main
    ? [...tags(strFromU8(files[main]!), "item")].map(({ tag }) => ({ key: objectOf(tag, main), at: transformOf(tag) }))
    : [];
  if (!items.length && loose) {
    const pieces = new Set([...objects.values()].flatMap((o) => o.parts.map((p) => p.key)));
    items = [...objects.keys()].filter((key) => !pieces.has(key)).map((key) => ({ key, at: new Matrix4() }));
  }
  const out: Laid[] = [];
  let count = 0;
  const add = (key: string, at: Matrix4, above: string, inside: string[]): void => {
    const object = objects.get(key);
    if (!object || inside.includes(key)) {
      return;
    }
    if (++count > MOST) {
      throw new GuideError([`the .3mf lays out more than ${MOST} objects; a guide needs less`]);
    }
    const name = object.name || above;
    if (object.mesh) {
      out.push({ key, name, xml: object.xml, at });
    }
    for (const part of object.parts) {
      add(part.key, at.clone().multiply(part.at), name, [...inside, key]);
    }
  };
  for (const { key, at } of items) {
    add(key, at, "", []);
  }
  return out;
}

/** The name of each mesh a 3MF lays out, by its object and the name it goes by there; "" for one without. */
export const namesIn = (files: Files): string[] => [
  ...new Map(laidOut(files).map(({ key, name }) => [`${key} ${name}`, name])).values(),
];

/** What a 3MF lays out, by its names, in millimetres and in its place. Several objects of one name are one part, as in the player. */
export function shapesIn(files: Files): Map<string, Shape> {
  if (!modelNames(files).length) {
    throw new GuideError(["the .3mf holds no model"]);
  }
  const unit = unitOf(files);
  const scaled = new Matrix4().makeScale(unit, unit, unit);
  const meshes = new Map<string, Shape>();
  const out = new Map<string, Shape>();
  for (const { key, name, xml, at } of laidOut(files, true)) {
    let mesh = meshes.get(key);
    if (!mesh) {
      meshes.set(key, (mesh = meshOf(xml)));
    }
    if (!mesh.faces.length) {
      continue;
    }
    let shape = out.get(name);
    if (!shape) {
      out.set(name, (shape = { points: [], faces: [], raw: [] }));
    }
    const place = scaled.clone().multiply(at);
    const first = shape.points.length;
    // A place that mirrors turns the triangles inside out.
    const mirrored = place.determinant() < 0;
    for (const p of mesh.points) {
      shape.points.push(p.clone().applyMatrix4(place));
    }
    for (const [a, b, c] of mesh.faces) {
      shape.faces.push(mirrored ? [a + first, c + first, b + first] : [a + first, b + first, c + first]);
    }
    for (const t of mesh.raw) {
      shape.raw.push(t);
    }
  }
  return out;
}

/** x, y, z of every triangle's corners. */
export function cornersOf({ points, faces }: Shape): Float32Array {
  const out = new Float32Array(9 * faces.length);
  faces.flat().forEach((i, k) => {
    const p = points[i];
    if (!p) {
      throw new GuideError(["a triangle in the .3mf has a corner that is not there"]);
    }
    p.toArray(out, 3 * k);
  });
  return out;
}
