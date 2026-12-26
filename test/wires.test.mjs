import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BoxGeometry, DoubleSide, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { GuideError, parseGuide, unknownNames } from "../dist/format.js";
import { looking } from "../dist/layout.js";
import { placeNames } from "../dist/pin-names.js";
import { joined, printed } from "../dist/pins.js";
import { dry, remarks } from "../dist/remarks.js";
import { Timeline } from "../dist/timeline.js";
import { WireStage } from "../dist/wire-stage.js";
import { cableOf, curve, hands, housing, least, long, pinOf, SHAPES } from "../dist/wires.js";

const parts = {
  a: {
    name: "Board",
    box: [
      [0, 0, 0],
      [50, 20, 2],
    ],
    pins: [
      { names: ["3.3V", "GND", "IO1", "GND#2"], at: [0, 0, 4], by: [2.54, 0, 0] },
      { names: ["T1"], at: [50, 10, 1], out: [2, 0, 0], kind: "bare" },
    ],
  },
  "a.b": {
    name: "Sensor",
    box: [
      [0, 40, 0],
      [20, 60, 2],
    ],
    pins: [{ names: ["VIN", "GND"], at: [0, 40, 4], by: [2.54, 0, 0] }],
  },
};
const wire = (from, to, more = {}) => ({ wire: { from, to, color: "red", ...more } });
const all = { title: "x", text: "Do it.", show: ["a", "a.b"] };
const guide = (moves, more = {}) =>
  parseGuide({ format: "assembly-guide", version: 1, title: "T", parts, steps: [{ ...all, moves }], ...more });
/** The boards only lie there: that they have not come is not what is tested. */
const said = (moves, more) =>
  remarks(guide(moves, more), new Set(Object.keys(parts)))
    .map(String)
    .filter((l) => !l.includes("without having come"))
    .join("\n");
const about = (moves, more) => unknownNames(guide(moves, more), []).join("\n");

test("a pin is found by its name, with dots in the name of the part and of the pin", () => {
  const g = guide([]);
  const at = (ref) => pinOf(g, ref)?.at.toArray();
  assert.deepEqual(at("a.3.3V"), [0, 0, 4]);
  assert.deepEqual(at("a.GND#2"), [7.62, 0, 4]);
  assert.deepEqual(at("a.b.VIN"), [0, 40, 4]);
  assert.equal(at("a.VIN"), undefined);
  assert.deepEqual(pinOf(g, "a.T1").out.toArray(), [1, 0, 0]);
  assert.equal(printed("GND#2"), "GND");
  assert.equal(printed("D#"), "D");
  assert.equal(pinOf(g, "a.IO1").among.length, 4);
});
test("the example's pins stand where the board has them", () => {
  const g = parseGuide(
    JSON.parse(readFileSync(new URL("../examples/esp32-sensor/guide.json", import.meta.url), "utf8")),
  );
  const [back, front] = g.parts.esp32.pins;
  assert.equal(back.names.length, 15);
  assert.equal(front.names.length, 15);
  // The usual board with 2 x 15 pins, counted from its USB socket.
  assert.deepEqual(
    [0, 1, 14].map((i) => printed(back.names[i])),
    ["VIN", "GND", "EN"],
  );
  assert.deepEqual(
    [0, 1, 10, 13].map((i) => printed(front.names[i])),
    ["3V3", "GND", "D21", "D22"],
  );
});
test("a move is a part or a cable, and a cable goes with cables", () => {
  const wrong = (moves, what) =>
    assert.throws(
      () => guide(moves),
      (e) => e instanceof GuideError && what.test(e.message),
    );
  wrong([{ what: "a", ...wire("a.IO1", "a.b.VIN") }], /or a wire alone/);
  wrong([{ ...wire("a.IO1", "a.b.VIN"), from: [0, 0, 1] }], /or a wire alone/);
  wrong([{}], /exactly one/);
  wrong([{ what: "a" }], /exactly one/);
  wrong([{ ...wire("a.IO1", "a.b.VIN"), with: [{ what: "a", from: [0, 0, 1] }] }], /go on with wires/);
  wrong([{ ...wire("a.IO1", "a.b.VIN"), end: "click" }], /no end/);
  wrong([wire("a.IO1", "a.b.VIN", { color: "pink" })], /color/);
  assert.throws(
    () => guide([], { parts: { a: { pins: [{ names: ["1", "2"], at: [0, 0, 0] }] } } }),
    /several pins need by/,
  );
});
test("check names pins that are not there, and two of one name", () => {
  assert.equal(about([wire("a.IO1", "a.b.VIN")]), "");
  assert.match(
    about([wire("a.IO9", "a.b.VIN")]),
    /steps\.0\.moves\.0\.wire\.from: "a\.IO9" is no pin; "a" has 3\.3V, GND/,
  );
  assert.match(about([wire("IO1", "a.b.VIN")]), /write it as part\.pin/);
  assert.match(about([{ ...wire("a.IO1", "a.b.VIN"), with: [wire("a.GND", "a.b.NO")] }]), /"a\.b\.NO"/);
  assert.match(about([], { wires: [{ from: "a.X", to: [0, 0, 0], color: "red" }] }), /wires\.0\.from/);
  assert.match(
    about([], {
      parts: {
        ...parts,
        c: {
          box: [
            [0, 0, 0],
            [1, 1, 1],
          ],
          pins: [{ names: ["GND", "GND"], at: [0, 0, 0], by: [1, 0, 0] }],
        },
      },
    }),
    /two are called "GND"/,
  );
});
test("check doubts a pin with two plugs, not a terminal with two ends, and a cable that is too short", () => {
  assert.equal(said([wire("a.IO1", "a.b.VIN")]), "");
  assert.match(
    said([wire("a.IO1", "a.b.VIN"), wire("a.GND", "a.b.VIN")]),
    /a\.b\.VIN has a wire already, from steps\.0\.moves\.0/,
  );
  assert.equal(said([wire("a.T1", "a.b.VIN"), wire("a.T1", "a.b.GND")]), "");
  assert.match(said([wire("a.IO1", "a.IO1")]), /both ends/);
  assert.match(said([wire("a.IO1", "a.b.VIN", { length: 60 })]), /the wire is 60 long, its way at least 68\.3/);
  assert.equal(said([wire("a.IO1", "a.b.VIN", { length: 100 })]), "");
  assert.match(
    said([wire("a.IO1", "a.b.VIN")], {
      steps: [
        { ...all, show: ["a"], moves: [wire("a.IO1", "a.b.VIN")] },
        { title: "end", show: ["a.b"] },
      ],
    }),
    /the wire is not seen/,
  );
});
test("several wires may come out of one fixed pin, and two plugs on one pin are still named", () => {
  const plug = {
    box: [
      [0, 80, 0],
      [20, 90, 5],
    ],
    pins: [{ names: ["GND"], at: [10, 80, 2], out: [0, -1, 0], kind: "fixed" }],
  };
  const check = (moves) =>
    said(moves, { parts: { ...parts, plug }, steps: [{ ...all, show: [...all.show, "plug"], moves }] });
  assert.doesNotMatch(check([wire("plug.GND", "a.GND"), wire("plug.GND", "a.b.GND")]), /has a wire already/);
  // The other ends are plugs, and only one fits on a pin.
  const both = check([wire("plug.GND", "a.GND"), wire("plug.GND", "a.GND")]);
  assert.deepEqual(both.match(/\S+ has a wire already/g), ["a.GND has a wire already"]);
});
test("a cable leaves its plugs straight, runs through its points and is as long as it is said to be", () => {
  const a = { at: new Vector3(0, 0, 10), out: new Vector3(0, 0, 1) };
  const b = { at: new Vector3(40, 0, 10), out: new Vector3(0, 0, 1) };
  const way = curve(a, b, [], SHAPES[0]);
  assert.deepEqual(way[0].toArray(), [0, 0, 10]);
  assert.ok(way.at(-1).distanceTo(b.at) < 1e-9);
  assert.ok(way[1].clone().sub(way[0]).normalize().z > 0.95);
  assert.ok(way.every((p) => p.z >= 10 - 1e-9 && p.z < 40));
  for (const length of [80, 140]) {
    assert.ok(Math.abs(long(curve(a, b, [], SHAPES[0], length)) - length) < 0.1);
  }
  assert.ok(long(curve(a, b, [], SHAPES[0], 5)) > 40);
  const via = new Vector3(20, 15, 3);
  assert.ok(curve(a, b, [via], SHAPES[0]).some((p) => p.distanceTo(via) < 1e-9));
  const level = curve(
    { at: new Vector3(), out: new Vector3(1, 0, 0) },
    { at: new Vector3(100, 0, 0), out: new Vector3(-1, 0, 0) },
    [],
    SHAPES[0],
  );
  assert.ok(Math.min(...level.map((p) => p.z)) < -5, "a level cable sags");
});
test("one plug goes on first, then the other end is carried over and goes on", () => {
  const g = guide([wire("a.IO1", "a.b.VIN")]);
  const t = new Timeline(g, new Set(Object.keys(parts)), 40);
  const [run] = t.steps[0].runs;
  const { marked, phases } = run.wiring;
  const at = (time) => t.strung(0, time)[0];
  const share = (k) => run.from + (run.to - run.from) * k;
  assert.ok(marked.to - marked.from > 1 && marked.to <= run.from);
  assert.equal(t.strung(0, marked.to - 0.01).length, 0, "the pins are marked before the cable comes");
  const start = at(share(0));
  const carried = at(share((phases.run[0] + phases.run[1]) / 2));
  const end = at(run.to);
  assert.ok(start.near[0] < 0.01 && start.near[1] < 0.01 && start.ends[0].at.z > 12);
  assert.ok(carried.near[0] === 1 && carried.near[1] === 0);
  assert.deepEqual(end.near, [1, 1]);
  assert.ok(
    end.ends[0].at.distanceTo(new Vector3(5.08, 0, 4)) < 1e-9 &&
      end.ends[1].at.distanceTo(new Vector3(0, 40, 4)) < 1e-9,
  );
  assert.equal(t.strung(0, marked.from).length, 0, "going back takes it away");
  const k = (x) => hands(cableOf(g, g.steps[0].moves[0].wire), [end.ends[0], end.ends[1]], x, phases).ends[1].at;
  for (let x = 0; x < 1; x += 0.01) {
    assert.ok(k(x).distanceTo(k(x + 0.01)) < 4, `no jump at ${x}`);
  }
});
test("cables stay in later steps and follow parts that are turned over; those of a plug are there with it", () => {
  const turn = { axis: [1, 0, 0], degrees: 180, at: [0, 30, 1] };
  const g = parseGuide({
    format: "assembly-guide",
    version: 1,
    title: "T",
    parts,
    groups: { both: { parts: ["a", "a.b"] } },
    wires: [{ from: "a.b.GND", to: [90, 90, 0], color: "black" }],
    steps: [
      { ...all, show: ["a"] },
      { ...all, moves: [wire("a.IO1", "a.b.VIN")] },
      { ...all, moves: [{ what: "both", path: [[0, 0, 0], { turn }] }] },
    ],
  });
  const t = new Timeline(g, new Set(Object.keys(parts)), 40);
  assert.equal(t.strung(0, 0).length, 0);
  assert.equal(t.strung(1, 0).length, 1);
  const own = t.strung(2, Infinity).find((s) => s.cable.color === "#d3222a");
  assert.deepEqual(
    own.ends[0].at.toArray().map((x) => Math.round(x * 100) / 100),
    [5.08, 60, -2],
  );
  assert.ok(own.ends[0].out.z < -0.999);
  assert.equal(own.run, null);
});
test("the camera goes near to ends that are far apart, and cables that fit into one picture share it", () => {
  const ends = (g) =>
    new Timeline(g, new Set(Object.keys(g.parts)), 40).steps[0].cues
      .filter((c) => c.ends)
      .map((c) => c.ends.map((e) => e.ends.join("")).join(" "));
  assert.deepEqual(ends(guide([wire("a.IO1", "a.b.VIN"), wire("a.GND", "a.b.GND")])), ["01 01"]);
  const far = { ...parts, "a.b": { ...parts["a.b"], pins: [{ names: ["VIN"], at: [300, 40, 4] }] } };
  assert.deepEqual(ends(guide([wire("a.IO1", "a.b.VIN")], { parts: far })), ["01", "0", "1", "01"]);
  assert.deepEqual(ends(guide([{ ...wire("a.IO1", "a.b.VIN"), view: { turn: 0, tilt: 20 } }], { parts: far })), []);
});
test("the view of a step counts for its cables, and the view of a move comes first", () => {
  const view = { turn: 10, tilt: 40 };
  const own = { turn: 90, tilt: 20 };
  const cues = (steps) => new Timeline(guide([], { steps }), new Set(Object.keys(parts)), 40).steps.at(-1).cues;
  const said = cues([{ ...all, view, moves: [wire("a.IO1", "a.b.VIN")] }]);
  assert.deepEqual(
    said.map((c) => [c.view, c.ends]),
    [[view, undefined]],
  );
  const moved = cues([{ ...all, view, moves: [{ ...wire("a.IO1", "a.b.VIN"), view: own }, wire("a.GND", "a.b.GND")] }]);
  assert.deepEqual(
    moved.map((c) => c.view),
    [view, own, view],
  );
  // A view that the step only keeps from before is where the search for the pins begins.
  const kept = cues([
    { ...all, view },
    { ...all, moves: [wire("a.IO1", "a.b.VIN")] },
  ]);
  assert.ok(kept.some((c) => c.ends));
});
test("the camera for a cable looks past a cable that is there already", () => {
  const found = (more) => {
    const g = guide([wire("a.IO1", "a.b.VIN")], more);
    const timeline = new Timeline(g, new Set(Object.keys(parts)), 40);
    const bodies = new Map(
      Object.entries(parts).map(([id, { box }]) => {
        const size = box[1].map((x, i) => x - box[0][i]);
        const at = box[1].map((x, i) => (x + box[0][i]) / 2);
        const mesh = new Mesh(new BoxGeometry(...size).translate(...at), new MeshBasicMaterial({ side: DoubleSide }));
        mesh.matrixAutoUpdate = false;
        mesh.matrixWorldAutoUpdate = false;
        return [id, { mesh }];
      }),
    );
    const views = new Map();
    new WireStage(timeline, bodies, 40).frame(0, views);
    return [...views.values()][0];
  };
  const free = found();
  // A thick cable across the way from the first pin to the camera.
  const { eye, right } = looking(free);
  const before = new Vector3(5.08, 0, 4).addScaledVector(eye, 25);
  const [from, to] = [-20, 20].map((by) => before.clone().addScaledVector(right, by).toArray());
  const now = found({ wires: [{ from, to, color: "black", thick: 6 }] });
  assert.notDeepEqual([now.turn, now.tilt], [free.turn, free.tilt]);
});
test("check names a pin that lies away from its part, but not one that metal pins hold", async () => {
  const solid = (from, to) => ({
    geometry: new BoxGeometry(...to.map((x, i) => x - from[i])).translate(...to.map((x, i) => (x + from[i]) / 2)),
    color: "#888888",
  });
  const boards = () => Object.entries(parts).map(([id, { box }]) => [id, solid(...box)]);
  const about = async (z, more = []) => {
    const own = { ...parts, "a.b": { ...parts["a.b"], pins: [{ names: ["VIN"], at: [5, 45, z] }] } };
    const said = await dry(
      guide([wire("a.IO1", "a.b.VIN")], { parts: own }),
      async () => new Map([...boards(), ...more]),
    );
    return said.map(String);
  };
  assert.deepEqual(await about(4), []);
  assert.deepEqual(await about(12), [
    "steps.0.moves.0.wire: a.b.VIN is 10 mm away from its part, so the wire ends in the air",
  ]);
  assert.deepEqual(await about(12, [["strip", solid([4, 44, 2], [8, 46, 12])]]), []);
  // A case round everything holds no pin: it is larger than the part.
  assert.equal((await about(12, [["case", solid([-10, -10, -10], [80, 80, 30])]])).length, 1);
});
test("check names a length that has no effect", () => {
  const via = [[10, 20, 30]];
  assert.match(said([wire("a.IO1", "a.b.VIN", { via, length: 300 })]), /"length" has no effect with "via"/);
  assert.equal(said([wire("a.IO1", "a.b.VIN", { via })]), "");
  assert.equal(said([wire("a.IO1", "a.b.VIN", { length: 300 })]), "");
});
test("after a cable the camera goes back for a part, glued or not", () => {
  const view = { turn: 10, tilt: 40 };
  const cues = (move) =>
    new Timeline(
      guide([], {
        steps: [
          { ...all, view },
          { ...all, moves: [wire("a.IO1", "a.b.VIN"), { what: "a.b", from: [0, 0, 20], ...move }] },
        ],
      }),
      new Set(Object.keys(parts)),
      40,
      true,
    ).steps[1];
  for (const move of [{}, { end: "glue" }]) {
    const { cues: all, runs } = cues(move);
    const is = all.findLast((c) => c.from <= runs[1].from);
    assert.equal(is.ends, undefined);
    assert.deepEqual(is.view, view);
    assert.ok(is.from >= runs[0].to && is.from < runs[1].from);
    assert.equal(Boolean(runs[1].glue), move.end === "glue");
  }
});
test("a guide for several sizes: pins and points move, and a cable goes with the part it is on", () => {
  const data = {
    format: "assembly-guide",
    version: 1,
    title: "T",
    variants: ["s", "l"],
    points: { row: [0, 0, 4], out: [90, 0, 0] },
    changes: [{ for: ["l"], points: { row: [10, 0, 4] }, without: ["a.b"] }],
    parts: { ...parts, a: { ...parts.a, pins: [{ names: ["1", "2"], at: "row", by: [2.54, 0, 0] }] } },
    wires: [{ for: ["l"], from: "a.2", to: "out", color: "black" }],
    steps: [
      { title: "x", show: ["a"], moves: [wire("a.1", "a.b.VIN")] },
      { title: "y", show: ["a"] },
    ],
  };
  const small = parseGuide(data, "s");
  const large = parseGuide(data, "l");
  assert.equal(small.steps.length, 2);
  assert.deepEqual(small.wires, []);
  assert.equal(large.steps.length, 1);
  assert.deepEqual(large.wires, [{ from: "a.2", to: [90, 0, 0], color: "black" }]);
  assert.deepEqual(pinOf(large, "a.2").at.toArray(), [12.54, 0, 4]);
});
test("a cable in words, and its least length with its plugs", () => {
  const g = guide([wire("a.GND#2", "a.b.VIN")]);
  const w = g.steps[0].moves[0].wire;
  const c = cableOf(g, w);
  assert.deepEqual(
    joined(g, w, (n) => g.parts[n].name),
    { from: "Board\u00a0·\u00a0GND", to: "Sensor\u00a0·\u00a0VIN" },
  );
  assert.equal(housing(c.a), 14);
  assert.ok(least(c) > 68);
});
test("names of pins stand off each other, off the other pins and inside the picture, and stay where they are", () => {
  const view = { width: 500, height: 400 };
  const size = { width: 46, height: 24 };
  const all = Array.from({ length: 6 }, (_, i) => ({ key: `p${i}`, at: { x: 200 + 20 * i, y: 200 + 4 * i }, size }));
  const before = new Map();
  const put = placeNames(all, [], [], view, before);
  const rects = [...put.values()];
  for (const [i, p] of rects.entries()) {
    assert.ok(p.x > 23 && p.x < 477 && p.y > 12 && p.y < 388);
    for (const q of rects.slice(i + 1)) {
      assert.ok(Math.abs(p.x - q.x) >= 46 || Math.abs(p.y - q.y) >= 24, JSON.stringify([p, q]));
    }
    for (const o of all) {
      assert.ok(Math.abs(o.at.x - p.x) > 23 || Math.abs(o.at.y - p.y) > 12);
    }
  }
  const moved = placeNames(
    all.map((a) => ({ ...a, at: { x: a.at.x + 3, y: a.at.y } })),
    [],
    [],
    view,
    before,
  );
  for (const [k, p] of moved) {
    assert.ok(Math.abs(p.x - put.get(k).x - 3) < 1e-6 && Math.abs(p.y - put.get(k).y) < 1e-6);
  }
});
