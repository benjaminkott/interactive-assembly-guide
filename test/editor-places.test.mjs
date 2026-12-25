/** Where a part fits that is in no step yet. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { equals, placesOf } from "../dist/editor/places.js";
import { Work } from "../dist/editor/work.js";

const dir = fileURLToPath(new URL("../examples/side-table/", import.meta.url));
/** The side table with only the first steps, so that later parts are in no step. */
const until = (n, change = () => {}) => {
  const guide = JSON.parse(readFileSync(`${dir}guide.json`, "utf8"));
  guide.steps.length = n;
  change(guide);
  const text = JSON.stringify(guide);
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

test("the top has one place, on the frame, and is seen where the frame stands", async () => {
  const work = await until(10);
  assert.ok(work.loose.includes("top"));
  const places = placesOf(work, 9, "top");
  assert.deepEqual([...new Set(places.map((p) => p.part))], ["top"]);
  assert.equal(places.length, 1);
  assert.equal(places[0].to.group, "frame");
  assert.ok(places[0].carried);
});

test("equal parts each have their own place, and both sides that lie there are found", async () => {
  const work = await until(2);
  const part = "cam-bolt-front-left";
  const same = equals(work, part);
  assert.equal(same[0], part);
  assert.deepEqual(same.toSorted(), [
    "cam-bolt-back-left",
    "cam-bolt-back-right",
    "cam-bolt-front-left",
    "cam-bolt-front-right",
  ]);
  const places = placesOf(work, 1, part);
  assert.deepEqual(places.map((p) => [p.part, p.to.group]).toSorted(), [
    ["cam-bolt-back-left", "left-side"],
    ["cam-bolt-back-right", "right-side"],
    ["cam-bolt-front-left", "left-side"],
    ["cam-bolt-front-right", "right-side"],
  ]);
  assert.ok(places.every((p) => p.carried));
});

test("a leg A does not go where a leg B goes, though the shapes alone cannot tell them apart", async () => {
  const work = await until(1, (guide) => {
    guide.steps[0].moves.length = 1;
  });
  assert.ok(work.room.same("leg-front-left", "leg-back-left"));
  assert.deepEqual(
    equals(work, "leg-front-left").map((n) => work.name(n)),
    ["Leg A", "Leg A"],
  );
});

test("a rail that lies on the floor has a place for the top, but does not carry it: the top is in no group of it", async () => {
  const work = await until(1);
  const places = placesOf(work, 0, "top");
  assert.deepEqual(new Set(places.map((p) => p.to.group)), new Set(["upper-left", "upper-right"]));
  assert.ok(places.every((p) => !p.carried));
});

test("a part that touches nothing of what is there has no place", async () => {
  const work = await until(1);
  assert.deepEqual(placesOf(work, 0, "cam-front-left"), []);
});
