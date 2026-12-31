import assert from "node:assert/strict";
import { test } from "node:test";
import { Vector3 } from "three";
import { parseGuide } from "../dist/format.js";
import { Timeline } from "../dist/timeline.js";

const make = (steps, groups = {}) =>
  new Timeline(
    parseGuide({ format: "assembly-guide", version: 1, title: "T", groups, steps }),
    new Set(["a", "b", "c"]),
    100,
  );
const at = (t, step, time, part, p = [0, 0, 0]) =>
  new Vector3(...p)
    .applyMatrix4(t.matrices(step, time).get(part))
    .toArray()
    .map((x) => Math.round(x * 1000) / 1000 + 0);

test("a group keeps its starting pose until a movement turns the assembly over", () => {
  const upsideDown = { turn: { axis: [0, 1, 0], degrees: 180, at: [30, 20, 7] } };
  const t = make(
    [
      { title: "Fit the pad", set: { unit: upsideDown }, show: ["a", "b"], moves: [{ what: "b", from: [0, 0, -20] }] },
      { title: "Turn over", moves: [{ what: "unit", from: upsideDown }] },
    ],
    { unit: { parts: ["a", "b"] } },
  );
  assert.deepEqual(at(t, 0, 0, "a"), [60, 0, 14]);
  assert.deepEqual(at(t, 0, 0, "b"), [60, 0, 34]);
  for (const id of ["a", "b"]) {
    assert.deepEqual(at(t, 0, t.steps[0].length, id), at(t, 1, 0, id));
    assert.deepEqual(at(t, 1, t.steps[1].length, id), [0, 0, 0]);
  }
});
test("a part waits at the start of its way and ends in its place", () => {
  const t = make([{ title: "x", moves: [{ what: "a", from: [0, 0, 50] }] }]);
  const end = t.steps[0].length;
  assert.deepEqual(at(t, 0, 0, "a"), [0, 0, 50]);
  assert.deepEqual(at(t, 0, end, "a"), [0, 0, 0]);
  const [, , z] = at(t, 0, end / 2, "a");
  assert.ok(z > 0 && z < 50);
});
test("where a step leaves a part, the next one finds it", () => {
  const t = make([
    {
      title: "x",
      moves: [
        {
          what: "a",
          path: [
            [0, 0, 50],
            [0, 9, 0],
          ],
        },
      ],
    },
    { title: "y", moves: [{ what: "b", from: [5, 0, 0] }] },
  ]);
  assert.deepEqual(at(t, 1, 0, "a"), [0, 9, 0]);
});
test("a path flows on, and a pose on it brings the word from there on", () => {
  const way = (path) => make([{ title: "x", moves: [{ what: "a", path }] }]).steps[0].runs[0].ways[0].stretches;
  const turn = { axis: [0, 0, 1], degrees: 90 };
  const [bare, up, home] = [{ move: [0, 0, 50], turn }, [0, 20, 50], [0, 0, 0]];
  assert.deepEqual(
    way([bare, up, home]).map((s) => s.do),
    ["turn"],
    "as before",
  );
  assert.deepEqual(
    way([{ ...bare, do: "lift" }, up, home]).map((s) => [s.do, s.places.length]),
    [["lift", 3]],
    "the word stays, also where it turns",
  );
  const two = way([{ ...bare, do: "lift" }, { move: up, do: "insert" }, home]);
  assert.deepEqual(
    two.map((s) => s.do),
    ["lift", "insert"],
  );
  assert.equal(two[0].to, two[1].from, "without a stop");
  assert.throws(() => way([bare, { move: [0, 0, 0], do: "push" }]), /the last pose, so it has no do/);
});
test("a turn runs about its own axis and point", () => {
  const t = make([
    { title: "x", moves: [{ what: "a", from: { turn: { axis: [0, 0, 1], degrees: 90, at: [10, 0, 0] } } }] },
  ]);
  assert.deepEqual(at(t, 0, 0, "a", [20, 0, 0]), [10, 10, 0]);
  assert.deepEqual(at(t, 0, 0, "a", [10, 0, 0]), [10, 0, 0]);
  const mid = at(t, 0, t.steps[0].length / 2, "a", [20, 0, 0]);
  assert.ok(Math.abs(Math.hypot(mid[0] - 10, mid[1]) - 10) < 0.01);
  assert.deepEqual(at(t, 0, 99, "a", [20, 0, 0]), [20, 0, 0]);
});
test("a group carries what already moves inside it", () => {
  const t = make(
    [{ title: "x", moves: [{ what: "outer", from: [0, 0, 100], with: [{ what: "a", from: [7, 0, 0] }] }] }],
    { inner: { parts: ["a", "b"] }, outer: { parts: ["inner", "c"] } },
  );
  assert.deepEqual(at(t, 0, 0, "a"), [7, 0, 100]);
  assert.deepEqual(at(t, 0, 0, "c"), [0, 0, 100]);
});
test("a step shows what came before and what it moves, unless it says otherwise", () => {
  const t = make([
    { title: "x", moves: [{ what: "a", from: [1, 0, 0] }] },
    { title: "y", show: ["b"] },
    { title: "z", moves: [{ what: "c", from: [1, 0, 0] }] },
  ]);
  assert.deepEqual(
    t.steps.map((s) => [...s.visible].sort().join("")),
    ["a", "b", "abc"],
  );
});
test("set places a part before the step", () => {
  const t = make([
    { title: "x", set: { a: [0, 3, 0] } },
    { title: "y", set: { a: [0, 0, 0] } },
  ]);
  assert.deepEqual(at(t, 0, 0, "a"), [0, 3, 0]);
  assert.deepEqual(at(t, 1, 0, "a"), [0, 0, 0]);
});
test("legs go in, go forward without a stop and end at home", () => {
  const t = make([
    { title: "x", moves: [{ what: "a", legs: [{ by: [0, 0, -40] }, { by: [0, -6, 0] }], end: "click" }] },
  ]);
  const run = t.steps[0].runs[0];
  const [one, two] = run.ways[0].stretches;
  assert.deepEqual(at(t, 0, 0, "a"), [0, 6, 40]);
  assert.deepEqual(at(t, 0, run.from + one.to, "a"), [0, 6, 0]);
  assert.equal(two.from, one.to);
  assert.deepEqual(at(t, 0, run.to, "a"), [0, 0, 0]);
  const [, y, z] = at(t, 0, run.from + (two.from + two.to) / 2, "a");
  assert.ok(y > 0 && y < 6 && z === 0);
});
/** Where a part is, sixty times a second, while its move runs. */
const track = (t, run, what) => {
  const n = Math.round((run.to - run.from) * 60);
  return Array.from({ length: n + 1 }, (_, i) => at(t, 0, run.from + ((run.to - run.from) * i) / n, what));
};
const speeds = (all) => all.slice(1).map((p, i) => Math.hypot(...p.map((x, k) => x - all[i][k])));
test("a part goes through its stages and round the corners in one go", () => {
  for (const move of [
    { legs: [{ by: [0, 0, 60] }, { by: [90, 0, 0] }, { by: [0, 0, -40] }] },
    { path: [{ move: [-90, 0, -20], do: "lift" }, { move: [-90, 0, 40], do: "insert" }, [0, 0, 40], [0, 0, 0]] },
    {
      legs: [{ by: [0, 60, 0] }, { by: [90, 0, 0] }],
      with: [{ what: "b", legs: [{ by: [0, -60, 0] }, { by: [-90, 0, 0] }] }],
    },
  ]) {
    const t = make([{ title: "x", moves: [{ what: "a", ...move }] }]);
    const [run] = t.steps[0].runs;
    for (const what of ["a", ...(move.with ? ["b"] : [])]) {
      const all = track(t, run, what);
      const own = speeds(all);
      const top = Math.max(...own);
      const middle = own.slice(Math.round(own.length * 0.2), Math.round(own.length * 0.8));
      assert.ok(Math.min(...middle) > 0.35 * top, `it stops: ${Math.min(...middle) / top}`);
      own.slice(1).forEach((v, i) => assert.ok(Math.abs(v - own[i]) < 0.12 * top, `a jerk of ${(v - own[i]) / top}`));
    }
  }
});
test("the last stage is straight from its corner on", () => {
  const t = make([
    {
      title: "x",
      moves: [
        {
          what: "a",
          path: [
            [-90, 0, 40],
            [0, 0, 40],
            [0, 0, 0],
          ],
        },
      ],
    },
  ]);
  const all = track(t, t.steps[0].runs[0], "a");
  const inside = all.filter(([, , z]) => z < 40 - 1e-6);
  assert.ok(inside.length > 10);
  assert.ok(inside.every(([x]) => Math.abs(x) < 1e-6));
});
test("a part stops where the camera moves first and where it comes back", () => {
  const still = (legs) => {
    const t = make([{ title: "x", moves: [{ what: "a", legs }] }]);
    const own = speeds(track(t, t.steps[0].runs[0], "a"));
    return Math.min(...own.slice(10, -10)) < 0.01 * Math.max(...own);
  };
  assert.ok(still([{ by: [0, 0, 40] }, { by: [40, 0, 0], view: { turn: 10, tilt: 20 } }]));
  assert.ok(still([{ by: [0, 0, 40] }, { by: [0, 0, -20] }]));
  assert.ok(!still([{ by: [0, 0, 40] }, { by: [40, 0, 0] }]));
});
test("a click is held just before its place and then jumps", () => {
  const t = make([{ title: "x", moves: [{ what: "a", from: [0, 100, 0], end: "click" }] }]);
  const { from, to } = t.steps[0].runs[0];
  const y = (k) => at(t, 0, from + (to - from) * k, "a")[1];
  assert.ok(y(0.7) - y(0.85) < 1, "held");
  assert.ok(y(0.85) > 2 && y(0.85) < 5);
  assert.equal(y(1), 0);
  let before = Infinity;
  for (let k = 0; k <= 1; k += 0.01) {
    assert.ok(y(k) <= before);
    before = y(k);
  }
});
test("a leg that turns ends unturned, and its twin keeps pace", () => {
  const turn = { axis: [0, 0, 1], degrees: 90 };
  const t = make([
    {
      title: "x",
      moves: [
        {
          what: "a",
          legs: [
            { by: [0, 0, -40], view: { turn: 0, tilt: 0 } },
            { turn, view: { turn: 90, tilt: 0 } },
          ],
          with: [{ what: "b", legs: [{ by: [0, 0, -40] }, { turn }] }],
        },
      ],
    },
  ]);
  assert.deepEqual(at(t, 0, 0, "a", [10, 0, 0]), [0, -10, 40]);
  assert.deepEqual(at(t, 0, 99, "a", [10, 0, 0]), [10, 0, 0]);
  for (let s = 0; s < t.steps[0].length; s += 0.1) {
    assert.deepEqual(at(t, 0, s, "a", [10, 0, 0]), at(t, 0, s, "b", [10, 0, 0]));
  }
  assert.deepEqual(
    t.steps[0].cues.map((c) => c.view.turn),
    [32, 0, 90],
  );
});
test("the groups round a part carry it, its own way does not", () => {
  const over = { turn: { axis: [0, 1, 0], degrees: 180 } };
  const t = make(
    [
      {
        title: "x",
        set: { outer: over },
        moves: [
          { what: "a", from: [0, 0, -50] },
          { what: "outer", from: over },
        ],
      },
    ],
    { inner: { parts: ["a", "b"] }, outer: { parts: ["inner", "c"] } },
  );
  const by = (what, time) =>
    new Vector3(1, 2, 3)
      .applyMatrix4(t.carrier(0, time, what))
      .toArray()
      .map((x) => Math.round(x * 1000) / 1000 + 0);
  assert.deepEqual(by("a", 0), [-1, 2, -3]);
  assert.deepEqual(by("inner", 0), [-1, 2, -3]);
  assert.deepEqual(by("outer", 0), [1, 2, 3]);
  assert.deepEqual(by("a", 99), [1, 2, 3]);
});
test("glue goes on before the part comes, and only where the player shows it", () => {
  const guide = parseGuide({
    format: "assembly-guide",
    version: 1,
    title: "T",
    steps: [
      {
        title: "x",
        moves: [
          { what: "a", from: [0, 0, 50], end: "glue" },
          { what: "b", from: [0, 0, 50], end: "glue", view: { turn: 9, tilt: 9 } },
        ],
      },
    ],
  });
  const names = new Set(["a", "b"]);
  const t = new Timeline(guide, names, 100, true);
  const [plan] = t.steps;
  const [a, b] = plan.runs;
  assert.ok(
    0 < a.glue.from && a.glue.from < a.glue.to && a.glue.to < a.from && a.to < b.glue.from && b.to < plan.length,
  );
  assert.deepEqual(at(t, 0, a.glue.to, "a"), [0, 0, 50]);
  assert.deepEqual(at(t, 0, a.to, "a"), [0, 0, 0]);
  assert.equal(plan.cues.findLast((c) => c.from <= a.glue.from).glue, a);
  assert.equal(plan.cues.findLast((c) => c.from <= a.from).glue, undefined);
  assert.equal(plan.cues.findLast((c) => c.from <= b.from).view.turn, 9);
  const plain = new Timeline(guide, names, 100).steps[0];
  assert.ok(plain.runs.every((r) => !r.glue));
  const long = plan.length;
  const without = (n) => new Timeline(guide, names, 100, (built) => built.steps[0].runs.slice(0, n).map((r) => [0, r]));
  const [first] = without(1).steps;
  assert.ok(!first.runs[0].glue && first.runs[1].glue && first.length < long);
  const [neither] = without(2).steps;
  const near = (x) => (Number.isFinite(x) ? Math.round(x * 1e6) : x);
  assert.equal(near(neither.length), near(plain.length));
  assert.deepEqual(
    neither.cues.map((c) => [near(c.from), c.view]),
    plain.cues.map((c) => [near(c.from), c.view]),
  );
});

test("equal parts follow the first one by one, quicker, and are drawn where they are at any moment", () => {
  const [plan] = make([
    {
      title: "x",
      moves: [
        {
          what: "a",
          from: [0, 0, 50],
          end: "click",
          again: ["b", { what: "c", from: [0, 50, 0], view: { turn: 9, tilt: 9 } }],
        },
      ],
    },
  ]).steps;
  const [a, b, c] = plan.runs;
  assert.deepEqual(
    plan.runs.map((r) => r.ways[0].what),
    ["a", "b", "c"],
  );
  assert.deepEqual(
    plan.runs.map((r) => [r.nth, r.round.index, r.round.all.length]),
    [
      [0, 0, 3],
      [0, 1, 3],
      [0, 2, 3],
    ],
  );
  assert.ok(a.to < b.from && b.to < c.from && c.to < plan.length);
  assert.ok(b.to - b.from < (a.to - a.from) * 0.8);
  assert.equal(plan.cues.findLast((x) => x.from <= b.from).view.turn, 32);
  assert.equal(plan.cues.findLast((x) => x.from <= c.from).view.turn, 9);
  const t = make([
    { title: "x", moves: [{ what: "a", from: [0, 0, 50], again: ["b", { what: "c", from: [0, 50, 0] }] }] },
  ]);
  const [, two] = t.steps[0].runs;
  assert.deepEqual(
    ["a", "b", "c"].map((n) => at(t, 0, two.from, n)),
    [
      [0, 0, 0],
      [0, 0, 50],
      [0, 50, 0],
    ],
  );
  assert.deepEqual(
    ["a", "b", "c"].map((n) => at(t, 0, two.to, n)),
    [
      [0, 0, 0],
      [0, 0, 0],
      [0, 50, 0],
    ],
  );
  assert.deepEqual(at(t, 0, t.steps[0].length, "c"), [0, 0, 0]);
  assert.equal(Timeline.active(t.steps[0], two.from + 0.01), two);
});
test("many equal parts do not make a step long, and what has several in with stays one movement", () => {
  const names = Array.from({ length: 41 }, (_, i) => `p${i}`);
  const long = (n) =>
    new Timeline(
      parseGuide({
        format: "assembly-guide",
        version: 1,
        title: "T",
        steps: [{ title: "x", moves: [{ what: "p0", from: [0, 0, 50], again: names.slice(1, n) }] }],
      }),
      new Set(names),
      100,
    ).steps[0].length;
  assert.ok(long(12) < 12);
  assert.ok(long(41) < 30);
  const [plan] = make([
    {
      title: "x",
      moves: [
        {
          what: "a",
          from: [0, 0, 50],
          with: [
            { what: "b", from: [0, 0, 50] },
            { what: "c", from: [0, 0, 50] },
          ],
        },
      ],
    },
  ]).steps;
  assert.equal(plan.runs.length, 1);
  assert.equal(plan.runs[0].round, undefined);
});
test("the glue of equal parts goes on once, before the first", () => {
  const guide = parseGuide({
    format: "assembly-guide",
    version: 1,
    title: "T",
    steps: [{ title: "x", moves: [{ what: "a", from: [0, 0, 50], end: "glue", again: ["b", "c"] }] }],
  });
  const [plan] = new Timeline(guide, new Set(["a", "b", "c"]), 100, true).steps;
  assert.deepEqual(
    plan.runs.map((r) => Boolean(r.glue)),
    [true, false, false],
  );
  assert.ok(plan.runs[0].glue.to < plan.runs[0].from);
});
test("what a step brings is what it moves, but not the base it lays down first", () => {
  const down = (what) => ({ what, from: [0, 0, 20] });
  const t = make([
    { title: "x", moves: [down("a"), down("b")] },
    { title: "y", moves: [down("c")] },
    { title: "z" },
    { title: "w", show: ["a"], moves: [down("a")] },
  ]);
  assert.deepEqual(
    [0, 1, 2, 3].map((i) => [...t.brought(i)]),
    [["b"], ["c"], [], ["a"]],
  );
});
test("a part that a group reaches twice moves once", () => {
  const half = { turn: { axis: [0, 0, 1], degrees: 90, at: [0, 0, 0] } };
  const steps = [
    { title: "x", moves: [{ what: "all", from: [0, 0, 50] }] },
    { title: "y", moves: [{ what: "all", from: half }] },
  ];
  for (const groups of [
    { all: { parts: ["a", "drawer"] }, drawer: { parts: ["b", "a"] } },
    { all: { parts: ["b", "a", "a"] } },
  ]) {
    const t = make(steps, groups);
    assert.deepEqual(at(t, 0, 0, "a"), [0, 0, 50]);
    assert.deepEqual(at(t, 1, 0, "a", [10, 0, 0]), [0, 10, 0]);
    assert.deepEqual(at(t, 1, 0, "b", [10, 0, 0]), [0, 10, 0]);
  }
  const t = make(steps, { all: { parts: ["a", "drawer"] }, drawer: { parts: ["b", "a"] } });
  assert.deepEqual(t.members("all"), ["a", "b"]);
});
test("of two groups with the same parts the outer one carries, whatever else has moved", () => {
  const quarter = { turn: { axis: [0, 0, 1], degrees: 90, at: [0, 0, 0] } };
  const groups = {
    all: { parts: ["a", "drawer"] },
    drawer: { parts: ["b", "a"] },
    other: { parts: ["c", "d"] },
  };
  const set = { drawer: [10, 0, 0], other: [0, 0, 5], all: quarter };
  const names = Object.keys(set);
  for (const order of names.flatMap((x) => names.filter((y) => y !== x).map((y) => [x, y]))) {
    const all = [...order, ...names.filter((n) => !order.includes(n))];
    const t = new Timeline(
      parseGuide({
        format: "assembly-guide",
        version: 1,
        title: "T",
        groups,
        steps: [{ title: "x", set: Object.fromEntries(all.map((n) => [n, set[n]])), show: ["a", "b", "c", "d"] }],
      }),
      new Set(["a", "b", "c", "d"]),
      100,
    );
    assert.deepEqual(at(t, 0, 0, "a"), [0, 10, 0], all.join());
  }
});
test("a turn goes over into a straight way at one pace, and slower", () => {
  const turned = (degrees, move = [0, 0, 0]) => ({ move, turn: { axis: [1, 0, 0], degrees } });
  const t = make([
    { title: "x", moves: [{ what: "a", path: [turned(-68), turned(22), turned(112, [0, 400, 50]), [0, 400, 0]] }] },
  ]);
  const end = t.steps[0].length;
  const n = 400;
  const spots = Array.from({ length: n + 1 }, (_, i) => new Vector3(...at(t, 0, (end * i) / n, "a", [0, 50, 0])));
  const speeds = spots.slice(1).map((p, i) => p.distanceTo(spots[i]));
  const most = Math.max(...speeds);
  const jumps = speeds.slice(1).map((v, i) => Math.abs(v - speeds[i]));
  assert.ok(Math.max(...jumps) < 0.2 * most, `a jump of ${Math.max(...jumps) / most}`);
  assert.deepEqual(at(t, 0, end, "a"), [0, 400, 0]);
});
