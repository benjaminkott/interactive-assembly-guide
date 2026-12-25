import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BoxGeometry, ExtrudeGeometry, Path, Shape } from "three";
import { plain3mf } from "../dist/bambu.js";
import { parseGuide } from "../dist/format.js";
import { loadParts } from "../dist/load.js";
import { dry } from "../dist/remarks.js";

const box = (a, b) =>
  new BoxGeometry(...b.map((x, i) => x - a[i])).translate(...b.map((x, i) => (x + a[i]) / 2)).toNonIndexed();
/** An outline from above, as high as `to` says, with a round hole where one is given. */
const outline = (points, [from, to], hole) => {
  const shape = new Shape();
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  if (hole) {
    shape.holes.push(new Path().absarc(hole[0], hole[1], hole[2], 0, 2 * Math.PI, true));
  }
  return new ExtrudeGeometry(shape, { depth: to - from, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, from);
};
const round = (x, y, r, high) =>
  outline(
    Array.from({ length: 48 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 24), y + r * Math.sin((i * Math.PI) / 24)]),
    high,
  );
const square = [
  [0, 0],
  [60, 0],
  [60, 60],
  [0, 60],
];
/** What `check` says about ways, for these shapes and steps. */
const said = async (shapes, steps, more = {}) =>
  (
    await dry(
      parseGuide({ format: "assembly-guide", version: 1, title: "T", steps, ...more }),
      async () => new Map(Object.entries(shapes).map(([n, geometry]) => [n, { geometry, color: "#888888" }])),
    )
  )
    .map(String)
    .filter((line) => line.includes("goes through"));
const step = (...moves) => [{ title: "x", show: ["base", "part"], moves }];
const REST = " on its way; let it come from another side, or add a point to its path that leads round";

/** A tray with a thin wall round it: the part lies inside. */
const tray = { base: outline(square, [0, 40]), part: box([10, 10, 40], [30, 30, 50]) };
const wall = { base: box([0, 0, 0], [3, 80, 60]), part: box([10, 30, 0], [30, 50, 20]) };

test("a part that is pushed through a wall is named, one that comes from the free side is not", async () => {
  assert.deepEqual(await said(wall, step({ what: "part", from: [-60, 0, 0] })), [
    `steps.0.moves.0: "part" goes through "base"${REST}`,
  ]);
  assert.deepEqual(await said(wall, step({ what: "part", from: [60, 0, 0] })), []);
  assert.deepEqual(await said(wall, step({ what: "part", from: [0, 0, 90] })), []);
});
test("what stands there does not matter once it has gone, or while it is not there yet", async () => {
  const from = [-60, 0, 0];
  assert.deepEqual(await said(wall, [{ title: "x", show: ["part"], moves: [{ what: "part", from }] }]), []);
  const later = { what: "base", from: [0, 200, 0] };
  assert.deepEqual(await said(wall, step({ what: "part", from }, later)), []);
  assert.equal((await said(wall, step(later, { what: "part", from }))).length, 1);
});
test("a part whose turn sweeps through its neighbour is named, thick or thin", async () => {
  const swing = (degrees) => step({ what: "part", from: { turn: { axis: [0, 0, 1], degrees, at: [0, 0, 0] } } });
  const arm = box([0, -5, 0], [100, 5, 10]);
  const post = { part: arm, base: box([40, 40, 0], [60, 60, 30]) };
  const sheet = { part: arm, base: box([30, 60, -20], [90, 62, 40]) };
  for (const shapes of [post, sheet]) {
    assert.deepEqual(await said(shapes, swing(120)), [`steps.0.moves.0: "part" goes through "base"${REST}`]);
    assert.deepEqual(await said(shapes, swing(-120)), []);
  }
});
test("a path that cuts a corner is named, until a point leads round it", async () => {
  const cut = [
    [60, 0, -40],
    [0, 0, 60],
    [0, 0, 0],
  ];
  assert.deepEqual(await said(tray, step({ what: "part", path: cut })), [
    `steps.0.moves.0: "part" goes through "base"${REST}`,
  ]);
  assert.deepEqual(await said(tray, step({ what: "part", path: [cut[0], [60, 0, 60], ...cut.slice(1)] })), []);
});
test("the parts of a group are named by what moves, and what is in the way once", async () => {
  const shapes = {
    ...wall,
    lid: box([10, 30, 20], [30, 50, 30]),
    next: box([-20, 0, 0], [-15, 80, 60]),
    twin: box([10, 5, 0], [30, 25, 20]),
  };
  const move = { what: "both", from: [-60, 0, 0], again: [{ what: "twin", from: [-60, 0, 0] }] };
  const steps = [{ title: "x", show: Object.keys(shapes), moves: [move] }];
  const groups = { both: { parts: ["part", "lid"] } };
  const [both, twin, ...rest] = await said(shapes, steps, { groups });
  assert.match(both, /^steps\.0\.moves\.0: "both" goes through "(base|next)" and "(base|next)" on its way;/);
  assert.match(twin, /^steps\.0\.moves\.0: "twin" goes through /);
  assert.deepEqual(rest, []);
});
test("a dowel in a hole that is too small, or that the model does not have", async () => {
  const part = round(30, 30, 4, [10, 50]);
  const down = step({ what: "part", from: [0, 0, 60] });
  assert.deepEqual(await said({ part, base: outline(square, [0, 30], [30, 30, 3.8]) }, down), []);
  assert.deepEqual(await said({ part, base: outline(square, [0, 30]) }, down), []);
});
test("a screw cuts its way into what it holds, but not through what it has nothing to do with", async () => {
  const shapes = { part: round(30, 30, 3, [5, 40]), base: outline(square, [0, 30], [30, 30, 2.4]) };
  const turn = { axis: [0, 0, 1], degrees: -1080, at: [30, 30, 0] };
  const legs = [{ by: [0, 0, -30] }, { by: [0, 0, -25], turn }];
  assert.deepEqual(await said(shapes, step({ what: "part", legs, end: "screw" })), []);
  const roof = { ...shapes, roof: box([0, 0, 60], [60, 60, 70]) };
  const all = [{ title: "x", show: Object.keys(roof), moves: [{ what: "part", legs, end: "screw" }] }];
  assert.deepEqual(await said(roof, all), [`steps.0.moves.0: "part" goes through "roof"${REST}`]);
});
test("a snap fit: a hook that gives way as it passes an edge", async () => {
  const hook = [
    [0, 0],
    [4, 0],
    [4, 26],
    [5.2, 26],
    [4, 32],
    [0, 32],
  ];
  const shapes = { part: outline(hook, [0, 20]), base: box([4, 5, -10], [40, 25, 30]) };
  assert.deepEqual(await said(shapes, step({ what: "part", from: [0, -50, 0], end: "click" })), []);
});
test("a part that turns in a pocket the model does not have", async () => {
  const shapes = { part: box([20, 27, 5], [40, 33, 30]), base: outline(square, [0, 20]) };
  const turn = { axis: [0, 0, 1], degrees: 90, at: [30, 30, 0] };
  assert.deepEqual(await said(shapes, step({ what: "part", from: { turn } })), []);
});
test("a cable gives way, whatever language names it", async () => {
  const steps = step({ what: "part", from: [-60, 0, 0] });
  for (const name of ["USB-C cable", { en: "Power", de: "Stromkabel" }]) {
    assert.deepEqual(await said(wall, steps, { parts: { part: { name } } }), []);
  }
});
test("check has nothing to say about the ways of the side table", async () => {
  const at = new URL("../examples/side-table/", import.meta.url);
  const guide = parseGuide(JSON.parse(readFileSync(new URL("guide.json", at), "utf8")));
  const load = () => loadParts(guide, async (f) => new Uint8Array(readFileSync(new URL(f, at))), plain3mf);
  assert.deepEqual((await dry(guide, load)).map(String), []);
});
