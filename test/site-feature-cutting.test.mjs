import assert from "node:assert/strict";
import { test } from "node:test";
import { featurePage, sameMessages } from "./feature-page.mjs";

const { shown, said, checked, options } = featurePage("cutting", "site/demos/cut");
const offcut = (g) => g.steps[0].moves[2];

test("the demo of the page Cutting has nothing to look at", () => {
  assert.match(checked(() => {}).join("\n"), /every part and file is there\n$/);
});
test("the messages on the page Cutting are those of check", () => {
  sameMessages(shown, [
    // Where the parts lie and which colours they have only the model file tells.
    checked(
      (g) =>
        (g.steps[0].moves[1] = {
          what: "pad",
          path: [
            [0, 0, 0],
            [0, 0, 5],
          ],
        }),
    ),
    checked(
      (g) =>
        (offcut(g).cut = {
          line: [
            [-58, 0, 20],
            [58, 0, 20],
          ],
        }),
    ),
    checked((g) => (g.parts.pad.color = "#e0a03c")),
    checked((g) => {
      delete g.groups;
      g.steps[0].show = ["pad", "offcut", "template"];
      g.steps[0].moves[0] = { what: "pad", from: [0, -70, 0], with: [{ what: "offcut", from: [0, -70, 0] }] };
    }),
    said((g) => delete offcut(g).path),
  ]);
});
test("the format has every option on the page Cutting, as its example writes it", () => {
  options({ "Options for a cut": offcut });
});
