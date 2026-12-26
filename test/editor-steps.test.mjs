/** What the editor does to the steps: the guide stays one that plays, and no part is seen before it comes. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { parseGuide } from "../dist/format.js";
import { resolve } from "../dist/variant.js";
import { seenIn } from "../dist/editor/shows.js";
import {
  addPart,
  addStep,
  joinStep,
  joinTexts,
  movePart,
  moveStep,
  removePart,
  removeStep,
  splitStep,
} from "../dist/editor/steps.js";
import { valueOf } from "../dist/editor/text.js";

const EXAMPLES = Object.fromEntries(
  readdirSync("examples").map((name) => [name, readFileSync(`examples/${name}/guide.json`, "utf8")]),
);
const from = (x) => ({ what: x, from: [0, 0, 9] });
/** A guide of plain steps: each brings some parts, and may say what is seen. */
const guide = (...steps) =>
  `${JSON.stringify({ format: "assembly-guide", version: 1, title: "T", groups: { side: { parts: ["a", "b"] } }, steps }, null, 2)}\n`;
const step = (title, moves, more = {}) => ({ title, text: `${title}.`, moves, ...more });
const read = (out) => {
  assert.ok(!out.no, out.no);
  parseGuide(valueOf(out.text));
  return valueOf(out.text);
};
/** What the steps say is seen, whatever the order in their lists. */
const seen = (g) => g.steps.map((s) => [...s.show].sort().join(" "));
const titles = (g) => g.steps.map((s) => s.title);
/** What every step brings, by its names. */
const brings = (g) =>
  g.steps.map((s) =>
    (s.moves ?? []).flatMap((m) => [m, ...(m.with ?? []), ...(m.again ?? [])].map((t) => t.what ?? t)).join(" "),
  );

const PLAIN = guide(
  step("A", [from("a")], { show: ["base", "a"] }),
  step("B", [from("b")], { show: ["base", "a", "b"] }),
  step("C", [from("c")], { show: ["base", "side", "c"] }),
);

test("a step that comes earlier is not seen with what comes later now", () => {
  const next = read(moveStep(PLAIN, 2, 0));
  assert.deepEqual(titles(next), ["C", "A", "B"]);
  assert.deepEqual(seen(next), ["base c", "a base c", "a b base c"]);
});

test("a step that comes later is seen with what came meanwhile", () => {
  const next = read(moveStep(PLAIN, 0, 2));
  assert.deepEqual(seen(next), ["b base", "b base c", "a b base c"]);
});

test("a group built aside is not mixed with what is built beside it", () => {
  const own = guide(
    step("A", [from("a")], { show: ["x", "a"] }),
    step("B", [from("b")], { show: ["y", "b"] }),
    step("C", [from("c")], { show: ["y", "b", "c"] }),
  );
  assert.deepEqual(read(moveStep(own, 2, 0)).steps[1].show, ["x", "a"]);
});

test("the beginning of a chapter stays with the chapter", () => {
  const own = guide(
    step("A", [from("a")], { chapter: "One" }),
    step("B", [from("b")]),
    step("C", [from("c")], { chapter: "Two" }),
    step("D", [from("d")]),
  );
  const chapters = (g) => g.steps.map((s) => s.chapter ?? "").join();
  assert.equal(chapters(read(moveStep(own, 2, 3))), "One,,Two,");
  assert.equal(chapters(read(moveStep(own, 3, 0))), "One,,,Two");
  assert.equal(chapters(read(removeStep(own, 0))), "One,Two,");
  assert.equal(chapters(read(addStep(own, -1, "N"))), "One,,,Two,");
  const joined = read(joinStep(own, 2));
  assert.equal(chapters(joined), "One,,Two");
  assert.match(moveStep(joinStep(own, 1).text, 0, 2).no, /only step of its chapter/);
});

test("a step that is put where it is changes nothing", () => {
  const own = guide(
    step("A", [from("a")], { chapter: "One" }),
    step("B", [from("b")]),
    step("C", [from("c")], { chapter: "Two" }),
  );
  for (const i of [0, 1, 2]) {
    assert.deepEqual(moveStep(own, i, i), { text: own, from: [0, 1, 2] });
  }
});

test("two steps become one with everything they had", () => {
  const own = guide(
    step("A", [from("a")], { show: ["base", "a"], notes: ["one", "both"] }),
    {
      ...step("B", [{ ...from("b"), "x-tool": 1 }], { show: ["base", "a", "b"], notes: ["both", "two"] }),
      view: { turn: 9, tilt: 9 },
      marks: [{ on: "b", text: "Here" }],
      "x-own": { deep: [1] },
      id: "bee",
    },
    step("C", [from("c")]),
  );
  const next = read(joinStep(own, 1));
  assert.deepEqual(next.steps[0], {
    id: "bee",
    title: "A",
    text: "A. B.",
    notes: ["one", "both", "two"],
    show: ["base", "a", "b"],
    marks: [{ on: "b", text: "Here" }],
    moves: [from("a"), { ...from("b"), view: { turn: 9, tilt: 9 }, "x-tool": 1 }],
    "x-own": { deep: [1] },
  });
  assert.equal(next.steps.length, 2);
  const both = guide(step("A", [from("a")], { id: "a" }), step("B", [from("b")], { id: "b" }));
  assert.match(joinStep(both, 1).note, /web address/);
  assert.match(joinStep(guide(step("A", []), step("B", [], { for: ["x"] })), 1).no, /different sizes/);
  assert.ok(joinStep(PLAIN, 0).no);
});

test("texts are joined in every language they have", () => {
  assert.equal(joinTexts("a", "b"), "a b");
  assert.deepEqual(joinTexts({ en: "a", de: "x" }, "b"), { en: "a b", de: "x b" });
  assert.equal(joinTexts(undefined, "b"), "b");
  assert.equal(joinTexts(undefined, undefined), undefined);
});

test("a step is split where a part comes, and joined again it is the same", () => {
  const joined = joinStep(PLAIN, 1).text;
  const next = read(splitStep(joined, 0, 1, "Add the b"));
  assert.deepEqual(brings(next), ["a", "b", "c"]);
  assert.deepEqual(next.steps[0].show, ["base", "a"]);
  assert.deepEqual(next.steps[1], { title: "Add the b", show: ["base", "a", "b"], moves: [from("b")] });
  assert.equal(joinStep(splitStep(joined, 0, 1, "x").text, 1).text, joined);
  assert.ok(splitStep(joined, 0, 0, "x").no);
});

test("a step that goes takes its parts out of what is seen later", () => {
  const next = read(removeStep(PLAIN, 0));
  assert.deepEqual(seen(next), ["b base", "b base c"]);
  assert.ok(removeStep(guide(step("A", [])), 0).no);
});

test("a part goes to another step, with its way and what follows by name alone", () => {
  const screw = (at) => [{ by: [0, 0, -9], turn: { axis: [0, 0, 1], degrees: -360, at } }];
  const own = guide(
    { ...step("A", [{ ...from("a"), again: ["b", { what: "c", from: [1, 0, 0] }, "d"], end: "click", "x-t": 1 }]) },
    step("B", [{ what: "e", legs: screw([0, 0, 0]), with: [{ what: "f", legs: screw([5, 0, 0]) }], end: "screw" }]),
  );
  // One that follows by its name alone.
  let next = read(movePart(own, 0, 0, 1, 1));
  assert.deepEqual(brings(next), ["a c d", "b e f"]);
  assert.deepEqual(next.steps[1].moves[0], { ...from("b"), end: "click" });
  // The first one: the next takes its place.
  next = read(movePart(own, 0, 0, 0, 1));
  assert.deepEqual(next.steps[0].moves[0], {
    ...from("b"),
    again: [{ what: "c", from: [1, 0, 0] }, "d"],
    end: "click",
    "x-t": 1,
  });
  // To an earlier step it comes last there.
  next = read(movePart(own, 1, 0, 1, 0));
  assert.deepEqual(brings(next), ["a b c d f", "e"]);
  assert.deepEqual(next.steps[0].moves[1], { what: "f", legs: screw([5, 0, 0]), end: "screw" });
  // All of them leave a step without moves.
  next = read(movePart(own, 1, 0, null, 0));
  assert.deepEqual(brings(next), ["a b c d e f", ""]);
  assert.equal(next.steps[1].moves, undefined);
  assert.deepEqual(brings(read(removePart(own, 0, 0, 2))), ["a b d", "e f"]);
});

test("where the first of several goes that have another way, those that followed it by name keep theirs", () => {
  const own = guide(step("A", [{ ...from("a"), again: [{ what: "c", from: [1, 0, 0] }, "d"] }]), step("B", []));
  assert.deepEqual(read(movePart(own, 0, 0, 0, 1)).steps[0].moves[0], {
    what: "c",
    from: [1, 0, 0],
    again: [from("d")],
  });
});

test("a part that leaves its move stays in the sizes the move is for", () => {
  const sizes = (more) =>
    JSON.stringify({
      ...valueOf(guide(step("A", [{ ...more, ...from("b"), again: ["c"] }]), step("B", [from("e")]))),
      variants: ["S", "L"],
    });
  for (const bound of [{ for: ["L"] }, { not: ["S"] }]) {
    for (const [nth, name, other] of [
      [0, "b", "c"],
      [1, "c", "b"],
    ]) {
      const next = read(movePart(sizes(bound), 0, 0, nth, 1));
      assert.deepEqual(next.steps[1].moves[0], { ...bound, ...from(name) });
      assert.deepEqual(next.steps[0].moves[0], { ...bound, ...from(other) });
    }
  }
});

test("a cut goes with the part that is cut off", () => {
  const off = (what) => ({
    what,
    path: [
      [0, 0, 0],
      [0, 0, 9],
    ],
  });
  const own = guide(step("A", [{ ...off("a"), cut: true, with: [from("b"), off("c")] }]), step("B", [from("e")]));
  const next = read(movePart(own, 0, 0, 0, 1));
  assert.deepEqual(next.steps[1].moves[0], { ...off("a"), cut: true });
  assert.deepEqual(next.steps[0].moves[0], { ...from("b"), with: [off("c")] });
  assert.deepEqual(read(removePart(own, 0, 0, 0)).steps[0].moves[0], { ...from("b"), with: [off("c")] });
  const other = read(movePart(own, 0, 0, 1, 1));
  assert.deepEqual([other.steps[0].moves[0].cut, other.steps[1].moves[0]], [true, from("b")]);
});

/** A guide in three sizes and with two choices, of steps with bounds. */
const sized = (steps, more = {}) =>
  JSON.stringify({
    ...valueOf(guide(...steps)),
    variants: ["S", "M", "L"],
    choices: [
      { title: "Wall?", ways: [{ name: "screws" }, { name: "strips" }, { name: "nails" }] },
      { title: "Tray?", ways: [{ name: "tray" }] },
    ].map((c) => ({ ...c, ways: c.ways.map((w) => ({ title: w.name, ...w })) })),
    ...more,
  });
/** For which sizes and answers a movement brings a part. */
const comesIn = (g, name) =>
  ["S", "M", "L"].flatMap((v) =>
    ["screws", "strips", "nails"].flatMap((a) =>
      ["tray", "no tray"].flatMap((b) => {
        const { steps } = resolve(g, v, new Set([a, b])).guide;
        return steps.some((s) => s.moves?.some((m) => m.what === name)) ? [`${v} ${a} ${b}`] : [];
      }),
    ),
  );

test("a part that leaves a step with sizes or choices comes for the same ones in the other step", () => {
  const last = step("Z", [from("z")]);
  for (const [at, own, to, bound] of [
    [{ for: ["L"] }, {}, {}, { for: ["L"] }],
    [{ not: ["S"] }, {}, {}, { not: ["S"] }],
    [{ for: ["L"] }, {}, { for: ["L"] }, {}],
    [{ for: ["L"] }, {}, { not: ["S", "M"] }, {}],
    [{ for: ["L"] }, { for: ["screws"] }, {}, { for: ["L", "screws"] }],
    [{ for: ["M", "L"] }, { for: ["S", "M"] }, {}, { for: ["M"] }],
    [{ for: ["screws", "strips"] }, { for: ["strips", "nails"], not: ["S"] }, {}, { for: ["strips"], not: ["S"] }],
    [{ for: ["*"], not: ["tray"] }, { not: ["L"] }, {}, { for: ["*"], not: ["tray", "L"] }],
    [{ for: ["L"], not: ["nails"] }, {}, { not: ["nails"] }, { for: ["L"], not: ["nails"] }],
  ]) {
    const text = sized([step("A", [{ ...own, ...from("a") }, from("b")], at), step("B", [from("e")], to), last]);
    for (const nth of [0, null]) {
      const next = read(movePart(text, 0, 0, nth, 1));
      assert.deepEqual(next.steps[1].moves[0], { ...bound, ...from("a") });
      assert.deepEqual(comesIn(next, "a"), comesIn(valueOf(text), "a"));
      assert.ok(comesIn(next, "a").length);
    }
  }
});

test("the sizes of a chapter count like those of its steps", () => {
  const chapter = (title, more) => ({ chapter: { title, ...more } });
  const text = sized([
    step("A", [from("a"), from("b")], chapter("One", { for: ["L"] })),
    step("B", [from("e")], chapter("Two")),
  ]);
  assert.deepEqual(read(movePart(text, 0, 0, 0, 1)).steps[1].moves[0], { for: ["L"], ...from("a") });
});

test("a part does not go to a step that is missing where the part is needed", () => {
  const steps = [step("A", [from("a"), from("b")]), step("B", [from("e")], { for: ["L"] })];
  assert.match(movePart(sized(steps), 0, 0, 0, 1).no, /Step 2 is not there/);
  // A part that only this size has is not needed elsewhere.
  const own = sized(steps, { parts: { a: { for: ["L"] } } });
  assert.deepEqual(read(movePart(own, 0, 0, 0, 1)).steps[1].moves[0], from("a"));
});

test("a part does not go where a list would show it in every size", () => {
  const steps = (show) => [
    step("A", [from("a"), from("b")], { for: ["L"], show: ["a", "b"] }),
    step("B", [from("e")], { show }),
  ];
  assert.match(movePart(sized(steps(["e"])), 0, 0, 0, 1).no, /Step 2 lists/);
  assert.deepEqual(read(movePart(sized(steps(["a", "e"])), 0, 0, 0, 1)).steps[1].moves[0], {
    for: ["L"],
    ...from("a"),
  });
  const own = sized(steps(["e"]), { parts: { a: { for: ["L"] } } });
  assert.deepEqual(read(movePart(own, 0, 0, 0, 1)).steps[1].show, ["e", "a"]);
});

test("the first of several wires is not moved without the others, and can be taken out", () => {
  const wire = (n) => ({ wire: { from: `x.${n}`, to: `y.${n}`, color: "red" } });
  const own = guide(step("A", [{ ...wire(1), with: [wire(2)] }]), step("B", [from("e")]));
  assert.match(movePart(own, 0, 0, 0, 1).no, /wire/);
  const second = read(movePart(own, 0, 0, 1, 1));
  assert.deepEqual([second.steps[0].moves[0], second.steps[1].moves[0]], [wire(1), wire(2)]);
  assert.deepEqual(read(movePart(own, 0, 0, null, 1)).steps[1].moves[0], { ...wire(1), with: [wire(2)] });
  assert.deepEqual(read(removePart(own, 0, 0, 0)).steps[0].moves, [wire(2)]);
});

test("a part added to a step is seen there", () => {
  const next = read(addPart(PLAIN, 1, "z", [0, 0, 5]));
  assert.deepEqual(next.steps[1].show, ["base", "a", "b", "z"]);
  assert.deepEqual(next.steps[1].moves[1], { what: "z", from: [0, 0, 5] });
});

test("whatever is done to our guides, they play, and nothing is seen before its step", () => {
  let seed = 11;
  const any = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (const [name, first] of Object.entries(EXAMPLES)) {
    // Parts that are simply there from some step on, without a move, are the guide's own affair.
    const there = (g) => new Set([...seenIn(g).first].filter(([, x]) => !x.moves).map(([n]) => n));
    const before = there(valueOf(first));
    let text = first;
    for (let i = 0; i < 150; i++) {
      const g = valueOf(text);
      const n = g.steps.length;
      const [a, b] = [any(n), any(n)];
      const m = any(Math.max(1, g.steps[a].moves?.length ?? 0));
      const has = g.steps[a].moves?.length;
      const out = [
        () => moveStep(text, a, b),
        () => moveStep(text, b, a),
        () => joinStep(text, a),
        () => splitStep(text, a, m, "New"),
        () => (has && a !== b ? movePart(text, a, m, any(3) ? null : 0, b) : { no: "-" }),
        () => addStep(text, a, "New"),
      ][any(6)]();
      if (out.no) {
        continue;
      }
      const next = valueOf(out.text);
      parseGuide(next);
      assert.equal(out.from.length, next.steps.length);
      for (const part of there(next)) {
        assert.ok(before.has(part), `${name}, change ${i}: ${part} is seen without coming in`);
      }
      text = out.text;
    }
    const all = (g) => brings(g).join(" ").split(" ").filter(Boolean).sort();
    assert.deepEqual(all(valueOf(text)), all(valueOf(first)), "every part still comes in");
  }
});
