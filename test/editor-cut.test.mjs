/** What the editor does with a cut: where it offers one, what it writes, and what it says about the sheet. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { moreOf, twinOf } from "../dist/editor/again.js";
import { canCut, isPlaced, setCut, takeCut, toldCut } from "../dist/editor/cutting.js";
import { follows } from "../dist/editor/floor.js";
import { endOf } from "../dist/editor/joined.js";
import { keptIn } from "../dist/editor/kept.js";
import { remedyFor } from "../dist/editor/remedy.js";
import { changeRoute, fixedNode, moveNode, routeOf } from "../dist/editor/route.js";
import { valueOf } from "../dist/editor/text.js";
import { Work } from "../dist/editor/work.js";

const at = fileURLToPath(new URL("fixtures/cut-out/", import.meta.url));
const FIXTURE = readFileSync(`${at}guide.json`, "utf8");
const open = (guide) => {
  const text = typeof guide === "string" ? guide : JSON.stringify(guide, null, 2);
  const folder = {
    name: "cut",
    files: async () => readdirSync(at),
    read: async (f) => new Uint8Array(readFileSync(at + f)),
  };
  return Work.open(folder, text);
};
/** The pad and the offcut come in one after the other, as somebody begins who knows nothing of cuts. */
const plain = (offcut = {}, more = {}) => {
  const { groups: _, ...guide } = valueOf(FIXTURE);
  const [first, second] = guide.steps;
  const moves = [
    { what: "pad", from: [0, -70, 0] },
    { what: "offcut", from: [0, 0, 30], ...offcut },
  ];
  return {
    ...guide,
    steps: [{ title: first.title, text: first.text, view: first.view, show: ["pad", "offcut"], moves }, second],
    ...more,
  };
};
const moves = (text) => valueOf(text).steps[0].moves;
const change = (work, out) => assert.equal(work.change(out), null);
const doubts = (work, step = 0) => work.tried(work.text, step);

test("a part that has an edge in common with another one can be cut off, and others cannot", async () => {
  const work = await open(plain());
  const [pad, offcut] = work.members(0);
  assert.ok(canCut(work, offcut));
  assert.ok(!canCut(work, pad), "nothing is there yet when the pad comes");
  assert.ok(!canCut(work, work.members(1)[1]), "the pad lies in the tray, but is no part of it");
  for (const more of [{ end: "glue" }, { with: [{ what: "template", from: [0, 0, 9] }] }]) {
    const other = await open(plain(more));
    assert.ok(!canCut(other, other.members(0)[1]), JSON.stringify(more));
    assert.ok("no" in setCut(other, other.members(0)[1]));
  }
});

test("a cut goes back the way the part came where that is free, and up off the sheet where it is not", async () => {
  const work = await open(plain());
  change(work, setCut(work, work.members(0)[1]));
  assert.deepEqual(moves(work.text)[1], {
    what: "offcut",
    cut: true,
    path: [
      [0, 0, 0],
      [0, 0, 30],
    ],
  });
  assert.match(work.text, /"offcut",\s*"cut": true,\s*"path"/, "as the examples write it");
  assert.equal(toldCut(work.members(0)[1]), "cut off, then up, 30 mm");
  assert.ok(isPlaced(work, work.members(0)[1]));

  const aside = await open(plain({ from: [0, 0, -30], seconds: 2 }));
  const [, below] = aside.members(0);
  change(aside, setCut(aside, below));
  assert.deepEqual(moves(aside.text)[1].path[1], [0, 0, -30]);
  assert.equal(moves(aside.text)[1].seconds, 2);

  const through = await open(plain({ from: [-90, 0, 0] }));
  change(through, setCut(through, through.members(0)[1]));
  const [start, end] = moves(through.text)[1].path;
  assert.deepEqual(
    [start, end.slice(0, 2)],
    [
      [0, 0, 0],
      [0, 0],
    ],
  );
  assert.ok(end[2] > 5, "clear of the sheet");
});

test("taken away and taken back, the movement is as it was", async () => {
  const work = await open(plain());
  const before = work.text;
  change(work, setCut(work, work.members(0)[1]));
  const cut = work.text;
  await work.undo();
  assert.equal(work.text, before);
  await work.redo();
  assert.equal(work.text, cut);
  change(work, { text: takeCut(work, work.members(0)[1]) });
  assert.deepEqual(moves(work.text)[1], moves(before)[1]);

  // The sheet lay there before, so without the cut the offcut is still taken off it.
  const own = await open(FIXTURE);
  change(own, { text: takeCut(own, own.members(0)[2]) });
  assert.deepEqual(moves(own.text)[2], {
    what: "offcut",
    path: [
      [0, 0, 0],
      [0, 0, 40],
    ],
  });
  assert.deepEqual(moves(setCut(own, own.members(0)[2]).text)[2], moves(FIXTURE)[2]);
});

test("without the cut each word stays with its stretch of the way", async () => {
  const back = async (path) => {
    const work = await open(plain({ from: undefined, cut: true, path }));
    change(work, { text: takeCut(work, work.members(0)[1]) });
    const { what: _, ...way } = moves(work.text)[1];
    return way;
  };
  const [near, far] = [
    [0, 0, 20],
    [0, 30, 40],
  ];
  const home = [0, 0, 0];
  const lift = { move: home, do: "lift" };
  assert.deepEqual(await back([lift, far]), { path: [{ move: far, do: "lift" }, home] });
  assert.deepEqual(await back([{ do: "lift" }, far]), { path: [{ move: far, do: "lift" }, home] });
  // The first word holds until the next one.
  assert.deepEqual(await back([lift, near, far]), { path: [{ move: far, do: "lift" }, near, home] });
  assert.deepEqual(await back([lift, { move: near, do: "pull", "x-tool": 1 }, far]), {
    path: [{ move: far, do: "pull" }, { move: near, "x-tool": 1, do: "lift" }, home],
  });
  assert.deepEqual(await back([home, near, far]), { path: [far, near, home] });
});

test("what tools have written about the start stays when the part is cut off", async () => {
  const work = await open(plain({ from: { move: [0, 0, 30], "x-tool": 1 } }));
  change(work, setCut(work, work.members(0)[1]));
  assert.deepEqual(moves(work.text)[1].path, [[0, 0, 0], { move: [0, 0, 30], "x-tool": 1 }]);
});

test("without a group a hint offers to make one sheet of them", async () => {
  const work = await open(plain());
  assert.deepEqual(doubts(work), []);
  change(work, setCut(work, work.members(0)[1]));
  const [doubt, ...others] = doubts(work);
  assert.deepEqual(others, []);
  assert.equal(doubt.text, "The sheet is in parts before the cut.");
  const { act, why } = remedyFor(work, doubt);
  assert.match(why, /Felt pad and Felt offcut/);
  assert.equal(act.label, "Make them one sheet");
  change(work, act.edit);
  assert.deepEqual(valueOf(work.text).groups, { sheet: { name: "Sheet", parts: ["pad", "offcut"] } });
  assert.deepEqual(moves(work.text)[0], { what: "sheet", from: [0, -70, 0] });
  assert.deepEqual(doubts(work), []);

  // A group that the pad is in with other things cannot be inside a sheet.
  const torn = await open(
    plain(
      {
        cut: true,
        from: undefined,
        path: [
          [0, 0, 0],
          [0, 0, 30],
        ],
      },
      { groups: { lined: { name: "Lined tray", parts: ["tray", "pad"] } } },
    ),
  );
  const one = doubts(torn).find((d) => d.kind === "apart");
  const { act: none, hand } = remedyFor(torn, one);
  assert.equal(none, null);
  assert.match(hand, /groups in guide.json/);
});

test("what is cut off goes on a line whose end is moved, and whose start stays", async () => {
  const work = await open(FIXTURE);
  const offcut = work.members(0)[2];
  const route = routeOf(offcut.track);
  assert.equal(fixedNode(offcut, route), 0);
  assert.equal(fixedNode(work.members(0)[0], routeOf(work.members(0)[0].track)), 1);
  const next = changeRoute(work.text, offcut, moveNode(route, 1, [20, 0, 40]), true, work.room);
  assert.deepEqual(moves(next.text)[2], {
    what: "offcut",
    cut: true,
    path: [
      [0, 0, 0],
      [20, 0, 40],
    ],
  });
  work.step = 0;
  work.picked = { move: 2, nth: 0 };
  work.node = 1;
  change(work, next);
  assert.equal(work.node, 1, "the end stays in the hand");
});

test("the waste is gone at the end of the step, and nothing is said about it", async () => {
  const work = await open(FIXTURE);
  assert.deepEqual([doubts(work, 0), doubts(work, 1)], [[], []]);
  const { things, state } = endOf(work, 0);
  assert.ok(!things.some((t) => t.parts.includes("offcut")));
  assert.ok(!state.loose.includes("offcut"));
  assert.ok(!follows(work.plan.timeline, 1).gone.includes("offcut"));
});

test("the points of a cut are shown, kept, and taken along by nothing", async () => {
  const guide = valueOf(FIXTURE);
  const line = [
    [-20, -20, 2],
    [20, -20, 2],
    [20, 20, 2],
  ];
  guide.steps[0].moves[2].cut = { line };
  const work = await open(guide);
  const kept = keptIn(work.written, 0, "en").find((k) => k.what === "Line of the cut");
  assert.deepEqual(kept, { what: "Line of the cut", text: "3 points", path: ["steps", 0, "moves", 2, "cut", "line"] });
  const offcut = work.members(0)[2];
  const next = changeRoute(work.text, offcut, moveNode(routeOf(offcut.track), 1, [0, 9, 40]), true, work.room);
  assert.deepEqual(moves(next.text)[2].cut, { line });
  assert.deepEqual(moreOf(work, 0, offcut), []);
  assert.equal(twinOf(work, 0), null);
});
