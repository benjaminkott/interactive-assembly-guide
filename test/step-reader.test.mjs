import assert from "node:assert/strict";
import { test } from "node:test";
import { readStep } from "../dist/step.js";
import { StepError, readModel } from "../dist/step/model.js";
import { unescape } from "../dist/step/text.js";
import { cylinder, fileOf, solids } from "./step-solids.mjs";

/** Volume, box and the edges that only one triangle has. */
function measure({ points: p, index: x }) {
  const low = [0, 1, 2].map((k) => Math.min(...p.filter((_, i) => i % 3 === k)));
  const high = [0, 1, 2].map((k) => Math.max(...p.filter((_, i) => i % 3 === k)));
  const edges = new Map();
  const at = new Map();
  const name = (i) => {
    const key = [0, 1, 2].map((k) => p[3 * i + k].toFixed(6)).join();
    if (!at.has(key)) {
      at.set(key, at.size);
    }
    return at.get(key);
  };
  let volume = 0;
  for (let t = 0; t < x.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((r) => p[3 * x[t + k] + r]));
    volume +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6;
    for (let k = 0; k < 3; k++) {
      const i = name(x[t + k]);
      const j = name(x[t + ((k + 1) % 3)]);
      const key = i < j ? `${i} ${j}` : `${j} ${i}`;
      edges.set(key, (edges.get(key) ?? 0) + (i < j ? 1 : -1));
    }
  }
  return { volume, size: high.map((h, k) => h - low[k]), open: [...edges.values()].filter((n) => n).length };
}

for (const [name, { file, volume, size }] of Object.entries(solids)) {
  test(`${name}: closed, outwards, and as large as it should be`, () => {
    const { root, left } = readModel(file);
    assert.deepEqual(left, []);
    assert.equal(root.meshes.length, 1);
    const [mesh] = root.meshes;
    const m = measure(mesh);
    assert.equal(mesh.missing, 0);
    assert.equal(m.open, 0);
    assert.ok(Math.abs(m.volume / volume - 1) < 0.035, `${m.volume} is not about ${volume}`);
    m.size.forEach((s, k) => assert.ok(Math.abs(s - size[k]) < 0.25, `${m.size} is not about ${size}`));
    assert.ok(mesh.index.length / 3 < 4000);
  });
}
test("strings: every way a STEP file writes letters beyond ASCII", () => {
  for (const [raw, text] of [
    ["it''s", "it's"],
    ["a\\\\b", "a\\b"],
    ["K\\X\\F6rper", "Körper"],
    ["\\X2\\00D600DF\\X0\\ x", "Öß x"],
    ["\\X4\\0001F600\\X0\\", "😀"],
    ["Gr\\S\\v_e", "Grö_e"],
    ["\\PB\\\\S\\1", "ą"],
  ]) {
    assert.equal(unescape(raw), text);
  }
  assert.equal(
    readModel(fileOf(cylinder, { name: "Sitzfl\\X2\\00E4\\X0\\che; #1=X('" + "')" })).root.name,
    "Sitzfläche; #1=X(')",
  );
});
test("a face that can't be read leaves a hole, and says so", async () => {
  const text = solids.cylinder.file.toString().replace("CYLINDRICAL_SURFACE", "STRANGE_SURFACE");
  const made = await readStep(Buffer.from(text));
  assert.deepEqual(made.missing, [{ id: "thing", faces: 1 }]);
  assert.equal(made.parts.length, 1);
  assert.deepEqual((await readStep(solids.cylinder.file)).missing, []);
});
test("broken files end with a sentence or a part less, never with a crash or without end", () => {
  const files = Object.values(solids).map((s) => s.file.toString());
  let seed = 7;
  const chance = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  const began = Date.now();
  for (let i = 0; i < 400; i++) {
    let text = files[i % files.length];
    for (let k = 0; k <= chance(4); k++) {
      const at = 150 + chance(text.length - 150);
      const kind = chance(3);
      text =
        kind === 0
          ? text.slice(0, at) + text.slice(at + chance(60))
          : kind === 1
            ? text.slice(0, at) + "(),'#$*9.-;"[chance(11)] + text.slice(at + 1)
            : text.slice(0, at) + text.slice(at).replace(/#\d+/, `#${chance(90)}`);
    }
    try {
      readModel(Buffer.from(text));
    } catch (e) {
      assert.ok(e instanceof StepError, `${e.stack}\n${text}`);
    }
  }
  assert.ok(Date.now() - began < 60000);
});
