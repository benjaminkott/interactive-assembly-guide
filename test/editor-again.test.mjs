/** The same again: equal parts follow the first one, and the other side of a table follows the first side. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { bringMore, bringTwin, moreOf, twinOf } from "../dist/editor/again.js";
import { flatOn, lay, partTaken, put, takeable } from "../dist/editor/build.js";
import { endOf } from "../dist/editor/joined.js";
import { placesOf, placesOfThing } from "../dist/editor/places.js";
import { isHome } from "../dist/editor/room.js";
import { addStep } from "../dist/editor/steps.js";
import { valueOf } from "../dist/editor/text.js";
import { Work } from "../dist/editor/work.js";

const dir = fileURLToPath(new URL("../examples/side-table/", import.meta.url));
const { groups: _, finish: __, ...table } = JSON.parse(readFileSync(`${dir}guide.json`, "utf8"));
const does = (work, out) => {
  assert.equal(out.no, undefined);
  assert.equal(work.change(out), null);
};
const add = (work, part) =>
  does(
    work,
    put(
      work,
      work.step,
      partTaken(part),
      placesOf(work, work.step, part).find((p) => p.part === part),
    ),
  );
/** The side table with this part on the floor and nothing else. */
const begun = async (first) => {
  const text = JSON.stringify({ ...table, steps: [{ title: "Step 1" }] }, null, 2);
  const work = await Work.open(
    {
      name: "side-table",
      writes: true,
      files: async () => readdirSync(dir),
      read: async (f) => new Uint8Array(readFileSync(dir + f)),
      guide: async () => text,
      write: async () => {},
    },
    text,
  );
  await work.go(0);
  does(work, lay(work, 0, first, flatOn(work, 0, first, null)));
  return work;
};
const step = (work, i = work.step) => valueOf(work.text).steps[i];
const more = (work) => {
  const member = work.members().at(-1);
  const places = moreOf(work, work.step, member);
  does(work, bringMore(work, work.step, member, places));
  return places.map((p) => p.part);
};
const counts = (work) => endOf(work, work.step).things.map((t) => t.parts.length);

test("the other dowels of a rail follow the first one, each into its own end", async () => {
  const work = await begun("side-rail-left");
  add(work, "dowel-rail-high-front-left");
  const parts = more(work);
  assert.equal(parts.length, 3);
  const { from, again } = step(work).moves[1];
  assert.ok(again.includes("dowel-rail-low-front-left"), "the one beside it goes the same way: its name says all");
  const back = again.find((t) => t.what === "dowel-rail-low-back-left");
  assert.deepEqual(back.from, [0, -from[1], 0], "at the other end it comes from the other side");
  assert.deepEqual(counts(work), [5]);
  assert.deepEqual(moreOf(work, 0, work.members().at(-1)), [], "no place is left");
});

test("drops of glue come along, a line of glue is left to the hand", async () => {
  const glue = async (own) => {
    const work = await begun("side-rail-left");
    add(work, "dowel-rail-high-front-left");
    const next = valueOf(work.text);
    Object.assign(next.steps[0].moves[1], { end: "glue", glue: own });
    does(work, { text: JSON.stringify(next, null, 2), from: [0] });
    const member = work.members().at(-1);
    return [work, bringMore(work, 0, member, moreOf(work, 0, member))];
  };
  const [work, out] = await glue({ at: [[-183, -165, 440]] });
  does(work, out);
  assert.equal(step(work).moves[1].glue.at.length, 4);
  const [, line] = await glue({
    line: [
      [-183, -165, 440],
      [-183, -160, 440],
    ],
  });
  assert.match(line.no, /glue/);
});

test("the other side of the table is built like the first one, lies clear of it and stands up with it", async () => {
  const work = await begun("leg-front-left");
  for (const n of ["side-rail-left", "shelf-rail-left", "leg-back-left", "screw-upper-front-left"]) {
    add(work, n);
  }
  assert.equal(more(work).length, 3);
  const twin = twinOf(work, 0);
  // Leg A is no leg B: turned round, the left side is the right one.
  assert.equal(twin.parts.get("leg-front-left"), "leg-back-right");
  const before = work.text;
  does(work, bringTwin(work, 0, twin));
  assert.deepEqual(counts(work), [8, 8]);
  const poses = work.plan.timeline.matrices(0, Infinity);
  const floor = (parts) => Math.min(...parts.map((n) => work.room.boxAt(n, poses.get(n)).min.z));
  const [a, b] = endOf(work, 0).things;
  assert.ok(Math.abs(floor(a.parts) - floor(b.parts)) < 0.1, "both lie on one floor");
  assert.equal(twinOf(work, 0), null, "there is no third one");

  // A step that also stands the side up does so with the other one.
  does(work, { text: before, from: [0] });
  const [one] = takeable(work, 0);
  does(work, put(work, 0, one.taken, placesOfThing(work, 0, one.taken.what, one.thing)[0]));
  does(work, bringTwin(work, 0, twinOf(work, 0)));
  const end = work.plan.timeline.matrices(0, Infinity);
  assert.ok([...twin.parts].flat().every((n) => isHome(end.get(n))));
});

test("a later step does the same with the other assembly, and the steps before stay as they are", async () => {
  const work = await begun("leg-front-left");
  add(work, "side-rail-left");
  does(work, bringTwin(work, 0, twinOf(work, 0)));
  const first = JSON.stringify(step(work, 0));
  does(work, addStep(work.text, 0, "Next"));
  await work.go(1);
  add(work, "shelf-rail-left");
  add(work, "leg-back-left");
  does(work, bringTwin(work, 1, twinOf(work, 1)));
  assert.deepEqual(counts(work), [4, 4]);
  assert.equal(JSON.stringify(step(work, 0)), first);
});
