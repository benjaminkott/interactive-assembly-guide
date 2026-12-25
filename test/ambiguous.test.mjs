/** What can be read in two ways is refused, not guessed. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { GuideError, parseGuide } from "../dist/format.js";
import { loadParts } from "../dist/load.js";
import { problemsOf, resolveGuide } from "../dist/resolve.js";
import { Timeline } from "../dist/timeline.js";

const box = {
  box: [
    [0, 0, 0],
    [1, 1, 1],
  ],
};
const pins = (...names) => ({ ...box, pins: [{ names, at: [0, 0, 0], by: [1, 0, 0] }] });
const guide = (more) => ({
  format: "assembly-guide",
  version: 1,
  title: "T",
  parts: { a: box, b: box, c: box },
  steps: [{ title: "x" }],
  ...more,
});
const said = (g) => problemsOf(g).map(String);
const refused = (g, about) => {
  assert.throws(
    () => parseGuide(g),
    (e) => e instanceof GuideError && about.test(e.message),
  );
  assert.match(said(g).join("\n"), about);
};

test("a point with the name of a pin", () => {
  const parts = { a: pins("GND", "VCC"), b: box };
  refused(guide({ parts, points: { "a.GND": [1, 2, 3] } }), /^points\.a\.GND: "a\.GND" is a pin too/);
  assert.deepEqual(said(guide({ parts, points: { "a.IO": [1, 2, 3], GND: [1, 2, 3] } })), []);
});
test("a pin that two parts may have", () => {
  const parts = { a: pins("b.c", "x"), "a.b": pins("c", "d") };
  const wire = (from) => ({ from, to: [0, 0, 9], color: "red" });
  const steps = (from) => [{ title: "x", moves: [{ wire: wire("a.x"), with: [{ wire: wire(from) }] }] }];
  refused(
    guide({ parts, steps: steps("a.b.c") }),
    /^steps\.0\.moves\.0\.with\.0\.wire\.from: "a\.b\.c" is "b\.c" of "a" or "c" of "a\.b"/,
  );
  refused(guide({ parts, wires: [wire("a.b.c")] }), /^wires\.0\.from: /);
  assert.deepEqual(said(guide({ parts, steps: steps("a.b.d") })), []);
});
test("a text without a language, and an axis without a length", () => {
  refused(guide({ title: {} }), /^title: a text has at least one language/);
  refused(guide({ steps: [{ title: "x", notes: [{ text: {} }] }] }), /^steps\.0\.notes\.0\.text: a text has/);
  const turned = (axis, more) =>
    guide({ steps: [{ title: "x", moves: [{ what: "a", from: { turn: { axis, degrees: 90 } } }] }], ...more });
  refused(turned([0, 0, 0]), /^steps\.0\.moves\.0\.from\.turn\.axis: \[0, 0, 0\] is no direction/);
  refused(turned("p", { points: { p: [0, 0, 0] } }), /turn\.axis: the point "p" is \[0, 0, 0\]/);
  assert.deepEqual(said(turned([0, 0, -2])), []);
});

const groups = { one: { parts: ["a", "b"] }, two: { parts: ["b", "c"] } };
const turn = { turn: { axis: [0, 0, 1], degrees: 90 } };
const about = /"one" and "two" both have "b", neither is inside the other/;
test("groups that share a part and are both away from their place", async () => {
  const both = guide({ groups, steps: [{ title: "0" }, { title: "x", set: { one: turn, two: [0, 0, 9] } }] });
  const [problem, ...more] = problemsOf(both);
  assert.deepEqual([problem.path, problem.kind, more.length], [["steps", 1], "ambiguous", 0]);
  assert.match(problem.message, about);
  await assert.rejects(loadParts(parseGuide(both), null), about);
  // One stands elsewhere since an earlier step, the other one moves.
  const later = [
    { title: "x", set: { one: turn } },
    { title: "y", moves: [{ what: "c", from: [0, 0, 9] }] },
    { title: "z", moves: [{ what: "two", from: [0, 0, 9] }] },
  ];
  assert.match(said(guide({ groups, steps: later })).join(), /^steps\.2: the groups/);
  // In two moves of one step both wait at their beginnings.
  const moves = ["one", "two"].map((what) => ({ what, from: [0, 0, 9] }));
  assert.match(said(guide({ groups, steps: [{ title: "x", moves }] })).join(), about);
  // Two groups of the same parts say as little.
  const same = { one: { parts: ["a", "b"] }, two: { parts: ["b", "a"] } };
  assert.equal(problemsOf(guide({ groups: same, steps: [{ title: "x", moves }] })).length, 1);
});
test("such groups are fine one after the other, or when one is inside the other", () => {
  const moves = ["one", "two"].map((what) => ({ title: what, moves: [{ what, from: [0, 0, 9] }] }));
  assert.deepEqual(said(guide({ groups, steps: moves })), []);
  const together = [{ title: "x", moves: [...moves[0].moves, ...moves[1].moves] }];
  for (const nested of [
    { one: { parts: ["a", "b"] }, two: { parts: ["a", "b", "c"] } },
    { one: { parts: ["a", "b"] }, two: { parts: ["one"] } },
  ]) {
    assert.deepEqual(said(guide({ groups: nested, steps: together })), []);
  }
});
test("with a choice, only what one reader sees together counts", () => {
  const choices = [
    {
      title: "?",
      ways: [
        { name: "l", title: "l" },
        { name: "r", title: "r" },
      ],
    },
  ];
  const way = (name, what) => ({
    title: name,
    for: [name],
    moves: [
      {
        what,
        path: [
          [0, 0, 9],
          [0, 0, 5],
        ],
      },
    ],
  });
  const last = { title: "z", show: ["a"] };
  assert.deepEqual(said(guide({ groups, choices, steps: [way("l", "one"), way("r", "two"), last] })), []);
  const g = guide({ groups, choices, steps: [way("l", "one"), { ...way("l", "two"), title: "again" }, last] });
  assert.match(said(g).join(), /^steps\.1: the groups/);
  assert.deepEqual(resolveGuide(g, { ways: ["r"] }).problems, []);
  assert.equal(resolveGuide(g, { ways: ["l"] }).problems.length, 1);
});
test("a group with one part carries it, whichever is written first", () => {
  const stand = (set) => {
    const g = parseGuide(guide({ groups: { g: { parts: ["a"] } }, steps: [{ title: "x", set }] }));
    return new Timeline(g, new Set(["a", "b", "c"]), 10)
      .matrices(0, 0)
      .get("a")
      .elements.map((x) => Math.round(x));
  };
  assert.deepEqual(stand({ a: [0, 9, 0], g: turn }), stand({ g: turn, a: [0, 9, 0] }));
  assert.deepEqual(stand({ a: [0, 9, 0], g: turn }).slice(12, 15), [-9, 0, 0]);
});
