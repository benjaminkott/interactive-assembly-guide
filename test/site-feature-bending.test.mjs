import assert from "node:assert/strict";
import { test } from "node:test";
import { featurePage, sameMessages } from "./feature-page.mjs";

const { shown, said, checked, options } = featurePage("bending", "site/demos/band");
const band = (g) => g.steps[1].moves[0];

test("the demo of the page Bending parts has nothing to look at", () => {
  assert.match(checked(() => {}).join("\n"), /every part and file is there\n$/);
});
test("the messages on the page Bending parts are those of check", () => {
  sameMessages(shown, [
    said((g) => {
      const straight = [
        [0, -49, 34],
        [0, 49, 34],
      ];
      band(g).bend = { line: straight, from: [{ move: [0, 0, 26] }] };
    }),
    said((g) => (band(g).bend.line[0] = [5, -23, 8])),
    said((g) => (band(g).from = [0, 0, 9])),
    said((g) => (band(g).end = "glue")),
  ]);
});
test("the format has every option on the page Bending parts, as its example writes it", () => {
  options({ "Options for a bend": (g) => band(g).bend, "Options for a shape": (g) => band(g).bend.from[0] });
});
