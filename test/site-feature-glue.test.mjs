import assert from "node:assert/strict";
import { test } from "node:test";
import { featurePage, sameMessages } from "./feature-page.mjs";

const { shown, said, checked, options } = featurePage("glue", "site/demos/glue");
const badge = (g) => g.steps[1].moves[0];
const block = (g) => g.steps[2].moves[0];

test("the demo of the page Glue has nothing to look at", () => {
  assert.match(checked(() => {}).join("\n"), /every part and file is there\n$/);
});
test("the messages on the page Glue are those of check", () => {
  sameMessages(shown, [
    said((g) => delete g.supplies),
    said((g) => delete block(g).end),
    said((g) => (g.steps[3].moves[0].glue.at = [[0, -34, 10]])),
    said((g) => (block(g).glue.on = "base")),
    // Where a face is only the model file tells.
    checked((g) => (block(g).glue.at = [[31, 1, 30]])),
    checked((g) => (badge(g).glue = { on: "rail" })),
  ]);
});
test("the format has every option on the page Glue, as its example writes it", () => {
  options({ "Options for glue": badge, "More options for glue": badge });
});
