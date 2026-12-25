/** Reading guides and model files without a browser: what the player and the command share. */
import { strFromU8, unzipSync, type UnzipFileInfo } from "fflate";
import { GuideError, parseGuide, type Guide } from "./format.js";
import type { LoadedPart } from "./load.js";

export type Read = (file: string) => Promise<Uint8Array>;
export interface GuideSource {
  guide: Guide;
  read: Read /** its parts, where another player has read them already */;
  parts?: Map<string, LoadedPart>;
}

export const isZip = (bytes: Uint8Array): boolean => bytes[0] === 0x50 && bytes[1] === 0x4b;

/** More than this is no guide: it would only fill the memory. */
const MOST = 512 * 1024 * 1024;
/** Unpacks what fits the filter. A small file can hold very much, so it stops before that is more than a guide can need. */
export function unzip(bytes: Uint8Array, wanted: (name: string) => boolean = () => true): Record<string, Uint8Array> {
  let size = 0;
  const filter = (f: UnzipFileInfo) => {
    size += Math.max(f.originalSize, f.size);
    if (size > MOST) {
      throw new GuideError([`the archive unpacks to more than ${MOST / 1024 / 1024} MB; a guide needs less`]);
    }
    return wanted(f.name);
  };
  try {
    return unzipSync(bytes, { filter });
  } catch (e) {
    throw e instanceof GuideError ? e : new GuideError([`the archive cannot be read: ${(e as Error).message}`]);
  }
}
/** The files of a 3MF that hold objects. */
export const modelsIn = (bytes: Uint8Array): Record<string, Uint8Array> => unzip(bytes, (f) => /\.model$/i.test(f));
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
export function unitOf(files: Record<string, Uint8Array>): number {
  const main = Object.keys(files).find((f) => /^3D\/3dmodel\.model$/i.test(f)) ?? Object.keys(files)[0];
  const root = main === undefined ? undefined : tags(strFromU8(files[main]!), "model").next().value;
  return UNITS[(root && attribute(root.tag, "unit")) ?? "millimeter"] ?? 1;
}
/** The content of a guide.json, also of one that begins with a byte order mark. */
export const readJson = (bytes: Uint8Array): unknown => JSON.parse(new TextDecoder().decode(bytes));

/** A guide packed into one file: a zip with guide.json at its top. */
export function openPacked(bytes: Uint8Array, variant?: string): GuideSource {
  const files = unzip(bytes);
  const json = files["guide.json"];
  if (!json) {
    throw new GuideError(["the archive has no guide.json at its top"]);
  }
  return {
    guide: parseGuide(readJson(json), variant),
    read: async (file) => {
      const found = files[file];
      if (!found) {
        throw new GuideError([`${file} is not in the archive`]);
      }
      return found;
    },
  };
}

/** The tags of one name in an XML file, one after the other. It goes through the text once, whatever is in it. */
function* tags(xml: string, name: string): Generator<{ tag: string; end: number }> {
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
    yield { tag: xml.slice(at, end + 1), end: end + 1 };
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

/** What a GLB says about its content. One that asks for something from elsewhere is refused: a guide loads nothing but its own files. */
export function glbJson(bytes: Uint8Array): Gltf | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || view.getUint32(0, true) !== 0x46546c67) {
    return null;
  }
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + view.getUint32(12, true)))) as Gltf;
  const outside = addressIn(json);
  if (outside !== null) {
    const shown = outside.length > 80 ? `${outside.slice(0, 80)}…` : outside;
    throw new GuideError([`the .glb asks for ${JSON.stringify(shown)}: export it with everything inside`]);
  }
  const packed = json.extensionsRequired?.find((name) => /draco|meshopt/i.test(name));
  if (packed) {
    throw new GuideError([`the .glb is compressed with ${packed}, which the player does not read: export it without`]);
  }
  return json;
}
export interface Gltf {
  extensionsRequired?: string[];
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: { name?: string; mesh?: number; children?: number[] }[];
  meshes?: { name?: string; primitives: { mode?: number }[] }[];
}
/** The first address in a glTF that is not the content itself; what a program has put into "extras" is not loaded. */
function addressIn(value: unknown): string | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  for (const [key, own] of Object.entries(value)) {
    if (key === "uri" && typeof own === "string" && !/^data:/i.test(own)) {
      return own;
    }
    const inside = key === "extras" ? null : addressIn(own);
    if (inside !== null) {
      return inside;
    }
  }
  return null;
}

// ── What the objects of a model file are called ───────────────────────────────────────────────────────────────────────
// One reading for the command and the player. A name is taken as it stands in the file, with its spaces and dots. Objects
// of the same name are one part. What has no name of its own has that of what it lies in, or none: then it is "".

/**
 * The name of each node of a glTF, by its number: its own, else its mesh's, else that of the node it lies in. The loader
 * of three.js has names of its own making: "Table_top" for "Table top", "Leg_1" for the second "Leg".
 */
export function nodeNames(json: Gltf): string[] {
  const nodes = json.nodes ?? [];
  const names = nodes.map((n) => n.name || (n.mesh === undefined ? "" : json.meshes?.[n.mesh]?.name) || "");
  // From the outside in: a set goes on to what is added to it on the way.
  const inside = new Set(nodes.flatMap((n) => n.children ?? []));
  const there = new Set(nodes.map((_, i) => i).filter((i) => !inside.has(i)));
  for (const i of there) {
    for (const child of nodes[i]?.children ?? []) {
      names[child] ||= names[i]!;
      there.add(child);
    }
  }
  return names;
}
/** The names of what is seen in a glTF: nodes of its scene with a mesh of faces, not of lines or points. */
function inScene(json: Gltf): string[] {
  const names = nodeNames(json);
  const out: string[] = [];
  // A set goes on to what is added to it on the way.
  const there = new Set(json.scenes?.[json.scene ?? 0]?.nodes);
  for (const i of there) {
    const node = json.nodes?.[i];
    for (const child of node?.children ?? []) {
      there.add(child);
    }
    if (node?.mesh !== undefined && json.meshes?.[node.mesh]?.primitives?.some((p) => (p.mode ?? 4) >= 4)) {
      out.push(names[i]!);
    }
  }
  return out;
}

/** The names of what a 3MF lays out: each object with a mesh, those that others are put together from among them. */
function laidOut(files: Record<string, Uint8Array>): string[] {
  const objects = new Map<string, { name: string; mesh: boolean; parts: string[] }>();
  const items: string[] = [];
  const main = Object.keys(files).find((f) => /^3D\/3dmodel\.model$/i.test(f)) ?? Object.keys(files)[0];
  for (const [path, bytes] of Object.entries(files)) {
    const xml = strFromU8(bytes);
    for (const { tag, end } of tags(xml, "object")) {
      const to = tag.endsWith("/>") ? end : xml.indexOf("</object", end);
      const inside = xml.slice(end, to < 0 ? undefined : to);
      objects.set(`${path}#${attribute(tag, "id")}`, {
        name: attribute(tag, "name") ?? "",
        mesh: /<mesh[\s>]/.test(inside),
        parts: [...tags(inside, "component")].map(
          ({ tag: c }) => `${attribute(c, "p:path")?.replace(/^\//, "") ?? path}#${attribute(c, "objectid")}`,
        ),
      });
    }
    if (path === main) {
      items.push(...[...tags(xml, "item")].map(({ tag }) => `${path}#${attribute(tag, "objectid")}`));
    }
  }
  /** The name of each mesh, by its object and the name it goes by there. */
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (key: string, above: string): void => {
    const object = objects.get(key);
    const name = object?.name || above;
    if (!object || seen.has(`${key} ${name}`)) {
      return;
    }
    seen.add(`${key} ${name}`);
    if (object.mesh) {
      out.push(name);
    }
    for (const part of object.parts) {
      add(part, name);
    }
  };
  for (const key of items) {
    add(key, "");
  }
  return out;
}

/** The names of the objects in a model file, each once, read without their meshes; "" for what has none, as in every .stl. */
export function objectNames(bytes: Uint8Array): string[] {
  return [...new Set(everyName(bytes))];
}
/** How many objects of a model file have no name, and so are no parts of it. */
export const unnamedObjects = (bytes: Uint8Array): number => everyName(bytes).filter((name) => !name).length;
function everyName(bytes: Uint8Array): string[] {
  if (isZip(bytes)) {
    return laidOut(modelsIn(bytes));
  }
  const json = glbJson(bytes);
  return json ? inScene(json) : [""];
}
