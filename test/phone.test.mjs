/** The player on a phone, with a finger: the switch, the list, the line, and what stands where. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-phone-"));
let browser;
const urls = {};
before(async () => {
  for (const name of ["side-table", "toy-harbour", "key-rail"]) {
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
async function open(name, hash = "", height = 844) {
  const context = await browser.newContext({
    viewport: { width: 390, height },
    hasTouch: true,
    isMobile: true,
    locale: "en-GB",
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(process.env.CI ? 30000 : 10000);
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await page.goto(`${urls[name]}${hash}`);
  const guide = page.locator("assembly-guide").first();
  await guide.locator("canvas").first().waitFor();
  await guide.evaluate(async (g) => {
    g.exports = true;
    await g.ready();
  });
  const session = await context.newCDPSession(page);
  /** A finger that goes from the first point through the others; `at` is asked after each. */
  const drag = async ([from, ...points], at = async () => {}) => {
    const send = (type, touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
    await send("touchStart", [from]);
    for (const p of points) {
      await send("touchMove", [p]);
      await page.waitForTimeout(40);
      await at();
    }
    await send("touchEnd", []);
  };
  return { context, page, guide, problems, drag, side: (name) => page.getByRole("radio", { name }) };
}
const boxes = (guide, names) =>
  guide.evaluate((g, names) => {
    const box = (el) => {
      if (!el?.checkVisibility({ visibilityProperty: true })) {
        return null;
      }
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return { left, top, right, bottom };
    };
    return Object.fromEntries(names.map((n) => [n, box(g.renderRoot.querySelector(n))]));
  }, names);

test("on a phone the switch lies on the picture and the words stand right above the text, on every page", async () => {
  for (const [name, height] of [
    ["side-table", 844],
    ["side-table", 780],
    ["toy-harbour", 844],
    ["key-rail", 780],
  ]) {
    const { context, page, guide, problems } = await open(name, "", height);
    const count = await guide.evaluate((g) => g.count);
    for (let step = 0; step <= count + 1; step++) {
      await guide.evaluate(async (g, step) => {
        g.step = step;
        await g.updateComplete;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }, step);
      const at = await boxes(guide, [".stage", ".tools", "bk-segmented", ".along", ".bar", ".now", ".line", ".side"]);
      const about = `${name} ${step}: ${JSON.stringify(at)}`;
      assert.ok(at[".stage"].top === 0 && at[".side"].top === at[".stage"].bottom, about);
      assert.equal(at[".side"].bottom, height, about);
      assert.ok(at["bk-segmented"].top >= 0 && at["bk-segmented"].right < at[".along"].left, about);
      assert.ok(at[".along"].right <= 390 && at[".tools"].bottom < at[".now"].top, about);
      assert.ok(at[".line"].top >= at[".now"].bottom && at[".line"].bottom <= at[".stage"].bottom, about);
      assert.ok(at[".stage"].bottom - at[".line"].bottom < 12 && at[".line"].right <= 390, about);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.deepEqual(problems, []);
    await context.close();
  }
});
test("a tap on the switch covers picture and text with the list, and a tap on a row goes to the step", async () => {
  const { context, guide, problems, side } = await open("side-table", "#step-8");
  const before = await boxes(guide, [".stage", ".next", "bk-segmented"]);
  await side("All steps").tap();
  assert.equal(await side("All steps").isChecked(), true);
  const at = await boxes(guide, [".stage", ".bar", ".index", ".next", "bk-segmented", ".tools", ".foot"]);
  assert.deepEqual([at[".stage"], at[".bar"]], [null, null], "nothing of the picture can be reached behind the list");
  assert.deepEqual([at[".next"], at["bk-segmented"]], [before[".next"], before["bk-segmented"]]);
  const list = at[".index"];
  assert.ok(list.left === 0 && list.right === 390, JSON.stringify(at));
  assert.ok(Math.abs(list.top - at[".tools"].bottom) < 1 && Math.abs(list.bottom - at[".foot"].top) < 1);
  await guide.locator(".index .row", { hasText: "Lock the cams" }).tap();
  assert.equal(await guide.locator("h2").textContent(), "Lock the cams");
  assert.equal(await guide.locator(".index").count(), 0);
  assert.equal(await side("Guide").isChecked(), true);
  await side("All steps").tap();
  await guide.locator(".next").tap();
  assert.equal(await guide.locator("h2").textContent(), "Stand the frame up");
  assert.deepEqual(problems, []);
  await context.close();
});
test("the picture keeps its size and the reader's view behind the list", async () => {
  const { context, page, guide, drag, side } = await open("side-table", "#step-8");
  const view = () =>
    guide.evaluate((g) => {
      const { position } = g.stage.camera;
      const { clientWidth, clientHeight } = g.renderRoot.querySelector(".stage");
      return [...position.toArray().map((x) => Math.round(x)), clientWidth, clientHeight];
    });
  const first = await view();
  await drag([
    { x: 120, y: 220 },
    { x: 160, y: 230 },
    { x: 220, y: 240 },
  ]);
  await page.waitForTimeout(400);
  const turned = await view();
  assert.notDeepEqual(turned, first);
  await side("All steps").tap();
  await page.waitForTimeout(200);
  assert.deepEqual(await view(), turned);
  await side("Guide").tap();
  await page.waitForTimeout(200);
  assert.deepEqual(await view(), turned);
  await context.close();
});
test("a finger scrolls the list, and no step is taken by that", async () => {
  const { context, page, guide, drag, side } = await open("toy-harbour", "#chapter-2-step-1");
  await side("All steps").tap();
  await page.waitForTimeout(150);
  const top = () => guide.locator(".index").evaluate((e) => e.scrollTop);
  const was = await top();
  const step = await guide.evaluate((g) => g.step);
  await drag([300, 340, 400, 460, 520, 580].map((y) => ({ x: 200, y })));
  await page.waitForTimeout(300);
  assert.ok((await top()) < was - 100, `${was} to ${await top()}`);
  assert.equal(await guide.evaluate((g) => g.step), step);
  assert.equal(await guide.locator(".index").count(), 1);
  await context.close();
});
test("a finger drags the knob through the step, and the pieces keep their widths", async () => {
  const { context, guide, drag } = await open("side-table", "#step-8");
  const widths = () =>
    guide.evaluate((g) =>
      [...g.renderRoot.querySelectorAll(".piece, .playing")].map((p) => p.getBoundingClientRect().width),
    );
  await guide.evaluate((g) => g.seek(0.2));
  const before = await widths();
  const track = await guide.locator(".playing").boundingBox();
  assert.ok(track.width / (await guide.locator(".line").boundingBox()).width > 0.45, JSON.stringify(track));
  const y = track.y + track.height / 2;
  const shares = [];
  await drag(
    [0.22, 0.4, 0.6, 0.8, 1.3, 0.5].map((k) => ({ x: track.x + k * track.width, y })),
    async () => {
      // A busy computer hands the finger on with a later picture.
      const drawn = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await guide.evaluate(drawn);
      shares.push(await guide.evaluate((g) => g.share));
      assert.deepEqual(await widths(), before);
    },
  );
  assert.ok(shares[0] < shares[1] && shares[1] < shares[2] && shares[3] === 1, String(shares));
  assert.ok(shares[4] > 0.3 && shares[4] < 0.7, String(shares));
  assert.equal(await guide.evaluate((g) => g.step), 8);
  await context.close();
});
test("on a phone the switch can be taken by a finger, and the download opens inside the page", async () => {
  const { context, guide } = await open("side-table", "#step-8");
  const at = await boxes(guide, ["bk-segmented", ".along"]);
  for (const [name, { top, bottom }] of Object.entries(at)) {
    assert.ok(bottom - top >= 36, `${name} ${bottom - top}`);
  }
  await guide.locator(".along bk-button").first().tap();
  const kind = guide.locator(".kinds .kind").first();
  await kind.waitFor();
  const { x, width } = await kind.boundingBox();
  assert.ok(x >= 0 && x + width <= 390, `${x} ${width}`);
  await context.close();
});
