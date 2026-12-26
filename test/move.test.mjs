/** The reader moves the model across the picture, by mouse, by fingers and by keys, and sees the ring of the focus whole. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-move-"));
const file = join(dir, "guide.html");
let browser;
before(async () => {
  const r = spawnSync(
    process.execPath,
    [join(root, "dist/cli.js"), "build", join(root, "examples/side-table"), "--single", file],
    { encoding: "utf8" },
  );
  assert.equal(r.status, 0, r.stderr);
  const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  browser = await chromium.launch({ channel: "chrome", args });
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true });
});
async function open(options = {}) {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 750 },
    locale: "en-GB",
    reducedMotion: "reduce",
    ...options,
  });
  page.setDefaultTimeout(process.env.CI ? 30000 : 10000);
  await page.goto(`file://${file}#step-3`);
  const guide = page.locator("assembly-guide").first();
  await guide.locator("canvas").first().waitFor();
  await guide.evaluate((g) => g.ready());
  /** Where the place in the middle of the page's own view is seen now, and from which side. */
  const seen = () =>
    guide.evaluate(async (g) => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const { stage } = g;
      window.middle ??= stage.framing.middle.clone();
      const { turn, tilt, zoom = 1 } = stage.seen();
      return { ...stage.project(window.middle), turn, tilt, zoom };
    });
  const box = await guide.locator(".stage").boundingBox();
  const at = [box.x + box.width / 2, box.y + box.height / 3];
  const drag = async (button, dx, dy) => {
    await page.mouse.move(...at);
    await page.mouse.down({ button });
    await page.mouse.move(at[0] + dx, at[1] + dy, { steps: 6 });
    await page.mouse.up({ button });
  };
  return { page, guide, seen, drag, at, box };
}
const near = (a, b, by, text) => assert.ok(Math.abs(a - b) <= by, `${text}: ${a} is not ${b}`);

test("the right and the middle button and Shift move the model with the pointer and do not turn it", async () => {
  const { page, seen, drag } = await open();
  let was = await seen();
  for (const [button, key] of [["right"], ["middle"], ["left", "Shift"]]) {
    if (key) {
      await page.keyboard.down(key);
    }
    await drag(button, 90, -40);
    if (key) {
      await page.keyboard.up(key);
    }
    const now = await seen();
    near(now.x - was.x, 90, 4, `${button} across`);
    near(now.y - was.y, -40, 4, `${button} up`);
    assert.deepEqual([now.turn, now.tilt], [was.turn, was.tilt]);
    was = now;
  }
  await drag("left", 90, 0);
  assert.notEqual((await seen()).turn, was.turn);
  await page.close();
});

test("the model cannot be moved out of reach, and 0 and the next page bring it back", async () => {
  const { page, seen, drag, guide } = await open();
  const own = await seen();
  for (let i = 0; i < 12; i++) {
    await drag("right", 500, 0);
  }
  const far = await seen();
  await drag("right", 500, 0);
  near((await seen()).x, far.x, 2, "at the end of its way");
  await page.keyboard.press("0");
  near((await seen()).x, own.x, 1, "back again");
  await drag("right", 200, 0);
  await guide.locator(".next").click();
  await guide.evaluate((g) => g.updateComplete);
  const off = await guide.evaluate((g) => g.stage.framing.controls.target.distanceTo(g.stage.framing.middle));
  near(off, 0, 1e-6, "the next page is seen from its own view");
  await page.close();
});

test("Shift and an arrow move the model the way the arrow points", async () => {
  const { page, seen, guide } = await open();
  await guide.locator("canvas").first().focus();
  const was = await seen();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowUp");
  const now = await seen();
  assert.ok(now.x > was.x + 20 && now.y < was.y - 20, JSON.stringify([was, now]));
  assert.deepEqual([now.turn, now.tilt], [was.turn, was.tilt]);
  await page.close();
});

test("two fingers move the model, also up and down in a page that scrolls", async () => {
  const { page, guide, seen, at } = await open({ hasTouch: true });
  await guide.evaluate((g) => {
    g.style.height = "700px";
    document.body.style.height = "auto";
    document.body.append(Object.assign(document.createElement("div"), { style: "height:2000px" }));
  });
  await page.waitForTimeout(300);
  const was = await seen();
  const cdp = await page.context().newCDPSession(page);
  const fingers = (type, dy) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [-50, 50].map((dx, id) => ({ x: at[0] + dx, y: at[1] + dy, id })),
    });
  await fingers("touchStart", 0);
  for (let dy = 10; dy <= 100; dy += 10) {
    await fingers("touchMove", dy);
  }
  await fingers("touchEnd");
  const now = await seen();
  assert.equal(await page.evaluate(() => scrollY), 0);
  near(now.y - was.y, 100, 12, "down");
  near(now.zoom, was.zoom, 0.05, "zoom");
  await page.close();
});

test("the ring of the focus is round, lies over the words and comes with the keys, not with a click", async () => {
  const { page, guide, at, box } = await open();
  const ring = () =>
    guide.evaluate((g) => {
      const el = g.renderRoot.querySelector(".ring");
      const { outlineStyle, borderTopLeftRadius, zIndex } = getComputedStyle(el);
      const { left, top, right, bottom } = el.getBoundingClientRect();
      const under = Number(getComputedStyle(g.renderRoot.querySelector(".bar")).zIndex);
      return {
        on: outlineStyle === "solid",
        round: Number.parseFloat(borderTopLeftRadius) > 0,
        over: Number(zIndex) > under,
        box: [left, top, right, bottom],
      };
    });
  await page.mouse.click(...at);
  assert.equal((await ring()).on, false);
  await page.keyboard.press("ArrowLeft");
  const { on, round, over, box: r } = await ring();
  assert.ok(on && round && over);
  assert.ok(r[0] > box.x && r[1] > box.y && r[2] < box.x + box.width && r[3] < box.y + box.height);
  if (process.env.SHOT) {
    await page.screenshot({ path: process.env.SHOT });
  }
  await page.close();
});
