import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GuideError, guideFiles, guideToWrite, parseGuide, say, unknownKeys, unknownNames } from "../dist/format.js";

const base = (more = {}) => ({
  format: "assembly-guide",
  version: 1,
  title: "T",
  parts: {
    a: { file: "a.stl" },
    b: {
      box: [
        [0, 0, 0],
        [1, 1, 1],
      ],
    },
  },
  steps: [{ title: "One", moves: [{ what: "a", from: [0, 0, 10] }] }],
  ...more,
});
const refused = (guide, about) =>
  assert.throws(
    () => parseGuide(guide),
    (e) => e instanceof GuideError && about.test(e.message),
  );

test("the smallest guide and the examples are read", () => {
  parseGuide(base());
  for (const e of ["side-table", "tipper-truck", "shelf-hook", "esp32-sensor"]) {
    parseGuide(JSON.parse(readFileSync(new URL(`../examples/${e}/guide.json`, import.meta.url), "utf8")));
  }
});
test("a file outside the guide's folder is refused", () => {
  for (const file of [
    "../a.stl",
    "/a.stl",
    "x/../../a.stl",
    "https://example.com/a.stl",
    "..\\a.stl",
    "a.svg",
    "%2e%2e/a.stl?x",
  ]) {
    refused(base({ parts: { a: { file } } }), /parts\.a\.file/);
  }
  parseGuide(base({ parts: { a: { file: "stl/part 1.stl" } } }));
});
test("a player leaves out keys it does not know, wherever they stand; check names them, but for a tool's own", () => {
  const strange = base({ stepz: [], "x-editor": { zoom: 2 }, parts: { a: { file: "a.stl", weight: 3 } } });
  strange.steps = [
    {
      title: "One",
      notes: [{ text: "Slowly", colour: "red" }],
      moves: [{ what: "a", from: { move: [0, 0, 10], wobble: 1 }, "x-id": 7 }],
    },
  ];
  const before = structuredClone(strange);
  const plain = base({
    parts: { a: { file: "a.stl" } },
    steps: [{ title: "One", notes: ["Slowly"], moves: [{ what: "a", from: { move: [0, 0, 10] } }] }],
  });
  assert.deepEqual(parseGuide(strange), parseGuide(plain));
  assert.deepEqual(strange, before, "the data stays as it was");
  assert.deepEqual(unknownKeys(strange).map(String).sort(), [
    'guide: the format has no key "stepz"',
    'parts.a: the format has no key "weight"',
    'steps.0.moves.0.from: the format has no key "wobble"',
    'steps.0.notes.0: the format has no key "colour"',
  ]);
  assert.deepEqual(unknownKeys(base()), []);
  refused(base({ stepz: [], version: 2 }), /version/);
});
test("a language that is written wrong is a key the format does not know", () => {
  const g = base({ title: { en: "Hook", de_DE: "Haken", "x-by": "me" } });
  assert.deepEqual(parseGuide(g).title, { en: "Hook" });
  assert.deepEqual(unknownKeys(g).map(String), ['title: "de_DE" is no language: it is written like en or de-AT']);
  refused(base({ title: { de_DE: "Haken" } }), /^title: "de_DE" is no language/);
});
test("what a misspelt key left out is told with it", () => {
  const steps = [{ title: "x", moves: [{ what: "a", form: [0, 0, 9] }] }];
  refused(
    base({ steps }),
    /steps\.0\.moves\.0: the format has no key "form"\nsteps\.0\.moves\.0: a movement has what and/,
  );
});
test("the keys of tools are kept in a guide that is written for one size, each at its place", () => {
  const tool = (n) => ({ "x-id": { n } });
  const g = base({
    ...tool(0),
    variants: ["s", "l"],
    points: { up: [0, 0, 9] },
    parts: { a: { file: "a.stl", ...tool(1) }, b: { file: "b.stl", for: ["s"], ...tool(2) }, c: { file: "a.stl" } },
    groups: { g: { parts: ["a", "b"], ...tool(3) } },
    supplies: [{ name: "Glue", ...tool(4) }],
    steps: [
      { title: "s", for: ["s"], ...tool(5) },
      {
        title: { en: "x", ...tool(6) },
        ...tool(7),
        chapter: { title: "c", ...tool(8) },
        notes: [{ text: "n", ...tool(9) }],
        marks: [{ on: "a", at: "up", text: "m", ...tool(10) }],
        view: { turn: 0, tilt: 0, ...tool(11) },
        moves: [
          { what: "a", legs: [{ by: "up", ...tool(12) }], again: ["c"], ...tool(13) },
          { what: "b", from: "up", with: [{ what: "a", from: "up", ...tool(14) }], ...tool(15) },
        ],
      },
    ],
    finish: { add: [{ what: "a", ...tool(16) }], ...tool(17) },
  });
  g.steps[0].chapter = "first";
  const out = guideToWrite(g, "l");
  const kept = [...JSON.stringify(out).matchAll(/"x-id":\{"n":(\d+)\}/g)]
    .map((m) => Number(m[1]))
    .sort((a, b) => a - b);
  // Those of the size that is gone went with it; a part that takes another one's place brings its own.
  assert.deepEqual(kept, [0, 1, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17]);
  assert.equal(out.steps[0].moves[0].again[0]["x-id"], undefined);
  assert.deepEqual(unknownKeys(out), []);
  assert.deepEqual(parseGuide(out), parseGuide(g, "l"), "for the player nothing changes");
});
test("the JSON schema marks a misspelt key and allows a tool's own, at every level", () => {
  const schema = JSON.parse(readFileSync(new URL("../schema/guide-v1.schema.json", import.meta.url), "utf8"));
  let objects = 0;
  (function walk(s) {
    if (typeof s !== "object" || s === null) {
      return;
    }
    if (s.type === "object" && s.properties) {
      objects++;
      assert.equal(s.additionalProperties, false);
      assert.deepEqual(s.patternProperties, { "^x-": {} });
    }
    Object.values(s).forEach(walk);
  })(schema);
  assert.ok(objects > 20);
});
test("a step's id is there once in the whole guide, whatever the size, and stays with its step", () => {
  const steps = (...ids) => ids.map((id) => ({ title: "x", ...(id && { id }) }));
  refused(base({ steps: steps("lid", "", "lid") }), /^steps\.2\.id: "lid" is the id of steps\.0 already$/);
  const sizes = steps("lid", "lid");
  sizes[0].for = ["s"];
  sizes[1].for = ["l"];
  refused(base({ variants: ["s", "l"], steps: sizes }), /^steps\.1\.id/);
  for (const id of ["", "3", "3.2", "end", "start", "step-3", "chapter-2", "a b", "ä", "-a"]) {
    refused(base({ steps: steps("ok", id || " ") }), /^steps\.1\.id: an id begins with a letter/);
  }
  sizes[1].id = "Lid_2-b";
  assert.deepEqual(
    parseGuide(base({ variants: ["s", "l"], steps: sizes }), "l").steps.map((s) => s.id),
    ["Lid_2-b"],
  );
});
test("a wrong version and a move without a way are refused", () => {
  refused(base({ version: 2 }), /version/);
  refused(base({ steps: [{ title: "x", moves: [{ what: "a" }] }] }), /exactly one of from, legs, path and bend/);
  refused(
    base({
      steps: [
        {
          title: "x",
          moves: [
            {
              what: "a",
              from: [0, 0, 1],
              path: [
                [0, 0, 1],
                [0, 0, 0],
              ],
            },
          ],
        },
      ],
    }),
    /exactly one of from, legs, path and bend/,
  );
});
test("every unknown name is listed, groups that contain themselves too", () => {
  const g = parseGuide(
    base({
      groups: { g: { parts: ["a", "h"] }, h: { parts: ["g"] }, b: { parts: ["a"] } },
      steps: [
        {
          title: "x",
          show: ["nope"],
          set: { gone: [0, 0, 0] },
          moves: [{ what: "g", from: [0, 0, 1], with: [{ what: "lost", from: [0, 0, 1] }] }],
        },
      ],
    }),
  );
  const p = unknownNames(g, []).join("\n");
  for (const s of [
    "nope",
    "gone",
    "lost",
    "groups.g: contains itself",
    "groups.h: contains itself",
    "groups.b: a part has the same name",
  ]) {
    assert.ok(p.includes(s), s);
  }
  assert.deepEqual(unknownNames(parseGuide(base()), []), []);
  assert.equal(unknownNames(parseGuide(base({ steps: [{ title: "x", show: ["constructor"] }] })), []).length, 1);
});
test("outline is for the whole guide and says what it goes round", () => {
  assert.equal(parseGuide(base()).outline, undefined);
  assert.equal(parseGuide(base({ outline: "new" })).outline, "new");
  assert.throws(() => parseGuide(base({ outline: true })), /outline/);
});
test("files are listed once, texts fall back", () => {
  assert.deepEqual(
    guideFiles(parseGuide(base({ model: "m.3mf", parts: { a: { file: "a.stl" }, c: { file: "a.stl" } } }))),
    ["m.3mf", "a.stl"],
  );
  assert.equal(say({ en: "Hook", de: "Haken" }, "de-AT"), "Haken");
  assert.equal(say({ en: "Hook", de: "Haken" }, "fr"), "Hook");
  assert.equal(say({ de: "Haken" }, "fr"), "Haken");
});
test("the checked-in schema is the format's, and every key is described", async () => {
  const { jsonSchema } = await import("../scripts/schema.ts");
  const schema = jsonSchema();
  const bare = [];
  assert.deepEqual(
    JSON.parse(readFileSync(new URL("../schema/guide-v1.schema.json", import.meta.url), "utf8")),
    JSON.parse(JSON.stringify(schema)),
    "run npm run schema",
  );
  (function walk(s, at) {
    if (typeof s !== "object" || s === null) {
      return;
    }
    if (s.type === "object" && s.properties) {
      for (const [k, v] of Object.entries(s.properties)) {
        if (!v.description && !(at.includes("notes") && k === "text")) {
          bare.push(`${at}.${k}`);
        }
      }
    }
    for (const [k, v] of Object.entries(s)) {
      walk(v, `${at}.${k}`);
    }
  })(schema, "");
  assert.deepEqual(bare, []);
});
test("a move has one way; its legs turn about one axis, the poses of a path each about their own", () => {
  const steps = (move) => base({ steps: [{ title: "x", moves: [{ what: "a", ...move }] }] });
  const t = (axis) => ({ turn: { axis, degrees: 90 } });
  refused(steps({ from: [0, 0, 1], legs: [{ by: [0, 0, -1] }] }), /exactly one/);
  refused(steps({ legs: [{ do: "push" }] }), /by, turn or both/);
  refused(steps({ legs: [t([0, 0, 1]), t([1, 0, 0])] }), /one axis/);
  parseGuide(steps({ path: [t([0, 0, 1]), t([1, 0, 0]), [0, 0, 0]] }));
  parseGuide(
    steps({
      legs: [
        { by: [0, 0, -9], do: "insert" },
        { ...t([0, 0, 1]), do: { en: "Lock it", de: "Verriegeln" } },
      ],
      end: "click",
    }),
  );
});
test("every example in the documentation is valid", () => {
  for (const f of ["README.md", "AUTHORING.md", "FORMAT.md", "docs/get-started.md"]) {
    for (const [, code] of readFileSync(new URL(`../${f}`, import.meta.url), "utf8").matchAll(
      /```json\n([\s\S]*?)```/g,
    )) {
      const j = JSON.parse(code);
      const g = j.format ? j : base({ steps: [{ title: "x", moves: [j] }] });
      parseGuide(g);
      assert.deepEqual(unknownKeys(g), [], f);
    }
  }
});

test("equal parts: a name goes the way of the first, a turn needs its own, and a cable has none", () => {
  const read = (move) =>
    parseGuide({ format: "assembly-guide", version: 1, title: "x", steps: [{ title: "y", moves: [move] }] }).steps[0]
      .moves[0];
  const leg = { by: [0, 0, -9], view: { turn: 1, tilt: 1 } };
  const turn = { axis: [0, 0, 1], degrees: 90 };
  assert.deepEqual(read({ what: "a", legs: [leg], again: ["b"] }).again, [{ what: "b", legs: [{ by: [0, 0, -9] }] }]);
  assert.throws(() => read({ what: "a", legs: [{ turn }], again: ["b"] }), /a turn or a bend has its own place/);
  read({ what: "a", legs: [{ turn }], again: [{ what: "b", legs: [{ turn }] }] });
  assert.throws(() => read({ wire: { from: "a.1", to: "b.1", color: "red" }, again: ["b"] }), /wires have names/);
  assert.throws(() => read({ what: "a", from: [0, 0, 1], again: [{ what: "b" }] }), GuideError);
  assert.match(
    unknownNames(
      parseGuide({
        format: "assembly-guide",
        version: 1,
        title: "x",
        parts: { a: {} },
        steps: [{ title: "y", moves: [{ what: "a", from: [0, 0, 1], again: ["b"] }] }],
      }),
      [],
    ).join(),
    /"b" is neither/,
  );
});

test("a wrong value is told in plain words, with what to write", () => {
  const said = (more) => {
    try {
      parseGuide({ format: "assembly-guide", version: 1, title: "T", steps: [{ title: "x" }], ...more });
    } catch (e) {
      return e.message;
    }
    return "";
  };
  const step = (own) => said({ steps: [{ title: "x", ...own }] });
  assert.equal(
    step({ view: { turn: "90", tilt: 0 } }),
    "steps.0.view.turn: has to be a number, not a text: write 90, without quotes",
  );
  assert.equal(step({ view: { turn: "left", tilt: 0 } }), "steps.0.view.turn: has to be a number, not a text");
  assert.equal(said({ title: undefined }), "title: is missing: write a text or an object, { … }");
  assert.equal(said({ title: 5 }), "title: has to be a text or an object, { … }, not a number");
  assert.equal(said({ title: "" }), "title: must not be empty");
  assert.equal(said({ steps: [] }), "steps: needs at least 1 entry");
  assert.equal(said({ steps: {} }), "steps: has to be a list, [ … ], not an object");
  assert.equal(said({ version: 2 }), "version: has to be 1");
  assert.equal(said({ version: undefined }), "version: is missing: write 1");
  assert.equal(said({ up: "x" }), 'up: has to be "y" or "z"');
  assert.doesNotMatch(step({ moves: [{ parts: 5 }] }), /Invalid|expected|received/);
  assert.doesNotMatch(step({ moves: [{ parts: ["a"], from: [0, 0] }] }), /Invalid|expected|received|Too /);
});
test("an object that lacks a key is not taken for a text in several languages", () => {
  const said = (step) => {
    try {
      parseGuide({ format: "assembly-guide", version: 1, title: "T", steps: [{ title: "x", ...step }] });
    } catch (e) {
      return e.message;
    }
    return "";
  };
  const title = "steps.0.chapter.title: is missing: write a text or an object, { … }";
  for (const chapter of [{ text: "a" }, { text: { en: "a" } }, {}, { makes: "a" }, { for: ["a"] }]) {
    assert.equal(said({ chapter }), title, JSON.stringify(chapter));
  }
  assert.equal(
    said({ chapter: { title: 5 } }),
    "steps.0.chapter.title: has to be a text or an object, { … }, not a number",
  );
  const note = "steps.0.notes.0.text: is missing: write a text or an object, { … }";
  for (const own of [{ kind: "tip" }, {}]) {
    assert.equal(said({ notes: [own] }), note, JSON.stringify(own));
  }
});
test("a model file of another kind is told apart from a path that leads elsewhere", () => {
  const said = (model) => {
    try {
      parseGuide({ format: "assembly-guide", version: 1, title: "T", model, steps: [{ title: "x" }] });
    } catch (e) {
      return e.message;
    }
    return "";
  };
  assert.equal(
    said("chair.obj"),
    'model: "chair.obj" is no model file a guide can use: it has to end in .stl, .3mf or .glb',
  );
  assert.equal(
    said("cad/chair.STEP"),
    'model: "cad/chair.STEP" is no model file a guide can use: it has to end in .stl, .3mf or .glb; turn a STEP file into a .glb first: assembly-guide step <file.step> --out <file.glb>',
  );
  assert.match(said("../chair.3mf"), /a file is a relative path/);
  assert.match(said("/chair.obj"), /a file is a relative path/);
});
test("a text of another country goes before English", () => {
  assert.equal(say({ en: "Hook", "de-AT": "Haken" }, "de-DE"), "Haken");
  assert.equal(say({ en: "Hook", "de-AT": "Haken" }, "de"), "Haken");
  assert.equal(say({ en: "Hook", "de-AT": "Haken" }, "DE-de"), "Haken");
  assert.equal(say({ "de-CH": "first", "de-AT": "second", en: "Hook" }, "de-DE"), "first");
  assert.equal(say({ "de-CH": "other", de: "base", "de-AT": "exact" }, "de-AT"), "exact");
  assert.equal(say({ "de-CH": "other", de: "base", en: "Hook" }, "de-AT"), "base");
  assert.equal(say({ "de-AT": "Haken", en: "Hook" }, "fr-FR"), "Hook");
});
