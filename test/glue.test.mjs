import assert from "node:assert/strict";
import { test } from "node:test";
import { BoxGeometry, CylinderGeometry, Matrix4, Vector3 } from "three";
import { parseGuide } from "../dist/format.js";
import { contact, Glues, nearest } from "../dist/glue.js";
import { dry } from "../dist/remarks.js";
import { Timeline } from "../dist/timeline.js";

const box = ([x, y, z], [X, Y, Z]) =>
  new BoxGeometry(X - x, Y - y, Z - z)
    .translate((x + X) / 2, (y + Y) / 2, (z + Z) / 2)
    .toNonIndexed()
    .getAttribute("position").array;
const solid = (name, points, m = new Matrix4()) => ({ name, points, m });
const joined = (...all) => Float32Array.from(all.flatMap((a) => [...a]));
const down = new Vector3(0, 0, -1);
const round = (v) => v.toArray().map((x) => Math.round(x * 10) / 10 + 0);
/** The room a film takes up, its size as the sum of its triangles, and whether its outline runs round all of it. */
const room = (f) => {
  const at = [0, 1, 2].map((k) => [...f.points].filter((_, i) => i % 3 === k));
  return at.map((a) => [Math.min(...a), Math.max(...a)].map((x) => Math.round(x * 10) / 10 + 0));
};
const covers = (f) => {
  let sum = 0;
  for (let i = 0; i < f.points.length; i += 9) {
    const [a, b, c] = [0, 3, 6].map((k) => new Vector3().fromArray(f.points, i + k));
    sum += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return sum;
};
const edge = (f) => {
  let sum = 0;
  for (let i = 0; i < f.rim.length; i += 18) {
    sum += new Vector3().fromArray(f.rim, i).distanceTo(new Vector3().fromArray(f.rim, i + 3));
  }
  return sum;
};
const near = (a, b, by = 0.1) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

const plate = solid("plate", box([0, 0, 0], [100, 60, 10]));
test("the whole face a part lies on is glued, in its true outline", () => {
  const [f, ...more] = contact([solid("badge", box([20, 10, 10], [50, 40, 14]))], [plate], down);
  assert.equal(more.length, 0);
  assert.equal(f.part, "plate");
  assert.deepEqual(round(f.normal), [0, 0, 1]);
  assert.deepEqual(room(f), [
    [20, 50],
    [10, 40],
    [10, 10],
  ]);
  near(covers(f), 900);
  near(edge(f), 120);
  const [disc] = contact(
    [
      solid(
        "disc",
        new CylinderGeometry(10, 10, 4, 48)
          .rotateX(Math.PI / 2)
          .translate(40, 30, 12)
          .toNonIndexed()
          .getAttribute("position").array,
      ),
    ],
    [plate],
    down,
  );
  near(covers(disc), 24 * 100 * Math.sin(Math.PI / 24));
  near(edge(disc), 48 * 20 * Math.sin(Math.PI / 48));
});
test("a hole in the face stays free, and its rim is part of the outline", () => {
  const frame = joined(
    box([20, 10, 10], [60, 15, 14]),
    box([20, 45, 10], [60, 50, 14]),
    box([20, 15, 10], [25, 45, 14]),
    box([55, 15, 10], [60, 45, 14]),
  );
  const all = contact([solid("frame", frame)], [plate], down);
  near(
    all.reduce((s, f) => s + covers(f), 0),
    40 * 40 - 30 * 30,
  );
  assert.equal(all.length, 1);
  near(edge(all[0]), 160 + 120);
});
test("a part that overhangs gets glue only where it lies on something", () => {
  const [f] = contact([solid("badge", box([80, 20, 10], [140, 40, 14]))], [plate], down);
  assert.deepEqual(room(f), [
    [80, 100],
    [20, 40],
    [10, 10],
  ]);
  near(edge(f), 80);
});
test("a strip is covered along its length, and each of four feet is a face of its own", () => {
  const [strip] = contact([solid("strip", box([10, 20, 10], [90, 26, 12]))], [plate], down);
  near(strip.long, 80);
  near(strip.wide, 6);
  assert.ok(strip.path.every(({ at, side }) => Math.abs(at.y - 23) < 0.01 && Math.abs(side.length() - 3) < 0.01));
  near(strip.path[0].at.distanceTo(strip.path.at(-1).at), 80, 4);
  const at = [
    [4, 4],
    [88, 4],
    [4, 48],
    [88, 48],
  ];
  const feet = contact(
    [solid("feet", joined(...at.map(([x, y]) => box([x, y, 10], [x + 8, y + 8, 30]))))],
    [plate],
    down,
  );
  assert.deepEqual(
    feet.map((f) => room(f).slice(0, 2).join()).sort(),
    at.map(([x, y]) => [x, x + 8, y, y + 8].join()).sort(),
  );
});
test("in a seat with some play the glue goes on its ground, not on its walls", () => {
  const seat = joined(
    box([0, 0, 0], [40, 40, 2]),
    box([0, 0, 2], [10, 40, 8]),
    box([30, 0, 2], [40, 40, 8]),
    box([10, 0, 2], [30, 10, 8]),
    box([10, 30, 2], [30, 40, 8]),
  );
  const all = contact([solid("in", box([10.2, 10.2, 2.1], [29.8, 29.8, 7]))], [solid("seat", seat)], down);
  assert.deepEqual(all.map(room), [
    [
      [10.2, 29.8],
      [10.2, 29.8],
      [2, 2],
    ],
  ]);
});
test("the glue can go on the part that comes, and both may stand turned over", () => {
  const m = new Matrix4().makeRotationX(Math.PI).setPosition(0, 0, 80);
  const badge = box([20, 10, 10], [50, 40, 14]);
  const [own] = contact([solid("badge", badge)], [plate], down, true);
  assert.equal(own.part, "badge");
  assert.equal(round(own.normal)[2], -1);
  const [over] = contact([solid("badge", badge, m)], [solid("plate", plate.points, m)], new Vector3(0, 0, 1));
  assert.equal(round(over.normal)[2], 1);
  assert.deepEqual(room(over), [
    [20, 50],
    [10, 40],
    [10, 10],
  ]);
});
test("no clear contact: nothing near, or a round pin in its hole", () => {
  assert.deepEqual(contact([solid("badge", box([20, 10, 12], [50, 40, 14]))], [plate], down), []);
  const hole = new CylinderGeometry(4.1, 4.1, 20, 40, 1, true)
    .scale(-1, 1, 1)
    .toNonIndexed()
    .getAttribute("position").array;
  const pin = new CylinderGeometry(4, 4, 30, 31).toNonIndexed().getAttribute("position").array;
  assert.deepEqual(contact([solid("pin", pin)], [solid("hole", hole)], down), []);
});
test("a named place is put on the surface nearest to it", () => {
  const n = nearest(new Vector3(30, 30, 10.5), [plate]);
  assert.deepEqual([n.part, round(n.at), round(n.normal), n.off], ["plate", [30, 30, 10], [0, 0, 1], 0.5]);
});

const points = {
  plate: plate.points,
  badge: box([20, 10, 10], [50, 40, 14]),
  twin: box([60, 10, 10], [90, 40, 14]),
  far: box([0, 0, 30], [5, 5, 35]),
};
const glued = (move, more = {}) => {
  const guide = parseGuide({
    format: "assembly-guide",
    version: 1,
    title: "T",
    supplies: [{ name: "Glue" }],
    steps: [
      {
        title: "x",
        text: "y",
        show: ["plate", "badge", "twin", "far"],
        moves: [
          { what: "badge", from: [0, 0, 40], end: "glue", ...move },
          { what: "far", from: [0, 0, 9] },
        ],
        ...more,
      },
    ],
  });
  let glues;
  const t = new Timeline(guide, new Set(Object.keys(points)), 60, (built) =>
    (glues = new Glues(guide, built, (n) => points[n])).unplaced(),
  );
  return { guide, t, glues, run: t.steps[0].runs[0], glue: glues.of(0).get(t.steps[0].runs[0]) };
};
test("the guide's own word tells the three ways apart: the whole face, drops, a line", () => {
  const two = glued({ with: [{ what: "twin", from: [0, 0, 40] }] }).glue;
  assert.equal(two.kind, "area");
  assert.deepEqual(
    two.films.map((f) => room(f)[0]),
    [
      [20, 50],
      [60, 90],
    ],
  );
  assert.ok(two.films.every((_, i) => two.spots.some((s) => s.film === i)));
  const at = glued({
    glue: {
      at: [
        [25, 15, 10],
        [45, 35, 10],
      ],
    },
  }).glue;
  assert.deepEqual(at.spots.map((s) => round(s.at)).sort(), [
    [25, 15, 10],
    [45, 35, 10],
  ]);
  assert.deepEqual([at.kind, at.films.length], ["drops", 0]);
  const line = glued({
    glue: {
      on: "badge",
      line: [
        [25, 15, 10],
        [45, 15, 10],
        [45, 35, 10],
      ],
    },
  }).glue;
  assert.ok(line.kind === "line" && line.spots.length === 3 && line.spots.every((s) => s.part === "badge"));
});
test("a drop is small and stays on its face", () => {
  const [mid, side] = glued({
    glue: {
      at: [
        [50, 30, 10],
        [98, 30, 10],
      ],
    },
  }).glue.spots.sort((a, b) => a.at.x - b.at.x);
  assert.ok(mid.r > 1 && mid.r <= 4);
  assert.ok(side.r < 0.7 && side.most < 2);
});
test("glue without a place costs no time and is told by check", async () => {
  const lost = glued({ glue: { at: [[25, 15, 30]] } });
  const plain = new Timeline(lost.guide, new Set(Object.keys(points)), 60);
  assert.equal(lost.glue, undefined);
  assert.equal(lost.run.glue, undefined);
  const times = (p) => [p.length, ...p.runs.flatMap((r) => [r.from, r.to])].map((x) => x.toFixed(6));
  assert.deepEqual(times(lost.t.steps[0]), times(plain.steps[0]));
  const load = async () =>
    new Map(
      Object.keys(points).map((n) => [
        n,
        { color: "#888888", geometry: { index: null, getAttribute: () => ({ array: points[n] }) } },
      ]),
    );
  assert.match(
    (await dry(lost.guide, load)).join(),
    /steps\.0\.moves\.0: .*\[25, 15, 30\] is 16 away from "far"|steps\.0\.moves\.0: .*\[25, 15, 30\] is \d+ away from "plate"/,
  );
  // "far" hovers, so that it is far from everything: that is another remark.
  const about = (await dry(glued({}).guide, load)).map(String).filter((l) => !l.includes("in the air"));
  assert.deepEqual(about, []);
});
test("glue that was found is kept for a move that stands as it did, and for no other", async () => {
  const { Planner } = await import("../dist/planner.js");
  const { parseGuide } = await import("../dist/format.js");
  const { BoxGeometry } = await import("three");
  const parts = new Map(
    ["base", "one", "two"].map((n, i) => [
      n,
      {
        geometry: new BoxGeometry(i ? 20 : 100, 40, 10).translate(i === 1 ? -30 : i === 2 ? 30 : 0, 0, i ? 10 : 0),
        color: "#888888",
      },
    ]),
  );
  const guide = (height, more = {}) =>
    parseGuide({
      format: "assembly-guide",
      version: 1,
      title: "x",
      parts: Object.fromEntries(
        [...parts.keys()].map((n) => [
          n,
          {
            box: [
              [0, 0, 0],
              [1, 1, 1],
            ],
          },
        ]),
      ),
      steps: [
        { title: "x", text: "y", show: ["base", "one"], moves: [{ what: "one", from: [0, 0, 40], end: "glue" }] },
        { title: "x", text: "y", moves: [{ what: "two", from: [0, 0, height], end: "glue", ...more }] },
      ],
    });
  const found = ({ glues, timeline }) => timeline.steps.slice(0, 2).map((s, i) => glues.of(i).get(s.runs[0]));
  const planner = new Planner(parts);
  const first = found(planner.plan(guide(40)));
  assert.equal(first[0].kind, "area");
  const higher = found(planner.plan(guide(40, { glue: { at: [[30, 0, 5]] } })));
  assert.equal(higher[0], first[0], "the step nobody touched is not searched again");
  assert.equal(higher[1].kind, "drops");
  assert.deepEqual(higher, found(new Planner(parts).plan(guide(40, { glue: { at: [[30, 0, 5]] } }))));
  const side = guide(40);
  side.steps[1].set = { base: [0, 0, -50] };
  assert.equal(planner.plan(side).timeline.steps[1].runs[0].glue, undefined, "the base is somewhere else now");
});
