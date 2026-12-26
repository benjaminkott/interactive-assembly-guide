import assert from "node:assert/strict";
import { test } from "node:test";
import { GuideError, parseGuide } from "../dist/format.js";

/** A case in three sizes: the small one has one clip and no screws on the right, the deep one its hinge further back. */
const guide = (more = {}) => ({
  format: "assembly-guide",
  version: 1,
  title: "Case",
  model: "case_{variant}.3mf",
  variants: ["5x3", "5x5", "2x2"],
  points: { hinge: [0, 70, 21], clip: [0, -68, 23] },
  changes: [
    { for: ["5x5"], points: { hinge: [0, 112, 21] } },
    {
      for: ["2x*"],
      without: ["clip 2", "right"],
      points: { hinge: [0, 49, 21] },
      parts: { left: { name: "One screw" } },
      intro: "Small.",
    },
  ],
  parts: {
    left: { name: "Two screws" },
    pins: { file: "case_{variant}_extras.3mf", not: ["2x2"] },
    label: { box: ["clip", [1, 1, 1]] },
  },
  groups: { screws: { parts: ["left", "right"] }, twins: { parts: ["clip 2"] } },
  supplies: [{ name: "Glue", for: ["2x2"] }, { name: "Key" }],
  steps: [
    {
      title: "Screws",
      show: ["base", "screws"],
      notes: ["Plain", { text: "Only small", for: ["2x2"] }, { kind: "tip", text: { en: "Not small" }, not: ["2x2"] }],
      moves: [
        {
          what: "right",
          from: [9, 0, 0],
          end: "screw",
          with: [{ what: "left", legs: [{ turn: { axis: [1, 0, 0], degrees: 90, at: "hinge" } }] }],
        },
      ],
    },
    { title: "Second clip", moves: [{ what: "clip 2", from: "clip" }], marks: [{ on: "clip 2", text: "here" }] },
    { title: "Pins", show: ["pins"] },
    { title: "Only small", for: ["2x2"], set: { left: "hinge" }, view: { turn: 0, tilt: 0, on: ["clip 2"] } },
  ],
  ...more,
});
const refused = (g, v, about) =>
  assert.throws(
    () => parseGuide(g, v),
    (e) => e instanceof GuideError && about.test(e.message),
  );

test("without a name the first variant is read, with its file and its points", () => {
  const g = parseGuide(guide());
  assert.equal(g.model, "case_5x3.3mf");
  assert.equal(g.parts.pins.file, "case_5x3_extras.3mf");
  assert.equal(g.changes, undefined);
  assert.equal(g.points, undefined);
  assert.deepEqual(
    g.steps.map((s) => s.title),
    ["Screws", "Second clip", "Pins"],
  );
  assert.deepEqual(g.steps[0].moves[0].with[0].legs[0].turn.at, [0, 70, 21]);
  assert.deepEqual(g.parts.label.box, [
    [0, -68, 23],
    [1, 1, 1],
  ]);
  assert.deepEqual(g.steps[1].moves[0].from, [0, -68, 23]);
  assert.deepEqual(g.supplies, [{ name: "Key" }]);
  assert.deepEqual(g.steps[0].notes, ["Plain", { kind: "tip", text: { en: "Not small" } }]);
  assert.deepEqual(parseGuide(guide(), "5x5").steps[0].moves[0].with[0].legs[0].turn.at, [0, 112, 21]);
});
test("what a variant does not have goes, with the moves, marks and steps about it", () => {
  const g = parseGuide(guide(), "2x2");
  assert.deepEqual(
    g.steps.map((s) => s.title),
    ["Screws", "Only small"],
  );
  assert.equal(g.intro, "Small.");
  assert.equal(g.parts.left.name, "One screw");
  assert.equal(g.parts.pins, undefined);
  // The second track takes the place of the first one, with the end of the whole move.
  assert.deepEqual(g.steps[0].moves, [
    { what: "left", legs: [{ turn: { axis: [1, 0, 0], degrees: 90, at: [0, 49, 21] } }], end: "screw" },
  ]);
  assert.deepEqual(g.groups, { screws: { parts: ["left"] } });
  assert.deepEqual(g.steps[1].set, { left: [0, 49, 21] });
  assert.deepEqual(g.steps[1].view, { turn: 0, tilt: 0 });
  assert.deepEqual(g.steps[0].notes, ["Plain", "Only small"]);
});
test("a misspelt variant, point or part is named", () => {
  refused(guide(), "9x9", /not for "9x9": it is for 5x3, 5x5, 2x2/);
  refused(guide({ variants: undefined, changes: undefined }), "5x3", /has no variants/);
  refused(
    guide({ changes: [{ for: ["6x*"], points: { hing: [0, 0, 0] }, parts: { lefft: {} } }] }),
    undefined,
    /"6x\*" is none(.|\n)*no "lefft"|no "hing"/,
  );
  refused(
    guide({ steps: [{ title: "x", moves: [{ what: "left", from: "nowhere" }] }] }),
    undefined,
    /steps\.0\.moves\.0\.from: "nowhere" is none of the guide's points/,
  );
});
test("places of glue take points' names, and glue on a part that is gone finds its own place", () => {
  const glued = (v) =>
    parseGuide(
      guide({
        steps: [
          {
            title: "x",
            moves: [
              {
                what: "left",
                from: [0, 0, 9],
                end: "glue",
                glue: { on: "clip 2", at: ["hinge", [1, 2, 3]], hold: 30 },
              },
              { what: "left", from: [0, 0, 9], end: "glue", glue: { line: ["hinge", "clip"] } },
            ],
          },
        ],
      }),
      v,
    ).steps[0].moves.map((m) => m.glue);
  assert.deepEqual(glued("5x5"), [
    {
      on: "clip 2",
      at: [
        [0, 112, 21],
        [1, 2, 3],
      ],
      hold: 30,
    },
    {
      line: [
        [0, 112, 21],
        [0, -68, 23],
      ],
    },
  ]);
  assert.deepEqual(glued("2x2")[0], { hold: 30 });
  refused(
    guide({ steps: [{ title: "x", moves: [{ what: "left", from: "clip", end: "glue", glue: { at: ["nowhere"] } }] }] }),
    undefined,
    /glue\.at\.0: "nowhere"/,
  );
  refused(
    guide({ steps: [{ title: "x", moves: [{ what: "left", from: "clip", glue: { hold: 30 } }] }] }),
    undefined,
    /"end": "glue"/,
  );
});

test("equal parts that a size does not have are left out, and the next one takes the first one's place", () => {
  const steps = [
    {
      title: "x",
      moves: [
        { what: "clip 2", from: [0, 0, 9], end: "click", again: ["right", "left", { what: "pins", from: "hinge" }] },
      ],
    },
  ];
  const move = (v) => parseGuide(guide({ steps }), v).steps[0].moves[0];
  assert.deepEqual(move("2x2"), { what: "left", from: [0, 0, 9], end: "click" });
  assert.deepEqual(
    move("5x5").again.map((t) => [t.what, t.from]),
    [
      ["right", [0, 0, 9]],
      ["left", [0, 0, 9]],
      ["pins", [0, 112, 21]],
    ],
  );
});
test("a size gives a part a file in place of its box, or a box in place of its file", () => {
  const box = [
    [0, 0, 0],
    [1, 1, 1],
  ];
  const own = (part, ...changes) =>
    parseGuide(
      {
        format: "assembly-guide",
        version: 1,
        title: "T",
        variants: ["s", "m"],
        parts: { a: part },
        changes: changes.map((a) => ({ for: ["m"], parts: { a } })),
        steps: [{ title: "x", show: ["a"] }],
      },
      "m",
    ).parts.a;
  assert.deepEqual(own({ box, color: "#112233" }, { file: "a.stl" }), { file: "a.stl", color: "#112233" });
  assert.deepEqual(own({ file: "a.stl" }, { box }), { box });
  assert.deepEqual(own({ box }, { file: "a.stl" }, { box }), { box });
  assert.deepEqual(own({ box }, { name: "A" }), { box, name: "A" });
});
