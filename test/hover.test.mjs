import assert from "node:assert/strict";
import { test } from "node:test";
import { BoxGeometry } from "three";
import { parseGuide } from "../dist/format.js";
import { dry } from "../dist/remarks.js";

/** A board on the floor, a post that stands on it, a lid on the post, and a hook on a wall. */
const SOLIDS = {
  board: [
    [0, 0, 0],
    [100, 60, 10],
  ],
  post: [
    [40, 20, 10],
    [60, 40, 90],
  ],
  lid: [
    [20, 0, 90],
    [80, 60, 100],
  ],
  wall: [
    [0, 100, 0],
    [100, 110, 200],
  ],
  hook: [
    [40, 80, 120],
    [60, 100, 140],
  ],
};
const solid = ([a, b]) => ({
  geometry: new BoxGeometry(...b.map((x, i) => x - a[i])).translate(...b.map((x, i) => (x + a[i]) / 2)),
  color: "#888888",
});
const said = async (steps, more = {}) =>
  (
    await dry(
      parseGuide({ format: "assembly-guide", version: 1, title: "T", steps, ...more }),
      async () => new Map(Object.entries(SOLIDS).map(([n, s]) => [n, solid(s)])),
    )
  )
    .map(String)
    .filter((line) => line.includes("in the air"));
const down = (what, more = {}) => ({ title: what, moves: [{ what, from: [0, 0, 50] }], ...more });

test("a part that is left in the air is named, one that lies on something is not", async () => {
  assert.deepEqual(await said([down("board"), down("post"), down("lid")]), []);
  assert.deepEqual(await said([down("board"), down("lid")]), [
    'steps.1: "lid" hangs in the air at the end of the step: neither the floor nor another part holds it; lay it on the floor or on another part',
  ]);
  const both = {
    title: "x",
    moves: [
      { what: "board", from: [0, 0, 9] },
      { what: "lid", from: [0, 0, 9] },
    ],
  };
  assert.deepEqual(
    await said([both, { title: "y", moves: [{ what: "post", from: [0, 99, 0] }] }]).then((all) => all.length),
    1,
  );
});
test("it is about where a part is left, not about where it comes from or waits", async () => {
  const waits = {
    title: "x",
    moves: [
      { what: "board", from: [0, 0, 50] },
      { what: "post", from: [0, 0, 70] },
    ],
  };
  assert.deepEqual(await said([waits]), []);
  assert.deepEqual(await said([{ ...down("board"), set: { lid: [0, 0, 0] }, show: ["board", "lid"] }]), []);
});
test("a part laid down with set, alone or in a group that is turned", async () => {
  const laid = {
    what: "lid",
    path: [
      [90, 0, 0],
      [90, 0, -90],
    ],
  };
  assert.deepEqual(await said([{ title: "x", show: ["board", "lid"], moves: [laid] }]), []);
  const turned = { turn: { axis: [0, 1, 0], degrees: 180, at: [50, 30, 50] } };
  const groups = { all: { parts: ["board", "post", "lid"] } };
  assert.deepEqual(await said([down("lid", { set: { all: turned } }), down("post"), down("board")], { groups }), []);
});
test("what is mounted on a wall is held by it, and an optional part may be anywhere", async () => {
  const wall = { wall: { kind: "context" } };
  const hung = { title: "x", show: ["wall", "hook"], moves: [{ what: "hook", from: [0, -40, 0] }] };
  assert.deepEqual(await said([hung], { parts: wall }), []);
  const steps = [down("board"), down("hook")];
  assert.equal((await said(steps)).length, 1);
  assert.deepEqual(await said(steps, { parts: { hook: { optional: true } } }), []);
});
test("without the model files check says that it did not look", async () => {
  const guide = parseGuide({ format: "assembly-guide", version: 1, title: "T", steps: [down("board")] });
  const lines = await dry(guide, async () => Promise.reject(new Error("no file")));
  assert.deepEqual(lines.map(String), [
    "whether every part lies on something was not looked at: no file",
    "whether a part goes through another one was not looked at: no file",
  ]);
});
