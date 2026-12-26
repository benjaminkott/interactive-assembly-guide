import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseGuide } from "../dist/format.js";
import { plain3mf } from "../dist/bambu.js";
import { bodiesOf } from "../dist/bodies.js";
import { loadParts } from "../dist/load.js";
import { glb, object, threeMf } from "./model-files.mjs";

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

/** The corners of the part "a", as the player and as the draft read them. */
const corners = async (file, bytes) => {
  const guide = parseGuide({ format: "assembly-guide", version: 1, title: "T", model: file, steps });
  const played = (await loadParts(guide, async () => bytes)).get("a").geometry.getAttribute("position").array;
  const [drafted] = await bodiesOf(file, bytes);
  return { played: rounded(played), drafted: rounded(drafted.points) };
};
const rounded = (points) => [...points].map((x) => Math.round(x * 100) / 100 + 0);
const both = (points) => ({ played: points, drafted: points });

test("a GLB that keeps positions and normals side by side gives the corners alone", async () => {
  const values = new Float32Array([0, 0, 0, 0, 0, 1, 0.01, 0, 0, 0, 0, 1, 0, 0.01, 0, 0, 0, 1]);
  const accessor = { bufferView: 0, componentType: 5126, count: 3, type: "VEC3" };
  const file = glb(
    [{ name: "a", mesh: 0 }],
    {
      meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 } }] }],
      accessors: [
        { ...accessor, min: [0, 0, 0], max: [0.01, 0.01, 0] },
        { ...accessor, byteOffset: 12 },
      ],
      bufferViews: [{ buffer: 0, byteLength: 72, byteStride: 24 }],
    },
    new Uint8Array(values.buffer),
  );
  assert.deepEqual(await corners("m.glb", file), both([0, 0, 0, 10, 0, 0, 0, 0, 10]));
});

test("a GLB with positions as whole numbers has its true size and place", async () => {
  // 32767 stands for 1, and the node makes 20 mm of it and moves it by 5 mm.
  const values = new Int16Array([0, 0, 0, 0, 32767, 0, 0, 0, 0, 32767, 0, 0]);
  const file = glb(
    [{ name: "a", mesh: 0, scale: [0.02, 0.02, 0.02], translation: [0.005, 0, 0] }],
    {
      extensionsUsed: ["KHR_mesh_quantization"],
      extensionsRequired: ["KHR_mesh_quantization"],
      accessors: [
        {
          bufferView: 0,
          componentType: 5122,
          normalized: true,
          count: 3,
          type: "VEC3",
          min: [0, 0, 0],
          max: [32767, 32767, 0],
        },
      ],
      bufferViews: [{ buffer: 0, byteLength: 24, byteStride: 8 }],
    },
    new Uint8Array(values.buffer),
  );
  assert.deepEqual(await corners("m.glb", file), both([5, 0, 0, 25, 0, 0, 5, 0, 20]));
});

test("a mirrored part keeps its outside outside", async () => {
  // The triangle of the file faces the front; mirrored left to right it still does.
  const file = glb([{ name: "a", mesh: 0, scale: [-1, 1, 1] }]);
  assert.deepEqual(await corners("m.glb", file), both([0, 0, 0, 0, 0, 10, -10, 0, 0]));
});

test("a part that a 3MF mirrors keeps its outside outside in the draft", async () => {
  const file = threeMf([object(1), object(2, 'name="a"', [1], "-1 0 0 0 1 0 0 0 1 0 0 0")], [2]);
  const [{ points }] = await bodiesOf("m.3mf", file);
  assert.equal(Math.min(...points), -9);
  assert.ok(volume(points) > 0);
});
/** Six times what the triangles enclose: less than nothing where they face inwards. */
const volume = (p) => {
  let sum = 0;
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.slice(i, i + 9);
    sum += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return sum;
};

test("a 3MF that places its objects and puts them together is read without a browser too", () => {
  const file = threeMf([object(1), object(2, 'name="a"', [1, 1], "-1 0 0 0 1 0 0 0 1 20 0 40")], [2]);
  const points = plain3mf(file).get("a");
  assert.equal(points.length, 2 * 4 * 9);
  assert.deepEqual(rounded(points.slice(0, 9)), [20, 0, 40, 11, 0, 40, 20, 9, 40]);
});
