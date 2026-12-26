import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { objectNames } from "../dist/archive.js";
import { bodiesOf } from "../dist/bodies.js";
import { partId, readStep } from "../dist/step.js";
import { stepFile } from "./step-file.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-step-"));
const run = (...args) => spawnSync(process.execPath, [join(root, "dist/cli.js"), ...args], { encoding: "utf8" });
after(() => rmSync(dir, { recursive: true }));
const stool = {
  name: "Stool",
  parts: [
    {
      name: "Leg v3",
      blocks: [
        [
          [0, 0, 0],
          [30, 30, 400],
        ],
      ],
      color: [0.8, 0.4, 0.2],
    },
    {
      name: "Sitzfläche/Größe",
      blocks: [
        [
          [0, 0, 0],
          [300, 200, 20],
        ],
      ],
    },
  ],
  placed: [
    ["Leg v3", 0, 0, 0],
    ["Leg v3", 270, 0, 0],
    ["Leg v3", 0, 170, 0],
    ["Leg v3", 270, 170, 0],
    ["Sitzfläche/Größe", 0, 0, 400],
  ],
};
const extent = (p, k) => {
  const own = p.filter((_, i) => i % 3 === k);
  return [Math.min(...own), Math.max(...own)].map((x) => Math.round(x * 100) / 100 + 0);
};
const json = (glb) =>
  JSON.parse(
    Buffer.from(glb)
      .subarray(20, 20 + Buffer.from(glb).readUInt32LE(12))
      .toString(),
  );

test("omitted STEP directions keep copies on their intended axes after conversion", async () => {
  const file = stepFile({
    parts: [
      {
        name: "Rail",
        blocks: [
          [
            [0, 0, 0],
            [40, 10, 5],
          ],
        ],
      },
    ],
    placed: [
      ["Rail", 10, 20, 30, "", null, null],
      ["Rail", 60, 20, 30, "", [1, 0, 0], null],
      ["Rail", 80, 20, 30, "", [0, 0, 1], [0, 1, 0]],
    ],
  });
  const made = await readStep(file);
  const bodies = await bodiesOf("rails.glb", made.glb);
  assert.deepEqual(made.left, []);
  assert.deepEqual(
    bodies.map(({ points }) => [0, 1, 2].map((k) => extent(points, k))),
    [
      [
        [10, 50],
        [20, 30],
        [30, 35],
      ],
      [
        [60, 65],
        [20, 60],
        [30, 40],
      ],
      [
        [70, 80],
        [20, 60],
        [30, 35],
      ],
    ],
  );
});

test("every solid becomes a named part at its place, a repeated one with one shape", async () => {
  const made = await readStep(stepFile(stool));
  const bodies = await bodiesOf("a.glb", made.glb);
  assert.equal(made.parts.length, 5);
  assert.equal(made.shapes, 2);
  assert.deepEqual(made.unnamed, []);
  assert.deepEqual(objectNames(made.glb), made.parts);
  assert.deepEqual(made.parts.slice(0, 4), ["leg-1", "leg-2", "leg-3", "leg-4"]);
  assert.equal(json(made.glb).meshes.length, 2);
  const leg = bodies.find((b) => b.id === "leg-4");
  const top = bodies.find((b) => b.id === made.parts[4]);
  assert.equal(leg.label, "Leg");
  assert.deepEqual(
    [0, 1, 2].map((k) => extent(leg.points, k)),
    [
      [270, 300],
      [170, 200],
      [0, 400],
    ],
  );
  assert.deepEqual(extent(top.points, 2), [400, 420]);
  const colors = json(made.glb).materials.map(
    (m) => m.pbrMetallicRoughness.baseColorFactor[0] > m.pbrMetallicRoughness.baseColorFactor[2] + 0.2,
  );
  assert.ok(colors.includes(true));
});
test("inches become millimetres, and --up y stands a product up", async () => {
  const one = {
    parts: [
      {
        name: "A",
        blocks: [
          [
            [0, 0, 0],
            [1, 2, 3],
          ],
        ],
      },
      {
        name: "B",
        blocks: [
          [
            [0, 0, 3],
            [1, 2, 4],
          ],
        ],
      },
    ],
    placed: [
      ["A", 0, 0, 0],
      ["B", 0, 0, 0],
    ],
  };
  const [a] = await bodiesOf("a.glb", (await readStep(stepFile({ ...one, inches: true }))).glb);
  assert.deepEqual(
    [0, 1, 2].map((k) => extent(a.points, k)),
    [
      [0, 25.4],
      [0, 50.8],
      [0, 76.2],
    ],
  );
  const [b] = await bodiesOf("a.glb", (await readStep(stepFile(one), { up: "y" })).glb);
  assert.deepEqual(
    [0, 1, 2].map((k) => extent(b.points, k)),
    [
      [0, 1],
      [-3, 0],
      [0, 2],
    ],
  );
});
test("names become ids that every program reads alike", () => {
  for (const [name, id] of [
    ["Kopf/Fuß v12", "kopf-fuss"],
    ["Ø8 Dübel", "o8-dubel"],
    ["M4 × 20.step", "m4-x-20"],
    ["金属", ""],
    ["a".repeat(60), "a".repeat(40)],
  ]) {
    assert.equal(partId(name), id);
  }
});
test("solids without names are counted and said; those of one product stay together", async () => {
  const loose = await readStep(
    stepFile({
      parts: [
        {
          name: "a",
          title: "",
          blocks: [
            [
              [0, 0, 0],
              [9, 9, 9],
            ],
          ],
        },
        {
          name: "b",
          title: "Solid1",
          blocks: [
            [
              [0, 0, 9],
              [9, 9, 12],
            ],
          ],
        },
      ],
      placed: [
        ["a", 0, 0, 0],
        ["b", 0, 0, 0],
      ],
    }),
  );
  assert.deepEqual(loose.parts, ["part-1", "part-2"]);
  assert.equal(loose.unnamed.length, 2);
  const motor = await readStep(
    stepFile({
      parts: [
        {
          name: "Motor",
          blocks: [
            [
              [0, 0, 0],
              [9, 9, 9],
            ],
            [
              [0, 0, 9],
              [9, 9, 12],
            ],
          ],
        },
        {
          name: "Plate",
          blocks: [
            [
              [0, 0, -2],
              [9, 9, 0],
            ],
          ],
        },
      ],
      placed: [
        ["Motor", 0, 0, 0],
        ["Plate", 0, 0, 0],
      ],
    }),
  );
  assert.deepEqual(motor.products, [{ id: "motor", parts: ["motor-piece-1", "motor-piece-2"] }]);
  assert.deepEqual(
    (await bodiesOf("a.glb", motor.glb)).map((b) => [b.id, b.parts.length]),
    [
      ["motor", 2],
      ["plate", 1],
    ],
  );
});
test("what is no STEP file, is broken or holds no solid is said in a sentence", async () => {
  await assert.rejects(readStep(Buffer.from("solid x")), /not a STEP file/);
  await assert.rejects(readStep(stepFile(stool).subarray(0, 900)), /does not understand/);
  await assert.rejects(readStep(stepFile({ parts: [{ name: "Empty" }] })), /no solids/);
});
test("new turns a STEP file into a guide that check accepts; step writes the GLB alone", () => {
  const folder = join(dir, "stool");
  mkdirSync(folder);
  writeFileSync(join(folder, "stool.step"), stepFile(stool));
  const r = run("new", folder);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /stool\.glb: 5 parts, 2 different ones/);
  assert.match(r.stdout, /5 parts in \d steps/);
  const checked = run("check", folder);
  assert.equal(checked.status, 0, checked.stderr);
  assert.doesNotMatch(checked.stdout, /^!/m);
  assert.equal(run("step", join(folder, "stool.step"), "--out", join(dir, "out/a.glb")).status, 0);
  assert.equal(objectNames(readFileSync(join(dir, "out/a.glb"))).length, 5);
  assert.equal(run("step", join(folder, "stool.step")).status, 1);
  assert.equal(run("step", join(dir, "none.step"), "--out", join(dir, "b.glb")).status, 1);
});
test("one fused solid is no assembly, and new says so", () => {
  const folder = join(dir, "fused");
  mkdirSync(folder);
  writeFileSync(
    join(folder, "a.stp"),
    stepFile({
      parts: [
        {
          name: "Table",
          blocks: [
            [
              [0, 0, 0],
              [9, 9, 9],
            ],
          ],
        },
      ],
    }),
  );
  const r = run("new", folder);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /one solid, "table".*fused/);
  assert.ok(!existsSync(join(folder, "guide.json")));
});
test("the command reads STEP files with nothing else installed", () => {
  const alone = join(dir, "alone");
  mkdirSync(join(alone, "node_modules"), { recursive: true });
  cpSync(join(root, "dist"), join(alone, "dist"), { recursive: true });
  writeFileSync(join(alone, "package.json"), '{"type":"module"}');
  for (const m of ["fflate", "zod", "three"]) {
    cpSync(join(root, "node_modules", m), join(alone, "node_modules", m), { recursive: true });
  }
  writeFileSync(join(alone, "a.step"), stepFile(stool));
  const r = spawnSync(process.execPath, ["dist/cli.js", "step", "a.step", "--out", "a.glb"], {
    cwd: alone,
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /5 parts/);
});
test("a part with a face that can't be read is named", () => {
  writeFileSync(join(dir, "hole.step"), stepFile(stool).toString().replace("PLANE(", "STRANGE("));
  const r = run("step", join(dir, "hole.step"), "--out", join(dir, "hole.glb"));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /! faces that could not be read, so these parts have holes: leg-1 \(1\), leg-2 \(1\)/);
});
test("the player holds nothing of the reader", () =>
  assert.doesNotMatch(readFileSync(join(root, "dist/standalone.js"), "utf8"), /ISO-10303/));
test("the reader of STEP files needs no Node, so that a browser can use it", () => {
  for (const f of readdirSync(join(root, "dist/step")).filter((f) => f.endsWith(".js"))) {
    const text = readFileSync(join(root, "dist/step", f), "utf8");
    assert.doesNotMatch(text, /from "(?!\.\/)|\bBuffer\b|\bprocess\./, f);
  }
});
