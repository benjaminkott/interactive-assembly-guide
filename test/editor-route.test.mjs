/** The movements of parts as the editor changes them: every one of every example, and what is written for it. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Vector3 } from "three";
import { inStep } from "../dist/editor/moves.js";
import {
  addStop,
  canChange,
  changeRoute,
  matrixAt,
  matrixBetween,
  moveNode,
  originOf,
  removeStop,
  routeOf,
  turnNode,
  twinsOf,
} from "../dist/editor/route.js";
import { valueOf } from "../dist/editor/text.js";
import { parseGuide } from "../dist/format.js";
import { Timeline } from "../dist/timeline.js";

const textOf = (name) =>
  readFileSync(fileURLToPath(new URL(`../examples/${name}/guide.json`, import.meta.url)), "utf8");
const ALL = readdirSync(fileURLToPath(new URL("../examples", import.meta.url)));
const PLACES = { middle: () => [10, 20, 30], centre: [0, 0, 0], size: 300 };
const membersOf = (text) => valueOf(text).steps.flatMap((s, i) => inStep(s, i));
const at = (text, m) => membersOf(text).find((x) => String(x.path) === String(m.path));
const near = (a, b, most = 0.03) => a.elements.every((x, i) => Math.abs(x - b.elements[i]) < most);
const plus = (a, b) => a.map((x, k) => x + b[k]);
/** What is not the same in two guides: the paths of the values. */
function apart(a, b, path = []) {
  if (a && b && typeof a === "object" && typeof b === "object") {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => apart(a[k], b[k], [...path, k]));
  }
  return Object.is(a, b) ? [] : [path.join(".")];
}
/** A guide with one step and one move. */
const guide = (move, more = {}) =>
  JSON.stringify({ $schema: "x", title: "T", steps: [{ title: "One", moves: [move] }], ...more }, null, 2);
const change = (text, nth, does, { equal = false, places = PLACES, step = 0 } = {}) => {
  const m = inStep(valueOf(text).steps[step], step)[nth];
  const next = does(routeOf(m.track));
  return changeRoute(text, m, next, equal, places);
};

test("every start and stop of every example can be moved there and back, and nothing else changes", () => {
  let count = 0;
  for (const name of ALL) {
    const text = textOf(name);
    for (const m of membersOf(text)) {
      const r = routeOf(m.track);
      if (!canChange(r)) {
        continue;
      }
      for (let i = 0; i < r.nodes.length - 1; i++) {
        const to = moveNode(r, i, plus(r.nodes[i].move, [7, -3, 5]));
        const out = changeRoute(text, m, to, false, PLACES);
        if (out.no) {
          assert.match(out.no, /puts the part there/);
          continue;
        }
        const now = at(out.text, m);
        const what = `${name} ${m.path.join(".")} node ${i}`;
        const back = routeOf(now.track);
        assert.ok(near(matrixAt(back, i), matrixAt(to, i)), what);
        r.nodes.forEach((_, k) => assert.ok(k === i || near(matrixAt(back, k), matrixAt(r, k)), `${what}, ${k} stays`));
        // Only this movement, and what has put the part there before.
        const origin = i === 0 && originOf(valueOf(text), m);
        const mine = [m.path, ...(origin ? [origin.path] : [])].map((p) => p.join("."));
        for (const p of apart(valueOf(text), valueOf(out.text))) {
          assert.ok(mine.some((x) => p === x || p.startsWith(`${x}.`)) || m.nth === 0, `${what} changes ${p}`);
        }
        parseGuide(valueOf(out.text));
        count++;
      }
    }
  }
  assert.ok(count > 300, `${count}`);
});

test("a movement that is written again as it is leaves the text alone, in every example", () => {
  for (const name of ALL) {
    const text = textOf(name);
    for (const m of membersOf(text)) {
      const r = routeOf(m.track);
      if (canChange(r)) {
        assert.equal(changeRoute(text, m, { ...r }, true, PLACES).text, text);
      }
    }
  }
});

test("a stop does not change how the part goes, and taking it out gives the old text back", () => {
  for (const name of ALL) {
    const text = textOf(name);
    for (const m of membersOf(text)) {
      const r = routeOf(m.track);
      if (!canChange(r) || m.alone) {
        continue;
      }
      for (let i = 0; i < r.nodes.length - 1; i++) {
        const more = addStop(r, i);
        if (!more) {
          assert.ok(r.screws.has(i));
          continue;
        }
        const out = changeRoute(text, m, more, false, PLACES).text;
        const now = routeOf(at(out, m).track);
        assert.equal(now.nodes.length, r.nodes.length + 1);
        assert.ok(near(matrixAt(now, i + 1), matrixBetween(r, i, 0.5)), `${name} ${m.path} ${i}`);
        parseGuide(valueOf(out));
        const less = removeStop(now, i + 1);
        const back = changeRoute(out, at(out, m), less, false, PLACES).text;
        const own = routeOf(at(back, m).track);
        r.nodes.forEach((_, k) => assert.ok(near(matrixAt(own, k), matrixAt(r, k)), `${name} ${m.path} ${i} back`));
      }
    }
  }
});

test("a straight movement with a stop becomes a path; the words of the others stay", () => {
  const one = guide({ what: "a", from: [0, -90, 0], end: "click" });
  const out = change(one, 0, (r) => moveNode(addStop(r, 0), 1, [0, -45, 20]));
  assert.deepEqual(valueOf(out.text).steps[0].moves[0], {
    what: "a",
    path: [
      [0, -90, 0],
      [0, -45, 20],
      [0, 0, 0],
    ],
    end: "click",
  });
  const legs = guide({
    what: "a",
    legs: [
      { by: [0, 0, 20], do: "lift" },
      { by: [0, 60, 0], do: "push", seconds: 2 },
    ],
  });
  assert.deepEqual(valueOf(change(legs, 0, (r) => moveNode(r, 1, [0, -60, 10])).text).steps[0].moves[0].legs, [
    { by: [0, 0, 30], do: "lift" },
    { by: [0, 60, -10], do: "push", seconds: 2 },
  ]);
});

test("the keys of tools stay when a movement is changed", () => {
  const turn = { axis: [0, 0, 1], degrees: 90, at: [0, 0, 0], "x-in": 2 };
  const pose = { move: [0, 0, 50], turn, "x-tool": 1 };
  const further = (r) => moveNode(r, 0, [0, 0, 70]);
  const round = (r) => turnNode(r, 0, [0, 0, 1], 30, [0, 0, 0]);
  const written = (move, does) => valueOf(change(guide({ what: "a", ...move }), 0, does).text).steps[0].moves[0];
  assert.deepEqual(written({ from: pose }, further).from, { ...pose, move: [0, 0, 70] });
  assert.deepEqual(written({ from: pose }, round).from, { ...pose, turn: { ...turn, degrees: 120 } });
  assert.deepEqual(written({ from: pose }, (r) => moveNode(addStop(r, 0), 1, [9, 0, 20])).path[0], pose);
  assert.deepEqual(written({ path: [pose, [0, 0, 0]] }, further).path[0], { ...pose, move: [0, 0, 70] });
  assert.deepEqual(written({ path: [pose, [0, 0, 0]] }, round).path[0], { ...pose, turn: { ...turn, degrees: 120 } });
  const leg = { by: [0, 0, -50], turn: { ...turn, axis: [1, 0, 0] }, "x-tool": 1 };
  const turned = written({ legs: [leg] }, (r) => turnNode(r, 0, [1, 0, 0], -30, [0, 0, 0])).legs[0];
  assert.deepEqual([turned["x-tool"], turned.turn["x-in"]], [1, 2]);
  assert.notEqual(turned.turn.degrees, 90);
  // Where the part is laid down by its step, that place has them too.
  const text = guide({ what: "a", path: [pose, [0, 0, 0]] });
  const laid = valueOf(text);
  laid.steps[0].set = { a: pose };
  const next = valueOf(change(JSON.stringify(laid), 0, further).text).steps[0];
  assert.deepEqual(next.set.a, { ...pose, move: [0, 0, 70] });
});

test("a part turns about its middle, a stop that stands as the start does turns with it, and a stop can turn about a line of its own", () => {
  const middle = [10, 20, 30];
  const text = guide({
    what: "a",
    path: [
      [0, -90, 0],
      [0, -90, 50],
      [0, 0, 50],
      [0, 0, 0],
    ],
  });
  const m = membersOf(text)[0];
  const r = routeOf(m.track);
  const turned = turnNode(r, 0, [0, 0, 1], 90, middle);
  const c = new Vector3(...middle);
  const spot = (r, i) => c.clone().applyMatrix4(matrixAt(r, i));
  assert.ok(spot(turned, 0).distanceTo(spot(r, 0)) < 0.05);
  assert.deepEqual(
    turned.nodes.map((n) => n.degrees),
    [90, 0, 0, 0],
  );
  // Then the first stop too, about the same line, and after that the start about another: the stop goes with it.
  const both = turnNode(turned, 1, [0, 0, 1], 90, middle);
  const over = turnNode(both, 0, [1, 0, 0], 90, middle);
  assert.equal(over.nodes[1].degrees, over.nodes[0].degrees);
  assert.ok(spot(over, 1).distanceTo(spot(r, 1)) < 0.05);
  assert.equal(over.nodes[2].degrees, 0);
  // The stop alone about another line: the rest stays as it is.
  const own = turnNode(both, 1, [1, 0, 0], 90, middle);
  assert.ok(spot(own, 1).distanceTo(spot(r, 1)) < 0.05);
  assert.ok(own.nodes[1].line);
  assert.deepEqual([own.nodes[0], own.nodes[2]], [both.nodes[0], both.nodes[2]]);
  const said = changeRoute(text, m, own, false, PLACES).text;
  const path = valueOf(said).steps[0].moves[0].path;
  assert.notDeepEqual(path[0].turn.axis, path[1].turn.axis);
  assert.deepEqual(path.slice(2), valueOf(text).steps[0].moves[0].path.slice(2));
  // In stages there is one line for all.
  const legs = routeOf({ what: "a", legs: [{ by: [0, 0, -9] }, { turn: { axis: [0, 0, 1], degrees: 90 } }] });
  assert.equal(turnNode(legs, 1, [1, 0, 0], 90, middle), null);
  const back = routeOf(membersOf(changeRoute(text, m, over, false, PLACES).text)[0].track);
  over.nodes.forEach((_, i) => assert.ok(near(matrixAt(back, i), matrixAt(over, i))));
  // Four quarters are none.
  let round = r;
  for (let i = 0; i < 4; i++) {
    round = turnNode(round, 0, [0, 0, 1], 90, middle);
  }
  assert.deepEqual(changeRoute(text, m, round, false, PLACES).text, text);
});

test("a screw keeps its thread: the stop before it stays on its line, and has no turn of its own", () => {
  const text = textOf("shelf-hook");
  const m = membersOf(text).find((x) => x.track.legs?.some((l) => l.turn));
  const r = routeOf(m.track);
  const [s] = r.screws;
  const own = [r.nodes[s + 1].move, r.nodes[s].move].map((v) => new Vector3(...v));
  const line = own[1].clone().sub(own[0]).normalize();
  const moved = moveNode(r, s, plus(r.nodes[s].move, [50, 50, 50]));
  const off = new Vector3(...moved.nodes[s].move).sub(own[0]);
  assert.ok(off.clone().normalize().distanceTo(line) < 1e-3);
  assert.equal(turnNode(r, s, [1, 0, 0], 90, [0, 0, 0]), null);
  assert.equal(addStop(r, s), null);
  assert.equal(removeStop(r, s), null);
  const out = changeRoute(text, m, moved, false, PLACES).text;
  assert.deepEqual(
    at(out, m).track.legs.map((l) => l.turn),
    m.track.legs.map((l) => l.turn),
  );
  assert.equal(turnNode(r, 0, [0, 0, 1], 90, [10, 20, 30]), null, "its thread is the one axis it turns about");
});

test("equal parts go along, mirrored; one with a way of its own does not", () => {
  const middles = { a: [-50, 0, 0], b: [50, 0, 0], c: [50, 80, 0] };
  const places = { ...PLACES, middle: (n) => middles[n] };
  const text = guide({
    what: "a",
    path: [
      [-30, 0, 0],
      [0, 0, 0],
    ],
    again: [
      {
        what: "b",
        path: [
          [30, 0, 0],
          [0, 0, 0],
        ],
      },
      {
        what: "c",
        path: [
          [70, 5, 0],
          [0, 0, 0],
        ],
      },
    ],
  });
  const all = membersOf(text);
  assert.deepEqual(
    twinsOf(all, all[0], places).map((t) => t.member.what),
    ["b"],
  );
  const out = change(text, 0, (r) => turnNode(moveNode(r, 0, [-40, 10, 5]), 0, [0, 1, 0], 90, middles.a), {
    equal: true,
    places,
  });
  const [a, b, c] = membersOf(out.text).map((m) => routeOf(m.track));
  const spot = (r, what) => new Vector3(...middles[what]).applyMatrix4(matrixAt(r, 0));
  assert.ok(spot(a, "a").distanceTo(new Vector3(-90, 10, 5)) < 0.05);
  assert.ok(spot(b, "b").distanceTo(new Vector3(90, 10, 5)) < 0.05);
  // What looks to the left for one looks to the right for the other.
  const up = (r) => new Vector3(0, 0, 1).transformDirection(matrixAt(r, 0));
  assert.ok(Math.abs(up(a).x + up(b).x) < 1e-3 && Math.abs(up(a).x) > 0.99);
  assert.deepEqual(c.nodes[0].move, [70, 5, 0]);
});

test("a name alone stays a name as long as it goes the same way", () => {
  const places = { ...PLACES, middle: (n) => ({ a: [0, 0, 0], b: [0, 40, 0] })[n] };
  const text = guide({ what: "a", from: [0, 0, 50], again: ["b"] });
  const all = change(text, 0, (r) => moveNode(r, 0, [0, 0, 80]), { equal: true, places });
  assert.deepEqual(valueOf(all.text).steps[0].moves[0], { what: "a", from: [0, 0, 80], again: ["b"] });
  const one = change(text, 0, (r) => moveNode(r, 0, [0, 0, 80]), { places });
  assert.deepEqual(valueOf(one.text).steps[0].moves[0].again, [{ what: "b", from: [0, 0, 50] }]);
  const other = change(text, 1, (r) => moveNode(r, 0, [0, 0, 80]), { places });
  assert.deepEqual(valueOf(other.text).steps[0].moves[0], {
    what: "a",
    from: [0, 0, 50],
    again: [{ what: "b", from: [0, 0, 80] }],
  });
});

test("where an earlier step has left a part, it lies there too when the start moves", () => {
  const text = textOf("side-table");
  const m = membersOf(text).find((x) => x.what === "right-side");
  const o = originOf(valueOf(text), m);
  assert.deepEqual(o.path, ["steps", 0, "set", "right-side"]);
  const r = routeOf(m.track);
  const out = changeRoute(text, m, moveNode(r, 0, plus(r.nodes[0].move, [0, 40, 0])), true, PLACES);
  const now = valueOf(out.text);
  assert.deepEqual(now.steps[0].set["right-side"].move, now.steps[7].moves[0].path[0].move);
  assert.match(out.note, /from step 1 on/);
  // A movement that ended there ends in the new place.
  const two = JSON.stringify({
    title: "T",
    steps: [
      {
        title: "One",
        moves: [
          {
            what: "a",
            path: [
              [0, 0, 90],
              [0, 0, 20],
            ],
          },
        ],
      },
      {
        title: "Two",
        moves: [
          {
            what: "a",
            path: [
              [0, 0, 20],
              [0, 0, 0],
            ],
          },
        ],
      },
    ],
  });
  const next = valueOf(change(two, 0, (r) => moveNode(r, 0, [5, 0, 30]), { step: 1 }).text);
  assert.deepEqual(next.steps[0].moves[0].path, [
    [0, 0, 90],
    [5, 0, 30],
  ]);
});

test("what the editor cannot change it says", () => {
  assert.deepEqual(routeOf({ what: "a", bend: {} }), { kept: "bend" });
  assert.deepEqual(routeOf({ what: "a", from: "somewhere" }), { kept: "points" });
});

/** A part that turns about three axes on its way. */
const THREE = [
  { move: [0, -90, 0], turn: { axis: [1, 0, 0], degrees: 90, at: [10, 20, 30] }, do: "lift" },
  { move: [0, -90, 50], turn: { axis: [0, 0, 1], degrees: 90, at: [10, 20, 0] } },
  { move: [0, 0, 50], turn: { axis: [0, 1, 0], degrees: -45, at: [0, 0, 0] }, do: "insert" },
  [0, 0, 0],
];

test("about several axes the editor shows the way the player goes", () => {
  const text = guide({ what: "a", path: THREE });
  const t = new Timeline(parseGuide({ format: "assembly-guide", version: 1, ...valueOf(text) }), new Set(["a"]), 100);
  const [run] = t.steps[0].runs;
  const r = routeOf(membersOf(text)[0].track);
  let i = 0;
  for (const s of run.ways[0].stretches) {
    for (let k = 0; k < s.lengths.length; k++, i++) {
      for (const share of [0, 0.3, 0.5, 1]) {
        const seen = t.matrices(0, run.from + t.reaches(s, k, share)).get("a");
        assert.ok(near(matrixBetween(r, i, share), seen, 1e-3), `${i} ${share}`);
      }
    }
  }
  assert.equal(i, 3);
});

test("about several axes each stop is moved, turned, added and taken out, and the others stay", () => {
  const text = guide({ what: "a", path: THREE });
  const [m] = membersOf(text);
  const r = routeOf(m.track);
  assert.equal(changeRoute(text, m, r, false, PLACES).text, text);
  for (let i = 0; i < 3; i++) {
    const to = changeRoute(text, m, moveNode(r, i, plus(r.nodes[i].move, [7, -3, 5])), false, PLACES).text;
    assert.deepEqual(
      apart(valueOf(text), valueOf(to)).map((p) => p.split(".").slice(0, 6).join(".")),
      Array(3).fill(`steps.0.moves.0.path.${i}`),
    );
    const back = at(to, m);
    const home = moveNode(routeOf(back.track), i, r.nodes[i].move);
    assert.equal(changeRoute(to, back, home, false, PLACES).text, text);
    const turned = turnNode(r, i, [0, 0, 1], 90, PLACES.middle());
    const written = routeOf(at(changeRoute(text, m, turned, false, PLACES).text, m).track);
    r.nodes.forEach((_, k) => assert.ok(near(matrixAt(written, k), matrixAt(k === i ? turned : r, k))));
    // A new stop lies on the way: the part goes on just as before.
    const more = addStop(r, i);
    assert.ok(near(matrixBetween(more, i, 0.5), matrixBetween(r, i, 0.25), 0.05), `first half ${i}`);
    assert.ok(near(matrixBetween(more, i + 1, 0.5), matrixBetween(r, i, 0.75), 0.05), `second half ${i}`);
    const with4 = changeRoute(text, m, more, false, PLACES).text;
    const less = removeStop(routeOf(at(with4, m).track), i + 1);
    assert.equal(changeRoute(with4, at(with4, m), less, false, PLACES).text, text);
  }
});

test("a twin on the other side goes along about several axes, too", () => {
  const places = { ...PLACES, middle: (n) => (n === "a" ? [50, 0, 0] : [-50, 0, 0]) };
  const turn = (axis, degrees, x) => ({ axis, degrees, at: [x, 0, 0] });
  const path = (k) => [
    { move: [60 * k, 0, 40], turn: turn([0, 0, 1], 90 * k, 50 * k) },
    { move: [60 * k, 0, 20], turn: turn([1, 0, 0], 90, 50 * k) },
    [0, 0, 0],
  ];
  const text = guide({ what: "a", path: path(1), with: [{ what: "b", path: path(-1) }] });
  const [m] = membersOf(text);
  const r = routeOf(m.track);
  assert.equal(twinsOf(membersOf(text), m, places).length, 1);
  const out = changeRoute(text, m, turnNode(r, 1, [0, 0, 1], 90, [50, 0, 0]), true, places).text;
  const [a, b] = membersOf(out);
  assert.equal(twinsOf([a, b], a, places).length, 1, "still its mirror image");
  assert.notDeepEqual(b.track.path[1], path(-1)[1]);
});
