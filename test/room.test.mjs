/** The room at the edges of the picture for the player's words and buttons: the model, the cards of a question and the words beside the model keep out of it. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-room-"));
const WIDE = { width: 1200, height: 750 };
const PHONE = { width: 390, height: 844 };
let browser;
const urls = {};
before(async () => {
  for (const name of ["side-table", "toy-harbour"]) {
    const file = join(dir, `${name}.html`);
    const folder = join(root, "examples", name);
    const r = spawnSync(process.execPath, [join(root, "dist/cli.js"), "build", folder, "--single", file], {
      encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stderr);
    urls[name] = `file://${file}`;
  }
  const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  browser = await chromium.launch({ channel: "chrome", args });
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true });
});
async function open(name, viewport) {
  const page = await browser.newPage({ viewport, locale: "en-GB", reducedMotion: "reduce" });
  page.setDefaultTimeout(process.env.CI ? 30000 : 10000);
  await page.goto(urls[name]);
  const guide = page.locator("assembly-guide").first();
  await guide.locator("canvas").first().waitFor();
  await guide.evaluate((g) => g.ready());
  return { page, guide };
}
/** On each page: how much is kept, and how far what is drawn reaches from the edges of the picture. */
const walk = (guide, pages) =>
  guide.evaluate(async (g, pages) => {
    const seen = [];
    for (const step of pages ?? Array.from({ length: g.count + 2 }, (_, i) => i)) {
      g.step = step;
      await g.updateComplete;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const { stage } = g;
      const host = g.renderRoot.querySelector(".stage");
      const { offsetHeight: bottom } = host.querySelector(".room-low");
      const { offsetHeight: top } = host.querySelector(".room-top");
      stage.camera.updateMatrixWorld();
      const ys = [];
      for (const { mesh, box } of stage.parts.values()) {
        for (let i = 0; mesh.visible && i < 8; i++) {
          const at = ["x", "y", "z"].map((axis, k) => box[i & (1 << k) ? "max" : "min"][axis]);
          const { y } = box.min
            .clone()
            .set(...at)
            .applyMatrix4(mesh.matrix)
            .project(stage.camera);
          ys.push(((1 - y) / 2) * host.clientHeight);
        }
      }
      seen.push({ step, top, bottom, high: Math.min(...ys), low: host.clientHeight - Math.max(...ys) });
    }
    return seen;
  }, pages);

for (const [where, viewport] of [
  ["wide", WIDE],
  ["on a phone", PHONE],
]) {
  test(`${where}, the model keeps the same room free on the first page, at the steps and at the end`, async () => {
    const { page, guide } = await open("side-table", viewport);
    const seen = await walk(guide);
    assert.equal(seen.length, 13);
    assert.equal(new Set(seen.map((s) => `${s.top} ${s.bottom}`)).size, 1, JSON.stringify(seen));
    assert.ok(viewport === WIDE ? seen[0].top === 0 : seen[0].top > 40, `${seen[0].top}`);
    assert.ok(seen[0].bottom > 80 && seen[0].bottom < 150, `${seen[0].bottom}`);
    // Close views leave out what stands round about; the parts on the table and the product have to be seen whole.
    for (const { step, top, bottom, high, low } of [seen[0], seen.at(-1)]) {
      assert.ok(high >= top - 1 && low >= bottom - 1, `page ${step}: ${JSON.stringify({ top, bottom, high, low })}`);
    }
    await page.close();
  });
}

test("the longest title says how much room there is, on the pages of the short ones too", async () => {
  const { page, guide } = await open("side-table", { width: 390, height: 1100 });
  const [before] = await walk(guide, [2]);
  await guide.evaluate(async (g) => {
    g.loaded.guide.steps[8].title = "Turn each of the eight cams with the screwdriver until it stops";
    g.requestUpdate();
    await g.updateComplete;
    await new Promise((r) => setTimeout(r, 100));
  });
  const [short, long] = await walk(guide, [2, 9]);
  assert.ok(short.bottom >= before.bottom + 40, `${before.bottom} ${short.bottom}`);
  assert.equal(short.bottom, long.bottom);
  await page.close();
});

test("a small picture stays the model's for the larger part", async () => {
  const { page, guide } = await open("side-table", { width: 360, height: 480 });
  const [{ top, bottom }] = await walk(guide, [8]);
  const height = await guide.locator(".stage").evaluate((s) => s.clientHeight);
  assert.ok(top + bottom <= 0.6 * height + 1, `${top} + ${bottom} of ${height}`);
  await page.close();
});

test("the cards of a question and the words at the model keep out of the room", async () => {
  for (const viewport of [WIDE, PHONE]) {
    const { page, guide } = await open("toy-harbour", viewport);
    await guide.evaluate((g) => {
      g.step = 16;
    });
    await guide.locator(".way").nth(1).waitFor();
    const out = await guide.evaluate((g) => {
      const box = (s) => g.renderRoot.querySelector(s).getBoundingClientRect();
      const ways = [...g.renderRoot.querySelectorAll(".way")].map((w) => w.getBoundingClientRect());
      return [
        Math.min(...ways.map((w) => w.top)) - box(".stage").top - box(".room-top").height,
        box(".room-low").top - Math.max(...ways.map((w) => w.bottom)),
      ];
    });
    assert.ok(Math.min(...out) >= -1, JSON.stringify(out));
    await page.close();
  }
});

test("a picture that stands alone keeps nothing free", async () => {
  const { page, guide } = await open("side-table", WIDE);
  const free = await guide.evaluate(async (g) => {
    g.bare = true;
    await g.updateComplete;
    // The camera gets its new view as the picture is drawn, and that can be late on a busy computer.
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    await frame();
    do {
      await frame();
    } while (g.stage.stale || g.stage.moved);
    return [g.renderRoot.querySelectorAll(".kept").length, g.stage.framing.room(1), g.stage.camera.view];
  });
  assert.equal(free[0], 0);
  assert.deepEqual(free[1], { top: 0, bottom: 0 });
  assert.deepEqual([free[2].offsetY, free[2].fullHeight], [0, 750]);
  await page.close();
});
