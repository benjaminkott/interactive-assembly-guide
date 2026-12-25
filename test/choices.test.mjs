import assert from "node:assert/strict";
import { test } from "node:test";
import { chosen, everyPick, lostSteps, numberOf, picksOf, placesOf, plan } from "../dist/choices.js";
import { GuideError, parseGuide, unknownNames } from "../dist/format.js";
import { paper } from "../dist/paper.js";
import { variantOf } from "../dist/variant.js";

/** A board that is screwed or glued on, with a tray one may leave out. The small one has no room for the tray. */
const rail = (more = {}) => ({
  format: "assembly-guide",
  version: 1,
  title: "Rail",
  variants: ["wide", "small"],
  changes: [{ for: ["small"], without: ["tray"] }],
  parts: {
    board: { file: "board_{variant}.stl" },
    screws: { file: "a.stl" },
    plug: { file: "b.stl" },
    strips: { file: "c.stl" },
    tray: { file: "d.stl" },
    keys: { file: "e.stl", kind: "context" },
    letter: { file: "f.stl", kind: "context" },
  },
  groups: { hardware: { parts: ["plug", "screws"] } },
  supplies: [{ name: "Drill", for: ["screws"] }, { name: "Cloth", not: ["screws"] }, { name: "Pencil" }],
  choices: [
    {
      title: "How does it hold?",
      ways: [
        { name: "screws", title: "Screws", parts: ["hardware"] },
        { name: "strips", title: "Strips", parts: ["strips"] },
      ],
    },
    { title: "With the tray?", ways: [{ name: "tray", title: "With it", parts: ["tray"] }] },
  ],
  steps: [
    { title: "Mark", show: ["board"], notes: ["Level", { text: "Mark the holes", for: ["screws"] }] },
    { title: "Plugs", moves: [{ what: "plug", from: [0, -9, 0] }] },
    { title: "Screw it on", moves: [{ what: "screws", from: [0, -9, 0] }] },
    { title: "Clean", for: ["strips"] },
    {
      title: "Stick it on",
      moves: [
        { what: "strips", from: [0, -9, 0] },
        { what: "board", from: [0, -9, 0], not: ["screws"] },
      ],
    },
    { title: "Screw the tray", for: ["screws"], moves: [{ what: "tray", from: [0, 0, 9] }] },
    { title: "Glue the tray", for: ["wide", "strips", "tray"], moves: [{ what: "tray", from: [0, 0, 9] }] },
    { title: "Look", show: ["board", "screws", "strips", "tray"] },
  ],
  finish: { text: "Hang up your keys", add: ["keys", { what: "letter", for: ["tray"] }], through: ["tray"] },
  ...more,
});
const played = (picks, variant, more) => {
  const guide = parseGuide(rail(more), variant);
  const { guide: own, pages } = chosen(guide, picksOf(guide, picks));
  return { own, steps: own.steps.map((s, i) => `${numberOf(pages[i])} ${s.title}`) };
};
const refused = (more, about) =>
  assert.throws(
    () => parseGuide(rail(more)),
    (e) => e instanceof GuideError && about.test(e.message),
  );

test("a way takes the parts of the others away, with the steps about them; a number stays the same for everyone", () => {
  assert.deepEqual(played([]).steps, ["1 Mark", "2.1 Plugs", "2.2 Screw it on", "3 Screw the tray", "4 Look"]);
  assert.deepEqual(played(["strips"]).steps, ["1 Mark", "2.1 Clean", "2.2 Stick it on", "3 Glue the tray", "4 Look"]);
  assert.deepEqual(played(["strips", "no tray"]).steps, ["1 Mark", "2.1 Clean", "2.2 Stick it on", "4 Look"]);
  assert.deepEqual(
    placesOf(parseGuide(rail())).map((p) => [p.no, p.choice, p.steps]),
    [
      [1, null, [0]],
      [2, 0, [1, 2, 3, 4]],
      [3, 1, [5, 6]],
      [4, null, [7]],
    ],
  );
});
test("what is bound to a way goes with it: notes, moves, supplies, and what comes at the end", () => {
  const { own } = played([]);
  const other = played(["strips", "no tray"]).own;
  assert.deepEqual(own.steps[0].notes, ["Level", "Mark the holes"]);
  assert.deepEqual(other.steps[0].notes, ["Level"]);
  assert.deepEqual(own.supplies, [{ name: "Drill" }, { name: "Pencil" }]);
  assert.deepEqual(other.supplies, [{ name: "Cloth" }, { name: "Pencil" }]);
  assert.deepEqual(
    other.steps[2].moves.map((m) => m.what),
    ["strips", "board"],
  );
  assert.deepEqual(own.steps.at(-1).show, ["board", "screws", "tray"]);
  assert.deepEqual(own.finish, { text: "Hang up your keys", add: ["keys", "letter"], through: ["tray"] });
  assert.deepEqual(other.finish, { text: "Hang up your keys", add: ["keys"] });
  assert.equal(own.choices, undefined);
  assert.deepEqual(Object.keys(other.parts), ["board", "strips", "keys", "letter"]);
  assert.equal(other.groups.hardware, undefined);
});
test("a size without a way's parts has nothing to choose there; what is left can be chosen from again", () => {
  const small = parseGuide(rail(), "small");
  assert.deepEqual(
    small.choices.map((c) => c.ways.map((w) => w.name)),
    [["screws", "strips"]],
  );
  assert.deepEqual(small.finish.add, ["keys"]);
  assert.deepEqual(played(["strips"], "small").steps, ["1 Mark", "2.1 Clean", "2.2 Stick it on", "3 Look"]);
  // Reading what was read changes nothing: a guide of one size may be packed, with its choices.
  assert.deepEqual(variantOf(small), small);
  const one = parseGuide(rail({ changes: [{ for: ["small"], without: ["strips"] }] }), "small");
  assert.deepEqual(
    one.choices.map((c) => c.title),
    ["With the tray?"],
  );
  assert.deepEqual(one.supplies, [{ name: "Drill" }, { name: "Pencil" }]);
  assert.ok(!one.steps.some((s) => s.title === "Clean"));
});
test("the ways are one or none of each choice, and a wrong name is told", () => {
  const guide = parseGuide(rail());
  assert.deepEqual(picksOf(guide, ["no tray"]), ["screws", "no tray"]);
  assert.equal(everyPick(guide).length, 4);
  assert.equal(everyPick(guide, 3).length, 3);
  assert.throws(() => picksOf(guide, ["nails"]), /no way "nails": it has screws, strips, tray, no tray/);
  // What the size has decided about is no mistake: one address is good for every size.
  const small = parseGuide(rail({ changes: [{ for: ["small"], without: ["strips"] }] }), "small");
  assert.deepEqual(picksOf(small, ["strips", "no tray"]), ["no tray"]);
  assert.deepEqual(picksOf(small, ["screws"]), ["tray"]);
  assert.throws(() => picksOf(small, ["nails"]), /no way "nails"/);
  assert.deepEqual(
    everyPick(
      parseGuide(rail({ choices: undefined, supplies: undefined, finish: undefined, steps: [{ title: "x" }] })),
    ),
    [[]],
  );
  const ways = (...names) => ({
    choices: [{ title: "?", ways: names.map((name) => ({ name, title: name })) }],
    supplies: undefined,
    finish: undefined,
    steps: [{ title: "x" }],
  });
  refused(ways("a", "a"), /another way "a"/);
  refused(ways("wide", "b"), /"wide" is one of the guide's variants/);
  refused(ways("a,b", "c"), /no comma/);
  refused(
    {
      choices: [
        { title: "?", ways: [{ name: "a", title: "a" }] },
        {
          title: "!",
          ways: [
            { name: "no a", title: "a" },
            { name: "b", title: "b" },
          ],
        },
      ],
      supplies: undefined,
      finish: undefined,
      steps: [{ title: "x" }],
    },
    /another way "no a"/,
  );
  refused({ steps: [{ title: "x", for: ["nails"] }] }, /"nails" is none of the guide's variants or ways/);
  refused(
    { changes: [{ for: ["strips"], without: ["tray"] }] },
    /"strips" is a way to choose, and changes are for variants/,
  );
  assert.deepEqual(
    unknownNames(parseGuide(rail({ finish: { add: ["kees"], through: ["trai"] } })), [])
      .map(String)
      .filter((p) => p.startsWith("finish")),
    ['finish.add.0: "kees" is neither a part nor a group', 'finish.through.0: "trai" is neither a part nor a group'],
  );
});
test("a way's parts may come along in a move, or be some of the equal ones that follow", () => {
  const steps = [
    {
      title: "Put them in",
      moves: [
        {
          what: "board",
          from: [0, 0, 9],
          with: [
            { what: "screws", from: [0, 0, 5] },
            { what: "strips", from: [0, 0, 6] },
          ],
          again: ["plug", { what: "strips", from: [0, 0, 7] }, "tray"],
        },
      ],
    },
    { title: "Only screws", moves: [{ what: "screws", from: [0, 0, 9], not: ["tray"], again: ["plug", "tray"] }] },
  ];
  const moves = (...picks) =>
    played(picks, undefined, { steps }).own.steps.flatMap((s) =>
      s.moves.map((m) => [m.what, (m.with ?? []).map((t) => t.what).join(), (m.again ?? []).map((t) => t.what).join()]),
    );
  assert.deepEqual(moves(), [["board", "screws", "plug,tray"]]);
  assert.deepEqual(moves("no tray"), [
    ["board", "screws", "plug"],
    ["screws", "", "plug"],
  ]);
  assert.deepEqual(moves("strips", "no tray"), [["board", "strips", "strips"]]);
  // Nothing of the binding is left on the parts that follow, or the format would not know the key there.
  assert.ok(!("not" in played(["no tray"], undefined, { steps }).own.steps[1].moves[0].again[0]));
  assert.deepEqual(parseGuide(parseGuide(rail({ steps }))).steps[1].moves[0].not, ["tray"]);
});
test("on paper every way has each of its steps once, drawn with as few other answers as can be", () => {
  const guide = parseGuide(rail());
  const told = (g) =>
    plan(g).map(
      ({ picks, steps }) =>
        `${picks.join("+")}: ${steps.map((s) => `${s.number}${s.way < 0 ? "" : "AB"[s.way]} ${g.steps[s.step].title}`).join(", ")}`,
    );
  assert.deepEqual(told(guide), [
    "screws+tray: 1 Mark, 2.1A Plugs, 2.2A Screw it on, 3A Screw the tray, 4 Look",
    "strips+tray: 2.1B Clean, 2.2B Stick it on, 3A Glue the tray",
  ]);
  // The tray is glued on only where the strips are: that is said with the step.
  assert.deepEqual(
    plan(guide)[1].steps.map((s) => s.needs),
    [[], [], [[[0, 1]]]],
  );
  assert.deepEqual(plan(guide)[0].steps.at(-2).needs, [[[0, 0]]], "the usual way is named too");
  const plainly = parseGuide(
    rail({ choices: undefined, supplies: undefined, finish: undefined, steps: [{ title: "x" }, { title: "y" }] }),
  );
  assert.deepEqual(told(plainly), [": 1 x, 2 y"]);
  // A step that is there for two of three ways stands under both.
  const three = parseGuide(
    rail({
      supplies: undefined,
      finish: undefined,
      choices: [{ title: "?", ways: ["a", "b", "c"].map((name) => ({ name, title: name })) }],
      steps: [
        { title: "x", for: ["a", "b"] },
        { title: "y", for: ["c"] },
      ],
    }),
  );
  assert.deepEqual(
    told(three).map((t) => t.replace(/[AB]|undefined/g, "")),
    ["a: 1 x", "b: 1 x", "c: 1 y"],
  );
});

const yes = (...names) => names.map((name) => ({ title: `${name}?`, ways: [{ name, title: name, parts: [name] }] }));
const from = [0, 0, 9];
const plainly = (choices, ...steps) =>
  parseGuide({
    format: "assembly-guide",
    version: 1,
    title: "x",
    choices,
    steps: [{ title: "first", moves: [{ what: "base", from }] }, ...steps],
  });
test("a step has its place and is told on paper however many answers it takes", () => {
  const guide = plainly(
    yes("a", "b", "c"),
    { title: "none", for: ["no a", "no b", "no c"] },
    { title: "any", show: ["a", "b", "c"] },
  );
  assert.deepEqual(
    placesOf(guide).map((p) => [p.choice, p.steps]),
    [
      [null, [0]],
      [2, [1, 2]],
    ],
  );
  assert.deepEqual(chosen(guide, ["no a", "no b", "no c"]).pages.map(numberOf), ["1", "2"]);
  const told = plan(guide).flatMap(({ picks, steps }) =>
    steps.map((s) => [guide.steps[s.step].title, picks.join(), s.needs]),
  );
  assert.deepEqual(told, [
    ["first", "a,b,c", []],
    ["any", "a,b,c", []],
    [
      "any",
      "a,b,no c",
      [
        [
          [0, 0],
          [1, 0],
        ],
      ],
    ],
    ["none", "no a,no b,no c", [[[0, 1]], [[1, 1]]]],
  ]);
  // Only the choices that matter are gone through, so many of them take no time.
  const many = "abcdefghijklmnop".split("");
  assert.deepEqual(
    placesOf(
      plainly(yes(...many), { title: "all", show: ["base", ...many] }, { title: "two", for: ["no a", "no p"] }),
    ).map((p) => p.choice),
    [null, null, 15],
  );
  assert.throws(() => placesOf(plainly(yes(...many), { title: "all", show: many })), /16 choices decide about it/);
});
test("a step nobody sees and answers that leave no step are said clearly", () => {
  assert.deepEqual(lostSteps(plainly(yes("a"), { title: "y", for: ["no a"], show: ["a"] })).map(String), [
    "steps.1: there are no answers with which this step is there; what it is for and the parts it moves or shows exclude each other",
  ]);
  assert.deepEqual(lostSteps(parseGuide(rail())), []);
  const only = parseGuide({
    format: "assembly-guide",
    version: 1,
    title: "x",
    choices: yes("a"),
    steps: [{ title: "y", for: ["a"] }],
  });
  assert.throws(
    () => chosen(only, ["no a"]),
    /^GuideError: no step is left with no a: a guide needs a step that is there whatever the reader takes$/,
  );
});
test("two steps with one number and one way have names of their own, and each says what else it takes", async () => {
  const guide = plainly(
    [
      { title: "Hold?", ways: ["screws", "strips"].map((name) => ({ name, title: name, parts: [name] })) },
      ...yes("tray"),
    ],
    { title: "screwed", for: ["screws", "tray"] },
    { title: "glued", for: ["strips", "tray"] },
  );
  const twin = {
    language: "en",
    step: 0,
    count: 2,
    choices: null,
    updateComplete: null,
    ready: () => null,
    about: () => ({}),
    pageOfStep: () => 1,
    asked: () =>
      guide.choices.map((c) => ({
        title: c.title,
        yesNo: c.ways.length === 1,
        ways: [
          ...c.ways.map((way) => ({ title: way.title, out: false })),
          ...(c.ways.length === 1 ? [{ title: "Leave it out", out: true }] : []),
        ],
      })),
  };
  const { places } = await paper(twin, guide, () => null);
  assert.deepEqual(
    places[1].steps.map((s) => [s.id, s.number, s.only]),
    [
      ["step-2", "2", ["screws"]],
      ["step-2-or-2", "2", ["strips"]],
    ],
  );
});
