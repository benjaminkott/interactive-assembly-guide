import assert from "node:assert/strict";
import { test } from "node:test";
import { parseGuide } from "../dist/format.js";
import { remarks } from "../dist/remarks.js";

const said = (steps, more = {}) =>
  remarks(
    parseGuide({ format: "assembly-guide", version: 1, title: "T", steps, ...more }),
    new Set(["a", "b", "c"]),
  ).map(String);
/** Without the remarks about parts that have not come: most guides here only show what they need. */
const about = (steps, more = {}) =>
  said(steps, more)
    .filter((l) => !l.includes("without having come"))
    .join("\n");
const uncome = (steps, more = {}) => said(steps, more).filter((l) => l.includes("without having come"));
const all = { title: "end", show: ["a", "b", "c"] };
const text = "Do it.";

test("a sound guide is not remarked on", () =>
  assert.deepEqual(
    said([
      { title: "x", text, moves: ["a", "b"].map((what) => ({ what, from: [0, 0, 9] })) },
      { title: "y", text, moves: [{ what: "c", from: [0, 0, 9] }] },
    ]),
    [],
  ));
test("a part that never comes home, or never comes at all", () => {
  assert.match(about([{ ...all, set: { a: [0, 5, 0] } }]), /"a" ends at \[0, 5, 0\]/);
  assert.match(about([{ title: "x", show: ["a", "b"] }]), /"c" is in no step/);
  assert.doesNotMatch(
    about([{ title: "x", show: ["a", "b"] }], {
      parts: {
        c: {
          box: [
            [0, 0, 0],
            [1, 1, 1],
          ],
          kind: "context",
        },
      },
    }),
    /"c"/,
  );
});
test("a part that jumps beside one that stays; a subassembly may", () => {
  const go = [{ what: "b", from: [0, 0, 9] }];
  assert.match(about([all, { title: "y", text, moves: go }]), /"b" was seen at \[0, 0, 0\] and jumps/);
  assert.equal(
    about([
      { title: "x", show: ["b"] },
      { title: "y", text, show: ["a", "b", "c"], moves: go },
    ]),
    "",
  );
  assert.match(about([{ ...all, text, moves: [...go, ...go] }]), /jumps/);
});
test("a conflicting set is reported even the first time a part appears", () => {
  const step = { ...all, text, set: { b: [0, 0, 20] }, moves: [{ what: "b", from: [0, 0, 9] }] };
  assert.match(
    about([step]),
    /steps\.0\.set\.b: set puts "b" at \[0, 0, 20\], but its first movement starts at \[0, 0, 9\]/,
  );
  assert.equal(about([{ ...step, set: { b: [0, 0, 9] } }]), "");
  assert.equal(about([all, step]).split("\n").length, 1);
});
test("moves out of sight, glue nobody has, missing texts and languages", () => {
  assert.match(about([{ title: "x", text, show: ["a"], moves: [{ what: "b", from: [0, 0, 9] }] }, all]), /not in show/);
  assert.match(
    about([{ ...all, moves: [{ what: "b", from: [0, 0, 9], end: "glue" }] }]),
    /has no text[\s\S]*supplies is empty/,
  );
  assert.match(
    about([{ title: { en: "x", de: "y" }, notes: [{ en: "only" }], show: ["a", "b", "c"] }]),
    /steps\.0\.notes\.0: no text in de/,
  );
});
test("an optional part may end beside the product when it was shown to go in", () => {
  const way = (path) => about([{ ...all, text, set: { a: [50, 0, 0] }, moves: [{ what: "a", path }] }]);
  assert.equal(
    way([
      [50, 0, 0],
      [0, 0, 0],
      [50, 0, 0],
    ]),
    "",
  );
  assert.match(
    way([
      [50, 0, 0],
      [9, 0, 0],
      [50, 0, 0],
    ]),
    /"a" ends at/,
  );
  assert.match(
    way([
      [50, 0, 0],
      [0, 0, 0],
      [40, 0, 0],
    ]),
    /"a" ends at/,
  );
});
test("a move that bends and is glued gets the glue before the bend", () => {
  const line = [
    [0, 0, 0],
    [0, 0, 9],
  ];
  const bend = {
    line,
    from: [
      {
        line: [
          [0, 0, 0],
          [9, 0, 0],
        ],
      },
    ],
  };
  const shape = (move) => about([{ ...all, text, moves: [move] }], { supplies: [{ name: "Glue" }] });
  const said = /steps\.0\.moves\.0: bends and ends with glue/;
  assert.match(shape({ what: "a", bend, end: "glue" }), said);
  assert.doesNotMatch(shape({ what: "a", bend }), said);
  assert.match(shape({ what: "a", from: [0, 0, 9], end: "glue", again: [{ what: "b", bend }] }), said);
});

test("three parts that come at once are remarked on; a pair, equal ones in turn, and a mechanism are not", () => {
  const from = [0, 0, 9];
  const b = { what: "b", from };
  const c = { what: "c", from };
  const one = (move) => about([{ title: "x", text, moves: [{ what: "a", from, ...move }] }, all]);
  assert.match(one({ with: [b, c] }), /steps\.0\.moves\.0: 3 parts come at the same time/);
  assert.equal(one({ with: [b], again: ["c"] }), "");
  assert.equal(one({ again: ["b", "c"] }), "");
  assert.equal(
    about([
      all,
      {
        title: "y",
        text,
        moves: [
          {
            what: "a",
            path: [
              [0, 0, 0],
              [0, 0, 5],
              [0, 0, 0],
            ],
            with: ["b", "c"].map((what) => ({
              what,
              path: [
                [0, 0, 0],
                [0, 0, 5],
                [0, 0, 0],
              ],
            })),
          },
        ],
      },
    ]),
    "",
  );
});
const lines = (...guide) =>
  about(...guide)
    .split("\n")
    .filter(Boolean);
test("choices: every way is followed, and a way or a question that does nothing is named", () => {
  const way = (name, ...parts) => ({ name, title: name, ...(parts.length && { parts }) });
  const ask = (...ways) => ({ title: "?", ways });
  const steps = [
    { title: "x", text, show: ["a"] },
    { title: "y", text, moves: [{ what: "b", from: [0, 0, 9] }] },
    {
      title: "z",
      text,
      moves: [
        {
          what: "c",
          path: [
            [0, 0, 9],
            [0, 0, 4],
          ],
        },
      ],
    },
  ];
  const said = lines(steps, { choices: [ask(way("one", "b"), way("two", "c"))] });
  assert.deepEqual(said, ['with two: "c" ends at [0, 0, 4], not in its place']);
  assert.deepEqual(lines(steps.slice(0, 2), { choices: [ask(way("one", "b"), way("two", "c"), way("three", "c"))] }), [
    '"c" is in no step; if it is no part of this guide, name it in leave',
  ]);
  assert.deepEqual(lines([{ title: "x", text, show: ["a", "b", "c"] }], { choices: [ask(way("one"), way("two"))] }), [
    "choices.0: no step is for one of its ways, so the reader is asked on the first page only",
    'choices.0.ways.1: "two" changes nothing; name its parts, or say for: ["two"] where something is only for it',
  ]);
  assert.equal(lines([{ title: "x", text, show: ["a", "b", "c"] }], { choices: [ask(way("one"))] }).length, 2);
});
test("choices: a step of one way that also moves what everyone has is pointed out", () => {
  const choices = [
    {
      title: "?",
      ways: [
        { name: "one", title: "one", parts: ["b"] },
        { name: "two", title: "two", parts: ["c"] },
      ],
    },
  ];
  const from = [0, 0, 9];
  const put = (...parts) => parts.map((what) => ({ what, from }));
  const steps = (more) => [
    { title: "x", text, moves: put("a", "b"), ...more },
    { title: "y", text, moves: put("c") },
  ];
  assert.deepEqual(lines(steps({}), { choices }), [
    "steps.0: with two only a part of what it moves is left; if the step is for one alone, say so with for",
  ]);
  assert.deepEqual(
    lines(steps({ for: ["one"] }), { choices }).filter((l) => /only a part/.test(l)),
    [],
  );
  // The same where the way's part comes along, follows, or is one of a group.
  const partly = (moves, more = {}) =>
    lines(
      [
        { title: "x", text, moves },
        { title: "y", text, moves: put("c") },
      ],
      { choices, ...more },
    ).filter((l) => /with two only a part of what it moves/.test(l)).length;
  const [a, b] = put("a", "b");
  assert.deepEqual(
    [
      partly([{ ...a, with: [b] }]),
      partly([{ ...a, again: ["b"] }]),
      partly(put("both"), { groups: { both: { parts: ["a", "b"] } } }),
      partly([a]),
    ],
    [1, 1, 1, 0],
  );
});
test("choices: with many of them, a way far from the usual answers is followed too", () => {
  const choices = "abcdefgh".split("").map((name) => ({
    title: "?",
    ways: [
      { name: `${name}1`, title: name },
      { name, title: name },
    ],
  }));
  const steps = [
    { title: "x", text, show: ["a", "b", "c"] },
    ...choices.map(({ ways }) => ({ title: "y", text, for: [ways[1].name], show: ["a"] })),
  ];
  assert.deepEqual(
    lines(steps, { choices }).filter((l) => /changes nothing/.test(l)),
    [],
  );
});
test("the end: what is added is context or in a step, and the last picture is the player's", () => {
  const steps = [{ title: "x", text, show: ["a", "b"] }];
  assert.deepEqual(lines(steps, { finish: { add: ["c"] } }), [
    'finish.add: "c" is in no step and not of the kind context',
  ]);
  assert.deepEqual(
    lines(steps, {
      finish: { add: ["c"] },
      parts: {
        c: {
          box: [
            [0, 0, 0],
            [1, 1, 1],
          ],
          kind: "context",
        },
      },
    }),
    [],
  );
  assert.match(
    lines([...steps, { title: "Done", text, show: ["a", "b", "c"] }])[0],
    /steps\.1: the player ends with the finished product by itself/,
  );
});

test("a text that is nearly one of the player's words is asked about, one that is meant is not", () => {
  const said = (end, word = "insert") =>
    about([
      {
        title: "x",
        text,
        moves: [
          { what: "a", legs: [{ by: [0, 0, -9], do: word }], end, again: ["b"] },
          { what: "c", from: [0, 0, 9] },
        ],
      },
    ]);
  assert.equal(
    said("clikc"),
    'steps.0.moves.0.end: "clikc" is shown as a text of your own; the player\'s word is "click", in the reader\'s language and with what happens then',
  );
  for (const word of ["Click", "CLICK", "clic", "clickk", "clack", " click", "Screw", "Glued"]) {
    assert.match(said(word), /^steps\.0\.moves\.0\.end: .* is shown as a text of your own; .*$/, word);
  }
  assert.match(said({ en: "Click", de: "Klick" }), /the player's word is "click"/);
  for (const word of ["Flush", "Halfway", "clicks twice", "Tight", { de: "Klick" }, "pull"]) {
    assert.equal(said(word), "", JSON.stringify(word));
  }
  assert.match(
    said("click", "Insert"),
    /^steps\.0\.moves\.0\.legs\.0\.do: "Insert" .* "insert", in the reader's language$/,
  );
  assert.equal(said("click", "Slide it in"), "");
  assert.equal(said("click", "lift"), "");
  assert.equal(said("click", "Left"), "", "a word of its own, not a slip in lift");
  assert.match(said("click", "Lift"), /the player's word is "lift", in the reader's language$/);
  assert.equal(said("click", "bend"), "", "bend is a word for a bend alone, but no other one is near");
});

const come = (what) => ({ what, from: [0, 0, 9] });
const sudden = (where, names, one = names.length === 1) =>
  `${where}: ${names.map((n) => `"${n}"`).join(", ")} ${one ? "is" : "are"} there without having come; lay ${one ? "it" : "them"} beside with set, or let a first movement bring ${one ? "it" : "them"}, and name ${one ? "it" : "them"} in the text`;

test("a part is there without having come: the base, and one that turns up later", () => {
  assert.deepEqual(uncome([{ title: "x", text, show: ["a", "b"], moves: [come("b")] }]), [sudden("steps.0", ["a"])]);
  assert.deepEqual(
    uncome([
      { title: "x", text, moves: [come("a")] },
      { title: "y", text, show: ["a", "b", "c"] },
      { title: "z", text, show: ["a", "b", "c"], moves: [come("b")] },
    ]),
    [sudden("steps.1", ["b", "c"])],
  );
});
test("a part comes by any move of its first step, and from then on it may stand there", () => {
  const groups = { both: { parts: ["b", "c"] } };
  for (const move of [
    { ...come("a"), with: [come("b"), come("c")] },
    { ...come("a"), again: ["b", "c"] },
  ]) {
    assert.deepEqual(uncome([{ title: "x", text, moves: [move] }, all]), []);
  }
  assert.deepEqual(uncome([{ title: "x", text, moves: [come("a"), come("both")] }], { groups }), []);
});
test("what need not come: context, what set lays beside, optional parts, and what finish adds", () => {
  const steps = [{ title: "x", text, show: ["a", "b"], moves: [come("a")] }];
  const one = sudden("steps.0", ["b"]);
  assert.deepEqual(uncome(steps), [one]);
  const box = [
    [0, 0, 0],
    [1, 1, 1],
  ];
  assert.deepEqual(uncome(steps, { parts: { b: { kind: "context", box } } }), []);
  assert.deepEqual(uncome(steps, { parts: { b: { optional: true } } }), []);
  assert.deepEqual(uncome([{ ...steps[0], set: { b: [50, 0, 0] } }]), []);
  const ready = { ...steps[0], set: { b: [0, 0, 0] } };
  assert.deepEqual(uncome([ready]), []);
  // Beside an existing assembly, a reset to the model position cannot introduce a missing part.
  assert.deepEqual(
    uncome([
      { title: "First", text, moves: [come("c")] },
      { ...ready, show: ["a", "b", "c"] },
    ]),
    [sudden("steps.1", ["b"])],
  );
  assert.deepEqual(uncome([{ ...ready, show: ["a", "b", "c"] }]), [sudden("steps.0", ["b", "c"])]);
  assert.deepEqual(
    uncome([{ title: "x", text, moves: [come("a")] }], {
      finish: { add: ["b"] },
      parts: { b: { kind: "context", box } },
    }),
    [],
  );
});
test("what a chapter brings by itself has come: a group built alone, and a page that only shows it", () => {
  const groups = { both: { parts: ["a", "b"] } };
  const chapter = { title: "Both", makes: "both" };
  assert.deepEqual(
    uncome(
      [
        { chapter, title: "Look", text },
        { title: "x", text, moves: [come("a")] },
        { title: "y", text, moves: [come("b")] },
        { chapter: "Rest", title: "z", text, moves: [come("c")] },
        { title: "w", text, moves: [come("both")] },
      ],
      { groups },
    ),
    [],
  );
});
test("one remark for a step, with the answers it is for, and each size is looked at by itself", () => {
  const choices = [
    {
      title: "?",
      ways: [
        { name: "one", title: "one", parts: ["b"] },
        { name: "two", title: "two", parts: ["c"] },
      ],
    },
  ];
  const steps = [{ title: "x", text, show: ["a", "b", "c"] }];
  assert.deepEqual(uncome(steps, { choices }), [sudden("steps.0", ["a", "b", "c"])]);
  assert.deepEqual(uncome([{ title: "x", text, show: ["a", "b", "c"], moves: [come("a"), come("b")] }], { choices }), [
    `with two: ${sudden("steps.0", ["c"])}`,
  ]);
});
test("many parts may come together where the new ones have a line round them", () => {
  const from = [0, 0, 20];
  const steps = [{ title: "x", text, moves: [{ what: "a", from, with: ["b", "c"].map((what) => ({ what, from })) }] }];
  assert.ok(said(steps).some((s) => s.includes("more than two hands")));
  assert.deepEqual(said(steps, { outline: "new" }), []);
});
test("a part, a group or a pose under the name of a text is no text in a language", () => {
  const box = [
    [0, 0, 0],
    [1, 1, 1],
  ];
  const title = { en: "x", de: "y" };
  const steps = [{ title, text: title, show: ["a", "b", "c"] }];
  const keys = ["text", "name", "title", "intro", "do", "end", "chapter"];
  const context = { kind: "context", color: "#112233" };
  assert.doesNotMatch(
    about(steps, { parts: Object.fromEntries(keys.map((key) => [key, { ...context, file: "a.stl" }])) }),
    /no text in/,
  );
  assert.doesNotMatch(
    about(steps, { groups: Object.fromEntries(keys.map((key) => [key, { name: "G", parts: ["a", "b"] }])) }),
    /no text in/,
  );
  // Their own names are texts all the same, also of a part called "parts".
  for (const key of ["text", "parts"]) {
    assert.match(
      about(steps, { parts: { [key]: { ...context, box, name: { en: "only" } } } }),
      new RegExp(`parts\\.${key}\\.name: no text in de`),
    );
  }
});
