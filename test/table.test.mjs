/** The first page has everything on a table, and the last one takes it from there into the product. */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Box3,
  BoxGeometry,
  CylinderGeometry,
  LatheGeometry,
  LineBasicMaterial,
  MeshBasicMaterial,
  Scene,
  Vector2,
  Vector3,
} from "three";
import { DrawnParts } from "../dist/drawn-parts.js";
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
    parts.map((p) => ({ parts: [p] })),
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
/** Something round with its axis along x: its outline as [radius, place on the axis]. */
const round = (name, outline, at = [0, 0, 0]) => {
  const g = new LatheGeometry(
    outline.map((p) => new Vector2(...p)),
    64,
  )
    .rotateZ(-Math.PI / 2)
    .translate(...at)
    .toNonIndexed();
  const own = g.getAttribute("position");
  return { name, points: [...own.array], shells: [new Box3().setFromBufferAttribute(own)], bent: null };
};
const disc = (r, half) => [
  [0, -half],
  [r, -half],
  [r, half],
  [0, half],
];
const sizes = (b) => b.getSize(new Vector3()).toArray().map(Math.round);
/** Which way a direction of the product looks on the table. */
const looks = (table, name, ...way) =>
  new Vector3(...way)
    .transformDirection(table.places.get(name))
    .toArray()
    .map((x) => Math.round(x) + 0);

test("a part lies on its largest flat side: wheels on their face, a cup with its opening up", () => {
  // Closed on the right, open on the left; the other cup the other way round.
  const cup = [
    [0, 5],
    [9, 5],
    [9, -5],
    [7, -5],
    [7, 3],
    [0, 3],
  ];
  const parts = [
    round("wheel", disc(25, 11)),
    round("cup", cup),
    round(
      "puc",
      cup.map(([r, x]) => [r, -x]),
    ),
    round("rod", disc(3, 60)),
    round("stub", disc(3, 7)),
    solid("brick", [
      [8, 8, 9.6],
      [0, 0, 0],
    ]),
  ];
  const table = new Table(
    parts.map((p) => ({ parts: [p] })),
    1.5,
    new Vector3(),
  );
  const [wheel, , , rod, stub, brick] = parts.map((p) => sizes(lying(table, p)));
  assert.equal(wheel[2], 22);
  assert.deepEqual(looks(table, "cup", 1, 0, 0), [0, 0, -1]);
  assert.deepEqual(looks(table, "puc", 1, 0, 0), [0, 0, 1]);
  assert.deepEqual(rod, [120, 6, 6], "what is round and long does not stand on its end");
  assert.deepEqual(stub, [14, 6, 6]);
  assert.equal(brick[2], 10, "a side that is little larger does not tip it over");
});
test("down says which side lies on the table, also for a piece of several parts", () => {
  const board = (name, x) =>
    solid(name, [
      [100, 60, 10],
      [x, 0, 0],
    ]);
  const [a, b, c, d] = ["a", "b", "c", "d"].map((n, i) => board(n, i * 200));
  const table = new Table(
    [
      { parts: [a], down: new Vector3(1, 0, 0) },
      { parts: [b], down: new Vector3(0, 0, 3) },
      { parts: [c, d], down: new Vector3(0, -1, 0) },
    ],
    1.5,
    new Vector3(),
  );
  assert.deepEqual(looks(table, "a", 1, 0, 0), [0, 0, -1]);
  assert.deepEqual(looks(table, "b", 0, 0, 1), [0, 0, -1]);
  for (const n of ["c", "d"]) {
    assert.deepEqual(looks(table, n, 0, -1, 0), [0, 0, -1]);
  }
  const guide = parseGuide({
    format: "assembly-guide",
    version: 1,
    title: "T",
    points: { left: [-1, 0, 0] },
    parts: { a: { down: [1, 0, 0] }, b: { down: "left" }, c: {} },
    groups: { own: { parts: ["c", "a"], down: [0, 0, 1] }, silent: { parts: ["c", "b"] } },
    steps: [{ title: "x", show: ["a"] }],
  });
  const timeline = new Timeline(guide, new Set(["a", "b", "c"]), 100);
  assert.deepEqual(timeline.down("a", ["a"]), [1, 0, 0]);
  assert.deepEqual(timeline.down("own", ["c", "a"]), [0, 0, 1]);
  assert.deepEqual(timeline.down("silent", ["c", "b"]), [-1, 0, 0]);
  assert.equal(timeline.down("c", ["c"]), undefined);
  const wrong = { ...guide, parts: { a: { down: [0, 0, 0] } }, groups: {} };
  assert.throws(() => parseGuide(wrong), /no direction/);
});
test("the table is read like a page: equal parts together in lines, the blocks in the order they come", () => {
  const block = (name, x, y, z) =>
    solid(name, [
      [x, y, z],
      [0, 0, 0],
    ]);
  const parts = [
    block("base", 120, 80, 10),
    ...[1, 2, 3, 4].map((i) => block(`peg ${i}`, 20, 10, 5)),
    block("tower", 50, 50, 60),
    ...[1, 2, 3].map((i) => block(`strip ${i}`, 70, 18, 3)),
    block("peg 5", 20, 10, 5),
    block("lid", 118, 78, 4),
  ];
  const table = new Table(
    parts.map((p) => ({ parts: [p] })),
    1.5,
    new Vector3(),
  );
  const boxes = new Map(parts.map((p) => [p.name, lying(table, p)]));
  const all = [...boxes.values()];
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(!meet(a, b))));
  const of = (kind) =>
    new Box3().copy([...boxes].filter(([n]) => n.startsWith(kind)).reduce((u, [, b]) => u.union(b), new Box3()));
  const blocks = ["base", "peg", "tower", "strip", "lid"].map(of);
  blocks.forEach((a, i) => {
    const b = blocks[i + 1];
    if (b) {
      const same = Math.abs(a.min.y - b.min.y) < 0.01;
      assert.ok(
        same ? b.min.x > a.max.x : b.max.y < a.min.y,
        "beside the one before with its front in line, or before it",
      );
      assert.ok(same || Math.abs(b.min.x - of("base").min.x) < 0.01, "a row begins at the left edge");
    }
  });
  const strips = [1, 2, 3].map((i) => boxes.get(`strip ${i}`));
  const [one, two, three] = strips.map((b) => b.min);
  assert.ok(two.clone().sub(one).distanceTo(three.clone().sub(two)) < 0.01, "even gaps");
  const tower = of("tower");
  for (const b of all) {
    if (b.min.y > tower.max.y && b.min.x < tower.max.x && b.max.x > tower.min.x) {
      assert.ok(b.min.y - tower.max.y > 0.5 * 50, "what lies behind something tall is seen");
    }
  }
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
  const table = new Table([{ parts: [lid, seal] }, { parts: [feet] }], 1.5, new Vector3());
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
  const table = new Table([{ parts: [leg] }], 1.5, new Vector3());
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

test("a finely meshed wheel lies on its face, and does not keep the reader waiting", () => {
  const mesh = new CylinderGeometry(30, 30, 20, 400, 40).toNonIndexed().getAttribute("position");
  const points = Array.from({ length: mesh.count }, (_, i) => new Vector3().fromBufferAttribute(mesh, i));
  const began = performance.now();
  const axis = new Vector3(0, 1, 0).transformDirection(straight(points, points));
  assert.ok(Math.abs(axis.z) > 0.9999, `${axis.toArray()}`);
  assert.ok(performance.now() - began < 3000);
});

test("the floor lies under the parts themselves, not under the box round one that stands at a slant", () => {
  const parts = new DrawnParts(new Scene(), new LineBasicMaterial(), new MeshBasicMaterial());
  parts.draw("rod", {
    color: "#888888",
    geometry: new CylinderGeometry(5, 5, 100, 32).rotateX(Math.PI / 2).rotateY(1),
  });
  const upright = new Stand();
  upright.makeRotationY(-1).setPosition(0, 0, 60);
  const poses = new Map([["rod", upright]]);
  assert.ok(Math.abs(parts.lowest(["rod"], poses) - 10) < 1e-3);
  assert.ok(parts.bounds(["rod"], poses).min.z < 6, "its box reaches lower");
  assert.ok(Math.abs(parts.lowest(["rod"], new Map([["rod", new Stand()]])) - parts.get("rod").box.min.z) < 1e-9);
});
