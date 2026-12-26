import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { guideSchema, parseGuide, places } from "../dist/format.js";
import { remarks } from "../dist/remarks.js";
import { problemsOf, resolveGuide } from "../dist/resolve.js";

const box = {
  box: [
    [0, 0, 0],
    [1, 1, 1],
  ],
};
const guide = (more = {}) => ({ format: "assembly-guide", version: 1, title: "T", parts: { a: box, b: box }, ...more });
const put = (what, more = {}) => ({ what, from: [0, 0, 9], ...more });
const step = (title, moves, more = {}) => ({ title, moves, ...more });
/** The same value in the file, by the place that is told. */
const at = (data, path) => path.reduce((value, key) => value[key], data);
const lines = (problems) => problems.map(String);

const sizes = guide({
  variants: ["s", "l"],
  parts: { a: box, b: box, c: { ...box, for: ["s"] }, d: box },
  points: { top: [0, 0, 9] },
  choices: [
    {
      title: "?",
      ways: [
        { name: "one", title: "1", parts: ["b"] },
        { name: "two", title: "2", parts: ["d"] },
      ],
    },
  ],
  steps: [
    step("only s", [put("a")], { for: ["s"] }),
    step("two moves", [
      put("c"),
      put("c", { with: [put("d", { from: "top" })], again: ["a"], end: "click" }),
      put("b", { for: ["two"] }),
      put("a", { view: { turn: 0, tilt: 0, on: ["c", "a"] } }),
    ]),
    step("way two", [put("d")]),
    step("last", [put("a")], { notes: [{ text: "s", for: ["s"] }, "all"] }),
  ],
});

test("each step and move knows its place in the file, for a size and the ways taken", () => {
  const { guide: own, steps, place, problems } = resolveGuide(sizes, { variant: "l", ways: ["one"] });
  assert.deepEqual(lines(problems), []);
  assert.deepEqual(
    own.steps.map((s) => s.title),
    ["two moves", "last"],
  );
  assert.deepEqual(steps, [
    {
      path: ["steps", 1],
      moves: [
        ["steps", 1, "moves", 1],
        ["steps", 1, "moves", 3],
      ],
    },
    { path: ["steps", 3], moves: [["steps", 3, "moves", 0]] },
  ]);
  // The first part of the move is not there, nor the one beside it: what followed takes their place, on the first one's way.
  assert.deepEqual(own.steps[0].moves[0], put("a", { end: "click" }));
  assert.deepEqual(place(["steps", 0, "moves", 0, "what"]), ["steps", 1, "moves", 1, "again", 0]);
  assert.deepEqual(place(["steps", 0, "moves", 0, "from"]), ["steps", 1, "moves", 1, "from"]);
  assert.deepEqual(place(["steps", 0, "moves", 0, "end"]), ["steps", 1, "moves", 1, "end"]);
  assert.deepEqual(place(["steps", 0, "moves", 1, "view", "on", 0]), ["steps", 1, "moves", 3, "view", "on", 1]);
  assert.deepEqual(place(["steps", 1, "notes", 0]), ["steps", 3, "notes", 1]);
  const beside = resolveGuide(sizes, { variant: "l", ways: ["two"] });
  assert.deepEqual(beside.guide.steps[0].moves[0].from, [0, 0, 9]);
  assert.equal(at(sizes, beside.place(["steps", 0, "moves", 0, "from"])), "top");
  const open = resolveGuide(sizes);
  assert.equal(open.guide.choices.length, 1);
  assert.equal(open.steps.length, 4);
});
test("a value that a size changes is told where the change stands", () => {
  const g = guide({
    variants: ["s", "l"],
    parts: { "a.b": { ...box, color: "#ffffff" } },
    changes: [
      { for: ["s"], title: "S" },
      { for: ["l"], title: "L", parts: { "a.b": { color: "#000000" } } },
    ],
    steps: [step("x", [put("a.b")])],
  });
  const { place } = resolveGuide(g, { variant: "l" });
  assert.deepEqual(place(["title"]), ["changes", 1, "title"]);
  assert.deepEqual(place(["parts", "a.b", "color"]), ["changes", 1, "parts", "a.b", "color"]);
  assert.deepEqual(place(["parts", "a.b", "box"]), ["parts", "a.b", "box"]);
  assert.deepEqual(resolveGuide(g).place(["title"]), ["changes", 0, "title"]);
});
test("a fault is told at its place in the file, not in what is left of it", () => {
  const steps = [
    step("s", [put("a")], { for: ["s"] }),
    step("s", [put("a")], { for: ["s"] }),
    step("both", [put("a", { for: ["s"] }), put("nobody"), put("a", { from: "nowhere" })]),
  ];
  const g = guide({ variants: ["l", "s"], steps });
  const { problems } = resolveGuide(g, { variant: "l", objects: () => [] });
  assert.deepEqual(
    problems.map(({ path, message, kind }) => ({ path, message, kind })),
    [
      {
        path: ["steps", 2, "moves", 2, "from"],
        message: '"nowhere" is none of the guide\'s points',
        kind: "name",
      },
      { path: ["steps", 2, "moves", 1, "what"], message: '"nobody" is neither a part nor a group', kind: "name" },
    ],
  );
  assert.throws(() => parseGuide(g), /^GuideError: steps\.2\.moves\.2\.from: "nowhere"/);
  // The remarks of the command name the right step too, in a size and with a way.
  const jump = guide({
    variants: ["l", "s"],
    steps: [
      step("s", [put("a")], { for: ["s"] }),
      step("x", [put("a"), put("a")], { text: "x" }),
      step("y", [put("b")]),
    ],
  });
  assert.deepEqual(lines(remarks(parseGuide(jump), new Set(["a", "b"]))), [
    'steps.1.moves.1: "a" was seen at [0, 0, 0] and jumps to [0, 0, 9]; start there, or put it there with set',
    "steps.2: moves something and has no text",
  ]);
});
test("a value that fits no form is told at the key that is wrong, not at the whole", () => {
  const from = { move: [0, 0, 9], turn: { axis: [0, 0, 1], degrees: "90" } };
  const bad = guide({ steps: [step("x", [put("a", { from })])] });
  const { guide: none, problems, steps } = resolveGuide(bad);
  assert.equal(none, null);
  assert.deepEqual(steps, []);
  assert.deepEqual(problems[0].path, ["steps", 0, "moves", 0, "from", "turn", "degrees"]);
  assert.equal(problems[0].kind, "format");
  assert.match(
    lines(problemsOf(guide({ steps: [{ title: "x", chapter: { title: "y", makes: 3 } }] }))).join(),
    /^steps\.0\.chapter\.makes: /,
  );
});
test("problems of some sizes say which, those of all sizes are told once", () => {
  const g = guide({
    variants: ["s", "l"],
    parts: { a: box, "b.c": { file: "x_{variant}.stl" } },
    stray: 1,
    steps: [step("l", [put("a", { from: "up" })], { for: ["l"] }), step("x", [put("a", { from: "down" })])],
  });
  const problems = problemsOf(g, { objects: () => null, variant: "s" });
  assert.deepEqual(lines(problems), [
    'guide: the format has no key "stray"',
    'steps.1.moves.0.from: "down" is none of the guide\'s points',
    "s: parts.b.c.file: x_s.stl does not exist",
    'l: steps.0.moves.0.from: "up" is none of the guide\'s points',
  ]);
  assert.deepEqual(problems[0].path, ["stray"]);
  assert.deepEqual(problems[2].path, ["parts", "b.c", "file"]);
  assert.deepEqual(problems[2].variants, ["s"]);
});
test("names are looked up in every size and for every way, with the objects of that size's model", () => {
  const g = guide({
    variants: ["s", "l"],
    model: "m_{variant}.3mf",
    changes: [{ for: ["s"], without: ["clip 2", "clap 2"] }],
    choices: [
      {
        title: "?",
        ways: [
          { name: "one", title: "1" },
          { name: "two", title: "2" },
        ],
      },
    ],
    steps: [
      { title: "all", show: ["a", "b", "lid"] },
      { title: "l", show: ["clip 2", "clip 3"] },
      { title: "l", for: ["l"], show: ["lidd"] },
      { title: "w", for: ["two"], show: ["strap"] },
    ],
  });
  const held = { "m_s.3mf": ["lid"], "m_l.3mf": ["lid", "clip 2"] };
  const asked = [];
  const objects = (file) => {
    asked.push(file);
    return held[file] ?? null;
  };
  assert.deepEqual(lines(problemsOf(g, { objects })), [
    'steps.1.show.1: "clip 3" is neither a part nor a group',
    'steps.3.show.0: "strap" is neither a part nor a group',
    'l: steps.2.show.0: "lidd" is neither a part nor a group',
    'changes.0.without.1: "clap 2" is in no size of the guide',
  ]);
  assert.deepEqual([...new Set(asked)], ["m_s.3mf", "m_l.3mf"]);
  // One size alone, and a size whose files are not made yet.
  assert.equal(
    lines(problemsOf(g, { objects, variant: "s" }))
      .join()
      .includes("lidd"),
    false,
  );
  delete held["m_l.3mf"];
  const last = problemsOf(g, { objects }).at(-1);
  assert.equal(last.kind, "look");
  assert.match(last.message, /not looked at, as they are not here: m_l\.3mf$/);
  delete held["m_s.3mf"];
  assert.match(lines(problemsOf(g, { objects })).join(), /s: model: m_s\.3mf does not exist/);
});
test("many choices and sizes are gone through in no time", () => {
  const all = Array.from({ length: 24 }, (_, i) => `w${i}`);
  const g = guide({
    variants: ["s", "m", "l"],
    choices: all.map((name) => ({ title: "?", ways: [{ name, title: name }] })),
    steps: [
      { title: "x", show: ["a"] },
      ...all.map((name) => ({ title: name, for: [name], show: ["a"] })),
      { title: "y", for: ["no w23"], show: ["nobody"] },
    ],
  });
  const start = performance.now();
  assert.deepEqual(lines(problemsOf(g, { objects: () => [] })), [
    'steps.25.show.0: "nobody" is neither a part nor a group',
  ]);
  assert.ok(performance.now() - start < 5000);
});
test("a point may stand wherever the schema says so, in every such key", () => {
  // Every key that takes a place is written once with a name, found by walking the schema itself.
  const turn = { axis: "p", degrees: 90, at: "p" };
  const g = guide({
    points: { p: [1, 2, 3], q: [1, 2, 9], r: [1, 8, 9] },
    parts: {
      a: { box: ["p", "p"], explode: "p", down: "p", pins: [{ names: ["1", "2"], at: "p", by: "p", out: "p" }] },
      b: box,
    },
    wires: [{ from: "a.1", to: "p", via: ["p"], color: "red" }],
    steps: [
      {
        title: "x",
        set: { a: "p", b: { move: "p", turn } },
        marks: [{ on: "a", at: "p", text: "p" }],
        moves: [
          { what: "a", from: "p", with: [{ what: "b", path: ["p", { move: "p" }] }], end: "glue", glue: { at: ["p"] } },
          { what: "a", legs: [{ by: "p", turn }], end: "glue", glue: { line: ["p", "p"] } },
          {
            what: "a",
            bend: { line: ["p", "q", "r"], from: [{ line: ["p", "q", "r"], move: "p" }] },
            again: [{ what: "b", from: "p" }],
          },
          { wire: { from: "p", to: "a.1", color: "red" } },
        ],
      },
    ],
  });
  const own = resolveGuide(g);
  assert.deepEqual(lines(own.problems), []);
  const text = JSON.stringify(own.guide);
  assert.equal(text.match(/"[pqr]"/g).length, 1, "the mark's text stays");
  // And every key the schema marks is among those above, so that a new one is not forgotten here.
  const named = new Set();
  const walk = (schema, key) => {
    if (places.get(schema)) {
      return void named.add(key);
    }
    const { innerType, element, valueType, items = [], options = [], shape = {} } = schema._zod.def;
    for (const s of [innerType, element, valueType, ...items, ...options].filter(Boolean)) {
      walk(s, key);
    }
    for (const [k, s] of Object.entries(shape)) {
      walk(s, k);
    }
  };
  walk(guideSchema, "");
  assert.deepEqual(
    [...named].sort(),
    ["at", "axis", "box", "by", "down", "explode", "from", "line", "move", "out", "path", "set", "to", "via"].sort(),
  );
});
test("the examples have no problems, and resolving needs neither a page nor three.js", async () => {
  for (const e of ["side-table", "tipper-truck", "shelf-hook", "esp32-sensor", "key-rail", "toy-harbour"]) {
    const data = JSON.parse(readFileSync(new URL(`../examples/${e}/guide.json`, import.meta.url), "utf8"));
    assert.deepEqual(lines(problemsOf(data)), [], e);
    const { steps, guide: own } = resolveGuide(data, { ways: [] });
    steps.forEach(({ path, moves }, i) => {
      assert.equal(at(data, path).title, own.steps[i].title);
      moves.forEach((move, k) => assert.equal(at(data, move).end, own.steps[i].moves[k].end));
    });
  }
  const { metafile } = await build({
    entryPoints: [fileURLToPath(new URL("../dist/resolve.js", import.meta.url))],
    bundle: true,
    write: false,
    metafile: true,
    format: "esm",
    platform: "neutral",
    mainFields: ["module", "main"],
  });
  assert.deepEqual(
    Object.keys(metafile.inputs).filter((file) => /node_modules\/(?!zod\/)/.test(file)),
    [],
  );
});
test("a bend that no part can follow is told at its place", () => {
  const bent = [
    [0, 0, 0],
    [0, 0, 10],
    [0, 10, 10],
  ];
  const straight = [
    [0, 0, 0],
    [0, 0, 20],
  ];
  const told = (
    bend,
    moves = [
      { what: "b", from: [0, 0, 9] },
      { what: "a", bend },
    ],
  ) => {
    const g = guide({ steps: [{ title: "w" }, { title: "x", moves }] });
    const all = lines(problemsOf(g));
    assert.deepEqual(lines(resolveGuide(g).problems), all);
    return all;
  };
  const at = 'steps.1.moves.1.bend: "a": ';
  const nowhere = [
    [0, 0, 0],
    [0, 0, 0],
  ];
  const noLength = `${at}a line of bend has no length: all its points are in one place`;
  assert.deepEqual(told({ line: bent, from: [{ line: nowhere }] }), [noLength]);
  assert.deepEqual(told({ line: nowhere, from: [{ line: bent }] }), [noLength]);
  const hair = [
    [0, 0, 0],
    [0.005, 0, 0],
  ];
  assert.deepEqual(told({ line: bent, from: [{ line: hair }] }), [noLength]);
  assert.deepEqual(told({ line: straight, from: [{ slide: 4 }] }), [
    `${at}the lines of bend are all straight; use from, legs or path`,
  ]);
  const aside = [
    [0, 0, 0],
    [5, 0, 20],
  ];
  const plane = `${at}the lines of bend do not lie in one plane`;
  assert.deepEqual(told({ line: bent, from: [{ line: aside }] }), [plane]);
  assert.deepEqual(told({ line: bent, from: [{ line: straight }] }), []);
  const beside = [
    { what: "b", from: [0, 0, 9], with: [{ what: "a", bend: { line: bent, from: [{ line: nowhere }] } }] },
  ];
  assert.deepEqual(told(null, beside), [noLength.replace("moves.1.bend", "moves.0.with.0.bend")]);
});
