/** The stage by itself, as an editor uses it: no player round it, two real guides on it. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const HOME = "http://stage.test/";
let browser;
let code;
before(async () => {
  const made = await build({
    stdin: {
      contents: `export * from "./dist/stage.js"; export { parseGuide } from "./dist/format.js";
        export { Vector3, Mesh, BoxGeometry, MeshBasicMaterial } from "three";`,
      resolveDir: root,
    },
    bundle: true,
    write: false,
    format: "iife",
    globalName: "own",
  });
  code = made.outputFiles[0].text;
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
});
after(() => browser?.close());

/** A page with `w.stage` for an example; nothing ticks there by itself. */
async function open(name) {
  const page = await browser.newPage({ viewport: { width: 700, height: 500 } });
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await page.route(`${HOME}**`, (route) => {
    const file = new URL(route.request().url()).pathname.slice(1);
    return file
      ? route.fulfill({ body: readFileSync(join(root, "examples", name, file)) })
      : route.fulfill({
          contentType: "text/html",
          body: `<style>body{margin:0}div{position:absolute;left:40px;top:30px;width:600px;height:400px}</style>`,
        });
  });
  await page.goto(HOME);
  await page.addScriptTag({ content: code });
  await page.evaluate(async () => {
    const w = window;
    const { Stage, Planner, loadParts, parseGuide } = w.own;
    w.guide = await (await fetch("guide.json")).json();
    const parts = await loadParts(parseGuide(w.guide), async (f) =>
      Uint8Array.from(new Uint8Array(await (await fetch(f)).arrayBuffer())),
    );
    w.planner = new Planner(parts);
    w.plan = (guide = w.guide) => w.planner.plan(parseGuide(guide));
    w.make = (guide, planner = w.planner) => {
      const host = document.createElement("div");
      document.body.append(host);
      const own = new Stage(host, {
        parts,
        plan: planner.plan(parseGuide(guide)),
        accent: "#c2410c",
        ink: "#222222",
        calm: false,
        ratio: 1,
      });
      own.resize();
      return own;
    };
    w.stage = w.make(w.guide);
    /** The guide with the first way of a step made longer, in the same direction. */
    w.changed = (step, by = 1.5) => {
      const guide = structuredClone(w.guide);
      const move = guide.steps[step].moves.find((m) => Array.isArray(m.from));
      move.from = move.from.map((x) => (Array.isArray(x) ? x.map((y) => y * by) : x * by));
      return guide;
    };
    w.camera = () => {
      w.stage.camera.updateMatrixWorld();
      return w.stage.camera.matrixWorld.elements.map((x) => Math.round(x * 1e4) / 1e4 + 0);
    };
    w.shot = (s = w.stage) => s.picture().toDataURL();
  });
  return { page, problems };
}

test("update shows a changed guide as a new stage would, on the same meshes", async () => {
  const { page, problems } = await open("side-table");
  const all = await page.evaluate(() => {
    const w = window;
    const step = w.guide.steps.findIndex((s) => s.moves?.some((m) => Array.isArray(m.from)));
    const from = w.stage.timeline;
    const out = { step, was: null };
    // A moment that leaves something behind: parts on the table, marked, and glue on its way.
    w.stage.hold(null, 0);
    w.stage.tick(0);
    w.stage.hold(step, 1);
    out.was = w.shot();
    const meshes = [...w.stage.parts.values()].map((p) => p.mesh);
    w.stage.update(w.plan(w.changed(step)));
    out.same = [...w.stage.parts.values()].every((p, i) => p.mesh === meshes[i]) && w.stage.timeline !== from;
    out.kept = [w.stage.frame.step, w.stage.frame.time];
    const other = w.make(w.changed(step));
    out.pictures = [
      [null, 0],
      [step, 0.1],
      [step, 1],
      [step + 1, 1.5],
      [w.guide.steps.length, 0.4],
      [w.guide.steps.length, 99],
    ].map(([s, t]) => {
      for (const x of [w.stage, other]) {
        x.hold(s, t);
        x.home();
        x.hold(s, t);
      }
      return w.shot() === w.shot(other);
    });
    w.stage.hold(step, 0.1);
    const now = w.shot();
    w.stage.update(w.plan());
    w.stage.hold(step, 0.1);
    out.moved = now !== w.shot();
    other.dispose();
    return out;
  });
  assert.ok(all.same);
  assert.deepEqual(all.kept, [all.step, 1]);
  assert.deepEqual(all.pictures, [true, true, true, true, true, true]);
  assert.ok(all.moved, "the way that was changed is seen");
  assert.deepEqual(problems, []);
  await page.close();
});

test("update leaves the camera and the reader's turn alone, whatever the step's view and number are", async () => {
  const { page, problems } = await open("side-table");
  const at = await page.evaluate(() => {
    const w = window;
    const { stage } = w;
    const out = {};
    const settled = () => {
      for (let i = 0; i < 30; i++) {
        stage.tick(0.1);
      }
      return w.camera();
    };
    stage.hold(2, 0.5);
    out.own = settled();
    stage.nudge(25, 5, 1.2);
    out.turned = settled();
    const seen = structuredClone(w.guide);
    seen.steps[2].view = { turn: 200, tilt: 50 };
    stage.update(w.plan(seen));
    out.updated = settled();
    stage.hold(2, 0.6);
    out.held = settled();
    seen.steps.unshift(structuredClone(seen.steps[0]));
    seen.steps[0] = { title: "New", text: "New" };
    stage.update(w.plan(seen), { step: 3 });
    out.step = stage.frame.step;
    out.inserted = settled();
    stage.home();
    out.home = settled();
    // Fewer steps than the one that is shown.
    seen.steps.length = 1;
    stage.update(w.plan(seen));
    out.last = stage.frame.step;
    return out;
  });
  assert.notDeepEqual(at.turned, at.own);
  assert.deepEqual(at.updated, at.turned);
  assert.deepEqual(at.held, at.turned);
  assert.equal(at.step, 3);
  assert.deepEqual(at.inserted, at.turned);
  assert.notDeepEqual(at.home, at.turned);
  assert.equal(at.last, 1);
  assert.deepEqual(problems, []);
  await page.close();
});

test("hold stands still, also out of a flight, and leaves the camera where it is asked to", async () => {
  const { page } = await open("tipper-truck");
  const out = await page.evaluate(() => {
    const w = window;
    const { stage } = w;
    const quiet = () => {
      const was = w.shot();
      stage.tick(0.4);
      return !stage.flying && w.shot() === was;
    };
    stage.show({ step: 0, time: 0 });
    stage.show({ step: 4, time: 0 });
    stage.tick(0.1);
    const flew = stage.flying;
    stage.hold(4, 0.7);
    const first = quiet();
    stage.nudge(40, 0);
    const before = w.camera();
    stage.hold(1, 0.3, true);
    const stayed = quiet() && JSON.stringify(w.camera()) === JSON.stringify(before);
    stage.hold(2, 0.3);
    return { flew, first, stayed, went: JSON.stringify(w.camera()) !== JSON.stringify(before) && quiet() };
  });
  assert.deepEqual(out, { flew: true, first: true, stayed: true, went: true });
  await page.close();
});

test("mark, project, partsAt, state and turning", async () => {
  const { page } = await open("side-table");
  const out = await page.evaluate(() => {
    const w = window;
    const { stage } = w;
    const last = w.guide.steps.length - 1;
    const glows = () => [...stage.ringed];
    stage.hold(last, Infinity);
    stage.tick(0);
    const group = Object.keys(w.guide.groups ?? {})[0];
    const [part] = [...stage.parts.keys()];
    stage.mark([group ?? part]);
    const marked = glows();
    const members = stage.timeline.members(group ?? part);
    stage.update(w.plan());
    const kept = glows();
    stage.mark([part]);
    const one = glows();
    stage.mark([]);
    const none = glows();

    const state = stage.state(last);
    const wrong = [];
    let hit = 0;
    for (const [name, s] of state) {
      if (!s.shown) {
        continue;
      }
      const middle = s.box.getCenter(new w.own.Vector3());
      const p = stage.project(middle);
      const all = stage.partsAt(p.x, p.y);
      // The nearest first: by where the ray meets each.
      const far = all.map((n) => stage.ray(p.x, p.y).intersectObject(stage.parts.get(n).mesh, false)[0].distance);
      if (far.some((x, i) => i && x < far[i - 1]) || new Set(all).size !== all.length) {
        wrong.push(name);
      }
      if (all[0] !== undefined && stage.at(p.x, p.y) !== all[0]) {
        wrong.push(`at ${name}`);
      }
      hit += all.includes(name) && all.length > 1 ? 1 : 0;
    }

    const step = w.guide.steps.findIndex((s) => s.moves?.some((m) => Array.isArray(m.from)));
    const { what } = w.guide.steps[step].moves.find((m) => Array.isArray(m.from));
    const [name] = stage.timeline.members(what);
    const before = w.shot();
    const [a, b] = [stage.state(step, 0), stage.state(step)].map((s) => s.get(name).box.min.toArray());
    const table = stage.state(null);
    const apart = JSON.stringify(table.get(name).box) !== JSON.stringify(state.get(name).box);
    const untouched = w.shot() === before;
    return { marked, members, kept, one, none, part, wrong, hit, ways: a.some((x, i) => x !== b[i]), apart, untouched };
  });
  assert.ok(out.members.length);
  assert.deepEqual(out.marked.sort(), out.members.sort());
  assert.deepEqual(out.kept.sort(), out.members);
  assert.deepEqual(out.one, [out.part]);
  assert.deepEqual(out.none, []);
  assert.deepEqual(out.wrong, []);
  assert.ok(out.hit > 3, `${out.hit} parts were found under their middle with another one`);
  assert.ok(out.ways && out.apart);
  assert.ok(out.untouched, "asking for a state changes nothing in the picture");

  const camera = () =>
    page.evaluate(() => {
      window.stage.tick(0.1);
      return window.camera();
    });
  const drag = async () => {
    await page.mouse.move(200, 200);
    await page.mouse.down();
    await page.mouse.move(300, 220, { steps: 4 });
    await page.mouse.up();
  };
  const start = await camera();
  await page.evaluate(() => window.stage.turning(false));
  await drag();
  assert.deepEqual(await camera(), start);
  await page.evaluate(() => window.stage.turning(true));
  await drag();
  assert.notDeepEqual(await camera(), start);
  await page.close();
});

test("the layer is seen on the screen and in no picture", async () => {
  const { page } = await open("side-table");
  const out = await page.evaluate(() => {
    const w = window;
    const { stage, own } = w;
    const screen = () => {
      stage.redraw();
      stage.tick(0);
      return stage.renderer.domElement.toDataURL();
    };
    stage.hold(1, 0.5);
    const was = { screen: screen(), picture: w.shot() };
    const [part] = [...stage.parts.keys()];
    const portrait = stage.portrait([part], 96).toDataURL();
    const handle = new own.Mesh(new own.BoxGeometry(80, 80, 80), new own.MeshBasicMaterial({ color: "#ff00ff" }));
    stage.layer.add(handle);
    const seen = screen() !== was.screen;
    const clean = w.shot() === was.picture && stage.portrait([part], 96).toDataURL() === portrait;
    // The next tick has it again, though nothing else has changed.
    w.shot();
    stage.tick(0);
    const back = stage.renderer.domElement.toDataURL() !== was.screen;
    stage.update(w.plan());
    return { seen, clean, back, stays: stage.layer.children[0] === handle && screen() !== was.screen };
  });
  assert.deepEqual(out, { seen: true, clean: true, back: true, stays: true });
  await page.close();
});

for (const name of ["side-table", "tipper-truck"]) {
  test(`fifty updates leave nothing behind: ${name}`, async () => {
    const { page } = await open(name);
    const { sizes, objects, glue } = await page.evaluate(() => {
      const w = window;
      const { stage } = w;
      const steps = w.guide.steps
        .map((s, i) => (s.moves?.some((m) => Array.isArray(m.from)) ? i : -1))
        .filter((i) => i >= 0);
      const moments = stage.timeline.steps.flatMap((s, step) => [0.3, 0.7].map((k) => [step, s.length * k]));
      const round = () => {
        for (const [step, time] of moments) {
          stage.hold(step, time);
          stage.tick(0);
        }
        const { geometries, textures } = stage.renderer.info.memory;
        return [geometries, textures, stage.renderer.info.programs.length];
      };
      const count = () => {
        let n = 0;
        stage.scene.traverse(() => n++);
        return n;
      };
      stage.hold(null, 0);
      stage.tick(0);
      round();
      stage.update(w.plan(w.changed(steps[0])));
      const sizes = [round()];
      const objects = [count()];
      for (let i = 1; i <= 50; i++) {
        stage.update(w.plan(w.changed(steps[i % steps.length], 1 + i / 100)));
        stage.hold(...moments[i % moments.length]);
        stage.tick(0);
      }
      stage.update(w.plan(w.changed(steps[0])));
      sizes.push(round());
      objects.push(count());
      return { sizes, objects, glue: [w.planner.glue.size, w.plan().timeline.steps.flatMap((s) => s.runs).length] };
    });
    assert.deepEqual(sizes[1], sizes[0]);
    assert.equal(objects[1], objects[0]);
    assert.ok(glue[0] <= glue[1], "the planner remembers the last guide alone");
    await page.close();
  });
}

test("the view of the hand can be written into the guide, and is the same from there", async () => {
  const { page, problems } = await open("side-table");
  const all = await page.evaluate(() => {
    const w = window;
    const { stage } = w;
    stage.hold(1, 0);
    const own = stage.seen();
    const said = w.stage.timeline.steps[1].cues[0].view;
    stage.nudge(25, 12, 1.3);
    const seen = stage.seen();
    const before = w.camera();
    const guide = structuredClone(w.guide);
    guide.steps[1].view = seen;
    stage.update(w.plan(guide));
    stage.hold(1, 0);
    stage.home();
    stage.hold(1, 0);
    stage.settle();
    return { own, said, seen, before, after: w.camera(), nothing: w.make(w.guide).seen() };
  });
  assert.deepEqual([all.own.turn, all.own.tilt], [all.said.turn, all.said.tilt]);
  assert.equal(all.own.zoom, all.said.zoom);
  assert.equal(all.seen.zoom, Math.round((all.said.zoom ?? 1) * 130) / 100);
  all.after.forEach((x, i) => assert.ok(Math.abs(x - all.before[i]) < 0.02 * Math.max(1, Math.abs(x)), `${i}: ${x}`));
  assert.equal(all.nothing, null);
  assert.deepEqual(problems, []);
  await page.close();
});

test("what a step brings has a line round it at its end, not in the next step, and only if the guide asks for it", async () => {
  const { page, problems } = await open("shelf-hook");
  const all = await page.evaluate(() => {
    const w = window;
    /** How many pixels of the picture have the colour of the line. */
    const line = (stage, step) => {
      stage.hold(step, step === null ? 0 : 99);
      const from = stage.picture();
      const canvas = Object.assign(document.createElement("canvas"), { width: from.width, height: from.height });
      const pen = canvas.getContext("2d");
      pen.drawImage(from, 0, 0);
      const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) {
        n += Math.abs(data[i] - 11) + Math.abs(data[i + 1] - 99) + Math.abs(data[i + 2] - 229) < 12 ? 1 : 0;
      }
      return n;
    };
    const guide = structuredClone(w.guide);
    guide.steps.splice(1, 0, { title: "Look at it" });
    const without = line(w.make(guide), 0);
    const own = w.make({ ...guide, outline: "new" });
    return { without, first: line(own, null), end: line(own, 0), next: line(own, 1), again: line(own, 0) };
  });
  assert.equal(all.without, 0);
  assert.equal(all.first, 0);
  assert.ok(all.end > 200, `${all.end} pixels`);
  assert.equal(all.next, 0);
  assert.equal(all.again, all.end);
  assert.deepEqual(problems, []);
  await page.close();
});

test("the line round a marked part is seen through what hides it, and is gone with the mark", async () => {
  const { page, problems } = await open("side-table");
  const out = await page.evaluate(() => {
    const { stage, shot } = window;
    stage.hold(window.guide.steps.length - 1, Infinity);
    const before = shot();
    // A dowel inside the finished table: nothing of it is seen from anywhere.
    stage.mark(["dowel-top-front-left"]);
    shot(); // the very first one may be a rounding off
    const marked = shot();
    // Larger, and small again: nothing of the larger one stays beside it.
    stage.mark(["leg-front-left"]);
    shot();
    stage.mark(["dowel-top-front-left"]);
    const again = shot() === marked;
    stage.mark([]);
    return { seen: marked !== before, again, gone: shot() === before };
  });
  assert.deepEqual(out, { seen: true, again: true, gone: true });
  assert.deepEqual(problems, []);
  await page.close();
});
