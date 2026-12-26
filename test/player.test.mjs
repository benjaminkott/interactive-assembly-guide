/** The player in a real browser. GUIDE_SHOTS=<folder> keeps a picture of every page. */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { object, threeMf } from "./model-files.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const cli = join(root, "dist/cli.js");
const dir = mkdtempSync(join(tmpdir(), "guide-"));
const shots = process.env.GUIDE_SHOTS;
/** The port that was free for this run. */
let port;
let browser;
let server;
before(async () => {
  server = spawn(process.execPath, [cli, "serve", bilingual(), "--port", "0"], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  const said = await new Promise((r) => server.stdout.once("data", r));
  [, port] = /localhost:(\d+)/.exec(said);
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
});
after(async () => {
  await browser?.close();
  server?.kill();
  rmSync(dir, { recursive: true });
});

async function open(url, options = {}) {
  const page = await browser.newPage({ viewport: { width: 1360, height: 820 }, locale: "en-GB", ...options });
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/favicon/.test(m.location().url) && problems.push(m.text()));
  await page.goto(url);
  await page.locator("assembly-guide canvas").waitFor();
  return { page, problems, guide: page.locator("assembly-guide"), title: page.locator("assembly-guide h2") };
}
const single = (name, from = "examples") => {
  const f = join(dir, `${name}.html`);
  assert.equal(spawnSync(process.execPath, [cli, "build", join(root, from, name), "--single", f]).status, 0);
  return `file://${f}`;
};
/** The shelf hook with German beside English; the examples are in English only. */
function bilingual() {
  const folder = join(dir, "bilingual");
  cpSync(join(root, "examples/shelf-hook"), folder, { recursive: true });
  cpSync(join(root, "test/fixtures/shelf-hook.en-de.json"), join(folder, "guide.json"));
  return folder;
}
const shot = async (page, name) => {
  if (shots) {
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(shots, `${name}.png`) });
  }
};

test("buttons, keys, dots and the address lead through the steps", async () => {
  const { page, problems, title } = await open(`http://localhost:${port}/`);
  assert.equal(await title.textContent(), "What you need");
  await page.getByRole("button", { name: "Start" }).click();
  assert.equal(await title.textContent(), "Screw the plate on");
  assert.match(page.url(), /#step-1$/);
  await page.keyboard.press("ArrowRight");
  assert.equal(await title.textContent(), "Turn the hook in");
  await page.keyboard.press("ArrowRight");
  assert.equal(await title.textContent(), "Done");
  assert.match(page.url(), /#step-end$/);
  await page.keyboard.press("ArrowRight");
  assert.equal(await title.textContent(), "Done");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await title.textContent(), "Turn the hook in");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await title.textContent(), "Screw the plate on");
  await page.getByRole("button", { name: "2: Turn the hook in" }).click();
  await page.reload();
  await page.locator("assembly-guide canvas").waitFor();
  assert.equal(await title.textContent(), "Turn the hook in");
  assert.deepEqual(problems, []);
  await page.close();
});
test("a step plays by itself and can be stopped at a moment", async () => {
  const { page, guide } = await open(`http://localhost:${port}/#step-1`);
  const share = () => page.locator("assembly-guide bk-input-slider").evaluate((s) => s.value);
  const a = await share();
  await page.waitForTimeout(1200);
  assert.ok((await share()) > a);
  await guide.evaluate((g) => g.seek(0.5));
  await page.waitForTimeout(300);
  assert.equal(await share(), 0.5);
  await page.close();
});
test("German, on a phone, with nothing cut off at the side", async () => {
  const { page, title } = await open(`http://localhost:${port}/#step-2`, {
    locale: "de-DE",
    viewport: { width: 390, height: 844 },
  });
  assert.equal(await title.textContent(), "Haken eindrehen");
  await page.getByRole("button", { name: "Weiter" }).click();
  assert.equal(await title.textContent(), "Fertig");
  assert.ok(await page.getByRole("button", { name: "Von vorn" }).isVisible());
  await page.keyboard.press("ArrowLeft");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator("assembly-guide").evaluate((g) => g.seek(0.45));
  await shot(page, "hook-phone");
  await page.close();
});
test("less motion shows the finished step at once", async () => {
  const { page } = await open(`http://localhost:${port}/#step-1`, { reducedMotion: "reduce" });
  assert.equal(await page.locator("assembly-guide bk-input-slider").evaluate((s) => s.value), 1);
  await page.close();
});
/** The hook with a second one to choose, which stands beside the product in the last step. */
function withSpare() {
  const folder = join(dir, "spare");
  const file = join(folder, "guide.json");
  cpSync(join(root, "examples/shelf-hook"), folder, { recursive: true });
  const g = JSON.parse(readFileSync(file, "utf8"));
  const hook = g.parts.hook;
  g.parts.spare = { ...hook, name: "Other hook", optional: true };
  const shown = Object.keys(g.parts).filter((n) => n !== "spare");
  g.steps.push({ title: "The other hook", show: [...shown, "spare"], set: { spare: [-60, 0, 0] } });
  writeFileSync(file, JSON.stringify(g));
  const out = join(dir, "spare.html");
  assert.equal(spawnSync(process.execPath, [cli, "build", folder, "--single", out]).status, 0);
  return `file://${out}`;
}
test("a jump moves nothing through the picture: each part and the camera are where the old page or the new one has them", async () => {
  const { page, problems, guide } = await open(withSpare());
  const seen = await guide.evaluate(async (g) => {
    const rests = () => {
      while (g.advance(0.1)) {}
    };
    const state = () =>
      [...g.stage.parts]
        .filter(([, p]) => p.mesh.visible)
        .map(([n, p]) => [n, p.mesh.matrix.elements.map((x) => Math.round(x * 100)).join()])
        .concat([
          [
            "camera",
            g.stage.camera.position
              .toArray()
              .map((x) => Math.round(x * 10))
              .join(),
          ],
        ]);
    const go = async (n) => {
      g.step = n;
      await g.updateComplete;
    };
    const last = g.count;
    const out = [];
    for (const [from, to] of [
      [last, 0],
      [last, 1],
      [0, last],
      [1, last],
      [0, 1],
      [1, 0],
    ]) {
      await go(from);
      rests();
      const old = new Map(state());
      await go(to);
      g.playing = false;
      const now = new Map(state());
      let blended = false;
      const wrong = [];
      for (let i = 0; i < 14; i++) {
        g.advance(0.05);
        blended ||= g.fading.now < 1;
        for (const [n, at] of state()) {
          if (at !== now.get(n) && at !== old.get(n)) {
            wrong.push(n);
          }
        }
      }
      out.push({ way: `${from} to ${to}`, blended, wrong, left: g.renderRoot.querySelectorAll("canvas.left").length });
    }
    // From one step to the next: what comes appears where it stands.
    await go(last - 1);
    rests();
    await go(last);
    const at = g.stage.parts.get("spare").mesh;
    const places = new Set();
    const shares = [];
    for (let i = 0; i < 14; i++) {
      g.advance(0.05);
      places.add(at.matrix.elements[12]);
      shares.push(at.material.opacity);
    }
    return { out, places: [...places], shares };
  });
  for (const o of seen.out) {
    assert.deepEqual(o, { way: o.way, blended: true, wrong: [], left: 0 });
  }
  assert.deepEqual(seen.places, [-60]);
  assert.ok(seen.shares[0] < 0.2 && seen.shares.at(-1) === 1, String(seen.shares));
  assert.deepEqual(problems, []);
  await page.close();
});
test("less motion: a jump stands at once, and the table has what is optional beside the rest", async () => {
  const { page, guide } = await open(withSpare(), { reducedMotion: "reduce" });
  const seen = await guide.evaluate(async (g) => {
    const go = async (n) => {
      g.step = n;
      await g.updateComplete;
      return [g.stage.flying, g.fading.now];
    };
    const ways = [await go(3), await go(0), await go(2), await go(3), await go(0)];
    g.advance(0.01);
    const box = (n) => {
      const b = g.stage.parts.bounds([n], g.stage.now);
      return { min: b.min.toArray(), max: b.max.toArray() };
    };
    return {
      ways,
      spare: box("spare"),
      others: [...g.stage.parts.keys()].filter((n) => n !== "spare" && g.stage.parts.get(n).mesh.visible).map(box),
    };
  });
  for (const w of seen.ways) {
    assert.deepEqual(w, [false, 1]);
  }
  for (const o of seen.others) {
    assert.ok(
      [0, 1, 2].some((k) => o.min[k] > seen.spare.max[k] || o.max[k] < seen.spare.min[k]),
      JSON.stringify([o, seen.spare]),
    );
  }
  assert.equal(
    await page.locator("assembly-guide .list bk-checkbox", { hasText: "Other hook" }).textContent(),
    "Other hook (optional)",
  );
  await page.close();
});
test("the server gives out the guide's folder and nothing else", async () => {
  for (const p of [
    "/guide/../../package.json",
    "/guide/%2e%2e/%2e%2e/package.json",
    "/package.json",
    "/guide/none.stl",
  ]) {
    assert.equal((await fetch(`http://localhost:${port}${p}`)).status, 404, p);
  }
});
test("one page opens from the disk, and every step of the tipper truck draws", async () => {
  const { page, problems, guide } = await open(single("tipper-truck"));
  await page.waitForTimeout(1600);
  await shot(page, "truck-0");
  const n = await guide.evaluate((g) => g.count + 2);
  assert.equal(n, 14, "the table, twelve steps and the end");
  for (let i = 1; i < n; i++) {
    await guide.evaluate(async (g, i) => {
      g.step = i;
      await g.updateComplete;
      g.seek(0.4);
    }, i);
    await page.waitForFunction(() => !document.querySelector("assembly-guide").stage.flying);
    const over = [];
    for (const t of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
      await guide.evaluate((g, t) => g.seek(t), t);
      await page.waitForFunction(() => !document.querySelector("assembly-guide").stage.flying);
      over.push(await guide.evaluate((g) => g.stage.overflow()));
    }
    assert.ok(Math.max(...over) <= 0, `step ${i} reaches over the edge: ${over}`);
    await guide.evaluate((g) => g.seek(0.4));
    await shot(page, `truck-${i}`);
  }
  assert.deepEqual(problems, []);
  await page.close();
});
test("the timeline stays as it was built, whatever is shown: also with glue that has no place", async () => {
  const folder = join(dir, "lost-glue");
  cpSync(join(root, "examples/side-table"), folder, { recursive: true });
  const guide = JSON.parse(readFileSync(join(folder, "guide.json"), "utf8"));
  guide.steps.flatMap((s) => s.moves ?? []).findLast((m) => m.glue).glue = { at: [[0, 0, 5000]] };
  writeFileSync(join(folder, "guide.json"), JSON.stringify(guide));
  const out = join(dir, "lost-glue.html");
  assert.equal(spawnSync(process.execPath, [cli, "build", folder, "--single", out]).status, 0);
  const { page, guide: player } = await open(`file://${out}`, { reducedMotion: "reduce" });
  const { first, played, last } = await player.evaluate(async (g) => {
    const read = () =>
      g.loaded.timeline.steps.map((s) => ({
        length: s.length,
        runs: s.runs.map((r) => [r.from, r.to, Boolean(r.glue)]),
        cues: s.cues.map((c) => [c.from, c.view]),
      }));
    const first = JSON.stringify(read());
    const played = [];
    for (let step = 1; step <= g.count + 1; step++) {
      g.step = step;
      await g.updateComplete;
      g.settle();
      // The player, the sheet and the film go by these.
      for (const { share } of g.moments(step)) {
        g.seek(share);
        g.advance(0);
      }
      played.push(g.length);
    }
    return { first, played, last: JSON.stringify(read()) };
  });
  assert.equal(last, first);
  assert.deepEqual(
    played,
    JSON.parse(first).map((s) => s.length),
  );
  await page.close();
});

test("glue for equal parts lies at every place until the last of them is there", async () => {
  const folder = join(dir, "glued");
  const out = join(dir, "glued.html");
  const parts = {
    plate: {
      name: "Plate",
      box: [
        [0, 0, 0],
        [100, 40, 10],
      ],
    },
  };
  mkdirSync(folder);
  for (const [i, x] of [10, 40, 70].entries()) {
    parts[`block ${i + 1}`] = {
      name: "Block",
      box: [
        [x, 10, 10],
        [x + 20, 30, 25],
      ],
    };
  }
  const move = { what: "block 1", from: [0, 0, 40], end: "glue", again: ["block 2", "block 3"] };
  writeFileSync(
    join(folder, "guide.json"),
    JSON.stringify({
      format: "assembly-guide",
      version: 1,
      title: "T",
      supplies: [{ name: "Glue" }],
      parts,
      steps: [{ title: "x", text: "y", moves: [move], show: Object.keys(parts) }],
    }),
  );
  assert.equal(spawnSync(process.execPath, [cli, "build", folder, "--single", out]).status, 0);
  const { page, problems, guide } = await open(`file://${out}#step-1`, { reducedMotion: "reduce" });
  const seen = await guide.evaluate(async (g) => {
    await g.updateComplete;
    g.settle();
    const { runs, length } = g.loaded.timeline.steps[0];
    const films = (t) => {
      g.seek(t / length);
      g.advance(0);
      return [...g.stage.glue.look.films.values()].filter((f) => f.group.visible).length;
    };
    return [films(runs[0].glue.to), ...runs.map((r) => films((r.from + r.to) / 2)), films(length)];
  });
  assert.deepEqual(seen, [3, 3, 3, 3, 0]);
  // On paper the count is one line, as on the screen.
  const written = await guide.evaluate(async (g) => {
    const all = new Set();
    const own = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, ...at) {
      all.add(t);
      own.call(this, t, ...at);
    };
    try {
      await g.sheet();
    } finally {
      CanvasRenderingContext2D.prototype.fillText = own;
    }
    return [...all];
  });
  assert.ok(written.includes("3 ×"), written.join("|"));
  assert.deepEqual(problems, []);
  await page.close();
});
/** Goes to a moment and draws it at once, with its words and marks: a busy computer draws the next picture late. */
const seek = (guide, share) =>
  guide.evaluate((g, k) => {
    g.seek(k);
    g.advance(0);
  }, share);
test("insert, push, click: each says its word, a mark stays on its part", async () => {
  const { page, problems, guide } = await open(single("tipper-truck"), { reducedMotion: "reduce" });
  const word = async (s, share) => {
    await seek(guide, share);
    return page.locator(`assembly-guide ${s}.on`).allTextContents();
  };
  await guide.evaluate(async (g) => {
    g.step = 8;
    await g.updateComplete;
  });
  const m = await guide.evaluate((g) => g.moments(8));
  assert.deepEqual(await word(".doing", m[1].share), []);
  assert.deepEqual(await word(".doing", m[2].share), ["Insert"]);
  assert.deepEqual(await word(".doing", m[3].share), ["Push"]);
  assert.deepEqual(await word(".badge", m[4].share), ["Click"]);
  assert.deepEqual(await word(".doing", m[4].share), []);
  assert.deepEqual(problems, []);
  await page.close();
  const hook = await open(`http://localhost:${port}/#step-2`, { reducedMotion: "reduce" });
  const spot = () =>
    hook.page.locator("assembly-guide .mark.on").evaluate((e) => [parseFloat(e.style.left), parseFloat(e.style.top)]);
  await seek(hook.guide, 0);
  const a = await spot();
  await seek(hook.guide, 1);
  const b = await spot();
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 5);
  await hook.page.close();
});
test("a part that is fed has its arrow at the end that is seen, and keeps it when the reader turns the view", async () => {
  const { page, guide } = await open(single("tipper-truck"), { reducedMotion: "reduce" });
  /** Where the arrow of a moment begins and ends along the truck, front to back; `turn` turns the view first. */
  const arrow = (step, what, turn = 0) =>
    guide.evaluate(
      async (g, [step, what, turn]) => {
        g.step = step;
        await g.updateComplete;
        g.settle();
        const run = g.loaded.timeline.steps[step - 1].runs[0];
        const s = run.ways[0].stretches.find((s) => s.do === what);
        g.seek((run.from + s.from + 0.5) / g.length);
        g.stage.nudge(turn, 0);
        g.advance(0);
        const own = g.stage.arrows.signs[0];
        return [own[0].y, own.at(-1).y];
      },
      [step, what, turn],
    );
  const into = await arrow(6, "push");
  const opened = await arrow(11, "Open");
  const cover = await arrow(11, "Cover");
  // Into the bed, which is see-through there, the front end leads the way to the front.
  assert.ok(into[1] < into[0] && into[0] < 80, `into the bed: ${into}`);
  // The front end runs back under the floor; the handle is seen, and it goes to the front.
  assert.ok(opened[1] < opened[0], `open: ${opened}`);
  assert.ok(cover[1] > cover[0], `cover: ${cover}`);
  await arrow(6, "push");
  const turned = await arrow(11, "Open", 180);
  assert.ok(turned[1] < turned[0], `open, turned: ${turned}`);
  await page.close();
});

test("the words stand beside what moves, in every step", async () => {
  const { page, guide } = await open(single("tipper-truck"), { reducedMotion: "reduce" });
  const n = await guide.evaluate((g) => g.count + 2);
  let seen = 0;
  for (let i = 1; i < n; i++) {
    await guide.evaluate(async (g, i) => {
      g.step = i;
      await g.updateComplete;
    }, i);
    for (const { share } of await guide.evaluate((g, i) => g.moments(i), i)) {
      await guide.evaluate(async (g, t) => {
        g.seek(t);
        for (let i = 0; i < 3; i++) {
          await new Promise(requestAnimationFrame);
        }
      }, share);
      const covered = await guide.evaluate((g) => {
        const s = g.stage;
        const o = s.overlay();
        const host = g.renderRoot.querySelector(".stage");
        const out = [];
        for (const [q, w] of [
          [".badge", o.end],
          [".doing", o.doing],
        ]) {
          if (!w) {
            continue;
          }
          const e = host.querySelector(q);
          const a = {
            l: e.offsetLeft / host.clientWidth,
            t: e.offsetTop / host.clientHeight,
            r: (e.offsetLeft + e.offsetWidth) / host.clientWidth,
            b: (e.offsetTop + e.offsetHeight) / host.clientHeight,
          };
          out.push(w.rooms[0].some((r) => a.l < r.right && a.r > r.left && a.t < r.bottom && a.b > r.top));
        }
        return out;
      });
      seen += covered.length;
      assert.ok(!covered.includes(true), `step ${i} at ${share}`);
    }
  }
  assert.ok(seen > 10);
  await page.close();
});
/** What is wrong with the arrows at every moment of a guide: outside the picture, longer or shorter than they may be, more than one for a movement. */
const arrows = (guide, zoom) =>
  guide.evaluate(async (g, zoom) => {
    const wrong = [];
    let seen = 0;
    for (const s of g.loaded.guide.steps) {
      if (zoom) {
        s.view = { turn: 30, tilt: 20, zoom, on: [s.moves?.[0]?.what].filter(Boolean) };
      }
    }
    for (let step = 1; step <= g.count; step++) {
      if (zoom) {
        for (const c of g.loaded.timeline.steps[step - 1].cues) {
          c.view = { ...c.view, zoom, on: g.loaded.guide.steps[step - 1].view.on };
        }
      }
      g.step = step;
      await g.updateComplete;
      g.settle();
      const { clientWidth: w, clientHeight: h } = g.renderRoot.querySelector(".stage");
      const s = Math.min(1.25, Math.max(0.72, Math.min(w, h) / 640));
      for (const { share } of g.moments(step)) {
        g.seek(share);
        g.advance(0);
        const { arrows } = g.stage.overlay();
        const run = g.loaded.timeline.steps[step - 1].runs.find(
          (r) => g.time >= r.from - 0.3 && g.time < r.to + (r.glue ? r.still : 0),
        );
        if (arrows.length > (run?.ways.reduce((n, w) => n + (w.stretches[0].places[0].bent ? 2 : 1), 0) ?? 0)) {
          wrong.push(`${step} at ${share}: ${arrows.length} arrows`);
        }
        for (const a of arrows) {
          seen++;
          let long = 0;
          a.forEach((p, i) => {
            if (i) {
              long += Math.hypot((p.x - a[i - 1].x) * w, (p.y - a[i - 1].y) * h);
            }
            if (p.x * w < 12 * s || p.y * h < 12 * s || (1 - p.x) * w < 12 * s || (1 - p.y) * h < 12 * s) {
              wrong.push(`${step} at ${share}: outside`);
            }
          });
          if (long > 290 * s || long < 15 * s) {
            wrong.push(`${step} at ${share}: ${Math.round(long)} long`);
          }
        }
      }
    }
    return { wrong, seen };
  }, zoom);
test("an arrow stays inside the picture and between its limits, in close-ups, on a phone and in the dark too", async () => {
  const truck = single("tipper-truck");
  await Promise.all(
    [
      [undefined, {}],
      [2.5, {}],
      [undefined, { viewport: { width: 390, height: 844 }, colorScheme: "dark" }],
    ].map(async ([zoom, more]) => {
      for (const url of [truck, `http://localhost:${port}/`]) {
        const { page, problems, guide } = await open(url, { reducedMotion: "reduce", ...more });
        const { wrong, seen } = await arrows(guide, zoom);
        assert.deepEqual(wrong, [], `${url} ${zoom}`);
        assert.ok(seen > (zoom ? 0 : 3), String(seen));
        assert.deepEqual(problems, []);
        await page.close();
      }
    }),
  );
});
test("the arrow of a part that is fed round a corner follows the end that leads", async () => {
  const { page, guide } = await open(`${single("tipper-truck")}#step-6`, { reducedMotion: "reduce" });
  const ways = await guide.evaluate(async (g) => {
    await g.updateComplete;
    g.settle();
    const { clientWidth: w, clientHeight: h } = g.renderRoot.querySelector(".stage");
    const out = [];
    // The tarp is lifted from the table before it is fed in.
    const { runs, length } = g.stage.timeline.steps[5];
    const fed = (runs[0].from + runs[0].ways[0].stretches[1].from) / length;
    for (let share = fed + 0.02; share < 1; share += 0.02) {
      g.seek(share);
      g.advance(0);
      const [a] = g.stage.overlay().arrows;
      if (a) {
        out.push({ x: (a.at(-1).x - a[0].x) * w, y: (a.at(-1).y - a[0].y) * h });
      }
    }
    return out;
  });
  assert.ok(ways.length > 2, String(ways.length));
  const first = ways[0];
  const last = ways.at(-1);
  assert.ok(first.y > 0 && Math.abs(first.x) > 0.25 * first.y, JSON.stringify(first));
  assert.ok(last.y > 0 && Math.abs(last.x) < 0.1 * last.y, JSON.stringify(last));
  await page.close();
});
test("the player speaks the guide's language: a German browser gets English buttons beside English texts, and a page may bring its own words", async () => {
  const { page, title } = await open(single("tipper-truck"), { locale: "de-DE" });
  assert.equal(await title.textContent(), "What you need");
  await page.close();
  const own = await open(`http://localhost:${port}/`, { locale: "de-DE" });
  assert.equal(await own.title.textContent(), "Was du brauchst");
  assert.equal(await own.page.evaluate(() => document.documentElement.lang), "de-DE");
  await own.page.evaluate(async () => {
    const { translate } = await import("/assembly-guide.js");
    const g = document.querySelector("assembly-guide");
    translate("fr", { overview: "Ce qu'il vous faut" });
    g.lang = "fr";
    await g.updateComplete;
  });
  assert.equal(await own.title.textContent(), "Ce qu'il vous faut");
  await own.page.close();
});
test("a turn shows its direction as the reader sees it, from both sides", async () => {
  const { page, guide } = await open(`http://localhost:${port}/#step-2`, { reducedMotion: "reduce" });
  const word = async () => {
    await page.waitForTimeout(400);
    return page.locator("assembly-guide .doing.turning.on").textContent();
  };
  await guide.evaluate((g) => g.seek(g.moments(2)[2].share));
  assert.equal(await word(), "↺ Turn 90°");
  await guide.evaluate((g) => {
    const c = g.stage.camera.position;
    c.y = -c.y;
    g.stage.stale = true;
  });
  assert.equal(await word(), "↻ Turn 90°");
  await page.close();
});
test("the look follows @bk2k/ui: accent, corners and theme, in the picture too", async () => {
  const { page, problems, guide } = await open(`http://localhost:${port}/#step-1`, { reducedMotion: "reduce" });
  const look = () =>
    guide.evaluate((g) => {
      const b = g.renderRoot.querySelector("bk-button.next").shadowRoot.querySelector("button");
      const s = getComputedStyle(b);
      return {
        arrow: g.stage.accent,
        button: s.background,
        corner: s.borderRadius,
        paper: getComputedStyle(g).backgroundColor,
      };
    });
  const before = await look();
  await page.evaluate(() => {
    document.documentElement.style.cssText = "--bk-accent:#0a7d33;--bk-radius-scale:0";
    document.documentElement.dataset.theme = "dark";
  });
  await page.waitForTimeout(700);
  const after = await look();
  for (const k of ["arrow", "button", "corner", "paper"]) {
    assert.notEqual(before[k], after[k], k);
  }
  assert.equal(after.corner, "0px");
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(after.arrow.slice(i, i + 2), 16));
  assert.ok(g > r && g > b, after.arrow);
  assert.deepEqual(problems, []);
  await page.close();
});
test("a broken guide says what is wrong", async () => {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${port}/`);
  await page.locator("assembly-guide").evaluate((g) => {
    g.src = "guide/none.json";
  });
  await page.locator("assembly-guide [role=alert]").waitFor();
  assert.match(await page.locator("assembly-guide [role=alert]").textContent(), /404/);
  await page.close();
});
test("the parts list is ticked off, and the ticks are there after a reload", async () => {
  const { page } = await open(`http://localhost:${port}/`);
  const box = page.getByRole("checkbox", { name: "Hook" });
  assert.equal(await page.locator("assembly-guide bk-checkbox").count(), 4);
  assert.equal(await page.getByRole("checkbox", { name: "Screw 4 × 20 × 2" }).count(), 1);
  await box.check();
  await page.reload();
  await page.locator("assembly-guide canvas").waitFor();
  assert.ok(await box.isChecked());
  await box.uncheck();
  assert.equal(await page.evaluate(() => localStorage.length), 0);
  await page.close();
});
test("a part lies wholly inside its picture, a round one too", async () => {
  const { page, problems, guide } = await open(`http://localhost:${port}/`);
  const rooms = await guide.evaluate(async (g) =>
    Object.fromEntries(
      await Promise.all(
        [...g.stage.parts.keys()].map(async (id) => {
          const size = 160;
          const image = new Image();
          image.src = g.portrait(id, size);
          await image.decode();
          const pen = Object.assign(document.createElement("canvas"), { width: size, height: size }).getContext("2d");
          pen.drawImage(image, 0, 0);
          const { data } = pen.getImageData(0, 0, size, size);
          let room = size;
          for (let i = 0; i < size * size; i++) {
            if (data[4 * i + 3]) {
              const x = i % size;
              const y = Math.floor(i / size);
              room = Math.min(room, x, y, size - 1 - x, size - 1 - y);
            }
          }
          return [id, room];
        }),
      ),
    ),
  );
  for (const [id, room] of Object.entries(rooms)) {
    assert.ok(room >= 5 && room <= 14, `${id}: ${room} of 160 pixels are left at the nearest edge`);
  }
  assert.deepEqual(problems, []);
  await page.close();
});
test("a part shows the same side in the light and in the dark look", async () => {
  // Which pixels a part covers says from where it is seen, whatever its colours are.
  const covered = async (name, colorScheme) => {
    const { page, problems, guide } = await open(single(name), { colorScheme });
    const own = await guide.evaluate(async (g) => {
      const size = 80;
      const all = {};
      for (const id of g.stage.parts.keys()) {
        const image = new Image();
        image.src = g.portrait(id, size);
        await image.decode();
        const pen = Object.assign(document.createElement("canvas"), { width: size, height: size }).getContext("2d");
        pen.drawImage(image, 0, 0);
        const { data } = pen.getImageData(0, 0, size, size);
        all[id] = Array.from({ length: size * size }, (_, i) => Number(data[4 * i + 3] > 127)).join("");
      }
      return { all, ink: getComputedStyle(g).getPropertyValue("color") };
    });
    assert.deepEqual(problems, []);
    await page.close();
    return own;
  };
  for (const name of ["shelf-hook", "toy-harbour"]) {
    const [light, dark] = [await covered(name, "light"), await covered(name, "dark")];
    assert.notEqual(light.ink, dark.ink, "the two looks are there");
    const other = Object.keys(light.all).filter((id) => light.all[id] !== dark.all[id]);
    assert.deepEqual(other, [], `${name}: seen from another side in the dark`);
  }
});
test("the same part has the same colour from whichever side it is seen", async () => {
  const { page, problems, guide } = await open(single("side-table"));
  // The same screw, the other way round in the product: one is seen from the left, one from the right.
  const [one, other] = await guide.evaluate((g) =>
    ["screw-upper-front-left", "screw-upper-back-left"].map((id) => {
      const size = 80;
      const { data } = g.stage.portrait([id], size).getContext("2d").getImageData(0, 0, size, size);
      const solid = Array.from({ length: size * size }, (_, i) => 4 * i).filter((i) => data[i + 3] === 255);
      return [0, 1, 2].map((c) => solid.reduce((sum, i) => sum + data[i + c], 0) / solid.length);
    }),
  );
  const apart = Math.max(...one.map((c, i) => Math.abs(c - other[i])));
  assert.ok(apart < 5, `${one.map(Math.round)} and ${other.map(Math.round)}`);
  assert.deepEqual(problems, []);
  await page.close();
});
test("a screw shows the end the tool goes into, and a part not the side it lies on", async () => {
  const { page, problems, guide } = await open(single("side-table"));
  const other = await guide.evaluate(async (g) => {
    const size = 80;
    const outline = async (id) => {
      const image = new Image();
      image.src = g.portrait(id, size);
      await image.decode();
      const pen = Object.assign(document.createElement("canvas"), { width: size, height: size }).getContext("2d");
      pen.drawImage(image, 0, 0);
      return pen.getImageData(0, 0, size, size).data.filter((_, i) => i % 4 === 3);
    };
    const share = (x, y) => x.filter((v, i) => v > 127 !== y[i] > 127).length / x.filter((v) => v > 127).length;
    const cam = await outline("cam-front-right");
    delete g.stage.timeline.guide.parts["cam-front-right"].down;
    return {
      // The same screw the other way round in the product, which shows most of its shape from the head.
      screw: share(await outline("screw-upper-front-left"), await outline("screw-upper-back-left")),
      // Without its "down" the cam shows the side with more shape, where the tool does not go in.
      cam: share(cam, await outline("cam-front-right")),
    };
  });
  assert.ok(other.screw < 0.05, `screw: ${other.screw}`);
  assert.ok(other.cam > 0.1, `cam: ${other.cam}`);
  assert.deepEqual(problems, []);
  await page.close();
});
test("a step shows its parts, each in a picture of its own, and choosing one marks it on the stage", async () => {
  const { page, problems } = await open(`http://localhost:${port}/#step-1`, { reducedMotion: "reduce" });
  const tiles = page.locator("assembly-guide .tile");
  await page.waitForFunction(() => {
    const p = [...document.querySelector("assembly-guide").renderRoot.querySelectorAll(".tile .pic")];
    return p.length && p.every((x) => x.querySelector("img")?.complete);
  });
  assert.deepEqual(
    await tiles.evaluateAll((all) =>
      all.map((t) =>
        [...t.childNodes]
          .filter((n) => n.nodeType === 3)
          .map((n) => n.data)
          .join("")
          .replace(/\s+/g, " ")
          .trim(),
      ),
    ),
    ["Plate", "Screw 4 × 20 × 2"],
  );
  const drawn = await tiles.locator("img").evaluateAll((all) =>
    all.map((i) => {
      const c = Object.assign(document.createElement("canvas"), { width: i.naturalWidth, height: i.naturalHeight });
      const p = c.getContext("2d");
      p.drawImage(i, 0, 0);
      const { data } = p.getImageData(0, 0, c.width, c.height);
      let n = 0;
      for (let k = 3; k < data.length; k += 4) {
        n += data[k] > 128;
      }
      return { wide: i.clientWidth, share: n / (c.width * c.height) };
    }),
  );
  for (const { wide, share } of drawn) {
    assert.ok(wide >= 96, String(wide));
    assert.ok(share > 0.03 && share < 0.95, String(share));
  }
  await tiles.first().focus();
  await page.keyboard.press("Enter");
  assert.equal(await tiles.first().getAttribute("aria-pressed"), "true");
  await page.keyboard.press("Enter");
  assert.equal(await tiles.first().getAttribute("aria-pressed"), "false");
  assert.deepEqual(problems, []);
  await page.close();
});
test("in a group that stands turned over, every arrow goes the way its part goes", async () => {
  const { page, problems, guide } = await open(single("flipped", "test/fixtures"), { reducedMotion: "reduce" });
  const seen = await guide.evaluate(async (g) => {
    const out = [];
    const { stage } = g;
    const { timeline } = stage;
    for (const [i, plan] of timeline.steps.entries()) {
      g.step = i + 1;
      await g.updateComplete;
      for (const run of plan.runs) {
        for (const s of run.ways[0].stretches) {
          for (const k of [0.35, 0.5, 0.6]) {
            const time = run.from + s.from + (s.to - s.from) * k;
            g.seek(time / plan.length);
            stage.settle();
            stage.tick(0);
            // The seat never moves by itself: seen from it, a part moves by its own way alone.
            const at = (part, t) => {
              const all = timeline.matrices(i, t);
              const m = all.get(part).clone();
              return part === "seat" ? m : all.get("seat").clone().invert().multiply(m);
            };
            const ways = run.ways.map((w) => {
              const part = w.what === "stool" ? "seat" : w.what;
              const home = timeline.matrices(i, time).get("seat").clone().invert();
              return {
                what: w.what,
                bends: Boolean(s.places[0].bent),
                by: at(part, time + 0.01).multiply(at(part, time).invert()),
                home: part === "seat" ? home.identity() : home,
              };
            });
            const arrows = stage.arrows.signs.map((points, n) => {
              const { what, bends, by, home } = ways[n];
              const own = points.map((p) => p.clone().applyMatrix4(home));
              const a = own[Math.floor(own.length / 2) - 1];
              const b = own[Math.floor(own.length / 2) + 1];
              return {
                what,
                bends,
                same: b
                  .clone()
                  .sub(a)
                  .normalize()
                  .dot(
                    a
                      .clone()
                      .add(b)
                      .multiplyScalar(0.5)
                      .applyMatrix4(by)
                      .sub(a.clone().add(b).multiplyScalar(0.5))
                      .normalize(),
                  ),
                from: own[0].toArray(),
                to: own.at(-1).toArray(),
              };
            });
            out.push({
              step: i + 1,
              k,
              ways: ways.length,
              arrows,
              word: g.renderRoot.querySelector(".doing.on")?.textContent ?? "",
            });
          }
        }
      }
    }
    return out;
  });
  for (const { step, k, ways, arrows } of seen) {
    if (step !== 4) {
      assert.equal(arrows.length, ways, `step ${step} at ${k}: an arrow for each way`);
    }
    // The arrow of a screw climbs along its axis more than the screw does.
    for (const a of arrows) {
      if (!a.bends) {
        assert.ok(
          a.same > (a.what === "screw" ? 0.5 : 0.99),
          `step ${step} at ${k}: the arrow of ${a.what} goes another way, ${a.same}`,
        );
      }
    }
  }
  const fed = seen.find((x) => x.step === 4).arrows[0];
  assert.ok(
    fed.to[0] < fed.from[0] - 5 && fed.to[1] > 20 && fed.to[1] < 40 && Math.abs(fed.to[2] - 59) < 2,
    `the strap is fed along the seat: ${JSON.stringify(fed)}`,
  );
  const words = (step) =>
    new Set(
      seen
        .filter((x) => x.step === step)
        .map((x) => x.word)
        .filter((w) => /Turn/.test(w)),
    );
  assert.deepEqual([...words(2)], ["↻ Turn"]);
  assert.deepEqual([...words(3)], ["↺ Turn 90°"]);
  assert.deepEqual(problems, []);
  await page.close();
});
test("glue: it goes on where the reader sees it, the part comes onto it, and dragging back takes it away", async () => {
  const { page, problems, guide } = await open(single("tipper-truck"), { reducedMotion: "reduce" });
  const seen = await guide.evaluate(async (g) => {
    const out = [];
    const { stage } = g;
    const { timeline } = stage;
    const drops = () => stage.glue.look.drops.filter((d) => d.visible);
    const films = () => [...stage.glue.look.films.values()].filter((f) => f.group.visible);
    const text = (s) => g.renderRoot.querySelector(`${s}.on`)?.textContent ?? "";
    for (const step of [3, 4, 7]) {
      g.step = step;
      await g.updateComplete;
      const plan = timeline.steps[step - 1];
      const at = (t) => {
        g.seek(t / plan.length);
        g.advance(0);
      };
      const note = g.renderRoot.querySelectorAll(".notes bk-alert[tone=info]").length;
      for (const run of plan.runs.filter((r) => r.move.end === "glue")) {
        const count = {};
        const look = (k, t) => {
          at(t);
          count[k] = drops().length + films().reduce((s, f) => s + f.of.share.value, 0);
        };
        look("before", run.glue.from - 0.05);
        look("half", (run.glue.from + run.glue.to) / 2);
        const early = count.half;
        look("laid", run.glue.to);
        const word = text(".doing");
        const hand = stage.glue.look.bottle.visible;
        const camera = stage.camera;
        const eye = camera.position;
        // Seen: in the picture, looking at the camera, nothing before it.
        const clear = drops().filter((d) => {
          const p = d.position.clone();
          const n = p.clone().set(0, 0, 1).applyQuaternion(d.quaternion);
          const to = eye.clone().sub(p).normalize();
          const s = p.clone().project(camera);
          return Math.abs(s.x) < 0.95 && Math.abs(s.y) < 0.95 && n.dot(to) > 0.1;
        }).length;
        const kind = films().length ? "area" : "drops";
        const room = stage.host.clientHeight;
        const long =
          (stage.glue.look.bottle.scale.x * room) /
          2 /
          Math.tan((camera.fov * Math.PI) / 360) /
          eye.distanceTo(stage.glue.look.bottle.position) /
          room;
        const hidden = run.ways
          .flatMap((w) => timeline.members(w.what))
          .filter((n) => stage.parts.get(n).mesh.visible).length;
        const arrows = stage.arrows.signs.length;
        // Where a path goes round a corner there may be no arrow for a moment.
        const comes = [0.3, 0.5, 0.7].filter((x) => {
          look("coming", run.from + x * (run.to - run.from));
          return stage.arrows.signs.length;
        }).length;
        look("home", run.to + 0.2);
        const end = text(".badge");
        look("back", run.glue.to);
        look("start", run.glue.from - 0.05);
        out.push({
          step,
          what: run.move.what,
          count,
          early,
          kind,
          long,
          word,
          hand,
          clear,
          hidden,
          own: run.move.glue?.on === run.move.what,
          arrows,
          comes,
          end,
          note,
        });
      }
    }
    return out;
  });
  assert.equal(seen.length, 6);
  for (const s of seen) {
    const { count: c } = s;
    const about = JSON.stringify(s);
    assert.ok(c.before === 0 && c.start === 0 && c.home === 0, about);
    assert.ok(s.early > 0 && s.early < c.laid && c.back === c.laid && c.coming > 0, about);
    assert.ok(s.kind === "area" || (s.clear >= 0.4 * c.laid && s.clear >= 3), about);
    assert.ok(s.long > 0.1 && s.long < 0.22, about);
    assert.deepEqual(
      [s.word, s.hand, s.hidden > 0, s.arrows, s.end, s.note],
      [
        { "Roof band": "6 drops of glue", Beacon: "4 drops of glue" }[s.what] ?? "Glue on the whole face",
        true,
        // The part is out of the way, unless the glue goes on the part itself.
        s.own,
        0,
        "Press on",
        0,
      ],
      about,
    );
    assert.ok(s.comes > 0, about);
  }
  assert.deepEqual(problems, []);
  await page.close();
});
test("the whole face, drops and a line: each has its picture and its words", async () => {
  const { page, problems, guide } = await open(single("three-ways", "test/fixtures"), { reducedMotion: "reduce" });
  const seen = await guide.evaluate(async (g) => {
    const out = [];
    for (const step of [1, 2, 3]) {
      g.step = step;
      await g.updateComplete;
      const {
        glue: { look },
        timeline,
      } = g.stage;
      const plan = timeline.steps[step - 1];
      const { glue } = plan.runs[0];
      const films = () => [...look.films.values()].filter((f) => f.group.visible);
      const at = (k) => {
        g.seek((glue.from + k * (glue.to - glue.from)) / plan.length);
        g.advance(0);
        return {
          film: films().map((f) => f.of.share.value),
          drops: look.drops.filter((d) => d.visible).length,
          line: look.beads.filter((b) => b.group.visible).length,
        };
      };
      out.push({ half: at(0.5), whole: at(1), word: g.renderRoot.querySelector(".doing.on")?.textContent });
    }
    return out;
  });
  assert.deepEqual(
    seen.map((s) => [s.word, s.whole]),
    [
      ["Glue on the whole face", { film: [1], drops: 0, line: 0 }],
      ["4 drops of glue", { film: [], drops: 4, line: 0 }],
      ["Draw a line of glue", { film: [], drops: 0, line: 1 }],
    ],
  );
  assert.equal(seen[0].half.film[0], 0.5);
  assert.ok(seen[1].half.drops < 4);
  assert.deepEqual(problems, []);
  await page.close();
});
test("glue in a group that stands turned over, for how long to hold, and a word alone where it has no place", async () => {
  const folder = join(dir, "held");
  const file = join(folder, "guide.json");
  cpSync(join(root, "test/fixtures/flipped"), folder, { recursive: true });
  const g = JSON.parse(readFileSync(file, "utf8"));
  g.steps[0].moves[0].glue = { hold: 150 };
  g.steps[3].moves[0].glue = { at: [[0, 0, 0]] };
  writeFileSync(file, JSON.stringify(g));
  const out = join(dir, "held.html");
  assert.equal(spawnSync(process.execPath, [cli, "build", folder, "--single", out]).status, 0);
  const { page, problems, guide } = await open(`file://${out}`, { reducedMotion: "reduce", locale: "de-DE" });
  const seen = await guide.evaluate(async (g) => {
    g.lang = "de";
    const at = async (step, t) => {
      g.step = step;
      await g.updateComplete;
      g.seek(g.moments(step)[t].share);
      g.advance(0);
      const s = g.renderRoot;
      return {
        films: [...g.stage.glue.look.films]
          .filter(([, f]) => f.group.visible)
          .map(
            ([
              f,
              {
                group: { matrix: m },
              },
            ]) => Math.round(f.path[9].at.clone().applyMatrix4(m).z),
          ),
        word: [...s.querySelectorAll(".doing.on,.badge.on")].map((e) => e.textContent),
        note: s.querySelectorAll(".notes bk-alert").length,
        up: g.stage.now.get("seat").elements[10],
      };
    };
    return [await at(1, 1), await at(1, 3), await at(4, 3)];
  });
  assert.ok(seen[0].films.length && seen[0].films.every((z) => z === 8) && seen[0].up < 0, JSON.stringify(seen[0]));
  assert.deepEqual(
    seen.map((s) => s.word),
    [["Kleber auf die ganze Fläche"], ["2,5 min festhalten"], ["Kleben"]],
  );
  assert.deepEqual(
    seen.map((s) => s.note),
    [0, 0, 1],
  );
  assert.deepEqual(problems, []);
  await page.close();
});
test("cables: the pins have their names before a plug comes, both ends go on, and dragging back takes the cable away", async () => {
  const { page, problems, guide } = await open(single("esp32-sensor"), { reducedMotion: "reduce" });
  const seen = await guide.evaluate(async (g) => {
    const out = [];
    const { stage } = g;
    const { timeline } = stage;
    for (const step of [3, 4]) {
      g.step = step;
      await g.updateComplete;
      const plan = timeline.steps[step - 1];
      const at = (t) => {
        g.seek(t / plan.length);
        g.advance(0);
        const box = g.renderRoot.querySelector(".stage").getBoundingClientRect();
        const all = [...g.renderRoot.querySelectorAll(".pin.on")];
        const rects = all.map((e) => e.getBoundingClientRect());
        return {
          cables: timeline.strung(step - 1, t).length,
          near: timeline.strung(step - 1, t).at(-1)?.near,
          names: all.map((e) => e.textContent.trim()),
          inside: rects.every(
            (r) => r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom,
          ),
          apart: rects.every((r, i) =>
            rects
              .slice(i + 1)
              .every((q) => r.right <= q.left || q.right <= r.left || r.bottom <= q.top || q.bottom <= r.top),
          ),
          arrows: stage.arrows.signs.length,
        };
      };
      for (const run of plan.runs) {
        const { marked, phases } = run.wiring;
        const mid = ([a, b]) => run.from + ((run.to - run.from) * (a + b)) / 2;
        const marks = at(marked.to - 0.05);
        const pins = stage.overlay().wires.pins.map((p) => p.at);
        const first = at(mid(phases.first));
        const second = at(mid(phases.second));
        const done = at(run.to);
        const back = at(marked.to - 0.05);
        out.push({
          step,
          marks,
          first,
          second,
          done,
          back,
          gap: Math.hypot(pins[0].x - pins[1].x, pins[0].y - pins[1].y),
        });
      }
      out.at(-1).end = at(plan.length);
      out.at(-1).table = [...g.renderRoot.querySelectorAll(".wiring tbody tr")].map((r) =>
        [...r.cells].map((c) => c.textContent.replaceAll("\u00a0", " ")).join(", "),
      );
    }
    return out;
  });
  assert.deepEqual(
    seen.map((s) => s.marks.names),
    [
      ["3V3", "VIN"],
      ["GND", "GND"],
      ["D22", "SCL"],
      ["D21", "SDA"],
    ],
  );
  assert.deepEqual(
    seen.map((s) => s.marks.cables),
    [0, 1, 2, 3],
  );
  for (const s of seen) {
    const about = JSON.stringify(s);
    for (const m of [s.marks, s.first, s.second, s.done]) {
      assert.ok(m.inside && m.apart && m.names.length === 2, about);
    }
    assert.deepEqual(s.back, s.marks, about);
    assert.equal(s.done.cables, s.marks.cables + 1, about);
    assert.deepEqual(s.done.near, [1, 1], about);
    assert.ok(
      s.first.near[0] < 1 && s.first.near[1] < 1 && s.second.near[0] === 1 && s.second.near[1] < 1 && s.gap > 0.1,
      about,
    );
    assert.ok(s.first.arrows === 1 && s.second.arrows === 1, about);
  }
  assert.deepEqual(
    [seen[1].end.names.length, seen[3].end.names.length],
    [4, 4],
    "at the end all the step's cables are named",
  );
  assert.deepEqual(seen[1].table, [
    "ESP32 board · 3V3, BME280 sensor · VIN, red",
    "ESP32 board · GND, BME280 sensor · GND, black",
  ]);
  const whole = await guide.evaluate(async (g) => {
    g.step = 0;
    await g.updateComplete;
    return {
      rows: g.renderRoot.querySelectorAll(".wiring tbody tr").length,
      text: g.renderRoot.querySelector(".side").textContent,
    };
  });
  assert.equal(whole.rows, 4);
  assert.match(whole.text, /Jumper wire/);
  assert.deepEqual(problems, []);
  await page.close();
});
test("a dozen cables on a phone keep their names apart, and follow boards that are turned over", async () => {
  const { page, problems, guide } = await open(single("wires", "test/fixtures"), {
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
  });
  const seen = await guide.evaluate(async (g) => {
    const out = [];
    const { timeline } = g.stage;
    for (let step = 1; step <= timeline.steps.length; step++) {
      g.step = step;
      await g.updateComplete;
      for (const m of [...g.moments(step), { share: 1, what: "end" }]) {
        g.seek(m.share);
        g.advance(0);
        const plan = timeline.steps[step - 1];
        const on = [...g.renderRoot.querySelectorAll(".pin.on")].map((e) => e.getBoundingClientRect());
        const poses = timeline.matrices(step - 1, m.share * plan.length);
        out.push({
          step,
          what: m.what,
          names: on.length,
          over: on.reduce(
            (n, r, i) =>
              n +
              on
                .slice(i + 1)
                .filter(
                  (q) => r.right > q.left + 1 && q.right > r.left + 1 && r.bottom > q.top + 1 && q.bottom > r.top + 1,
                ).length,
            0,
          ),
          off: timeline
            .strung(step - 1, m.share * plan.length)
            .flatMap((s) =>
              [s.cable.a, s.cable.b].map((p, i) =>
                p.part && s.near[i] === 1 ? p.at.clone().applyMatrix4(poses.get(p.part)).distanceTo(s.ends[i].at) : 0,
              ),
            )
            .reduce((a, b) => Math.max(a, b), 0),
        });
      }
    }
    return out;
  });
  assert.ok(Math.max(...seen.map((s) => s.names)) >= 6);
  for (const s of seen) {
    assert.ok(s.over === 0 && s.off < 1e-6, JSON.stringify(s));
  }
  assert.deepEqual(problems, []);
  await page.close();
});
test("equal parts go in one by one with a count; on paper they have their arrows at once", async () => {
  const folder = join(dir, "dowels");
  cpSync(join(root, "examples/side-table"), folder, { recursive: true });
  const out = join(dir, "dowels.html");
  assert.equal(spawnSync(process.execPath, [cli, "build", folder, "--single", out]).status, 0);
  const { page, problems, guide } = await open(`file://${out}#step-1`);
  const tally = page.locator("assembly-guide .tally");
  const at = async (share, still = false) => {
    await guide.evaluate(
      async (g, [share, still]) => {
        g.still = still;
        g.seek(share);
        g.settle();
        for (let i = 0; i < 3; i++) {
          await new Promise(requestAnimationFrame);
        }
      },
      [share, still],
    );
    return {
      on: await tally.evaluate((e) => e.classList.contains("on")),
      says: await tally.textContent(),
      arrows: await page
        .locator("assembly-guide .arrows:not(.leads) path")
        .last()
        .evaluate((p) => (p.getAttribute("d").match(/M/g) ?? []).length),
    };
  };
  const one = await at(0.1);
  assert.ok(one.on);
  assert.equal(one.says, "1 / 12");
  const ones = one.arrows;
  assert.ok(ones > 0);
  const counts = [];
  for (const share of [0.4, 0.5, 0.6, 0.7, 0.8]) {
    const now = await at(share);
    counts.push(parseInt(now.says, 10));
    assert.ok(now.arrows <= ones, "one arrow at a time");
  }
  assert.ok(
    counts.every((n, i) => !i || n > counts[i - 1]),
    counts.join(),
  );
  await shot(page, "table-equal");
  assert.equal((await at(1)).on, false);
  assert.equal((await at(0.1)).says, "1 / 12");
  const { shares } = await guide.evaluate((g) => g.about(1));
  assert.equal(shares.length, 3);
  const paper = await at(shares[1], true);
  assert.equal(paper.says, "12 ×");
  assert.ok(paper.arrows >= 8 * ones, String(paper.arrows));
  assert.equal((await at(1, true)).on, false);
  assert.deepEqual(problems, []);
  await page.close();
});
test("bare shows the picture alone", async () => {
  const { page, guide } = await open(`http://localhost:${port}/#step-1`);
  await guide.evaluate(async (g) => {
    g.bare = true;
    await g.updateComplete;
  });
  for (const s of [".side", ".bar", ".top", ".now", ".tools"]) {
    assert.equal(await page.locator(`assembly-guide ${s}`).count(), 0, s);
  }
  const size = await page.locator("assembly-guide .stage").boundingBox();
  assert.equal(size.width, 1360);
  assert.equal(size.height, 820);
  await page.close();
});
test("the reader makes the film and the sheet in the browser, and the player stays as it is", async () => {
  const { page, problems, guide } = await open(`http://localhost:${port}/`);
  await page.addInitScript(() => {
    if (top !== window) {
      window.print = () => {
        top.printed = document.querySelectorAll("figure").length;
      };
    }
  });
  await guide.evaluate(async (g) => {
    g.exports = true;
    await g.updateComplete;
  });
  const seen = await guide.evaluate(async (g) => {
    let steps = 0;
    document.addEventListener("step", () => steps++);
    const shares = [];
    const blob = await g.film({ width: 320, height: 240, steps: [2], progress: (s) => shares.push(s) });
    const video = document.createElement("video");
    video.src = URL.createObjectURL(blob);
    await new Promise((done, fail) => {
      video.onloadedmetadata = done;
      video.onerror = () => fail(video.error);
    });
    return {
      steps,
      last: shares.at(-1),
      rising: shares.every((s, i) => !i || s >= shares[i - 1]),
      type: blob.type,
      width: video.videoWidth,
      height: video.videoHeight,
      seconds: video.duration,
      left: document.querySelectorAll("assembly-guide").length,
      step: g.step,
    };
  });
  assert.ok(seen.seconds > 3 && seen.seconds < 15, String(seen.seconds));
  assert.deepEqual(
    { ...seen, seconds: 0 },
    { steps: 0, last: 1, rising: true, type: "video/mp4", width: 320, height: 240, seconds: 0, left: 1, step: 0 },
  );
  await page.getByRole("button", { name: "Download" }).click();
  await page.getByRole("button", { name: "Print or PDF" }).click();
  await page.waitForFunction(() => window.printed === 7);
  assert.deepEqual(problems, []);
  await page.close();
});
test("a film that is stopped leaves nothing behind", async () => {
  const { page, problems, guide } = await open(`http://localhost:${port}/`);
  await guide.evaluate(async (g) => {
    g.exports = true;
    await g.updateComplete;
  });
  await page.getByRole("button", { name: "Download" }).click();
  await page.getByRole("button", { name: "Video, tall" }).click();
  const said = () => page.locator("assembly-guide .side [role=status]").textContent();
  await page.getByRole("button", { name: "Stop" }).waitFor();
  assert.equal(await said(), "Making the video");
  assert.equal(await page.locator("assembly-guide bk-progress").count(), 1);
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByRole("button", { name: "Download" }).waitFor();
  assert.equal(await said(), "Video stopped");
  assert.equal(await page.locator("assembly-guide").count(), 1);
  assert.equal(await page.locator("assembly-guide bk-alert").count(), 0);
  assert.deepEqual(problems, []);
  await page.close();
});
test("the download button is on every page and offers what `exports` names", async () => {
  const { page, problems, guide } = await open(`http://localhost:${port}/`);
  const button = page.getByRole("button", { name: "Download" });
  const offered = async (exports) => {
    await guide.evaluate(async (g, value) => {
      g.toggleAttribute("exports", false);
      if (value !== null) {
        g.setAttribute("exports", value);
      }
      await g.updateComplete;
    }, exports);
    return guide.evaluate((g) =>
      [...g.renderRoot.querySelectorAll(".kind")].map((b) =>
        [...b.querySelector("span").childNodes]
          .filter((n) => n.nodeType === 3)
          .map((n) => n.data)
          .join("")
          .trim(),
      ),
    );
  };
  const all = ["Print or PDF", "Video, wide", "Video, tall"];
  assert.deepEqual(await offered("pdf"), all.slice(0, 1));
  assert.deepEqual(await offered("video"), all.slice(1));
  assert.deepEqual(await offered("pdf video"), all);
  assert.deepEqual(await offered("true"), all);
  for (const none of [null, "nothing"]) {
    assert.deepEqual(await offered(none), []);
    assert.equal(await button.count(), 0);
  }
  assert.deepEqual(await offered(""), all);
  const last = await guide.evaluate((g) => g.count + 1);
  for (const step of [0, 1, last]) {
    await guide.evaluate(async (g, s) => {
      g.step = s;
      await g.updateComplete;
    }, step);
    assert.equal(await button.isVisible(), true, `page ${step}`);
  }
  // The arrow keys belong to the menu while the reader is in it.
  await button.click();
  await page.getByRole("button", { name: "Video, wide" }).focus();
  await page.keyboard.press("ArrowLeft");
  assert.equal(await guide.evaluate((g) => g.step), last);
  assert.deepEqual(problems, []);
  await page.close();
});
test("the wait and an error stay inside the player, which keeps its size", async () => {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 }, locale: "en-GB" });
  let release;
  const held = new Promise((r) => {
    release = r;
  });
  await page.route("**/guide/guide.json", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`http://localhost:${port}/`);
  await page.evaluate(() => {
    document.querySelector("main").style.cssText = "height:2000px;padding-top:300px";
    document.querySelector("assembly-guide").style.height = "400px";
  });
  const inside = async (s) => {
    const host = await page.locator("assembly-guide").boundingBox();
    const own = await page.locator(`assembly-guide ${s}`).boundingBox();
    assert.equal(host.height, 400);
    assert.ok(
      own.x >= host.x &&
        own.y >= host.y &&
        own.x + own.width <= host.x + host.width &&
        own.y + own.height <= host.y + host.height,
      `${s} ${JSON.stringify([host, own])}`,
    );
  };
  await inside(".state bk-spinner");
  await inside(".state");
  await shot(page, "loading");
  release();
  await page.locator("assembly-guide canvas").waitFor();
  await page.locator("assembly-guide").evaluate((g) => {
    g.src = "guide/none.json";
  });
  await page.locator("assembly-guide [role=alert]").waitFor();
  await inside(".state");
  await inside("bk-alert");
  await shot(page, "error");
  await page.close();
});
test("a phone held sideways shows the buttons and the slider whole", async () => {
  const { page } = await open(`http://localhost:${port}/#step-2`, { viewport: { width: 844, height: 390 } });
  assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
  for (const s of [".next", ".bar", ".bar bk-button", ".bar bk-input-slider", ".now", ".line"]) {
    const b = await page.locator(`assembly-guide ${s}`).boundingBox();
    assert.ok(b.y + b.height <= 390, `${s} ${b.y + b.height}`);
  }
  await page.close();
});
test("Back to the overview leaves the focus on Start, and the keys still work", async () => {
  const { page, title } = await open(`http://localhost:${port}/#step-1`);
  await page.getByRole("button", { name: "Back" }).focus();
  await page.keyboard.press("Enter");
  assert.equal(await title.textContent(), "What you need");
  await page.waitForFunction(() =>
    document.querySelector("assembly-guide").shadowRoot.activeElement?.classList.contains("next"),
  );
  await page.keyboard.press("ArrowRight");
  assert.equal(await title.textContent(), "Screw the plate on");
  await page.close();
});
test("a new page's panel begins at its top", async () => {
  const { page } = await open(`http://localhost:${port}/`, { viewport: { width: 390, height: 500 } });
  const body = page.locator("assembly-guide .body");
  await body.evaluate((b) => {
    b.scrollTop = 200;
  });
  assert.ok((await body.evaluate((b) => b.scrollTop)) > 0);
  await page.getByRole("button", { name: "Start" }).click();
  assert.equal(await body.evaluate((b) => b.scrollTop), 0);
  await page.close();
});
test("less motion asked for while the page is open shows the finished step", async () => {
  const { page } = await open(`http://localhost:${port}/#step-1`);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(
    () => document.querySelector("assembly-guide").share === 1 && document.querySelector("assembly-guide").calm,
  );
  await page.close();
});
test("one thing speaks on a new page: the bar with its number and title", async () => {
  const { page } = await open(`http://localhost:${port}/`);
  const live = () =>
    page.evaluate(() =>
      [
        ...document
          .querySelector("assembly-guide")
          .renderRoot.querySelectorAll("[aria-live],[role=status],[role=alert]"),
      ]
        .filter((e) => !e.matches(".told:empty"))
        .map((e) => e.className),
    );
  assert.deepEqual(await live(), ["now"]);
  await page.getByRole("button", { name: "Start" }).click();
  assert.deepEqual(await live(), ["now"]);
  await page.close();
});
/** The wheel over the middle of the model: how far the page went, and how much nearer the camera came. */
async function wheel(page, guide, key) {
  const far = () =>
    guide.evaluate((g) => {
      g.stage.tick(0);
      return g.stage.camera.position.distanceTo(g.stage.framing.controls.target);
    });
  const box = await page.locator("assembly-guide .stage").boundingBox();
  await page.evaluate(() => scrollTo(0, 0));
  const before = await far();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  if (key) {
    await page.keyboard.down(key);
  }
  await page.mouse.wheel(0, 100);
  if (key) {
    await page.keyboard.up(key);
  }
  await page.waitForTimeout(500);
  return { scrolled: await page.evaluate(() => scrollY), zoomed: Math.abs((await far()) - before) > 1 };
}
test("in a page the wheel and a finger scroll; with Ctrl, after a click, and where the player has the window, they zoom", async () => {
  const { page, problems, guide } = await open(`http://localhost:${port}/`, { reducedMotion: "reduce" });
  const action = () => guide.evaluate((g) => g.renderRoot.querySelector(".stage>canvas").style.touchAction);
  assert.equal(await action(), "none");
  assert.deepEqual(await wheel(page, guide), { scrolled: 0, zoomed: true });
  await page.evaluate(() => {
    document.querySelector("assembly-guide").style.height = "500px";
    document.querySelector("main").style.height = "3000px";
  });
  await page.waitForTimeout(300);
  assert.equal(await action(), "pan-y");
  assert.deepEqual(await wheel(page, guide), { scrolled: 100, zoomed: false });
  assert.equal(await page.locator("assembly-guide .hint.on").textContent(), "Ctrl + scroll to zoom");
  assert.deepEqual(await wheel(page, guide, "Control"), { scrolled: 0, zoomed: true });
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator("assembly-guide .stage>canvas").click({ position: { x: 40, y: 40 } });
  assert.deepEqual(await wheel(page, guide), { scrolled: 0, zoomed: true });
  assert.deepEqual(problems, []);
  await page.close();
});
test("the model has a name and the focus: keys turn it, zoom it and put it back, and the pages stay", async () => {
  const { page, problems, guide, title } = await open(`http://localhost:${port}/#step-1`, { reducedMotion: "reduce" });
  const model = page.getByRole("application", { name: "3D model of Shelf hook" });
  const eye = () =>
    guide.evaluate((g) => {
      g.stage.tick(0);
      const d = g.stage.camera.position.clone().sub(g.stage.framing.controls.target);
      return [Math.atan2(d.y, d.x), Math.asin(d.z / d.length()), d.length()].map((x) => Math.round(x * 100) / 100);
    });
  const press = async (key) => {
    await page.keyboard.press(key);
    return eye();
  };
  await page.keyboard.press("Tab");
  for (let i = 0; i < 4 && !(await model.evaluate((c) => c.matches(":focus-visible"))); i++) {
    await page.keyboard.press("Tab");
  }
  assert.ok(await model.evaluate((c) => c.matches(":focus-visible")));
  const home = await eye();
  const left = await press("ArrowLeft");
  const up = await press("ArrowUp");
  const near = await press("+");
  assert.ok(left[0] !== home[0] && up[1] > left[1] && near[2] < up[2], JSON.stringify([home, left, up, near]));
  assert.deepEqual(await press("0"), home);
  await press("-");
  assert.deepEqual(await press("Home"), home);
  await page.keyboard.press("ArrowRight");
  assert.equal(await title.textContent(), "Screw the plate on");
  assert.deepEqual(problems, []);
  await page.close();
});

test("every part of the tipper truck has a picture", async () => {
  const { page, problems, guide } = await open(single("tipper-truck"));
  const empty = await guide.evaluate((g) => {
    const drawn = async (id) => {
      const image = new Image();
      image.src = g.portrait(id, 60);
      await image.decode();
      const pen = Object.assign(document.createElement("canvas"), { width: 60, height: 60 }).getContext("2d");
      pen.drawImage(image, 0, 0);
      return pen.getImageData(0, 0, 60, 60).data.some((v) => v);
    };
    const ids = ["Headlights", "Tail lamps", "Tailgate", "Wheel, front left"];
    return Promise.all(ids.map(async (id) => ((await drawn(id)) ? [] : [id]))).then((all) => all.flat());
  });
  assert.deepEqual(empty, []);
  assert.deepEqual(problems, []);
  await page.close();
});

test("a part that becomes a group of its own name in a step counts once", async () => {
  const { page, problems } = await open(`${single("tipper-truck")}#step-7`);
  await page.getByRole("heading", { name: "Hang the tailgate in" }).waitFor();
  const names = await page
    .locator("assembly-guide button.tile")
    .evaluateAll((all) => all.map((b) => b.getAttribute("aria-label").split(",")[0]));
  assert.deepEqual(names, ["Tailgate", "Tailgate pin", "Tail lamps"]);
  assert.deepEqual(problems, []);
  await page.close();
});

test("a player of another size is drawn before the browser shows it", async () => {
  const { page, guide } = await open(`http://localhost:${port}/#step-1`, { reducedMotion: "reduce" });
  // The page never gets its next frame, as on a computer that is busy: what is drawn now is all there is.
  const times = await guide.evaluate(async (g) => {
    const frame = () => new Promise((r) => setTimeout(r, 200));
    await frame();
    cancelAnimationFrame(g.raf);
    const { renderer } = g.stage;
    const render = renderer.render.bind(renderer);
    let n = 0;
    renderer.render = (...args) => {
      n++;
      render(...args);
    };
    g.style.height = "500px";
    await frame();
    return n;
  });
  assert.ok(times > 0);
  await page.close();
});

test("a fragment of the page's own stays until the reader moves on; the player's own one leads back to the player", async () => {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, locale: "en-GB" });
  // A page with much above the player, and below it.
  await page.addInitScript(() =>
    addEventListener("DOMContentLoaded", () => {
      for (const where of ["prepend", "append"]) {
        const room = document.createElement("div");
        room.style.height = "1500px";
        document.body[where](room);
      }
      document.querySelector("main").style.height = "600px";
    }),
  );
  const url = `http://localhost:${port}/`;
  const ready = async () => {
    await page.locator("assembly-guide canvas").waitFor();
    await page.waitForTimeout(400);
  };
  const hash = () => page.evaluate(() => location.hash);
  const top = () => page.locator("assembly-guide").evaluate((g) => Math.round(g.getBoundingClientRect().top));

  await page.goto(`${url}#guide`);
  await ready();
  assert.equal(await hash(), "#guide");
  assert.equal(await page.evaluate(() => scrollY), 0);
  await page.getByRole("button", { name: "Start" }).click();
  assert.equal(await hash(), "#step-1");
  await page.keyboard.press("ArrowRight");
  assert.equal(await hash(), "#step-2");

  await page.evaluate(() => scrollTo(0, 100));
  await page.reload();
  await ready();
  assert.equal(await hash(), "#step-2");
  assert.equal(await top(), 0);
  assert.equal(await page.locator("assembly-guide").evaluate((g) => g.step), 2);

  await page.goto("about:blank");
  await page.goto(`${url}#step-1`);
  await ready();
  assert.equal(await top(), 0);
  await page.close();
});

test("a 3MF in another unit than millimetres has its size in the player", async () => {
  const folder = join(dir, "inches");
  mkdirSync(folder);
  writeFileSync(join(folder, "inches.3mf"), threeMf([object(1, 'name="a"')], [1], "inch"));
  const guide = { format: "assembly-guide", version: 1, title: "T", model: "inches.3mf", steps: [{ title: "x" }] };
  writeFileSync(join(folder, "guide.json"), JSON.stringify(guide));
  const f = join(dir, "inches.html");
  assert.equal(spawnSync(process.execPath, [cli, "build", folder, "--single", f]).status, 0);
  const { page, guide: player } = await open(`file://${f}`);
  const wide = await player.evaluate((g) => {
    const { geometry } = g.loaded.parts.get("a");
    geometry.computeBoundingBox();
    return geometry.boundingBox.max.x - geometry.boundingBox.min.x;
  });
  assert.ok(Math.abs(wide - 9 * 25.4) < 0.01, `${wide} mm`);
  await page.close();
});
