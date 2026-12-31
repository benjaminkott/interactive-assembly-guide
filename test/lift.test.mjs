import assert from "node:assert/strict";
import { test } from "node:test";
import { parseGuide } from "../dist/format.js";
import { lift } from "../dist/lift.js";
import { Timeline } from "../dist/timeline.js";

// A plate of 200 x 100 x 10 that lies on the table.
const plate = [0, 200].flatMap((x) => [0, 100].flatMap((y) => [0, 10].flatMap((z) => [x, y, z])));
const over = (at, degrees = 180, axis = [1, 0, 0]) => ({ what: "a", from: { turn: { axis, degrees, at } } });
const make = (move, show = ["a"]) => {
  const guide = { format: "assembly-guide", version: 1, title: "T", steps: [{ title: "x", show, moves: [move] }] };
  const t = new Timeline(parseGuide(guide), new Set(["a", "b"]), 112);
  lift(t, 112, () => plate);
  return t;
};
const lows = (t) =>
  Array.from({ length: 101 }, (_, i) => {
    const { elements: e } = t.matrices(0, (t.steps[0].length * i) / 100).get("a");
    const z = [];
    for (let k = 0; k < plate.length; k += 3) {
      z.push(e[2] * plate[k] + e[6] * plate[k + 1] + e[10] * plate[k + 2] + e[14]);
    }
    return Math.min(...z);
  });

test("a plate that is turned over about its middle is taken up and never goes through the table", () => {
  const own = lows(make(over([100, 50, 5])));
  assert.ok(Math.min(...own) > -0.5, `${Math.min(...own)}`);
  assert.ok(Math.max(...own) > 3 && Math.max(...own) < 20, `${Math.max(...own)}`);
  assert.ok(Math.abs(own[0]) < 1e-6 && Math.abs(own.at(-1)) < 1e-6);
});
test("only what is turned over on the table is taken up", () => {
  const lifted = (t) => Boolean(t.steps[0].runs[0].ways[0].stretches[0].lift);
  assert.equal(lifted(make(over([100, 50, 5]))), true);
  assert.equal(lifted(make(over([100, 50, 5]), ["a", "b"])), false, "beside something else");
  assert.equal(lifted(make(over([100, 50, 5], 180, [0, 0, 1]))), false, "round on the table");
  assert.equal(lifted(make(over([0, 0, 0], 90, [-1, 0, 0]))), false, "tipped over its edge");
});
