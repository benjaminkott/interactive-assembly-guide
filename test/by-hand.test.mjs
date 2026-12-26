/** Turning the model by hand: it keeps up with the pointer, and costs no more than it must. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-by-hand-"));
let browser;
let page;
let guide;
before(async () => {
  const file = join(dir, "guide.html");
  const r = spawnSync(
    process.execPath,
    [join(root, "dist/cli.js"), "build", join(root, "examples/side-table"), "--single", file],
    { encoding: "utf8" },
  );
  assert.equal(r.status, 0, r.stderr);
  const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  browser = await chromium.launch({ channel: "chrome", args });
  page = await browser.newPage({ viewport: { width: 1200, height: 750 } });
  page.setDefaultTimeout(process.env.CI ? 30000 : 10000);
  await page.goto(`file://${file}`);
  guide = page.locator("assembly-guide").first();
  await guide.locator("canvas").first().waitFor();
  await guide.evaluate((g) => g.ready());
  await guide.evaluate((g) => g.stage.framing.land());
  await page.waitForTimeout(300);
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true });
});
const angle = () =>
  guide.evaluate((g) => {
    const { position } = g.stage.camera;
    const { target } = g.stage.framing.controls;
    return (Math.atan2(position.y - target.y, position.x - target.x) * 180) / Math.PI;
  });

test("the model is where the hand is after two pictures of a slow computer, and its shadows are not drawn again", async () => {
  const box = await guide.locator("canvas").first().boundingBox();
  const [x, y] = [box.x + box.width * 0.4, box.y + box.height * 0.4];
  const from = await angle();
  await guide.evaluate((g) => {
    window.shadows = 0;
    const map = g.stage.renderer.shadowMap;
    let on = map.needsUpdate;
    Object.defineProperty(map, "needsUpdate", {
      configurable: true,
      get: () => on,
      set: (v) => {
        window.shadows += Number(v);
        on = v;
      },
    });
    cancelAnimationFrame(g.raf); // the pictures come from here now
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 100, y);
  const shadows = await guide.evaluate((g) => {
    g.stage.tick(0.1);
    g.stage.tick(0.1);
    return window.shadows;
  });
  const made = (((from - (await angle())) % 360) + 360) % 360;
  const should = 36000 / box.height;
  assert.ok(Math.abs(made - should) < 0.05 * should, `${made} of ${should} degrees`);
  assert.equal(shadows, 0);
  await page.mouse.up();
});
test("where turning is slow it is drawn with fewer pixels, and sharp again when the hand rests", async () => {
  const seen = await guide.evaluate((g) => {
    const { stage } = g;
    const wide = () => stage.renderer.domElement.width;
    const all = [wide()];
    const turn = (dt) => {
      stage.moved = true;
      stage.tick(dt);
    };
    for (let i = 0; i < 6; i++) {
      turn(0.01);
    }
    all.push(wide());
    for (let i = 0; i < 6; i++) {
      turn(0.1);
    }
    all.push(wide());
    for (let i = 0; i < 4; i++) {
      stage.tick(0.1);
    }
    all.push(wide());
    return all;
  });
  const [first, fast, slow, rest] = seen;
  assert.equal(fast, first);
  assert.ok(slow < 0.7 * first, `${slow} of ${first}`);
  assert.equal(rest, first);
});
