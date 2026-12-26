/** Small model files for the tests, written by hand: as other programs write them, not as this project does. */
import { strToU8, zipSync } from "fflate";

const triangle = new Uint8Array(new Float32Array([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0]).buffer);
/** A GLB with one triangle, which every mesh uses. `nodes` stand as in glTF; `more` goes over the rest of it, `points` are its bytes. */
export function glb(nodes, more = {}, points = triangle) {
  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i).filter((i) => !nodes.some((n) => n.children?.includes(i))) }],
    nodes,
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [0.01, 0.01, 0] }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    buffers: [{ byteLength: points.length }],
    ...more,
  };
  const text = strToU8(JSON.stringify(json));
  const length = Math.ceil(text.length / 4) * 4;
  const out = new Uint8Array(28 + length + points.length).fill(32);
  const view = new DataView(out.buffer);
  [0x46546c67, 2, out.length, length, 0x4e4f534a].forEach((n, i) => view.setUint32(4 * i, n, true));
  out.set(text, 20);
  view.setUint32(20 + length, points.length, true);
  view.setUint32(24 + length, 0x004e4942, true);
  out.set(points, 28 + length);
  return out;
}

const mesh = `<mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="9" y="0" z="0"/><vertex x="0" y="9" z="0"/><vertex x="0" y="0" z="9"/></vertices>
<triangles><triangle v1="0" v2="2" v3="1"/><triangle v1="0" v2="1" v3="3"/><triangle v1="0" v2="3" v3="2"/><triangle v1="1" v2="2" v3="3"/></triangles></mesh>`;
/** An object of a 3MF: `attributes` as they stand in the file, `parts` the ids of others it is put together from, moved by `transform`. */
export const object = (id, attributes = "", parts = null, transform = "1 0 0 0 1 0 0 0 1 0 0 0") =>
  `<object id="${id}" ${attributes} type="model">${parts ? `<components>${parts.map((p) => `<component objectid="${p}" transform="${transform}"/>`).join("")}</components>` : mesh}</object>`;
/** A 3MF with these objects, of which `items` are laid out. */
export const threeMf = (objects, items, unit = "millimeter") =>
  zipSync({
    "[Content_Types].xml": strToU8(
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    ),
    "_rels/.rels": strToU8(
      '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="r" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    ),
    "3D/3dmodel.model": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><model unit="${unit}" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${objects.join("\n")}</resources><build>${items.map((id) => `<item objectid="${id}"/>`).join("")}</build></model>`,
    ),
  });
