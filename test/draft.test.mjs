import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { BoxGeometry, CylinderGeometry } from "three";
import { bodiesOf } from "../dist/bodies.js";
import { draft, written } from "../dist/draft.js";
import { parseGuide } from "../dist/format.js";
import { quarterTurn } from "../dist/quarter-turn.js";
import { remarks } from "../dist/remarks.js";
import { Timeline } from "../dist/timeline.js";
import { shapesOf } from "../dist/shapes.js";
import { socketScrew, thumbScrew, woodScrew } from "../scripts/screws.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-draft-"));
const run = (...args) => spawnSync(process.execPath, [join(root, "dist/cli.js"), ...args], { encoding: "utf8" });
after(() => rmSync(dir, { recursive: true }));
const soup = (g) => [...g.toNonIndexed().getAttribute("position").array];
const block = (a, b) =>
  soup(
    new BoxGeometry(b[0] - a[0], b[1] - a[1], b[2] - a[2]).translate(
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
    ),
  );
const rod = (r, x, y, from, to) =>
  soup(new CylinderGeometry(r, r, to - from, 24).rotateX(Math.PI / 2).translate(x, y, (from + to) / 2));
const body = (id, ...pieces) => ({ id, parts: [id], points: Float32Array.from(pieces.flat()) });
const made = (...bodies) => {
  const d = draft(bodies, { title: "Test", files: Object.fromEntries(bodies.map((b) => [b.id, `${b.id}.stl`])) });
  assert.deepEqual(remarks(parseGuide(d.guide), new Set(bodies.map((b) => b.id))), []);
  return d;
};
/** A move's parts, each with its way: a name alone in again goes the way of the first. */
const all = (m) => [
  m,
  ...(m.with ?? []),
  ...(m.again ?? []).map((t) => (typeof t === "string" ? { ...m, what: t } : t)),
];
const moves = (d) =>
  d.guide.steps.map((s) =>
    s.moves.flatMap(all).map((t) => ({
      what: t.what,
      from: t.from ?? t.legs.reduce((a, l) => a.map((x, k) => x - l.by[k]), [0, 0, 0]),
      legs: t.legs,
    })),
  );
const stepOf = (d, id) => moves(d).findIndex((s) => s.some((m) => m.what === id));
const way = (d, id) =>
  moves(d)
    .flat()
    .find((m) => m.what === id);
/** A box open at the top, 100 wide: ground and four walls. */
const box = body(
  "Box",
  block([0, 0, 0], [100, 100, 5]),
  block([0, 0, 5], [5, 100, 60]),
  block([95, 0, 5], [100, 100, 60]),
  block([5, 0, 5], [95, 5, 60]),
  block([5, 95, 5], [95, 100, 60]),
);

test("nothing is closed before what goes inside is in", () => {
  const d = made(body("Lid", block([0, 0, 60], [100, 100, 65])), body("Thing", block([20, 20, 5], [70, 70, 50])), box);
  assert.match(d.notes[0], /beginning with "Box"/);
  assert.ok(stepOf(d, "Thing") < stepOf(d, "Lid"));
  const [x, y, z] = way(d, "Thing").from;
  assert.deepEqual([x, y], [0, 0]);
  assert.ok(z > 55, `it starts above the walls, not at ${z}`);
  assert.ok(d.notes.every((n) => !n.startsWith("!")));
});
test("equal pins go in one after the other in one step, along themselves, before what covers them", () => {
  const holes = [
    [20, 20],
    [80, 20],
    [20, 80],
    [80, 80],
  ];
  const d = made(
    body("Board", block([0, 0, 0], [100, 100, 20])),
    ...holes.map(([x, y], i) => body(`dowel-${i + 1}`, rod(4, x, y, 5, 35))),
    body("Top", block([0, 0, 20], [100, 100, 36])),
  );
  const step = moves(d)[stepOf(d, "dowel-1")];
  const own = d.guide.steps[stepOf(d, "dowel-1")];
  // The board is ready from the start. Only the dowels need to move.
  assert.deepEqual(own.set, { Board: [0, 0, 0] });
  assert.deepEqual(own.show, ["Board", "dowel-1", "dowel-2", "dowel-3", "dowel-4"]);
  assert.equal(own.moves.length, 1);
  const timeline = new Timeline(parseGuide(d.guide), new Set(Object.keys(d.guide.parts)), 100);
  assert.deepEqual(timeline.needed(0), own.show);
  assert.deepEqual([...timeline.brought(0)], own.show.slice(1));
  assert.deepEqual(timeline.needed(1), ["Top"]);
  for (const [i, plan] of timeline.steps.entries()) {
    for (const time of [0, plan.length / 2, plan.length]) {
      assert.deepEqual(
        timeline.matrices(i, time).get("Board").elements,
        [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      );
    }
  }
  assert.deepEqual(
    step.map((m) => m.what),
    ["dowel-1", "dowel-2", "dowel-3", "dowel-4"],
  );
  assert.equal(own.moves[0].again.length, 3);
  assert.match(own.text, /^Take the board\. Push in 4 × dowel from above\./);
  assert.deepEqual(d.guide.parts.Board.explode, [0, 0, 0]);
  assert.equal(d.guide.steps[1].set, undefined);
  for (const m of step) {
    assert.ok(m.from[2] > 0 && !m.from[0] && !m.from[1]);
  }
  assert.ok(stepOf(d, "dowel-1") < stepOf(d, "Top"));
  assert.match(d.guide.steps[stepOf(d, "dowel-1")].title, /^Push in 4 × dowel$/);
  assert.equal(d.guide.parts["dowel-3"].name, "Dowel");
  assert.equal(d.guide.parts["dowel-3"].kind, "bought");
});
test("a screw is known by its shape too, comes with its tip first after what it holds, and is turned clockwise", () => {
  const screw = body("Teil 7", rod(3, 50, 50, 5, 40), rod(6, 50, 50, 40, 44));
  const d = made(
    body("Block", block([0, 0, 0], [100, 100, 30])),
    body("Plate", block([10, 10, 30], [90, 90, 40])),
    screw,
  );
  const m = way(d, "Teil 7");
  assert.ok(d.notes.some((n) => n === "taken for screws by their shape: Teil 7"));
  assert.equal(stepOf(d, "Teil 7"), 1);
  assert.ok(m.from[2] > 30);
  const [, turn] = m.legs;
  assert.deepEqual(turn.turn.axis, [0, 0, 1]);
  assert.ok(turn.turn.degrees < 0);
  assert.ok(turn.by[2] < 0);
  assert.equal(d.guide.steps[1].moves[0].end, "screw");
});
test("a head keeps a screw from coming from below", () => {
  const d = made(
    body("Block", block([0, 0, 0], [100, 100, 30])),
    body(
      "Cover",
      block([0, 0, 50], [100, 100, 60]),
      block([0, 0, 30], [5, 100, 50]),
      block([95, 0, 30], [100, 100, 50]),
    ),
    body("Screw", rod(3, 50, 50, 0, 30), rod(6, 50, 50, 30, 34)),
  );
  assert.ok(stepOf(d, "Screw") < stepOf(d, "Cover"));
  assert.ok(way(d, "Screw").from[2] > 0);
});
test("a part that cannot get out is said to be so, in the guide and beside it", () => {
  const shell = body(
    "Shell",
    block([0, 0, 0], [60, 60, 5]),
    block([0, 0, 55], [60, 60, 60]),
    block([0, 0, 5], [5, 60, 55]),
    block([55, 0, 5], [60, 60, 55]),
    block([5, 0, 5], [55, 5, 55]),
    block([5, 55, 5], [55, 60, 55]),
  );
  const d = made(shell, body("Ball", block([20, 20, 20], [40, 40, 40])));
  assert.ok(d.notes.some((n) => n === '! no way out was found for "Ball": it is shown going through "Shell"'));
  assert.equal(d.guide.steps[0].notes[0].kind, "warning");
  assert.match(d.guide.steps[0].notes[0].text, /"Ball" passes through "Shell"/);
  assert.ok(d.notes.some((n) => n.startsWith('Step 1: check the order or split the move for "Ball" into legs')));
});
test("parts that hold each other are put together first and go in as one", () => {
  // A pin through a slide inside a channel: the slide alone cannot leave past the pin's ends, both together can.
  const channel = body(
    "Channel",
    block([0, 0, 0], [200, 80, 10]),
    block([0, 0, 10], [200, 10, 60]),
    block([0, 70, 10], [200, 80, 60]),
    block([0, 0, 60], [200, 80, 70]),
    block([190, 10, 10], [200, 70, 60]),
  );
  const slide = body(
    "Slide",
    block([20, 20, 12], [60, 60, 30]),
    block([20, 20, 40], [60, 60, 58]),
    block([20, 20, 30], [30, 60, 40]),
    block([50, 20, 30], [60, 60, 40]),
  );
  const key = body("Key", block([32, 11, 30], [48, 69, 40]));
  const d = made(channel, slide, key);
  const groups = Object.entries(d.guide.groups ?? {});
  assert.equal(groups.length, 1);
  assert.deepEqual([...groups[0][1].parts].sort(), ["Key", "Slide"]);
  assert.deepEqual([...d.guide.steps[0].show].sort(), ["Key", "Slide"]);
  assert.ok(way(d, groups[0][0]).from[0] < 0);
  const timeline = new Timeline(parseGuide(d.guide), new Set(["Channel", "Slide", "Key"]), 100);
  assert.equal(timeline.steps.length, 2);
  assert.equal(timeline.steps[0].runs.length, 1);
  assert.deepEqual(timeline.needed(0).sort(), ["Key", "Slide"]);
  assert.deepEqual(timeline.needed(1), ["Channel", groups[0][0]]);
  assert.deepEqual(timeline.moved(1), [groups[0][0]]);
  assert.deepEqual(timeline.pieces().sort(), ["Channel", "Key", "Slide"]);
});
test("the pieces of a bought thing that do not come apart stay one", () => {
  const piece = (id, ...p) => ({ ...body(id, ...p), of: "motor-set" });
  const d = draft(
    [
      body("Base", block([0, 0, -20], [90, 90, 0])),
      piece(
        "case",
        block([0, 0, 0], [60, 60, 5]),
        block([0, 0, 55], [60, 60, 60]),
        block([0, 0, 5], [5, 60, 55]),
        block([55, 0, 5], [60, 60, 55]),
        block([5, 0, 5], [55, 5, 55]),
        block([5, 55, 5], [55, 60, 55]),
      ),
      piece("rotor", block([20, 20, 20], [40, 40, 40])),
    ],
    { title: "x", model: "x.glb", files: {} },
  );
  assert.deepEqual(d.guide.groups["motor-set"].parts, ["case", "rotor"]);
  assert.ok(d.notes.includes("kept whole, as its pieces do not come apart: Motor"));
  assert.equal(d.guide.steps.length, 1);
});
test("too little and too much is refused with a reason", () => {
  assert.throws(() => draft([box], { title: "x", files: {} }), /only one part/);
  assert.throws(
    () =>
      draft(
        Array.from({ length: 1501 }, (_, i) => ({ ...box, id: `b${i}` })),
        { title: "x", files: {} },
      ),
    /1501 parts are too many/,
  );
});
const sideTable = () => bodiesOf("side-table.glb", readFileSync(join(root, "examples/side-table/side-table.glb")));
test("the side table: twins in one step, dowels before what covers them, the top last, no part through another", async () => {
  const bodies = await sideTable();
  // As a maker prepares it for a draft: the cams before they are locked, and each bolt in one piece with the sleeve that never leaves it.
  for (const { id, points } of bodies.filter((b) => b.id.startsWith("cam-"))) {
    const at = [id.endsWith("left") ? -137 : 137, 428];
    const turn = ((id.includes("front") ? -118 : 118) * Math.PI) / 180;
    for (let i = 0; i < points.length; i += 3) {
      const [x, z] = [points[i] - at[0], points[i + 2] - at[1]];
      points[i] = at[0] + x * Math.cos(turn) - z * Math.sin(turn);
      points[i + 2] = at[1] + x * Math.sin(turn) + z * Math.cos(turn);
    }
  }
  for (const b of bodies.filter((b) => b.id.startsWith("bolt-"))) {
    const [sleeve] = bodies.splice(
      bodies.findIndex((s) => s.id === b.id.replace("bolt", "sleeve")),
      1,
    );
    b.points = Float32Array.of(...b.points, ...sleeve.points);
  }
  const d = draft(bodies, { title: "t", model: "side-table.glb", files: {} });
  assert.ok(
    d.notes.every((n) => !n.startsWith("!")),
    d.notes.join("\n"),
  );
  const at = (id) => d.guide.steps.findIndex((s) => s.moves.some((m) => all(m).some((t) => t.what === id)));
  const n = d.guide.steps.length;
  assert.equal(at("top"), n - 1);
  assert.ok(n <= 32, String(n));
  for (const side of ["front-left", "back-left", "front-right", "back-right"]) {
    assert.ok(at(`dowel-top-${side}`) < at("top"));
    assert.ok(at(`dowel-top-${side}`) >= 0);
  }
  assert.equal(at("leg-front-left"), at("leg-back-left"));
  for (const s of d.guide.steps) {
    for (const m of s.moves) {
      if (/screw/.test(m.what)) {
        assert.equal(m.end, "screw");
      }
    }
  }
});
test("a cam that is locked holds its bolt, and new says that it found no way for it", async () => {
  const { notes } = draft(await sideTable(), { title: "t", model: "side-table.glb", files: {} });
  assert.ok(notes.includes('! no way out was found for "Cam": it is shown going through "Bolt"'), notes.join("\n"));
  assert.ok(
    !notes.some((n) => n.includes("Screw") && n.startsWith("!")),
    "a thread that cuts into the wood is no obstacle",
  );
});
test("a screw with a real thread is known by its shape", () => {
  const flat = (points) => points.flatMap((p) => p.toArray());
  for (const pitch of [0.7, 1, 1.25, 1.8, 2.4]) {
    for (const screw of [
      woodScrew({ long: 30, r: 2, pitch, head: [4, 2.4] }),
      socketScrew({ long: 14, r: 2, pitch, head: [4.5, 3], key: [2.2, 2] }),
      thumbScrew({ long: 20, r: 2, pitch, head: [7.2, 6] }),
    ]) {
      const [, part] = shapesOf([box, body("Part 1", flat(screw))]);
      assert.deepEqual([part.kind, part.by, part.headed], ["screw", "shape", true], `pitch ${pitch}`);
      assert.ok(part.axis[2] > 0.99, "its axis points to the head");
    }
  }
});
test("the pocket determines the hand and centre of a quarter turn, even away from the origin", async () => {
  const parts = [];
  for (const name of ["hook", "plate"]) {
    const file = `${name}.stl`;
    const [part] = await bodiesOf(file, readFileSync(join(root, "examples/shelf-hook", file)));
    for (let i = 0; i < part.points.length; i += 3) {
      part.points[i] = 45 - part.points[i];
      part.points[i + 2] += 12;
    }
    parts.push(part);
  }
  const [lug, plate] = shapesOf(parts);
  const [remote, behind, ahead] = shapesOf([
    body("Remote", block([140, -3, 10], [150, 2, 20])),
    body("Behind", block([35, 10, 0], [55, 20, 25])),
    body("Ahead", block([35, -80, 0], [55, -70, 25])),
  ]);
  const budget = { triangles: (lug.body.points.length + plate.body.points.length) / 9 };
  // An expensive attempt must leave enough work for a later, smaller assembly.
  const initial = budget.triangles;
  assert.equal(quarterTurn(lug, plate, [plate, ahead], [0, -1, 0], budget), null);
  assert.equal(budget.triangles, initial);
  const turn = quarterTurn(lug, plate, [plate, remote, behind], [0, -1, 0], budget);
  assert.equal(budget.triangles, 0);
  assert.equal(quarterTurn(lug, plate, [plate, ahead], [0, -1, 0]), null);
  assert.equal(turn.degrees, 90);
  assert.deepEqual(turn.at, [45, 0, 12]);
  const [stop] = shapesOf([body("Stop", block([34, -4, 1], [56, -1, 23]))]);
  assert.equal(quarterTurn(lug, plate, [plate, stop], [0, -1, 0]), null);
});
test("a slot with room to turn in both directions leaves the choice to the author", () => {
  const [lug, plate] = shapesOf([
    body("Bar", block([-2, -2, -8], [2, -1, 8])),
    body(
      "Plate",
      block([-15, -5, -15], [15, -3, -3]),
      block([-15, -5, 3], [15, -3, 15]),
      block([12, -3, -15], [15, 0, 15]),
    ),
  ]);
  assert.equal(quarterTurn(lug, plate, [plate], [0, -1, 0]), null);
});
test("new writes the draft; --plain writes the parts alone, as before", () => {
  for (const plain of [false, true]) {
    const folder = join(dir, String(plain));
    cpSync(join(root, "examples/shelf-hook"), folder, { recursive: true });
    rmSync(join(folder, "guide.json"));
    const r = run("new", folder, ...(plain ? ["--plain"] : []));
    assert.equal(r.status, 0, r.stderr);
    const checked = run("check", folder);
    assert.equal(checked.status, 0);
    const g = JSON.parse(readFileSync(join(folder, "guide.json"), "utf8"));
    if (plain) {
      assert.deepEqual(g.steps, [{ title: "All parts", show: ["hook", "plate", "screw-bottom", "screw-top"] }]);
    } else {
      assert.equal(g.steps.length, 2);
      assert.match(r.stdout, /Step 2: check the proposed quarter turn for "hook"/);
      assert.doesNotMatch(r.stdout, /no way out/);
      const [insert, rotate] = g.steps[1].moves[0].legs;
      assert.equal(insert.do, "insert");
      assert.ok(insert.by[1] > 5);
      assert.deepEqual(rotate, { turn: { axis: [0, 1, 0], at: [0, 0, 0], degrees: -90 }, do: "turn" });
      assert.match(g.steps[1].notes[0].text, /Check the turn direction/);
      assert.doesNotMatch(checked.stdout + checked.stderr, /goes through/);
      // Nothing says that it lies on a table: this one hangs on a wall.
      assert.deepEqual(g.steps[0].set, { plate: [0, 0, 0] });
      assert.equal(g.steps[0].moves.length, 1);
      assert.equal(g.steps[0].title, "Turn in 2 × screw");
      assert.equal(g.steps[0].text, "Take the plate. Turn in 2 × screw from the front.");
      assert.equal(g.steps[1].title, "Add the hook");
    }
  }
});
test("the file is laid out for reading and says the same", () => {
  const g = made(box, body("Lid", block([0, 0, 60], [100, 100, 65]))).guide;
  const text = written(g);
  assert.deepEqual(JSON.parse(text), JSON.parse(JSON.stringify(g)));
  assert.ok(text.split("\n").every((l) => l.length < 260));
});
test("a part without any thickness is drafted like any other", () => {
  const folder = join(dir, "flat");
  mkdirSync(folder);
  cpSync(join(root, "examples/shelf-hook/hook.stl"), join(folder, "hook.stl"));
  const facet = (...corners) =>
    `facet normal 0 0 1\nouter loop\n${corners.map((c) => `vertex ${c} 0\n`).join("")}endloop\nendfacet\n`;
  writeFileSync(
    join(folder, "sheet.stl"),
    `solid sheet\n${facet("0 0", "40 0", "40 20")}${facet("0 0", "40 20", "0 20")}endsolid sheet\n`,
  );
  const r = run("new", folder);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(run("check", folder).status, 0);
});
test("new names a file that a guide cannot use, and a name for it", () => {
  const folder = join(dir, "names");
  mkdirSync(folder);
  for (const f of ["hook.stl", "Plate 2.stl", "Plate #2.stl"]) {
    cpSync(join(root, "examples/shelf-hook/plate.stl"), join(folder, f));
  }
  for (const plain of [[], ["--plain"]]) {
    const r = run("new", folder, ...plain);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^✖ "Plate #2\.stl" .*"#".*: rename it, for example to "Plate 2-2\.stl"\n$/);
    assert.ok(!existsSync(join(folder, "guide.json")));
  }
  renameSync(join(folder, "Plate #2.stl"), join(folder, "Plate 2-2.stl"));
  assert.equal(run("new", folder, "--plain").status, 0);
  assert.equal(run("check", folder).status, 0);
  const step = join(dir, "step-name");
  mkdirSync(step);
  writeFileSync(join(step, "Table #1.step"), "");
  assert.match(run("new", step).stderr, /"Table #1\.step" .*rename it, for example to "Table 1\.step"/);
});
