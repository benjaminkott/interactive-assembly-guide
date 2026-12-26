/** What the editor says of a guide while somebody builds it: how steps go on, what is joined, and where a part goes. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { beginsAs, endsAs, follows, lookOf } from "../dist/editor/floor.js";
import { endOf, madeOf, nameThing, thingName } from "../dist/editor/joined.js";
import { valueOf } from "../dist/editor/text.js";
import { setText } from "../dist/editor/words.js";
import { Work } from "../dist/editor/work.js";

const dir = (name) => fileURLToPath(new URL(`../examples/${name}/`, import.meta.url));
const textOf = (name) => readFileSync(`${dir(name)}guide.json`, "utf8");
/** Opens an example, or another guide for its parts. */
const open = (name, text = textOf(name)) =>
  Work.open(
    {
      name,
      writes: true,
      files: async () => readdirSync(dir(name)),
      read: async (f) => new Uint8Array(readFileSync(dir(name) + f)),
      guide: async () => text,
      write: async () => {},
    },
    text,
  );

// ── Start and End ─────────────────────────────────────────────────────────────────────────────────────────────────────

test("a step says whether it begins where the last one ended", async () => {
  const work = await open("side-table");
  assert.equal(beginsAs(work, 0), "The parts are ready");
  assert.equal(beginsAs(work, 7), "Step 7 ended here");
  assert.equal(endsAs(work, 6), "The next step starts here");
  // The cross rails are made on their own, without the sides.
  assert.equal(beginsAs(work, 5), "Without some parts of step 5");
  assert.equal(endsAs(work, 4), "The next step starts differently");
  assert.equal(endsAs(work, 10), "The guide ends here");
  assert.deepEqual(follows(work.plan.timeline, 10).fresh, ["top"]);
});
test("another word leaves the pictures of all steps as they are, another place changes those that show it", async () => {
  const work = await open("side-table");
  const looks = () => work.steps.flatMap((_, i) => ["start", "end", "built"].map((kind) => lookOf(work.plan, i, kind)));
  const was = looks();
  assert.equal(work.change({ text: setText(work.text, ["steps", 2, "title"], "Other", "en") }), null);
  assert.deepEqual(looks(), was);
  const guide = JSON.parse(work.text);
  guide.steps[10].moves[0].legs[0].by = [0, 0, 700];
  assert.equal(work.change({ text: JSON.stringify(guide) }), null);
  assert.deepEqual([...new Set(looks().flatMap((x, k) => (x === was[k] ? [] : [Math.floor(k / 3)])))], [10]);
});

// ── What is joined ────────────────────────────────────────────────────────────────────────────────────────────────────

const called = (work, at) => endOf(work, at).things.map((t) => [thingName(work, t), t.parts.length]);

test("joined parts are one thing with the name the guide has for them, also before all of them are there", async () => {
  const work = await open("side-table");
  assert.deepEqual(called(work, 1), [
    ["Left side", 10],
    ["Right side", 10],
  ]);
  assert.deepEqual(called(work, 9), [["Frame", 55]]);
  const [all] = endOf(work, 10).things;
  assert.deepEqual([thingName(work, all), all.of], [null, ["frame", "top"]]);
  assert.equal(madeOf(work, all), "Frame and Top");
});
test("no step of an example has a part that is not joined", async () => {
  for (const name of ["brick-house", "esp32-sensor", "key-rail", "shelf-hook", "side-table"]) {
    const work = await open(name);
    const loose = work.shown.from.flatMap((_, at) => endOf(work, at).state.loose);
    assert.deepEqual(loose, [], name);
  }
});
test("a part that stays beside its place is not joined yet", async () => {
  const guide = valueOf(textOf("shelf-hook"));
  guide.steps[1].moves = [
    {
      what: "hook",
      path: [
        [0, -90, 0],
        [0, -60, 0],
      ],
    },
  ];
  const work = await open("shelf-hook", JSON.stringify(guide));
  const { state } = endOf(work, 1);
  assert.deepEqual([state.kind, state.text, state.loose], ["loose", "Hook is not joined yet", ["hook"]]);
  // As long as nothing is there that it goes to, it only lies ready.
  assert.equal(endOf(await open("key-rail"), 1).state.text, "All parts are in place");
});
test("a name makes joined parts one thing of the guide, with the groups they are made of inside; nothing else changes", async () => {
  const work = await open("side-table");
  const [all] = endOf(work, 10).things;
  const next = nameThing(work.text, all, "Side table: möbel", "en");
  assert.equal(work.change({ text: next }), null);
  assert.deepEqual(valueOf(next).groups["side-table-mobel"], { name: "Side table: möbel", parts: ["frame", "top"] });
  assert.deepEqual(called(work, 10), [["Side table: möbel", 56]]);
  const { groups, ...rest } = valueOf(next);
  const { groups: _, ...was } = valueOf(textOf("side-table"));
  assert.deepEqual(rest, was);

  // One that has a name gets another one, and stays the same group.
  const [left] = endOf(work, 1).things;
  const again = valueOf(nameThing(work.text, left, "Left frame", "en"));
  assert.deepEqual(again.groups["left-side"].parts, groups["left-side"].parts);
  assert.equal(again.groups["left-side"].name, "Left frame");
  assert.equal(Object.keys(again.groups).length, Object.keys(groups).length);
});
