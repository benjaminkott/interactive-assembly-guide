/** Objects of the model under a name of the guide's own, and those that are no parts of it. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { objectNames } from "../dist/archive.js";
import { parseGuide, partNames, unknownNames } from "../dist/format.js";
import { loadParts } from "../dist/load.js";
import { remarks } from "../dist/remarks.js";
import { problemsOf, resolveGuide } from "../dist/resolve.js";
import { glb } from "./model-files.mjs";

const MODEL = glb(["Body", "Lid", "Fixture"].map((name) => ({ name, mesh: 0 })));
const objects = () => objectNames(MODEL);
const guide = (more) => ({
  format: "assembly-guide",
  version: 1,
  title: "T",
  model: "m.glb",
  steps: [{ title: "x", moves: ["shell", "Lid"].map((what) => ({ what, from: [0, 0, 9] })), text: "Do it." }],
  ...more,
});
const shell = { shell: { object: "Body" } };
const said = (g) => problemsOf(g, { objects }).map(String);

test("a renamed object is no part under its own name, and what is left out is none at all", async () => {
  const own = parseGuide(guide({ parts: shell, leave: ["Fixture"] }));
  assert.deepEqual([...(await loadParts(own, async () => MODEL)).keys()].sort(), ["Lid", "shell"]);
  assert.deepEqual([...partNames(own, objects())].sort(), ["Lid", "shell"]);
  assert.deepEqual(said(guide({ parts: shell, leave: ["Fixture"] })), []);
  assert.deepEqual(remarks(own, partNames(own, objects())), []);
});
test("without leave, check says what to do about an object nobody needs", () => {
  const own = parseGuide(guide({ parts: shell }));
  assert.deepEqual(remarks(own, partNames(own, objects())).map(String), [
    '"Fixture" is in no step; if it is no part of this guide, name it in leave',
  ]);
});
test("whoever still uses the old name is told the new one", () => {
  const g = guide({ parts: shell, leave: ["Fixture"], steps: [{ title: "x", show: ["Body", "Fixture"] }] });
  assert.deepEqual(unknownNames(parseGuide(g), objects()).map(String), [
    'steps.0.show.0: "Body" is neither a part nor a group; that object is the part "shell"',
    'steps.0.show.1: "Fixture" is neither a part nor a group; it stands in leave',
  ]);
});
test("an object with an entry of its own stays a part under both names, and one object may be several parts", async () => {
  const both = parseGuide(guide({ parts: { ...shell, Body: { color: "#ff0000" }, more: { object: "Body" } } }));
  assert.deepEqual([...(await loadParts(both, async () => MODEL)).keys()].sort(), [
    "Body",
    "Fixture",
    "Lid",
    "more",
    "shell",
  ]);
  // Two that change their names, and an object of another file, which takes nothing from the model.
  const swapped = parseGuide(guide({ parts: { Body: { object: "Lid" }, Lid: { object: "Body" } } }));
  assert.deepEqual([...partNames(swapped, objects())].sort(), ["Body", "Fixture", "Lid"]);
  const other = parseGuide(guide({ parts: { shell: { file: "o.glb", object: "Body" } } }));
  assert.ok(partNames(other, objects()).has("Body"));
});
test("a renamed part that a size does not have does not come back under the object's name", () => {
  const g = guide({
    variants: ["s", "l"],
    parts: { shell: { object: "Body", for: ["s"] } },
    steps: [{ title: "x", show: ["Lid"] }],
  });
  const own = resolveGuide(g, { variant: "l" });
  assert.deepEqual([...partNames(own.guide, objects())].sort(), ["Fixture", "Lid"]);
  // As pack writes it: the guide of that size is a guide of its own.
  const { variants: _, ...alone } = own.guide;
  assert.deepEqual(said(alone), []);
  // Where another part has the object, it stays.
  const twice = resolveGuide(
    { ...g, parts: { ...g.parts, "large shell": { object: "Body", for: ["l"] } } },
    { variant: "l" },
  );
  assert.deepEqual([...partNames(twice.guide, objects())].sort(), ["Fixture", "Lid", "large shell"]);
});
test("a name in leave that is a part, or that no model has, is told", () => {
  assert.deepEqual(said(guide({ parts: shell, leave: ["Body"] })), [
    'leave.0: "Body" is the part "shell" of this guide; take it out of one of them',
  ]);
  assert.deepEqual(
    said(guide({ parts: { ...shell, Fixture: {} }, leave: ["Fixture"] }))[0].slice(0, 28),
    'leave.0: "Fixture" is the pa',
  );
  assert.deepEqual(said(guide({ parts: shell, leave: ["Fixtur"] })), ['leave.0: the model has no object "Fixtur"']);
});
