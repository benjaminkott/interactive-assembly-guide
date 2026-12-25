import assert from "node:assert/strict";
import { test } from "node:test";
import { featurePage, sameMessages } from "./feature-page.mjs";

const { shown, said, checked, options } = featurePage("wires", "site/demos/wires");
const first = (g, move = 0) => g.steps[0].moves[move].wire;

test("the messages on the page Wires are those of check", () => {
  assert.deepEqual(
    said(() => {}),
    [],
  );
  sameMessages(shown, [
    said((g) => (first(g).from = "controller.LED")),
    said((g) => (first(g).from = "LED+")),
    said((g) => (g.parts.controller.pins[0].names = ["GND", "GND", "SW1", "SW2"])),
    said((g) => delete g.parts.lamp.pins[0].by),
    said((g) => (first(g, 1).to = "lamp.+")),
    said((g) => (first(g).length = 40)),
    said((g) => (g.steps[0].show = ["controller"])),
    // Where a pin is only the model file tells.
    checked((g) => (g.parts.controller.pins[0].at[2] += 20)),
  ]);
});
test("the format has every option on the page Wires, as its example writes it", () => {
  options(
    {
      "Options for pins": (g) => g.parts.controller.pins[0],
      "Options for a wire": (g) => first(g),
      "More options for pins": (g) => g.parts.controller.pins[0],
      "More options for a wire": (g) => first(g),
      "Options beside a wire": (g) => g.steps[0].moves[0],
    },
    (g) => (g.variants = ["small", "large"]),
    '"from": "controller.LED-", "to": "lamp.-", "color": "black"',
  );
});
