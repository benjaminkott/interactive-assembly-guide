import assert from "node:assert/strict";
import { test } from "node:test";
import { addressOf, chaptersOf, chosen, numberOf, paged, partsIn, picksOf, placesOf, plan } from "../dist/choices.js";
import { GuideError, parseGuide, unknownNames } from "../dist/format.js";
import { remarks } from "../dist/remarks.js";
import { Timeline } from "../dist/timeline.js";

const from = [0, 0, 9];
const put = (title, ...what) => ({ title, text: "Do it.", moves: what.map((n) => ({ what: n, from })) });
/** A quay, a boat one may leave out, which the small size does not have, and a house with a roof of one of two kinds. */
const harbour = (more = {}) => ({
  format: "assembly-guide",
  version: 1,
  title: "Harbour",
  variants: ["large", "small"],
  groups: { boat: { parts: ["hull", "cabin", "flag"] } },
  choices: [
    { title: "Build the boat?", ways: [{ name: "boat trip", title: "With the boat" }] },
    { title: "A flag?", ways: [{ name: "flag", title: "With a flag", parts: ["flag"] }] },
    {
      title: "Which roof?",
      ways: [
        { name: "tiles", title: "Tiles", parts: ["tiles"] },
        { name: "straw", title: "Straw", parts: ["straw"] },
      ],
    },
  ],
  steps: [
    { chapter: "The quay", ...put("Stones", "stones") },
    put("Ladder", "ladder"),
    {
      chapter: { title: "The boat", text: "On its own.", makes: "boat", for: ["large", "boat trip"] },
      ...put("Hull", "hull"),
    },
    put("Cabin", "cabin"),
    put("Flag", "flag"),
    put("Launch", "boat"),
    { chapter: { title: "The house" }, ...put("Drill", "drill"), for: ["tiles"] },
    put("Walls", "walls"),
    put("Tile it", "tiles"),
    put("Thatch it", "straw"),
  ],
  ...more,
});
const guide = parseGuide(harbour());
const seen = (picks, whole = guide) => {
  const places = placesOf(whole);
  const own = paged(chosen(whole, picksOf(whole, picks), places), whole, places);
  return own.pages.map((p, i) => `${addressOf(p)} ${own.guide.steps[i].title}`);
};

test("every chapter counts its steps from 1; whatever is taken, chapters and steps keep their numbers", () => {
  assert.deepEqual(
    chaptersOf(guide).map((c) => [c.title, c.steps, c.choice]),
    [
      ["The quay", [0, 1], null],
      ["The boat", [2, 3, 4, 5], 0],
      ["The house", [6, 7, 8, 9], null],
    ],
  );
  assert.deepEqual(
    placesOf(guide).map((p) => [p.no, p.chapter, p.kind ?? p.nr, p.choice]),
    [
      [1, 0, "start", null],
      [2, 0, 1, null],
      [3, 0, 2, null],
      [4, 0, "end", null],
      [5, 1, "question", 0],
      [6, 1, "start", null],
      [7, 1, 1, null],
      [8, 1, 2, null],
      [9, 1, 3, 1],
      [10, 1, 4, null],
      [11, 1, "end", null],
      [12, 2, "start", null],
      [13, 2, 1, 2],
      [14, 2, 2, null],
      [15, 2, 3, 2],
      [16, 2, "end", null],
    ],
  );
  assert.deepEqual(seen([]), [
    "chapter-1 The quay",
    "chapter-1-step-1 Stones",
    "chapter-1-step-2 Ladder",
    "chapter-1-end The quay",
    "chapter-2 The boat",
    "chapter-2-step-1 Hull",
    "chapter-2-step-2 Cabin",
    "chapter-2-step-3 Flag",
    "chapter-2-step-4 Launch",
    "chapter-2-end The boat",
    "chapter-3 The house",
    "chapter-3-step-1 Drill",
    "chapter-3-step-2 Walls",
    "chapter-3-step-3 Tile it",
    "chapter-3-end The house",
  ]);
  assert.deepEqual(seen(["no boat trip", "straw"]).slice(4), [
    "chapter-3 The house",
    "chapter-3-step-2 Walls",
    "chapter-3-step-3 Thatch it",
    "chapter-3-end The house",
  ]);
  // On paper a step of a chapter one may leave out is a step like any other.
  assert.deepEqual(
    plan(guide).map(({ picks, steps }) => [
      picks.join(),
      steps.map((s) => `${s.number}${s.way > 0 ? "B" : ""}`).join(" "),
    ]),
    [
      ["boat trip,flag,tiles", "1 2 1 2 3 4 1 2 3"],
      ["boat trip,flag,straw", "3B"],
    ],
  );
});
test("a size has the chapters it has steps for; the first step that is left begins one", () => {
  const small = parseGuide(harbour(), "small");
  assert.deepEqual(
    chaptersOf(small).map((c) => [c.title, c.steps]),
    [
      ["The quay", [0, 1]],
      ["The house", [2, 3, 4, 5]],
    ],
  );
  const own = chosen(guide, picksOf(guide, ["straw", "no flag"])).guide;
  assert.deepEqual(
    own.steps.map((s) => s.chapter),
    [
      "The quay",
      undefined,
      { title: "The boat", text: "On its own.", makes: "boat" },
      undefined,
      undefined,
      "The house",
      undefined,
    ],
  );
  assert.deepEqual(parseGuide(small), small, "a guide of one size may be read again");
});
test("without chapters nothing changes", () => {
  const plain = parseGuide(harbour({ steps: [put("a", "stones"), put("b", "ladder")], choices: undefined }));
  const places = placesOf(plain);
  const own = chosen(plain, []);
  assert.deepEqual(
    places.map((p) => [p.no, p.nr, p.chapter]),
    [
      [1, 1, null],
      [2, 2, null],
    ],
  );
  assert.deepEqual(
    own.pages.map((p) => [numberOf(p), addressOf(p)]),
    [
      ["1", "step-1"],
      ["2", "step-2"],
    ],
  );
  assert.deepEqual(paged(own, plain, places).guide, plain);
});
test("what is wrong with chapters is told", () => {
  assert.throws(
    () =>
      parseGuide(harbour({ steps: [put("a", "stones"), { chapter: "x", ...put("b", "ladder") }], choices: undefined })),
    (e) => e instanceof GuideError && /steps\.0\.chapter: a chapter begins later/.test(e.message),
  );
  assert.ok(
    unknownNames(
      parseGuide(
        harbour({ choices: undefined, steps: [{ chapter: { title: "x", makes: "hull" }, ...put("b", "hull") }] }),
      ),
      [],
    )
      .map(String)
      .includes('steps.0.chapter.makes: "hull" is no group'),
  );
  const parts = new Set(["stones", "ladder", "hull", "cabin", "flag", "drill", "walls", "tiles", "straw"]);
  const said = (steps) =>
    remarks(parseGuide(harbour({ choices: undefined, steps })), parts)
      .map(String)
      .filter((l) => /chapter/.test(l));
  const many = (n, first = {}) =>
    Array.from({ length: n }, (_, i) => ({ ...(i ? {} : first), title: `${i}`, show: ["stones"] }));
  assert.match(said(many(60))[0], /60 steps are much in one row/);
  assert.deepEqual(said(many(25, { chapter: "x" })), []);
  assert.match(said(many(26, { chapter: "x" }))[0], /steps\.0\.chapter: 26 steps are much/);
  assert.match(
    said([{ chapter: { title: "x", makes: "boat" }, ...put("a", "hull") }])[0],
    /no step moves "boat" to its place/,
  );
  const words = remarks(
    parseGuide(
      harbour({
        choices: undefined,
        title: { en: "H", de: "H" },
        steps: [{ chapter: { en: "Quay" }, ...put("a", "stones") }],
      }),
    ),
    parts,
  ).map(String);
  assert.ok(words.includes("steps.0.chapter: no text in de"));
});
const plain = (steps, more = {}) => parseGuide(harbour({ choices: undefined, variants: undefined, steps, ...more }));
const all = new Set(["stones", "ladder", "hull", "cabin", "flag", "drill", "walls", "tiles", "straw"]);
/** What is seen on every page, the chapters' own pages among them. */
const pictures = (guide, picks = []) => {
  const places = placesOf(guide);
  const own = paged(chosen(guide, picksOf(guide, picks), places), guide, places);
  const t = new Timeline(own.guide, all, 100, false, own.marks);
  t.close();
  return t.steps.map((s) => [...s.visible].sort().join(" "));
};

test("a group that is built alone stays alone until a step moves it, or to the chapter's end", () => {
  const boat = { title: "The boat", makes: "boat" };
  const quay = { chapter: "The quay", ...put("Stones", "stones") };
  const on = [{ chapter: boat, ...put("Hull", "hull") }, put("Cabin", "cabin"), put("Flag", "flag")];
  const never = pictures(plain([quay, ...on, { chapter: "The house", ...put("Walls", "walls") }]));
  assert.deepEqual(never.slice(4, 8), ["hull", "cabin hull", "cabin flag hull", "cabin flag hull"]);
  assert.equal(never[9], "cabin flag hull stones walls", "and is there from the next chapter on");
  const later = pictures(
    plain([quay, ...on, { chapter: "The house", ...put("Walls", "walls") }, put("Launch", "boat")]),
  );
  assert.deepEqual([later[9], later[10]], ["stones walls", "cabin flag hull stones walls"]);
  // A first step that shows nothing has the whole group; it does not count as seen, so the next one begins with its own part.
  assert.deepEqual(
    pictures(
      plain([quay, { chapter: boat, title: "Read this" }, ...[{ ...put("Hull", "hull") }], put("Launch", "boat")]),
    ).slice(4, 6),
    ["cabin flag hull", "hull"],
  );
});
test("check says for every way what a group that no step puts in does", () => {
  const said = (guide) =>
    remarks(guide, all)
      .map(String)
      .filter((l) => /to its place/.test(l));
  const steps = [
    { chapter: "The quay", ...put("Stones", "stones") },
    { chapter: { title: "The boat", makes: "boat" }, ...put("Hull", "hull") },
    { ...put("Launch", "boat"), for: ["wet"] },
  ];
  const [one, ...more] = said(
    parseGuide(
      harbour({
        variants: undefined,
        steps,
        choices: [
          {
            title: "Where?",
            ways: [
              { name: "wet", title: "In the water" },
              { name: "dry", title: "On land" },
            ],
          },
        ],
      }),
    ),
  );
  assert.deepEqual(more, []);
  assert.match(
    one,
    /^with dry: steps\.1\.chapter: no step moves "boat" to its place: it is alone to the end of the chapter, and after that it is there at once/,
  );
  assert.deepEqual(said(plain([steps[0], steps[1], put("Launch", "boat")])), []);
});
test("the end is that of the last step, not of the chapter's last page", () => {
  const steps = (first) => [
    { ...first, ...put("Stones", "stones") },
    put("Ladder", "ladder"),
    { title: "Without it", show: ["stones"] },
  ];
  const parts = { ladder: { optional: true } };
  assert.equal(pictures(plain(steps({}), { parts })).at(-1), "stones");
  assert.equal(pictures(plain(steps({ chapter: "The quay" }), { parts })).at(-1), "stones");
});
test("many steps that each have a question of their own make a chapter like any other", () => {
  const names = "abcdefghijk".split("");
  const guide = parseGuide(
    harbour({
      variants: undefined,
      choices: names.map((name) => ({ title: `${name}?`, ways: [{ name, title: name }] })),
      steps: [
        { chapter: "The quay", ...put("Stones", "stones") },
        ...names.map((name, i) => ({ ...(i ? {} : { chapter: "Extras" }), ...put(name, "ladder"), for: [name] })),
      ],
    }),
  );
  assert.deepEqual(
    chaptersOf(guide).map((c) => c.choice),
    [null, null],
  );
  assert.deepEqual(
    placesOf(guide)
      .filter((p) => p.chapter === 1)
      .map((p) => p.kind ?? p.choice),
    ["start", ...names.keys(), "end"],
  );
});
test("a part is new in the first chapter that has it with the ways taken", () => {
  const guide = parseGuide(
    harbour({
      variants: undefined,
      choices: [
        {
          title: "When?",
          ways: [
            { name: "early", title: "Early" },
            { name: "late", title: "Late" },
          ],
        },
      ],
      steps: [
        { chapter: "The quay", ...put("Stones", "stones") },
        { ...put("Ladder", "ladder"), for: ["early"] },
        { chapter: "The house", ...put("Walls", "walls") },
        { ...put("Ladder", "ladder"), for: ["late"] },
        { title: "Look", show: ["stones", "ladder"] },
      ],
    }),
  );
  const [quay, house] = chaptersOf(guide).map((c) => Object.fromEntries(partsIn(guide, c)));
  assert.deepEqual(quay, { stones: { of: [], ways: [[]] }, ladder: { of: [0], ways: [[0]] } });
  assert.deepEqual(house, { walls: { of: [], ways: [[]] }, ladder: { of: [0], ways: [[1]] } });
});
