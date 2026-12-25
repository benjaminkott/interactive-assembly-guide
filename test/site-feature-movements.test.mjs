import assert from "node:assert/strict";
import { test } from "node:test";
import { featurePage, sameMessages } from "./feature-page.mjs";

const { shown, said, checked, options } = featurePage("movements", "site/demos/moves");
const move = (g, step) => g.steps[step].moves[0];

test("the demo of the page Movements has nothing to look at", () => {
  assert.match(checked(() => {}).join("\n"), /every part and file is there\n$/);
});
test("the messages on the page Movements are those of check", () => {
  sameMessages(shown, [
    said((g) => (move(g, 1).legs = [{ by: [0, 0, -5] }])),
    said((g) => (move(g, 1).what = "wall")),
    said((g) => (move(g, 3).legs[1].turn.axis = [0, 0, 0])),
    said((g) => (move(g, 4).end = "Click")),
    said((g) => (g.steps[1].show = ["box"])),
    said((g) => (g.steps[5].moves = [{ what: "knob", from: [0, 0, 9] }])),
    said((g) => delete g.steps[2].moves),
  ]);
});
test("the format has every option on the page Movements, as its example writes it", () => {
  const without = (g) => {
    const own = move(g, 1);
    delete own.from;
    return own;
  };
  options({
    "Options for a movement": (g) => move(g, 1),
    "Options in place of from": without,
    "Options for more parts": (g) => move(g, 1),
    "Options for a stage": (g) => {
      const leg = { by: [0, 0, -9] };
      without(g).legs = [leg];
      return leg;
    },
  });
});
