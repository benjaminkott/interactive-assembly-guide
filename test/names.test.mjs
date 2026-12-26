/** Names as other programs write them: `check` and the player have to read the same ones. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { objectNames } from "../dist/archive.js";
import { plain3mf } from "../dist/bambu.js";
import { bodiesOf } from "../dist/bodies.js";
import { parseGuide } from "../dist/format.js";
import { loadParts } from "../dist/load.js";
import { glb, object, threeMf } from "./model-files.mjs";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-"));
after(() => rmSync(dir, { recursive: true }));
const guide = (more) => ({ format: "assembly-guide", version: 1, title: "T", ...more });
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });

const triangle = (more = {}) => ({ attributes: { POSITION: 0 }, ...more });
/** As Blender, CAD programs and scenes put together by hand have them. */
const NODES = [
  { name: "Table top", mesh: 0 },
  { name: "Leg.001", mesh: 0 },
  { name: "Leg", mesh: 0 },
  { name: "Leg", mesh: 0, translation: [0.1, 0, 0] },
  { name: "Screw [M4]: 4 × 20", mesh: 1 }, // two colours: two meshes for the loader
  { mesh: 2 }, // a name on the mesh alone
  { name: "Drawer/left", children: [7, 8] },
  { mesh: 3 }, // no name but that of what it lies in
  { name: "Knob", mesh: 3 },
  { name: "Edges", mesh: 4 }, // lines, nothing to hold
  { name: "Empty" },
  { mesh: 3 }, // no name at all
  { name: "Schraube groß äöü", mesh: 1 },
];
const MODEL = glb(NODES, {
  meshes: [
    { name: "Cube.004", primitives: [triangle()] },
    { name: "Cylinder", primitives: [triangle(), triangle()] },
    { name: "Bracket v2.1", primitives: [triangle()] },
    { primitives: [triangle()] },
    { primitives: [triangle({ mode: 1 })] },
  ],
});
const IN_GLB = [
  "Bracket v2.1",
  "Drawer/left",
  "Knob",
  "Leg",
  "Leg.001",
  "Schraube groß äöü",
  "Screw [M4]: 4 × 20",
  "Table top",
];
const BUILT = threeMf(
  [
    object(1, 'name="Table top"'),
    object(2, "name='Leg.1'"),
    object(3, 'partnumber="7" name="Leg"'),
    object(4, 'name="Leg"'),
    object(5, 'name="A &amp; B &lt;x&gt; &#228;&#xF6; &quot;q&quot;"'),
    object(6, 'name="not laid out"'),
    object(7, 'name="Drawer"', [8, 9]),
    object(8),
    object(9, 'name="Knob > round"'),
    object(10),
  ],
  [1, 2, 3, 4, 5, 7, 10],
);
const IN_3MF = ['A & B <x> äö "q"', "Drawer", "Knob > round", "Leg", "Leg.1", "Table top"];
/** What `parts` says of each part, which it measures in the player in the browser. */
function measured(file, bytes, names) {
  const folder = join(dir, file);
  mkdirSync(folder);
  writeFileSync(join(folder, file), bytes);
  writeFileSync(
    join(folder, "guide.json"),
    JSON.stringify(guide({ model: file, steps: [{ title: "x", show: names }] })),
  );
  const check = run("check", folder);
  assert.equal(check.status, 0, check.stderr);
  assert.doesNotMatch(check.stdout, /is in no step/);
  const parts = run("parts", folder);
  assert.equal(parts.status, 0, parts.stderr);
  return parts.stdout;
}
/** The parts the player has, as it reads them in the browser. */
const inPlayer = (...of) => [...measured(...of).matchAll(/^part {3}(.*?) {2}\[/gm)].map((m) => m[1]).sort();

test("GLB: check and the player have the same names, as they stand in the file", async () => {
  assert.deepEqual(objectNames(MODEL).sort(), ["", ...IN_GLB]);
  const own = parseGuide(guide({ model: "m.glb", steps: [{ title: "x", show: IN_GLB }] }));
  const parts = await loadParts(own, async () => MODEL);
  assert.deepEqual([...parts.keys()].sort(), IN_GLB);
  assert.deepEqual(inPlayer("model.glb", MODEL, IN_GLB), IN_GLB);
  assert.deepEqual((await bodiesOf("m.glb", MODEL)).map((b) => b.id).sort(), IN_GLB, "a drafted guide has them too");
});
test("3MF: check and the player have the same names, as they stand in the file", async () => {
  assert.deepEqual(objectNames(BUILT).sort(), ["", ...IN_3MF]);
  assert.deepEqual(inPlayer("model.3mf", BUILT, IN_3MF), IN_3MF);
  assert.deepEqual((await bodiesOf("m.3mf", BUILT)).map((b) => b.id).sort(), IN_3MF, "a drafted guide has them too");
});
test("3MF: the main model is the one the archive names, whatever it is called", async () => {
  const files = unzipSync(threeMf([object(1, "name='Lid'")], [1]));
  const file = zipSync({
    "_rels/.rels": strToU8(strFromU8(files["_rels/.rels"]).replace("3dmodel.model", "main.model")),
    "3D/a.model": strToU8('<model unit="inch"><resources/><build/></model>'),
    "3D/main.model": files["3D/3dmodel.model"],
  });
  assert.deepEqual(objectNames(file), ["Lid"]);
  const [body] = await bodiesOf("m.3mf", file);
  assert.equal(Math.max(...body.points), 9);
});
test("3MF: the player draws the main model that check reads, wherever it lies among others", () => {
  const model = (id, name) => unzipSync(threeMf([object(id, `name="${name}"`)], [id]))["3D/3dmodel.model"];
  const relations = (...targets) =>
    strToU8(
      `<Relationships>${targets.map(([to, type]) => `<Relationship Target="${to}" Type="http://example.com/${type}"/>`).join("")}</Relationships>`,
    );
  const piece = strFromU8(model(3, "")).replace(/<item.*?>/, "");
  const whole = strFromU8(unzipSync(threeMf([object(4, 'name="Lid"', [3])], [4]))["3D/3dmodel.model"])
    .replace("<model", '<model xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"')
    .replace('objectid="3"', 'p:path="/Parts/piece.model" objectid="3"');
  const files = {
    "first of two": {
      "_rels/.rels": relations(["/3D/main.model", "3dmodel"]),
      "3D/main.model": model(1, "Lid"),
      "3D/z.model": model(2, "Other"),
    },
    "named after another": {
      "_rels/.rels": relations(["/3D/Objects/x.model", "other"], ["/3D/3dmodel.model", "3dmodel"]),
      "3D/Objects/x.model": model(2, "Other"),
      "3D/3dmodel.model": model(1, "Lid"),
    },
    "not in 3D, with a piece from a third": {
      "_rels/.rels": relations(["/Model/main.model", "3dmodel"]),
      "3D/3dmodel.model": model(2, "Other"),
      "Model/main.model": strToU8(whole),
      "Parts/piece.model": strToU8(piece),
    },
  };
  for (const [name, content] of Object.entries(files)) {
    const file = zipSync(content);
    assert.deepEqual(objectNames(file), ["Lid"], name);
    assert.deepEqual(inPlayer(`${name}.3mf`, file, ["Lid"]), ["Lid"], name);
  }
});
test("3MF: objects of the same number in several models keep their own shape and colour in the player", () => {
  const sized = (xml, size) => xml.replaceAll('"9"', `"${size}"`);
  const model = (objects, items = "") =>
    strToU8(
      `<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"><resources>${objects}</resources><build>${items}</build></model>`,
    );
  const colour = (value) => `<basematerials id="5"><base name="c" displaycolor="${value}"/></basematerials>`;
  const from = (path, id, xml) =>
    xml.replace(`objectid="${id}"`, `p:path="/3D/Objects/${path}.model" objectid="${id}"`);
  const painted = 'pid="5" pindex="0"';
  const lid = model(colour("#ff0000") + object(1, painted));
  const box = model(colour("#0000ff") + sized(object(1, painted), 20));
  const relations = unzipSync(threeMf([], []))["_rels/.rels"];
  const files = {
    "in two files": {
      "3D/Objects/a.model": lid,
      "3D/Objects/b.model": box,
      "3D/3dmodel.model": model(
        from("a", 1, object(2, 'name="Lid"', [1])) + from("b", 1, object(3, 'name="Box"', [1])),
        '<item objectid="2"/><item objectid="3"/>',
      ),
    },
    "in the main model too, with a piece of a piece": {
      "3D/Objects/a.model": lid,
      "3D/Objects/b.model": model(from("a", 1, object(1, 'name="Lid"', [1]))),
      "3D/3dmodel.model": model(
        colour("#0000ff") + sized(object(1, `name="Box" ${painted}`), 20),
        `<item objectid="1"/>${from("b", 1, '<item objectid="1"/>')}`,
      ),
    },
    "in a model that nothing uses": {
      "3D/Objects/a.model": lid,
      "3D/Objects/b.model": model(sized(object(1), 50)),
      "3D/3dmodel.model": model(
        from("a", 1, object(2, 'name="Lid"', [1])) + colour("#0000ff") + sized(object(3, `name="Box" ${painted}`), 20),
        '<item objectid="2"/><item objectid="3"/>',
      ),
    },
  };
  for (const [name, content] of Object.entries(files)) {
    const file = zipSync({ "_rels/.rels": relations, ...content });
    const read = plain3mf(file);
    const drawn = measured(`${name}.3mf`, file, ["Lid", "Box"]);
    for (const [part, size, color] of [
      ["Lid", 9, "#ff0000"],
      ["Box", 20, "#0000ff"],
    ]) {
      assert.equal(Math.max(...read.get(part)), size, `${name}: ${part} in check`);
      const line = drawn.split("\n").find((l) => l.startsWith(`part   ${part} `));
      assert.match(
        line,
        new RegExp(`size \\[?${size}, ?${size}, ?${size}\\]? +${color}`),
        `${name}: ${part} in the player`,
      );
    }
  }
});
test("3MF: an object that is a piece of itself is read once, and one of endless pieces is refused", () => {
  assert.deepEqual(objectNames(threeMf([object(1, 'name="a"'), object(2, 'name="b"', [1, 2])], [2])), ["a"]);
  const doubled = Array.from({ length: 40 }, (_, i) => object(i + 2, "", [i + 1, i + 1]));
  assert.throws(() => objectNames(threeMf([object(1, 'name="a"'), ...doubled], [41])), /lays out more than/);
});
test("objects of one name are one part, in both kinds of files", async () => {
  const own = parseGuide(guide({ model: "m.glb", steps: [{ title: "x", show: ["Leg"] }] }));
  const leg = (await loadParts(own, async () => MODEL)).get("Leg").geometry;
  leg.computeBoundingBox();
  assert.equal(leg.getAttribute("position").count, 6);
  assert.equal(Math.round(leg.boundingBox.max.x), 110);
  const twice = plain3mf(threeMf([object(1, 'name="Leg"'), object(2, 'name="Leg"')], [1, 2]));
  assert.equal(twice.get("Leg").length, 2 * 4 * 9);
});
test("STL: a file is one part without a name, so the guide's key is its name; an object in it is told as missing", () => {
  const folder = join(dir, "stl");
  mkdirSync(folder);
  const facet = "facet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 9 0 0\nvertex 0 9 0\nendloop\nendfacet\n";
  writeFileSync(join(folder, "table top.1.stl"), `solid Some name\n${facet}endsolid Some name\n`);
  const write = (part) =>
    writeFileSync(
      join(folder, "guide.json"),
      JSON.stringify(guide({ parts: { "Table top.1": part }, steps: [{ title: "x" }] })),
    );
  write({ file: "table top.1.stl" });
  assert.equal(run("check", folder).status, 0);
  assert.match(run("parts", folder).stdout, /^part {3}Table top\.1 {2}\[0, 0, 0\]/);
  write({ file: "table top.1.stl", object: "Some name" });
  assert.match(run("check", folder).stderr, /table top\.1\.stl has no object "Some name"/);
  assert.match(run("parts", folder).stderr, /table top\.1\.stl has no object "Some name"/);
});
test("a GLB the player cannot unpack is told by check", () => {
  assert.throws(
    () => objectNames(glb([{ name: "a", mesh: 0 }], { extensionsRequired: ["KHR_draco_mesh_compression"] })),
    /compressed with KHR_draco_mesh_compression/,
  );
});
