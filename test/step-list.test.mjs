/** The list of all steps: what stands in it for the ways taken, and what is done. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { chosen, paged, placesOf } from "../dist/choices.js";
import { stepRows } from "../dist/step-list.js";

/** The list for the ways picked, as one line of text for each row. `answered` are the choices the reader has made. */
function listed(guide, { picks = [], answered = [], step = 0, asked = null, done = [], out = [] } = {}) {
  const places = placesOf(guide);
  const { pages, guide: own } = paged(chosen(guide, picks, places), guide, places);
  const names = [...new Set(guide.steps.flatMap((s) => (s.chapter ? [s.chapter.title] : [])))];
  const groups = stepRows({
    places,
    pages,
    chapters: names.map((title, index) => ({
      index,
      title,
      state: out.includes(index) ? "out" : done.includes(index) ? "done" : "open",
    })),
    answered: new Set(answered),
    step,
    asked: asked === null ? null : places.find((p) => p.choice === asked),
    titles: ["Overview", ...own.steps.map((s) => s.title), "End"],
    questions: (guide.choices ?? []).map((c) => c.title),
  });
  return groups.flatMap(({ chapter, now, rows }) => [
    ...(chapter ? [`# ${chapter.title}${now ? " *" : ""}`] : []),
    ...rows.map((r) =>
      [r.nr, r.title, r.question && `(${r.question})`, r.state === "now" ? "*" : r.state === "done" ? "+" : ""]
        .filter(Boolean)
        .join(" "),
    ),
  ]);
}
const move = (what) => [{ what, from: [0, 0, 9] }];
const rail = {
  format: "assembly-guide",
  version: 1,
  title: "Rail",
  parts: { board: { file: "a.stl" }, screws: { file: "b.stl" }, strips: { file: "c.stl" }, tray: { file: "d.stl" } },
  choices: [
    {
      title: "How does it hold?",
      ways: [
        { name: "screws", title: "Screws", parts: ["screws"] },
        { name: "strips", title: "Strips", parts: ["strips"] },
      ],
    },
    { title: "With the tray?", ways: [{ name: "tray", title: "With it", parts: ["tray"] }] },
  ],
  steps: [
    { title: "Mark", show: ["board"] },
    { title: "Drill", for: ["screws"] },
    { title: "Screw it on", moves: move("screws") },
    { title: "Stick it on", moves: move("strips") },
    { title: "Hang the tray", moves: move("tray") },
  ],
};

test("an open question stands once for the steps of all its ways", () => {
  assert.deepEqual(listed(rail, { step: 1 }), [
    "Overview +",
    "1 Mark *",
    "2 How does it hold? (open)",
    "3 With the tray? (open)",
    "End",
  ]);
  assert.deepEqual(listed(rail, { step: 1, asked: 0 }).slice(1, 3), ["1 Mark +", "2 How does it hold? (open) *"]);
  assert.equal(listed(rail)[0], "Overview *");
});

test("the way taken shows its steps, and what is left out can be asked about again", () => {
  assert.deepEqual(listed(rail, { picks: ["screws", "no tray"], answered: [0, 1], step: 3 }), [
    "Overview +",
    "1 Mark +",
    "2.1 Drill +",
    "2.2 Screw it on *",
    "3 With the tray? (out)",
    "End",
  ]);
  assert.deepEqual(listed(rail, { picks: ["strips", "tray"], answered: [0, 1], step: 4 }), [
    "Overview +",
    "1 Mark +",
    "2 Stick it on +",
    "3 Hang the tray +",
    "End *",
  ]);
});

/** Two chapters; the second is there with the tray alone. */
const chaptered = {
  ...rail,
  choices: [rail.choices[1]],
  steps: [
    { chapter: { title: "The board" }, title: "Mark", show: ["board"] },
    { title: "Fix it", moves: move("screws") },
    { chapter: { title: "The tray" }, title: "Hang it", moves: move("tray") },
    { title: "Fill it", for: ["tray"] },
  ],
};
test("a chapter has its question alone until it is answered, and keeps it when it is left out", () => {
  const board = ["Overview +", "# The board", "1 Mark +", "2 Fix it *"];
  assert.deepEqual(listed(chaptered, { step: 3 }), [...board, "# The tray", "? With the tray? (open)", "End"]);
  assert.deepEqual(listed(chaptered, { step: 3, picks: ["no tray"], answered: [0], out: [1] }), [
    ...board,
    "# The tray",
    "? With the tray? (out)",
    "End",
  ]);
  assert.deepEqual(listed(chaptered, { step: 3, picks: ["tray"], answered: [0] }), [
    ...board,
    "# The tray",
    "1 Hang it",
    "2 Fill it",
    "End",
  ]);
});

test("a chapter is marked on its first and last page, and stays done when the reader looks at it again", () => {
  const all = { picks: ["tray"], answered: [0] };
  assert.deepEqual(listed(chaptered, { ...all, step: 1 }).slice(0, 4), [
    "Overview +",
    "# The board *",
    "1 Mark",
    "2 Fix it",
  ]);
  assert.deepEqual(listed(chaptered, { ...all, step: 4, done: [0] }).slice(1, 4), [
    "# The board *",
    "1 Mark +",
    "2 Fix it +",
  ]);
  assert.deepEqual(listed(chaptered, { ...all, step: 2, done: [0] }).slice(1, 4), [
    "# The board",
    "1 Mark *",
    "2 Fix it +",
  ]);
});

test("a guide of 30 steps in chapters has a row for each, numbered in its chapter", () => {
  const steps = Array.from({ length: 30 }, (_, i) => ({
    title: `Step ${i + 1}`,
    ...(i ? {} : { show: ["board"] }),
    ...(i % 6 ? {} : { chapter: { title: `Part ${i / 6 + 1}` } }),
  }));
  const rows = listed({ ...rail, choices: undefined, steps }, { step: 11, done: [0] });
  assert.equal(rows.length, 30 + 5 + 2);
  assert.deepEqual(rows.slice(7, 13), ["6 Step 6 +", "# Part 2", "1 Step 7 +", "2 Step 8 *", "3 Step 9", "4 Step 10"]);
  assert.deepEqual(rows.slice(-3), ["5 Step 29", "6 Step 30", "End"]);
});
