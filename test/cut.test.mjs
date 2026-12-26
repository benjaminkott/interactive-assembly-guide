/** Cutting something out of a sheet: where the line is found, how it is drawn, and what becomes of the waste. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import { BufferAttribute, BufferGeometry, ExtrudeGeometry, Path, Shape } from "three";
import { Cuts } from "../dist/cut.js";
import { parseGuide } from "../dist/format.js";
import { dry } from "../dist/remarks.js";
import { Timeline } from "../dist/timeline.js";

const square = (S, a) => {
  const s = new S();
  s.moveTo(-a, -a).lineTo(a, -a).lineTo(a, a).lineTo(-a, a).closePath();
  return s;
};
const solid = (shape, z = 0) =>
  new ExtrudeGeometry(shape, { depth: 2, bevelEnabled: false })
    .translate(0, 0, z)
    .toNonIndexed()
    .getAttribute("position").array;
const ring = square(Shape, 20);
ring.holes.push(square(Path, 10));
const points = { piece: solid(square(Shape, 10)), waste: solid(ring), template: solid(square(Shape, 10), 2) };
const guideOf = (move = {}, later = {}, more = {}) =>
  parseGuide({
    format: "assembly-guide",
    version: 1,
    title: "T",
    groups: { sheet: { parts: ["piece", "waste"] } },
    steps: [
      {
        title: "x",
        show: ["sheet", "template"],
        moves: [
          {
            what: "waste",
            cut: true,
            path: [
              [0, 0, 0],
              [0, 0, 30],
            ],
            ...move,
          },
        ],
      },
      { title: "y", ...later },
    ],
    ...more,
  });
const planned = (move, later, solids = points) => {
  const guide = guideOf(move, later);
  let cuts;
  const t = new Timeline(guide, new Set(Object.keys(solids)), 30, (built) =>
    (cuts = new Cuts(built, (n) => solids[n])).unplaced(),
  );
  t.close();
  return { t, cuts, run: t.steps[0].runs[0] };
};

test("the line runs once round the piece, on the side the reader sees", () => {
  const { cuts, run } = planned();
  const { lines, stays } = cuts.of(0).get(run);
  assert.deepEqual([...stays], ["piece"]);
  assert.equal(lines.length, 1);
  const [line] = lines;
  assert.ok(line[0].distanceTo(line.at(-1)) < 1e-3);
  assert.ok(
    line.every((p) => Math.abs(p.z - 2) < 1e-3 && Math.abs(Math.max(Math.abs(p.x), Math.abs(p.y)) - 10) < 1e-3),
  );
  const long = line.slice(1).reduce((sum, p, i) => sum + p.distanceTo(line[i]), 0);
  assert.ok(Math.abs(long - 80) < 0.01, `${long}`);
});
test("the waste goes for good, unless a later step names it", () => {
  const gone = planned().t;
  assert.deepEqual([...gone.steps[1].visible].sort(), ["piece", "template"]);
  assert.ok(!gone.steps.at(-1).visible.has("waste"));
  const kept = planned({}, { show: ["waste"] }).t;
  assert.deepEqual([...kept.steps[1].visible], ["waste"]);
});
test("wherever a later step names what is cut off, it stays", () => {
  const box = [
    [0, 0, 0],
    [1, 1, 1],
  ];
  const parts = { waste: { box, pins: [{ names: ["A"], at: [0, 0, 0] }] } };
  const groups = { sheet: { parts: ["piece", "waste"] }, rest: { parts: ["waste"] } };
  const kept = (later, first = {}, name = "waste") => {
    const guide = guideOf(first, later, { parts, groups });
    const t = new Timeline(guide, new Set(Object.keys(points)), 30);
    t.close();
    return !t.wasted.has(name) && t.steps[1].visible.has(name);
  };
  const wire = { from: "waste.A", to: [0, 0, 50], color: "red" };
  const piece = { what: "piece", from: [0, 0, 9] };
  const view = (name) => ({ turn: 0, tilt: 20, on: [name] });
  const places = {
    set: (name) => ({ set: { [name]: [0, 0, 5] } }),
    through: (name) => ({ through: [name] }),
    mark: (name) => ({ marks: [{ on: name, text: "x" }] }),
    view: (name) => ({ view: view(name) }),
    "a movement's view": (name) => ({ moves: [{ ...piece, view: view(name) }] }),
    "a stage's view": (name) => ({ moves: [{ what: "piece", legs: [{ by: [0, 0, 9], view: view(name) }] }] }),
    glue: (name) => ({ moves: [{ ...piece, end: "glue", glue: { on: name } }] }),
  };
  for (const [key, later] of Object.entries(places)) {
    assert.ok(kept(later("waste")), key);
    assert.ok(kept(later("rest")), `${key}, by a group`);
    assert.ok(!kept(later("sheet")), `${key}, with more than was cut off`);
  }
  assert.ok(kept({ moves: [{ wire }] }), "a wire");
  assert.ok(!kept({}, { view: view("waste") }), "the view of the cut itself");
});
test("until it is cut the sheet is one piece", () => {
  const { t } = planned();
  assert.deepEqual(t.pieces().sort(), ["sheet", "template"]);
  assert.deepEqual(t.moved(0), ["sheet"]);
});
test("points of the guide are the line, and one beside the sheet is told", () => {
  const { cuts, run } = planned({
    cut: {
      line: [
        [-20, 0, 2],
        [20, 0, 2],
      ],
    },
  });
  assert.deepEqual(
    cuts
      .of(0)
      .get(run)
      .lines[0].map((p) => p.toArray().map(Math.round)),
    [
      [-20, 0, 2],
      [20, 0, 2],
    ],
  );
  const off = planned({
    cut: {
      line: [
        [-20, 0, 9],
        [20, 0, 9],
      ],
    },
  });
  assert.match(off.cuts.unclear[0].why, /not on the sheet/);
  assert.equal(off.run.cut, undefined);
});
test("a cut needs a path that leads away", () => {
  assert.throws(() => planned({ path: undefined, from: [0, 0, 9] }), /leaves its place/);
});

/** The waste with a hole that is larger than the piece on every side. */
const wider = (by) => {
  const own = square(Shape, 20);
  own.holes.push(square(Path, 10 + by));
  return { ...points, waste: solid(own) };
};
test("a model may leave out what the knife takes away, up to half a millimetre", () => {
  const { cuts, run } = planned({}, {}, wider(0.5));
  const [line, ...others] = cuts.of(0).get(run).lines;
  assert.equal(others.length, 0);
  assert.ok(line[0].distanceTo(line.at(-1)) < 1e-3);
  assert.equal(planned({}, {}, wider(0.8)).cuts.unclear.length, 1);
});
test("a straight cut is one line across, and the sides of the sheet are none", () => {
  const bar = (from, to) =>
    solid(new Shape().moveTo(from, 0).lineTo(to, 0).lineTo(to, 10).lineTo(from, 10).closePath());
  for (const gap of [0, 0.5]) {
    const { cuts, run } = planned({}, {}, { ...points, piece: bar(0, 30), waste: bar(30 + gap, 50) });
    const { lines } = cuts.of(0).get(run);
    assert.equal(lines.length, 1);
    assert.ok(lines[0].every((p) => p.x === 30 + gap));
    assert.deepEqual(
      [lines[0][0].y, lines[0].at(-1).y].sort((a, b) => a - b),
      [0, 10],
    );
  }
});
test("check tells what would surprise the author", async () => {
  const looked = async (more, solids = points, colors = {}) => {
    const load = async () =>
      new Map(
        Object.entries(solids).map(([n, p]) => [
          n,
          {
            geometry: new BufferGeometry().setAttribute("position", new BufferAttribute(p, 3)),
            color: colors[n] ?? "#888888",
          },
        ]),
      );
    const all = await dry(guideOf({}, {}, more), load);
    return all.map(String).filter((l) => /sheet|cut/.test(l));
  };
  assert.deepEqual(await looked({}), []);
  assert.match((await looked({}, points, { waste: "#ff0000" })).join(), /^steps\.0\.moves\.0: .*different colours/);
  assert.match((await looked({}, wider(0.8))).join(), /cannot show the cut: .*let them touch, or say where/);
  const alone = guideOf({}, {}, {}).steps.map((s) => ({
    ...s,
    ...(s.show && { show: ["piece", "waste", "template"] }),
  }));
  assert.match((await looked({ groups: {}, steps: alone })).join(), /no group holds "waste", "piece"/);
});

const root = fileURLToPath(new URL("..", import.meta.url));
const HOME = "http://cut.test/";
let browser;
let page;
before(async () => {
  const made = await build({
    stdin: {
      contents: `export * from "./dist/stage.js"; export { parseGuide } from "./dist/format.js"; export { Vector3 } from "three";`,
      resolveDir: root,
    },
    bundle: true,
    write: false,
    format: "iife",
    globalName: "own",
  });
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  page = await browser.newPage({ viewport: { width: 600, height: 500 } });
  await page.route(`${HOME}**`, (route) => {
    const file = new URL(route.request().url()).pathname.slice(1);
    return file
      ? route.fulfill({ body: readFileSync(join(root, "test/fixtures/cut-out", file)) })
      : route.fulfill({ contentType: "text/html", body: `<style>body{margin:0}div{width:600px;height:500px}</style>` });
  });
  await page.goto(HOME);
  await page.addScriptTag({ content: made.outputFiles[0].text });
  await page.evaluate(() => {
    const w = window;
    const { Stage, Planner, loadParts, parseGuide, Vector3 } = w.own;
    /** The example on a stage of its own; `gap` is what the model leaves out for the knife. */
    w.open = async (gap) => {
      const guide = await (await fetch("guide.json")).json();
      const parts = await loadParts(
        parseGuide(guide),
        async (f) => new Uint8Array(await (await fetch(f)).arrayBuffer()),
      );
      const at = parts.get("offcut").geometry.getAttribute("position");
      for (let i = 0; i < at.count; i++) {
        if (Math.abs(at.getX(i)) < 61) {
          at.setXY(i, at.getX(i) * (1 + gap / 60), at.getY(i) * (1 + gap / 38));
        }
      }
      const planner = new Planner(parts);
      const host = document.body.appendChild(document.createElement("div"));
      const plan = (g = guide) => planner.plan(parseGuide(g));
      const stage = new Stage(host, { parts, plan: plan(), accent: "#0000ff", ink: "#000000", calm: true, ratio: 1 });
      stage.resize();
      const colors = (points) => {
        const canvas = document.createElement("canvas");
        const from = stage.picture();
        Object.assign(canvas, { width: from.width, height: from.height });
        const pen = canvas.getContext("2d");
        pen.drawImage(from, 0, 0);
        const { left, top } = from.getBoundingClientRect();
        return points.map((p) => {
          const { x, y } = stage.project(new Vector3(...p));
          return [...pen.getImageData(Math.round(x - left), Math.round(y - top), 1, 1).data];
        });
      };
      return { guide, plan, stage, colors };
    };
  });
});
after(() => browser?.close());

test("before the cut nothing of the seam is seen, also where the model leaves a gap", async () => {
  for (const gap of [0, 0.5]) {
    const { front, cut } = await page.evaluate(async (gap) => {
      const { stage, colors, guide, plan } = await window.open(gap);
      // Without the template, whose shadow would lie there.
      guide.steps[0].show = ["sheet"];
      guide.steps[0].moves = guide.steps[0].moves.filter((m) => m.what !== "template");
      stage.update(plan(guide));
      // Along the front edge of the pad, a little before it, on it and behind it.
      const points = Array.from({ length: 60 }, (_, i) => [-40 + i, -38 - gap / 2, 6]);
      const run = stage.timeline.steps[0].runs[1];
      stage.hold(0, run.cut.from - 0.3);
      const front = colors(points);
      stage.hold(0, run.from - 0.01);
      return { front, cut: colors(points) };
    }, gap);
    const spread = (all) =>
      Math.max(...[0, 1, 2].map((k) => Math.max(...all.map((c) => c[k])) - Math.min(...all.map((c) => c[k]))));
    assert.ok(spread(front) <= 6, `gap ${gap}: ${spread(front)}`);
    assert.notDeepEqual(cut, front, "when it is cut one sees where");
  }
});
test("the whole line is there when it is cut, the knife goes, and then the waste", async () => {
  const seen = await page.evaluate(async () => {
    const { stage, colors } = await window.open(0);
    const run = stage.timeline.steps[0].runs.find((r) => r.cut);
    const sides = [
      [0, 38, 6],
      [-60, 0, 6],
      [60, 0, 6],
    ];
    const blue = () => colors(sides).map(([r, g, b]) => b > 200 && r < 90 && g < 90);
    const out = {};
    stage.hold(0, run.cut.from);
    out.first = blue();
    stage.hold(0, run.cut.to);
    out.whole = blue();
    out.word = stage.overlay().cut !== null;
    stage.hold(0, run.from);
    out.gone = [...blue(), stage.overlay().cut !== null];
    stage.hold(0, run.to + 0.1);
    out.waste = [...stage.parts].filter(([, p]) => p.mesh.visible).map(([n]) => n);
    return out;
  });
  assert.deepEqual(seen, {
    first: [false, false, false],
    whole: [true, true, true],
    word: true,
    gone: [false, false, false, false],
    waste: ["pad", "template"],
  });
});
test("a change elsewhere does not look for the line again", async () => {
  const [same, moved] = await page.evaluate(async () => {
    const { guide, plan } = await window.open(0);
    const cut = (p) => [...p.cuts.of(0).values()][0];
    const first = cut(plan());
    guide.steps[1].moves[0].from = [0, -50, 0];
    const again = cut(plan(guide));
    guide.steps[0].view = { turn: 200, tilt: 42 };
    return [first === again, first === cut(plan(guide))];
  });
  assert.deepEqual([same, moved], [true, false]);
});
