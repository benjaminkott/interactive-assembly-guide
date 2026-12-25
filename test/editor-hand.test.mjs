/** Building by hand: from nothing to the side table, each part taken and put to its place. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { apart, flatOn, lay, partTaken, put, rolled, takeable, takeOut } from "../dist/editor/build.js";
import { endOf } from "../dist/editor/joined.js";
import { parseGuide } from "../dist/format.js";
import { placesOf, placesOfThing, sameSpot } from "../dist/editor/places.js";
import { addStep } from "../dist/editor/steps.js";
import { valueOf } from "../dist/editor/text.js";
import { Work } from "../dist/editor/work.js";

const dir = fileURLToPath(new URL("../examples/side-table/", import.meta.url));
const guide = () => JSON.parse(readFileSync(`${dir}guide.json`, "utf8"));
const open = (own) => {
  const text = JSON.stringify(own, null, 2);
  return Work.open(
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
};
/** The parts of the side table, and nothing built. */
const nothing = async () => {
  const { groups: _, finish: __, ...own } = guide();
  const work = await open({ ...own, steps: [{ title: "Step 1" }] });
  await work.go(0);
  return work;
};
const does = (work, out) => {
  assert.equal(out.no, undefined);
  assert.equal(work.change(out), null);
};
const next = async (work) => {
  does(work, addStep(work.text, work.step, "Next"));
  await work.go(work.step + 1);
};
/** Takes a part and puts it to the place that is its own. */
const add = (work, part) => {
  const place = placesOf(work, work.step, part).find((p) => p.part === part);
  assert.ok(place, `${part} has a place`);
  does(work, put(work, work.step, partTaken(part), place));
};
const end = (work, at = work.step) => work.plan.timeline.matrices(at, Infinity);
const lowest = (work, parts) => {
  const all = end(work);
  return Math.min(...parts.map((n) => work.room.boxAt(n, all.get(n)).min.z));
};
const SIDE = (s) => [`side-rail-${s}`, `shelf-rail-${s}`, `leg-back-${s}`];

test("from nothing: two sides are built lying on the floor, joined, and the frame is stood up", async () => {
  const work = await nothing();
  // The first part lies flat, and what is joined to it lies there with it.
  const first = "leg-front-left";
  does(work, lay(work, 0, first, flatOn(work, 0, first, null)));
  const box = work.room.boxAt(first, end(work).get(first));
  assert.ok(box.max.z - box.min.z < 60, "flat");
  for (const n of SIDE("left")) {
    add(work, n);
  }
  let { things, state } = endOf(work, 0);
  assert.deepEqual([things.length, things[0].parts.length, state.kind], [1, 4, "joined"]);
  assert.ok(sameSpot(end(work).get("leg-back-left"), end(work).get(first)));
  const left = JSON.stringify([...end(work, 0)].filter(([n]) => things[0].parts.includes(n)));

  await next(work);
  const other = "leg-front-right";
  does(work, lay(work, 1, other, flatOn(work, 1, other, null)));
  for (const n of SIDE("right")) {
    add(work, n);
  }
  ({ things } = endOf(work, 1));
  assert.deepEqual(
    things.map((t) => t.parts.length),
    [4, 4],
  );
  assert.ok(Math.abs(lowest(work, things[0].parts) - lowest(work, things[1].parts)) < 40, "both on one floor");

  // A cross rail joins one side; then the other side is brought to it as one.
  await next(work);
  add(work, "cross-rail-front");
  await next(work);
  const all = takeable(work, 3);
  assert.equal(all.length, 2);
  const right = all.find((t) => t.thing.parts.includes(other));
  const places = placesOfThing(work, 3, right.taken.what, right.thing);
  const there = places.find((p) => p.to);
  assert.ok(there, "the other side has a place at the rail");
  does(work, put(work, 3, right.taken, there));
  ({ things } = endOf(work, 3));
  assert.deepEqual([things.length, things[0].parts.length], [1, 9]);
  assert.equal(
    JSON.stringify([...end(work, 0)].filter(([n]) => n === first || SIDE("left").includes(n))),
    left,
    "the first step is as it was",
  );

  await next(work);
  const [frame] = takeable(work, 4);
  const [home] = placesOfThing(work, 4, frame.taken.what, frame.thing);
  assert.equal(home.to, null);
  does(work, put(work, 4, frame.taken, home));
  assert.ok(things[0].parts.every((n) => sameSpot(end(work).get(n), home.pose)));
  assert.deepEqual(takeable(work, 4), [], "nothing is left to take");
  add(work, "top");
  assert.equal(endOf(work, 4).state.kind, "joined");
});

test("what lies on the floor is rolled over, and what is joined to it lies there with it", async () => {
  const work = await nothing();
  const first = "leg-front-left";
  does(work, lay(work, 0, first, flatOn(work, 0, first, null)));
  add(work, "side-rail-left");
  const parts = [first, "side-rail-left"];
  const [was, floor] = [end(work).get(first), lowest(work, parts)];
  does(work, rolled(work, 0, "side-rail-left"));
  assert.ok(!sameSpot(end(work).get(first), was), "it lies on another side");
  assert.ok(sameSpot(end(work).get(first), end(work).get("side-rail-left")), "still joined");
  assert.ok(Math.abs(lowest(work, parts) - floor) < 0.1, "on the same floor");
  assert.equal(valueOf(work.text).steps[0].moves.length, 2);
  add(work, "top");
  assert.equal(rolled(work, 0, "leg-back-left"), null, "what was not laid here is not rolled");
});

test("what is taken out again leaves the text as it was", async () => {
  const work = await nothing();
  const was = valueOf(work.text);
  const first = "leg-front-left";
  does(work, lay(work, 0, first, flatOn(work, 0, first, null)));
  does(work, takeOut(work.text, 0, 0, 0));
  assert.deepEqual(valueOf(work.text), { ...was, steps: [{ title: "Step 1", ...valueOf(work.text).steps[0] }] });
  assert.equal(valueOf(work.text).groups, undefined);
  assert.equal(valueOf(work.text).steps[0].set, undefined);
});

test("the first part may stand where it belongs; the next one comes to it from a free side", async () => {
  const work = await nothing();
  add(work, "leg-front-left");
  add(work, "side-rail-left");
  const moves = valueOf(work.text).steps[0].moves;
  assert.deepEqual(
    moves.map((m) => m.what),
    ["leg-front-left", "side-rail-left"],
  );
  assert.equal(valueOf(work.text).groups, undefined);
});

test("a part goes back to its place in the guide that is there, and later steps show what they showed", async () => {
  const work = await open(guide());
  await work.go(10);
  const at = work.members().findIndex((m) => m.what === "top");
  const was = [...work.plan.timeline.steps[10].visible].toSorted();
  does(work, takeOut(work.text, 10, work.members()[at].move, work.members()[at].nth));
  assert.ok(work.loose.includes("top"));
  add(work, "top");
  assert.deepEqual([...work.plan.timeline.steps[10].visible].toSorted(), was);
  assert.deepEqual(work.loose, []);
});

test("every example can be begun with no steps; what its end or a choice names stays", async () => {
  const examples = fileURLToPath(new URL("../examples/", import.meta.url));
  for (const name of readdirSync(examples)) {
    const own = apart(readFileSync(`${examples}${name}/guide.json`, "utf8"));
    const read = parseGuide(valueOf(own.text));
    assert.equal(read.steps.length, 1, name);
  }
});
