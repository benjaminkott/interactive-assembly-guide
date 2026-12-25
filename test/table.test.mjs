/** The first page has everything on a table, and the last one takes it from there into the product. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { Box3, BoxGeometry, Vector3 } from "three";
import { parseGuide } from "../dist/format.js";
import { ADDED, endLength, GATHER, LIT, TOGETHER, turnedBy, turnsFrom } from "../dist/ending.js";
import { Table, shareAt, straight } from "../dist/table.js";
import { Stand, Timeline } from "../dist/timeline.js";

/** A box of a size with its middle at a place, or several as one part. */
const solid = (name, ...all) => {
  const own = all.map(([size, at]) => new BoxGeometry(...size).toNonIndexed().translate(...at));
  const points = own.flatMap((g) => [...g.getAttribute("position").array]);
  return {
    name,
    points,
    shells: own.map((g) => new Box3().setFromBufferAttribute(g.getAttribute("position"))),
    bent: null,
  };
};
const corner = (p) => Array.from({ length: p.points.length / 3 }, (_, i) => new Vector3().fromArray(p.points, 3 * i));
const lying = (table, p) => new Box3().setFromPoints(corner(p).map((v) => v.applyMatrix4(table.places.get(p.name))));
const meet = (a, b) =>
  a.min.x < b.max.x - 0.01 && b.min.x < a.max.x - 0.01 && a.min.y < b.max.y - 0.01 && b.min.y < a.max.y - 0.01;

test("parts lie flat on the ground at their true size, and none on another", () => {
  const parts = [
    solid("board", [
      [200, 100, 10],
      [0, 0, 50],
    ]),
    ...[0, 1, 2, 3].map((i) =>
      solid(`leg ${i}`, [
        [10, 10, 150],
        [i * 40, 0, -80],
      ]),
    ),
    solid("side", [
      [5, 90, 60],
      [100, 0, 0],
    ]),
  ];
  const table = new Table(
    parts.map((p) => [p]),
    1.5,
    new Vector3(7, 8, -9),
  );
  const all = parts.map((p) => lying(table, p));
  const size = (b) => b.getSize(new Vector3()).toArray().map(Math.round);
  for (const [i, a] of all.entries()) {
    assert.ok(Math.abs(a.min.z + 9) < 1e-6, parts[i].name);
    for (const b of all.slice(i + 1)) {
      assert.ok(!meet(a, b));
    }
  }
  assert.deepEqual(size(all[1]), [150, 10, 10], "a leg lies down, along the reader's front edge");
  assert.deepEqual(
    size(all[5]).sort((a, b) => a - b),
    [5, 60, 90],
  );
  assert.equal(size(all[5])[2], 5);
  const lined = all.slice(1, 5).map((b) => b.min.x.toFixed(3));
  assert.ok(new Set(lined).size <= 2, "equal parts lie in a block");
});
test("what the hands take as one piece lies as one; bodies that stand apart lie each for itself", () => {
  const lid = solid("lid", [
    [50, 50, 5],
    [0, 0, 0],
  ]);
  const seal = solid("seal", [
    [40, 40, 2],
    [0, 0, 3],
  ]);
  const feet = solid(
    "feet",
    [
      [8, 8, 4],
      [0, 0, 0],
    ],
    [
      [8, 8, 4],
      [90, 0, 0],
    ],
  );
  const table = new Table([[lid, seal], [feet]], 1.5, new Vector3());
  const from = (n) => new Vector3().setFromMatrixPosition(table.places.get(n));
  assert.ok(from("lid").distanceTo(from("seal")) < 1e-6);
  assert.ok(!table.spread.has("lid"));
  const { by } = table.spread.get("feet");
  assert.equal(by.length, 2);
  assert.ok(by[1].x < -60, "the second foot comes to the first");
});
test("a part leaves its place on the table and arrives in the product exactly", () => {
  const leg = solid("leg", [
    [10, 10, 150],
    [40, 0, -80],
  ]);
  const table = new Table([[leg]], 1.5, new Vector3());
  const home = new Stand();
  const over = new Vector3(0, 0, -50);
  assert.equal(table.between("leg", 0, home, over, null), table.places.get("leg"));
  assert.equal(table.between("leg", 1, home, over, null), home);
  assert.equal(table.between("other", 0.5, home, over, null), home);
  const near = table.between("leg", 0.999, home, over, null).elements;
  assert.ok(near.every((x, i) => Math.abs(x - home.elements[i]) < 0.1));
  assert.ok(straight(corner(leg)).elements.every(Number.isFinite));
});
test("the end: together, lit, then what shows it in use, then once round and still", () => {
  assert.ok(shareAt(GATHER.from, 0, 5) === 0 && Math.abs(shareAt(TOGETHER, 4, 5) - 1) < 1e-9);
  assert.ok(turnsFrom(false) === TOGETHER + LIT && turnsFrom(true) >= ADDED.from + ADDED.each);
  for (const adds of [false, true]) {
    assert.equal(turnedBy(turnsFrom(adds), adds), 0);
    assert.ok(Math.abs(turnedBy(endLength(adds), adds) - 2 * Math.PI) < 1e-9);
  }
  const turns = Array.from({ length: 50 }, (_, i) => turnedBy(turnsFrom(true) + i * 0.3, true));
  assert.ok(
    turns.every((x, i) => !i || x > turns[i - 1]),
    "it never stands still between",
  );
});
test("what the end adds is no part of the product: not among its pieces, nor where a step left something open", () => {
  const guide = parseGuide({
    format: "assembly-guide",
    version: 1,
    title: "T",
    parts: { wall: { kind: "context" }, keys: { kind: "context" }, spare: { optional: true } },
    groups: { rail: { parts: ["board", "peg"] } },
    steps: [
      { title: "x", show: ["board"], moves: [{ what: "peg", from: [0, 9, 0] }] },
      {
        title: "y",
        moves: [
          { what: "rail", from: [0, 9, 0] },
          {
            what: "spare",
            path: [
              [0, 0, 9],
              [50, 0, 0],
            ],
          },
        ],
        show: ["wall", "rail", "spare"],
      },
    ],
    finish: { add: ["keys"] },
  });
  const timeline = new Timeline(guide, new Set(["board", "peg", "wall", "keys", "spare"]), 100);
  timeline.close();
  const { end } = timeline;
  assert.deepEqual([...end.added], ["keys"]);
  assert.deepEqual([...end.around], ["wall"]);
  assert.deepEqual(end.pieces.flat().sort(), ["board", "peg"], "what is optional and stands beside it stays away");
  assert.equal(end.step, 2);
  assert.deepEqual([...timeline.steps[2].visible].sort(), ["board", "keys", "peg", "wall"]);
});
