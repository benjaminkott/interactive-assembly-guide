import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseGuide } from "../dist/format.js";
import { plain3mf } from "../dist/bambu.js";
import { bodiesOf } from "../dist/bodies.js";
import { loadParts } from "../dist/load.js";
import { object, threeMf } from "./model-files.mjs";

/** The file as Node reads a small one: a piece of a larger block of memory, with other bytes around it. */
const amid = (path) => {
  const file = readFileSync(new URL(path, import.meta.url));
  const block = new Uint8Array(file.length + 200).fill(88);
  block.set(file, 100);
  return Buffer.from(block.buffer, 100, file.length);
};
const height = (part) => {
  part.geometry.computeBoundingBox();
  return Math.round(part.geometry.boundingBox.max.z);
};
const steps = [{ title: "x" }];

test("a file that lies in a larger block of memory is read alone", async () => {
  const glb = await loadParts(
    parseGuide({ format: "assembly-guide", version: 1, title: "T", model: "glue.glb", steps }),
    async () => amid("../site/demos/glue/glue.glb"),
  );
  assert.deepEqual([...glb.keys()], ["board", "badge", "block", "rail"]);
  assert.equal(height(glb.get("badge")), 15);
  const stl = await loadParts(
    parseGuide({ format: "assembly-guide", version: 1, title: "T", parts: { plate: { file: "plate.stl" } }, steps }),
    async () => amid("../examples/shelf-hook/plate.stl"),
  );
  assert.ok(height(stl.get("plate")) > 10);
});

test("a part's name in a GLB may have spaces", async () => {
  const guide = parseGuide(
    JSON.parse(readFileSync(new URL("../examples/key-rail/guide.json", import.meta.url), "utf8")),
  );
  const parts = await loadParts(guide, async () =>
    readFileSync(new URL("../examples/key-rail/key-rail.glb", import.meta.url)),
  );
  for (const name of ["Peg 1", "Wall plug 2", "Letter tray"]) {
    assert.ok(parts.has(name), name);
  }
});

test("a 3MF in another unit than millimetres is read in millimetres, by the check, the converter and the draft", async () => {
  for (const [unit, mm] of Object.entries({
    micron: 0.001,
    millimeter: 1,
    centimeter: 10,
    inch: 25.4,
    foot: 304.8,
    meter: 1000,
  })) {
    const file = threeMf([object(1, 'name="a"')], [1], unit);
    const widest = (points) => Math.max(...points.filter((_, i) => i % 3 === 0));
    assert.ok(Math.abs(widest(plain3mf(file).get("a")) - 9 * mm) < 1e-3 * mm, unit);
    const [body] = await bodiesOf("m.3mf", file);
    assert.ok(Math.abs(widest(body.points) - 9 * mm) < 1e-3 * mm, unit);
  }
});
