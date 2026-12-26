/** The editor's changes of ways: stages, screws, and the equal parts that do the same. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BoxGeometry, BufferGeometry, Matrix4 } from "three";
import { parseGuide } from "../dist/format.js";
import { inStep, wayOf } from "../dist/editor/moves.js";
import { hardware } from "../scripts/hardware.ts";
import { lathe } from "../scripts/solids.ts";
import { Room } from "../dist/editor/room.js";
import { routeOf } from "../dist/editor/route.js";
import { mirrored, setEnd, setTurned, setWay, sideOf, told } from "../dist/editor/ways.js";
import { remove, valueOf } from "../dist/editor/text.js";

const guide = (move, more = {}) =>
  JSON.stringify(
    { format: "assembly-guide", version: 1, title: "T", ...more, steps: [{ title: "A", text: "A.", moves: [move] }] },
    null,
    2,
  );
/** a, b, c and d stand at the four corners round the middle. */
const AT = { a: [-10, -20, 0], b: [10, -20, 0], c: [-10, 20, 0], d: [10, 20, 0] };
const places = { middle: (n) => AT[n], centre: [0, 0, 0], size: 30 };
const move = (text) => {
  parseGuide(valueOf(text));
  return valueOf(text).steps[0].moves[0];
};
const stagesOf = (text, nth = 0) => wayOf(inStep(valueOf(text).steps[0], 0)[nth].track).stages;

/** The way with one of its stages going another way. */
const going = (stages, i, by) => stages.map((s, k) => (k === i ? { ...s, by } : s));

test("a side and a distance change the numbers and nothing else", () => {
  const text = guide({ what: "a", from: [0, -40, 0], end: "click", "x-tool": 1 });
  const own = stagesOf(text);
  assert.equal(told(routeOf({ from: [0, -40, 0] })), "from the front, 40 mm");
  assert.deepEqual(move(setWay(text, 0, 0, 0, going(own, 0, [0, 25, 0]), true, places)).from, [0, -25, 0]);
  const next = setWay(text, 0, 0, 0, going(own, 0, [0, 0, -40]), true, places);
  assert.deepEqual(move(next), { what: "a", from: [0, 0, 40], end: "click", "x-tool": 1 });
  assert.equal(text.split("\n").length, next.split("\n").length);
});

test("a movement is told by its start, its stops and how far it turns", () => {
  assert.equal(told(routeOf({ legs: [{ by: [0, 0, -30] }, { by: [0, 6, 0] }] })), "at a slant, from above, 1 stop");
  const turn = { axis: [1, 0, 0], degrees: 90, at: [0, 0, 0] };
  assert.equal(told(routeOf({ path: [{ move: [0, 0, 50], turn }, [0, 0, 0]] })), "from above, 50 mm, turns 90°");
  assert.equal(told({ kept: "cable" }), "is plugged in");
});

test("what a stage says beside its way stays", () => {
  const view = { turn: 1, tilt: 2 };
  const text = guide({
    what: "a",
    legs: [
      { by: [0, 0, -9], do: { en: "Gently" } },
      { by: [0, 5, 0], view, seconds: 3 },
    ],
  });
  const next = setWay(text, 0, 0, 0, going(stagesOf(text), 1, [0, 7, 0]), true, places);
  assert.deepEqual(move(next).legs, [
    { by: [0, 0, -9], do: { en: "Gently" } },
    { by: [0, 7, 0], view, seconds: 3 },
  ]);
});

test("a part is turned in like a screw, clockwise for who sees its head", () => {
  const text = guide({ what: "a", from: [0, -40, 0], with: [{ what: "c", from: [0, 40, 0] }] });
  const next = setWay(text, 0, 0, 0, setTurned(stagesOf(text), 3, 12), true, places);
  const [first, second] = move(next).legs;
  assert.deepEqual(first, { by: [0, 28, 0], do: "insert" });
  assert.deepEqual(second, {
    by: [0, 12, 0],
    turn: { axis: [0, -1, 0], degrees: -1080, at: AT.a },
    do: "turn",
    seconds: 2.5,
  });
  assert.deepEqual(move(next).with[0].legs[1].turn, { axis: [0, 1, 0], degrees: -1080, at: AT.c });
  assert.equal(told(routeOf(move(next))), "from the front, 1 stop, turned in");
  assert.equal(stagesOf(next)[1].turns, 3);
  const five = setWay(next, 0, 0, 0, setTurned(stagesOf(next), 5, 12), true, places);
  assert.equal(move(five).legs[1].turn.degrees, -1800);
  assert.equal(move(five).with[0].legs[1].turn.degrees, -1800);
  const back = setWay(next, 0, 0, 0, setTurned(stagesOf(next), null, 12), true, places);
  assert.deepEqual(move(back), valueOf(text).steps[0].moves[0]);
});

test("a part is not turned in any more, also where the stage before goes another way", () => {
  const legs = (at, side) => [
    { by: [0, 0, -30], do: "insert" },
    { by: [0, 12 * side, 0], turn: { axis: [0, -side, 0], degrees: -1080, at }, do: "turn", seconds: 3, "x-tool": 1 },
  ];
  const text = guide({ what: "a", legs: legs(AT.a, 1), with: [{ what: "c", legs: legs(AT.c, -1) }] });
  const next = move(setWay(text, 0, 0, 0, setTurned(stagesOf(text), null, 12), true, places));
  const plain = (side) => [
    { by: [0, 0, -30], do: "insert" },
    { by: [0, 12 * side, 0], seconds: 3, "x-tool": 1 },
  ];
  assert.deepEqual([next.legs, next.with[0].legs], [plain(1), plain(-1)]);
  // A word of its own is not about the turning alone.
  const own = text.replace('"turn",\n', '"press",\n');
  assert.notEqual(own, text);
  const kept = move(setWay(own, 0, 0, 0, setTurned(stagesOf(own), null, 12), false, places));
  assert.deepEqual([kept.legs[1].do, kept.legs[1].turn], ["press", undefined]);
});

test("a part that is not turned in any more keeps what is said about its stages", () => {
  const turn = { axis: [0, -1, 0], degrees: -1080, at: AT.a };
  const legs = (first, second) => [
    { by: [0, 28, 0], do: "insert", ...first },
    { by: [0, 12, 0], turn, do: "turn", seconds: 2.5, ...second },
  ];
  const off = (own, also) => {
    const text = guide(also ? { ...own, with: [also] } : own);
    const all = also ? [stagesOf(text, 1)] : [];
    return move(setWay(text, 0, 0, 0, setTurned(stagesOf(text), null, 12, all), true, places));
  };
  const view = { turn: 1, tilt: 2 };
  for (const said of [{ do: "press" }, { do: { en: "Gently" } }, { view }, { seconds: 4 }, { "x-tool": 1 }]) {
    const [a, b] = legs({}, said);
    const { turn: _, do: word, ...rest } = b;
    const last = { ...rest, ...(word !== "turn" && { do: word }) };
    assert.deepEqual(off({ what: "a", legs: [a, b] }).legs, [a, last]);
    // Said about the way to the hole, it holds for the whole way again.
    const first = legs(said, {});
    const whole = { ...first[0], by: [0, 40, 0] };
    assert.deepEqual(off({ what: "a", legs: first }).legs, [whole]);
    // One stage alone has nothing to be joined with, and keeps it too.
    assert.deepEqual(off({ what: "a", legs: [b] }).legs, [last]);
    // What is said about an equal part that follows counts as well.
    assert.deepEqual(off({ what: "a", legs: legs({}, {}) }, { what: "b", legs: first }).with[0].legs, [whole]);
    const twin = off({ what: "a", legs: legs({}, {}) }, { what: "b", legs: [a, b] });
    assert.deepEqual([twin.legs.length, twin.with[0].legs], [2, [a, last]]);
  }
  assert.deepEqual(off({ what: "a", legs: legs({}, {}) }), { what: "a", from: [0, -40, 0] });
  // Two turned stages: the first one goes on turning.
  const two = off({ what: "a", legs: [{ by: [0, 28, 0], turn, do: "turn" }, legs({}, {})[1]] });
  assert.deepEqual(two.legs, [
    { by: [0, 28, 0], turn, do: "turn" },
    { by: [0, 12, 0], seconds: 2.5 },
  ]);
});

test("a part that is turned in keeps what is said about its last stage, and has it back afterwards", () => {
  const view = { turn: 1, tilt: 2 };
  const turnedIn = (text) => setWay(text, 0, 0, 0, setTurned(stagesOf(text), 4, 12), true, places);
  const back = (text) => {
    const all = inStep(valueOf(text).steps[0], 0).map((m) => wayOf(m.track).stages);
    return setWay(text, 0, 0, 0, setTurned(stagesOf(text), null, 12, all), true, places);
  };
  const more = { do: { en: "Gently" }, view, seconds: 4, "x-tool": 1 };
  const before = { by: [0, 0, -30], do: "lift" };
  for (const said of [{ do: "press" }, { do: "turn" }, { view }, { seconds: 4 }, { "x-tool": 1 }, more]) {
    for (const ahead of [[], [before]]) {
      const text = guide({ what: "a", legs: [...ahead, { by: [0, 40, 0], ...said }] });
      const next = turnedIn(text);
      const turn = { axis: [0, -1, 0], degrees: -1440, at: AT.a };
      assert.deepEqual(move(next).legs, [
        ...ahead,
        { by: [0, 28, 0], ...said },
        { by: [0, 12, 0], turn, do: "turn", seconds: 2.5 },
      ]);
      assert.deepEqual(move(back(next)), move(text));
    }
    // The equal parts keep their own words, and get none of the first one's.
    const twins = [
      { what: "b", legs: [{ by: [0, 40, 0], do: "pull", "x-own": 2 }] },
      { what: "d", from: [0, -40, 0] },
    ];
    const text = guide({ what: "a", legs: [{ by: [0, 40, 0], ...said }], with: twins });
    const next = turnedIn(text);
    assert.deepEqual(
      move(next).with.map((t) => t.legs[0]),
      [
        { by: [0, 28, 0], do: "pull", "x-own": 2 },
        { by: [0, 28, 0], do: "insert" },
      ],
    );
    assert.deepEqual(move(back(next)), move(text));
  }
  // The start stays where it was, also at a slant and between two tenths of a millimetre.
  for (const from of [
    [0, -40.25, 0],
    [13.375, -21.0421, 8.88],
  ]) {
    const text = guide({ what: "a", from });
    assert.deepEqual(move(back(turnedIn(text))), move(text));
  }
});

test("a screw with other turns keeps what tools have written into it", () => {
  const turn = { axis: [0, -1, 0], degrees: -360, at: AT.a, "x-tool": 1 };
  const text = guide({ what: "a", legs: [{ by: [0, 9, 0], turn }] });
  const next = move(setWay(text, 0, 0, 0, setTurned(stagesOf(text), 2, 12), true, places));
  assert.deepEqual(next.legs[0].turn, { ...turn, degrees: -720 });
});

test("a screw turns with its side, and one that is written the other way round stays so", () => {
  const turn = { axis: [0, 1, 0], degrees: 720, at: [1, 2, 3] };
  const text = guide({ what: "a", legs: [{ by: [0, 9, 0], turn }], end: "screw" });
  assert.equal(stagesOf(text)[0].turns, 2);
  const next = move(setWay(text, 0, 0, 0, going(stagesOf(text), 0, [0, 0, -9]), true, places)).legs[0];
  assert.deepEqual([next.by, stagesOf(guide({ what: "a", legs: [next] }))[0].turns], [[0, 0, -9], 2]);
  const longer = move(setWay(text, 0, 0, 0, going(stagesOf(text), 0, [0, 12, 0]), true, places)).legs[0];
  assert.deepEqual(longer.turn, turn);
});

test("equal parts do the same, mirrored where they stand on the other side", () => {
  const text = guide({
    what: "a",
    from: [-9, 0, 0],
    again: ["c", { what: "b", from: [9, 0, 0] }, { what: "d", from: [9, 0, 0] }],
  });
  const next = move(setWay(text, 0, 0, 0, going(stagesOf(text), 0, [0, 9, 0]), true, places));
  assert.deepEqual(next.from, [0, -9, 0]);
  assert.deepEqual(next.again, [
    { what: "c", from: [0, 9, 0] },
    { what: "b", from: [0, -9, 0] },
    { what: "d", from: [0, 9, 0] },
  ]);
  const up = move(setWay(text, 0, 0, 0, going(stagesOf(text), 0, [0, 0, -9]), true, places));
  assert.deepEqual(up.again[0], "c", "a name alone stays one while its way is the first one's");
  const own = inStep(valueOf(text).steps[0], 0);
  assert.deepEqual(mirrored(own[0], own[1], places)([5, 0, 0]), [5, 0, 0], "their ways say they come from one side");
});

test("changed alone, the others stay where they were", () => {
  const text = guide({ what: "a", from: [-9, 0, 0], again: ["c", { what: "b", from: [9, 0, 0] }] });
  const first = move(setWay(text, 0, 0, 0, going(stagesOf(text), 0, [0, 0, -9]), false, places));
  assert.deepEqual(
    [first.from, ...first.again.map((t) => t.from)],
    [
      [0, 0, 9],
      [-9, 0, 0],
      [9, 0, 0],
    ],
  );
  const second = move(setWay(text, 0, 0, 1, going(stagesOf(text, 1), 0, [20, 0, 0]), false, places));
  assert.deepEqual([second.from, second.again[0]], [[-9, 0, 0], { what: "c", from: [-20, 0, 0] }]);
});

test("a name alone cannot be turned, so it gets a way of its own", () => {
  const text = guide({ what: "a", from: [0, 0, 20], again: ["b", "c"] });
  const next = move(setWay(text, 0, 0, 0, setTurned(stagesOf(text), 2, 5), true, places));
  assert.deepEqual(
    next.again.map((t) => t.legs.at(-1).turn.at),
    [AT.b, AT.c],
  );
});

test("ways the editor does not change are told and left alone", () => {
  const kept = (track) => wayOf(track).kept;
  assert.equal(kept({ from: "hinge" }), "points");
  assert.equal(kept({ from: { move: [0, 0, 1], turn: { axis: [1, 0, 0], degrees: 90 } } }), "turned");
  assert.equal(kept({ legs: [{ by: [0, 0, -1], turn: { axis: [1, 0, 0], degrees: 90 } }] }), "turned");
  assert.equal(
    kept({
      path: [
        [0, 0, 1],
        [0, 0, 0],
      ],
    }),
    "path",
  );
  const text = guide({
    what: "a",
    from: [0, 0, 9],
    with: [
      {
        what: "b",
        path: [
          [0, 0, 9],
          [0, 0, 0],
        ],
      },
    ],
  });
  assert.deepEqual(
    move(setWay(text, 0, 0, 0, going(stagesOf(text), 0, [0, 0, -5]), true, places)).with,
    valueOf(text).steps[0].moves[0].with,
  );
  for (const name of ["tipper-truck", "side-table", "toy-harbour"]) {
    for (const step of valueOf(readFileSync(`examples/${name}/guide.json`, "utf8")).steps) {
      assert.ok(inStep(step, 0).every((m) => told(routeOf(m.track))));
    }
  }
});

test("a move that is not glued any more says nothing of glue", () => {
  const text = guide({ what: "a", from: [0, 0, 9], end: "glue", glue: { hold: 30 } });
  assert.deepEqual(move(setEnd(text, 0, 0, "click", remove)), { what: "a", from: [0, 0, 9], end: "click" });
  assert.deepEqual(move(setEnd(text, 0, 0, null, remove)), { what: "a", from: [0, 0, 9] });
});

test("the sides have names", () => {
  assert.equal(sideOf([0, 0, 3]).key, "above");
  assert.equal(sideOf([1, 1, 0]).slant, true);
});

/** A tray with a floor and a wall on the left; a block stands in it. */
const block = (a, b) => ({
  color: "#888888",
  geometry: new BoxGeometry(...a.map((x, k) => b[k] - x)).translate(...a.map((x, k) => (x + b[k]) / 2)),
});
const parts = new Map([
  ["floor", block([-20, -20, -2], [20, 20, 0])],
  ["wall", block([-12, -20, 0], [-10, 20, 30])],
  ["block", block([-10, -5, 0], [0, 5, 10])],
  ["far", block([50, 50, 0], [60, 60, 10])],
]);
const room = new Room(parts, (n) => (n === "both" ? ["block", "wall"] : [n]));

test("the shapes say which sides are free, and only what is there is in the way", () => {
  const there = new Set(["floor", "wall", "far"]);
  assert.deepEqual(room.blocked("block", [-1, 0, 0], there), ["wall"]);
  assert.deepEqual(room.blocked("block", [0, 0, -1], there), ["floor"]);
  assert.deepEqual(room.blocked("block", [1, 0, 0], there), []);
  assert.deepEqual(room.blocked("block", [0, 0, 1], there), []);
  assert.deepEqual(room.blocked("block", [-1, 0, 0], new Set(["floor"])), []);
  assert.deepEqual(room.blocked("both", [0, 0, -1], there), ["floor"]);
});

test("a new part comes from a free side, far enough to be seen apart", () => {
  const there = new Set(["floor", "wall"]);
  const from = room.comes("block", there);
  assert.deepEqual(from.slice(0, 2), [0, 0]);
  assert.ok(from[2] > 2 && from[2] < 60, `${from}`);
  const under = room.comes("block", new Set(["floor", "lid"]));
  assert.ok(under[2] > 0);
});

test("only what a part really runs through on its way is in the way", () => {
  const at = (...names) => new Map(names.map((n) => [n, new Matrix4()]));
  const hits = (what, stages, others = at("floor", "wall", "far")) =>
    room.hits(at(what), stages, others).map((h) => h.other);
  // The wall is 10 long and 30 high: from the left the part comes through it, however far it begins.
  assert.deepEqual(hits("block", [{ by: [40, 0, 0] }]), ["wall"]);
  assert.deepEqual(hits("block", [{ by: [-40, 0, 0] }]), []);
  // The other block stands far behind the beginning of the way.
  assert.deepEqual(hits("wall", [{ by: [-20, 0, 0] }], at("far")), []);
  // A stage before the last one counts too, from where it is.
  assert.deepEqual(hits("block", [{ by: [40, 0, 0] }, { by: [0, 0, -40] }]), []);
  assert.deepEqual(hits("block", [{ by: [40, 0, 0] }, { by: [0, 0, -10] }]), ["wall"]);
  // What is somewhere else now is not in the way, and what has come there is.
  const beside = new Map([["wall", new Matrix4().makeTranslation(0, 100, 0)]]);
  assert.deepEqual(hits("block", [{ by: [40, 0, 0] }], beside), []);
  const before = new Map([["far", new Matrix4().makeTranslation(-30, -52, 0)]]);
  assert.deepEqual(hits("block", [{ by: [-40, 0, 0] }], before), ["far"]);
});

test("the middle of what is in the way is told", () => {
  const [hit] = room.hits(
    new Map([["block", new Matrix4()]]),
    [{ by: [40, 0, 0] }],
    new Map([["wall", new Matrix4()]]),
  );
  hit.at.forEach((x, k) => assert.ok(Math.abs(x - [-11, 0, 5][k]) < 0.3, `${hit.at}`));
});

// ── Screws and plugs as they really are ───────────────────────────────────────────────────────────────────────────────

/** Which of the others a round part runs through when it comes along z from `from`, by the way and by the free sides. */
const comesThrough = (part, others, from) => {
  const solid = (points) => ({
    color: "#888888",
    geometry: new BufferGeometry().setFromPoints(points),
  });
  const all = Object.entries(others).map(([n, p]) => [n, Array.isArray(p) ? solid(p) : p]);
  const own = new Room(new Map([["part", solid(part)], ...all]), (n) => [n]);
  const names = Object.keys(others);
  const there = new Map(names.map((n) => [n, new Matrix4()]));
  const hits = own.hits(new Map([["part", new Matrix4()]]), [{ by: [0, 0, -from] }], there).map((h) => h.other);
  const sides = own.blocked("part", [0, 0, Math.sign(from)], new Set(names));
  assert.deepEqual([...sides].sort(), [...hits].sort());
  return hits.sort();
};
const slab = (low, high) => block([-20, -20, low], [20, 20, high]);
const plug = await hardware("wall-plug-6x30-with-rim");
const chipboard = await hardware("countersunk-chipboard-screw-4x50");

test("a wall plug goes into a wall that is drawn without its hole, from the front only", () => {
  const wall = slab(-20, 29.4); // the rim lies on it
  assert.deepEqual(comesThrough(plug, { wall }, 60), []);
  assert.deepEqual(comesThrough(plug, { wall }, -80), ["wall"]);
  assert.deepEqual(comesThrough(plug, { wall, plaster: slab(32, 34) }, 60), ["plaster"]);
});
test("a screw cuts into the plug and the wall, and its head goes through neither", () => {
  const screw = chipboard.map((p) => p.clone().setZ(p.z - 6.05));
  const others = { plug, wall: slab(-20, 29.4) };
  assert.deepEqual(comesThrough(screw, others, 70), []);
  assert.deepEqual(comesThrough(screw, others, -90), ["plug", "wall"]);
  assert.deepEqual(comesThrough(screw, { ...others, roof: slab(60, 70) }, 70), ["roof"]);
});
test("a round part without a thread is still stopped by what is narrower than it", () => {
  // A wide foot under a plate that has no hole for the neck; and a spool, whose lower flange would have to pass the plate.
  const foot = lathe([
    [0, 0],
    [5, 0],
    [5, 4],
    [3, 4],
    [3, 20],
    [0, 20],
  ]);
  assert.deepEqual(comesThrough(foot, { plate: slab(4, 14) }, 60), ["plate"]);
  const spool = lathe([
    [0, 0],
    [5, 0],
    [5, 4],
    [3, 4],
    [3, 14],
    [5, 14],
    [5, 18],
    [0, 18],
  ]);
  assert.deepEqual(comesThrough(spool, { plate: slab(4, 14) }, 60), ["plate"]);
});
test("a cap comes onto its post from above, not through it, also where it is drawn a little too tight", () => {
  const post = lathe([
    [0, -30],
    [5, -30],
    [5, 10],
    [0, 10],
  ]);
  for (const inner of [5.1, 4.9]) {
    const cap = lathe([
      [inner, 0],
      [7, 0],
      [7, 13],
      [0, 13],
      [0, 10],
      [inner, 10],
    ]);
    assert.deepEqual(comesThrough(cap, { post }, 60), []);
    assert.deepEqual(comesThrough(cap, { post }, -60), ["post"]);
  }
});
test("a disc between the head and the flange of a threaded part is held by both", () => {
  const thread = Array.from({ length: 6 }, (_, i) => [
    [2, 4 + 2 * i],
    [3, 5 + 2 * i],
  ]).flat();
  const spindle = lathe([[0, 0], [8, 0], [8, 4], ...thread, [2, 16], [8, 16], [8, 20], [0, 20]]);
  assert.deepEqual(comesThrough(spindle, { disc: slab(6, 14) }, 60), ["disc"]);
});
