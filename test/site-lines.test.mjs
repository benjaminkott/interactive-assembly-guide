import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { cuesOf, linesOf } from "../site/lines.ts";
import { LOOPS } from "../scripts/site-loops.ts";
import { chosen, everyPick } from "../dist/choices.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
const all = (lines) => lines.flatMap((l) => [l, ...all(l.fold ?? [])]);

test("the lines of a step leave nothing out", () => {
  for (const g of ["examples/shelf-hook", "examples/side-table", "examples/esp32-sensor", "examples/key-rail"]) {
    for (const step of read(`${g}/guide.json`).steps) {
      const paths = new Set(all(linesOf(step)).map((l) => l.path));
      for (const key of Object.keys(step)) {
        assert.ok(paths.has(key), `${g}, “${step.title}”: ${key}`);
      }
      step.moves?.forEach((m, i) => {
        for (const key of Object.keys(m)) {
          assert.ok(paths.has(`moves.${i}.${key}`), `${g}, “${step.title}”: moves.${i}.${key}`);
        }
      });
    }
  }
});
test("equal parts are one line that opens", () => {
  const lines = linesOf({
    title: "T",
    moves: [
      {
        what: "a",
        from: [0, 0, 9],
        with: [
          { what: "b", from: [0, 0, 9] },
          { what: "c", from: [0, 0, 9] },
        ],
      },
    ],
  });
  const more = lines.find((l) => l.path === "moves.0.with");
  assert.match(more.text, /2 more like it/);
  assert.deepEqual(
    more.fold.map((l) => l.path),
    ["moves.0.with.0", "moves.0.with.1"],
  );
});
test("equal parts of again: a few short ones have a line each, and each is marked as it goes in", () => {
  const move = { what: "a", from: [0, 0, 9], again: ["b", "c"] };
  const lines = linesOf({ title: "T", moves: [move] });
  assert.ok(lines.some((l) => l.path === "moves.0.again.1" && !l.fold));
  const all = [0, 1, 2].map((i) => ({
    move,
    nth: 0,
    from: 1 + i,
    to: 2 + i,
    still: 0,
    ways: [{ stretches: [{ from: 0, to: 1 }] }],
  }));
  all.forEach((r, index) => {
    r.round = { index, all };
  });
  const after = {
    move: { what: "d", from: [0, 0, 9] },
    nth: 1,
    from: 5,
    to: 6,
    still: 0,
    ways: [{ stretches: [{ from: 0, to: 1 }] }],
  };
  const told = cuesOf(
    {
      moments() {},
      loaded: {
        guide: { parts: { a: { name: "Dowel" }, d: { name: "Lid" } }, steps: [{ moves: [move, after.move] }] },
        timeline: { steps: [{ runs: [...all, after], length: 7 }] },
      },
    },
    1,
  );
  assert.deepEqual(
    told.cues.map((c) => [c.path, c.say]),
    [
      ["moves.0.from", "The dowel starts 9 mm above its place and goes home."],
      ["moves.0.again.0", "Number 2 of 3."],
      ["moves.0.again.1", "Number 3 of 3."],
      ["moves.1.from", "The lid starts 9 mm above its place and goes home."],
    ],
  );
});
test("a leg and its arrival are told one after the other", () => {
  const move = { what: "lid", legs: [{ by: [0, 0, -40] }, { turn: { axis: [0, 0, 1], degrees: 90 } }], end: "click" };
  const run = {
    move,
    from: 1,
    to: 4,
    still: 0.7,
    ways: [
      {
        stretches: [
          { from: 0, to: 1 },
          { from: 2, to: 3 },
        ],
      },
    ],
  };
  const told = cuesOf(
    {
      moments() {},
      loaded: {
        guide: { parts: { lid: { name: "Lid" } }, steps: [{ moves: [move] }] },
        timeline: { steps: [{ runs: [run], length: 5 }] },
      },
    },
    1,
  );
  assert.deepEqual(
    told.cues.map((c) => [c.path, c.say]),
    [
      ["moves.0.legs.0", "The lid goes 40 mm down."],
      ["moves.0.legs.1", "The lid turns a quarter."],
      ["moves.0.end", "It clicks."],
    ],
  );
});
test("a cable is told by its pins", () => {
  const move = { wire: { from: "board.GND#2", to: "sensor.GND", color: "black" } };
  const run = {
    move,
    from: 2,
    to: 6,
    still: 0.3,
    ways: [],
    wiring: { marked: { from: 0, to: 1.5 }, phases: { first: [0, 0.25], run: [0.25, 0.75], second: [0.75, 1] } },
  };
  const told = cuesOf(
    {
      moments() {},
      loaded: {
        guide: { parts: { board: { name: "Board" }, sensor: { name: "Sensor" } }, steps: [{ moves: [move] }] },
        timeline: { steps: [{ runs: [run], length: 7 }] },
      },
    },
    1,
  );
  assert.deepEqual(
    told.cues.map((c) => [c.path, c.say]),
    [
      ["moves.0.wire", "Both pins are shown with their names."],
      ["moves.0.wire.from", "One plug goes onto GND on the board."],
      ["moves.0.wire.to", "The other goes onto GND on the sensor."],
    ],
  );
});
/** Steps that the site has no loop of, with what plays in them: screws, a bend, equal parts and each kind of glue. */
const CASES = {
  screw: {
    guide: "examples/shelf-hook",
    step: 1,
    cues: [
      { path: "moves.0.from", say: "The plate starts 40 mm in front of its place and goes home." },
      { path: "moves.1.legs.0", say: "The screw 4 × 20 goes 25 mm to the back." },
      { path: "moves.1.legs.1", say: "The screw 4 × 20 goes 20 mm to the back and turns 3 times." },
      { path: "moves.1.end", say: "The screw is tight." },
      { path: "moves.1.again.0", say: "Number 2 of 2." },
    ],
  },
  bend: {
    guide: "site/demos/band",
    step: 2,
    cues: [
      { path: "moves.0.bend.from.0", say: "The band is still flat, 26 mm above its place." },
      { path: "moves.0.bend.from.1", say: "The band bends along the line." },
    ],
  },
  again: {
    guide: "examples/side-table",
    step: 1,
    cues: [
      { path: "moves.0.path", say: "The dowel 8 × 30 follows its path." },
      { path: "moves.0.end", say: "The picture says “Halfway”." },
      { path: "moves.0.again.0", say: "Number 2 of 12." },
      { path: "moves.0.again.1", say: "Number 3 of 12." },
      { path: "moves.0.again.2", say: "Number 4 of 12." },
      { path: "moves.0.again.3", say: "Number 5 of 12." },
      { path: "moves.0.again.4", say: "Number 6 of 12." },
      { path: "moves.0.again.5", say: "Number 7 of 12." },
      { path: "moves.0.again.6", say: "Number 8 of 12." },
      { path: "moves.0.again.7", say: "Number 9 of 12." },
      { path: "moves.0.again.8", say: "Number 10 of 12." },
      { path: "moves.0.again.9", say: "Number 11 of 12." },
      { path: "moves.0.again.10", say: "Number 12 of 12." },
    ],
  },
  face: {
    guide: "site/demos/glue",
    step: 2,
    cues: [
      { path: "moves.0.end", say: "Glue goes on the whole face." },
      { path: "moves.0.path", say: "The badge follows its path." },
      { path: "moves.0.end", say: "Press it on." },
    ],
  },
  drops: {
    guide: "site/demos/glue",
    step: 3,
    cues: [
      { path: "moves.0.glue", say: "Four drops of glue, one at each place." },
      { path: "moves.0.path", say: "The pen block follows its path." },
      { path: "moves.0.end", say: "Press it on." },
    ],
  },
  line: {
    guide: "site/demos/glue",
    step: 4,
    cues: [
      { path: "moves.0.glue", say: "A line of glue, from point to point." },
      { path: "moves.0.path", say: "The front rail follows its path." },
      { path: "moves.0.end", say: "Hold it for 30 seconds." },
    ],
  },
};
test("every moment of the site's loops, and of other steps, has its line", () => {
  assert.ok(readdirSync(new URL("../site/media", import.meta.url)).includes("loops.json"));
  for (const [name, { guide, step, cues }] of Object.entries({ ...CASES, ...read("site/media/loops.json") })) {
    const of = LOOPS[name]?.of;
    const whole = read(`${guide}/guide.json`);
    const lines = of
      ? linesOf(
          of.split(".").reduce((x, key) => x[key], whole),
          { whole: true },
        )
      : linesOf(whole.steps[step - 1]);
    const paths = ["", ...all(lines).map((l) => l.path)];
    for (const c of cues) {
      assert.ok(paths.includes(c.path), `${name}: ${c.path}`);
      assert.ok(c.say, `${name}: ${c.path} has no sentence`);
    }
  }
});
test("a step has the same moves in the file and with every way, so the marks fit its lines", () => {
  const whole = read("examples/key-rail/guide.json");
  for (const picks of everyPick(whole)) {
    const { guide, from } = chosen(whole, picks);
    guide.steps.forEach((step, i) =>
      assert.equal(step.moves?.length, whole.steps[from[i]].moves?.length, `${picks}: ${step.title}`),
    );
  }
});
test("the end is told in its order, with and without a word about it", () => {
  const told = (guide, length) =>
    cuesOf(
      { moments() {}, loaded: { guide: { steps: [{}], ...guide }, timeline: { steps: [{}, { length, runs: [] }] } } },
      2,
    ).cues;
  assert.deepEqual(
    told({}, 20.2).map((c) => [c.path, c.say]),
    [
      ["", "The parts come together. The player does that by itself."],
      ["", "It lights up. Beside it stands a tick."],
      ["", "It turns once."],
    ],
  );
  const cues = told(
    {
      parts: { "Key 1": { name: "Key" }, "Key 2": { name: "Key" } },
      finish: { text: "Hang it up.", view: { turn: 26 }, add: ["Key 1", { what: "Key 2", for: ["tray"] }] },
    },
    21.2,
  );
  assert.deepEqual(
    cues.map((c) => c.path),
    ["", "view", "text", "add", ""],
  );
  assert.equal(cues[3].say, "Now in use: key.");
  cues.slice(1).forEach((c, i) => assert.equal(c.from, cues[i].to));
});
