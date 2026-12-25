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

test("a part turns about its middle, a stop that stands as the start does turns with it, and a second line is refused", () => {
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
  // One movement turns about one line.
  assert.equal(turnNode(both, 1, [1, 0, 0], 90, middle), null);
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
  const two = [{ turn: { axis: [1, 0, 0], degrees: 90 } }, { turn: { axis: [0, 0, 1], degrees: 90 } }, [0, 0, 0]];
  assert.deepEqual(routeOf({ what: "a", path: two }), { kept: "turned" });
});
