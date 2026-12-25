/** The film as the apps want it: nothing is cut off. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-film-"));
const run = promisify(execFile);
const command = (...args) => run(process.execPath, [join(root, "dist/cli.js"), ...args]);
let browser;
before(async () => {
  const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  browser = await chromium.launch({ channel: "chrome", args });
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true });
});

async function open(name) {
  const file = join(dir, `${name}.html`);
  await command("build", join(root, "examples", name), "--single", file);
  const page = await browser.newPage({ viewport: { width: 1200, height: 720 }, locale: "en-GB" });
  await page.goto(pathToFileURL(file).href);
  await page.locator("assembly-guide canvas").waitFor();
  return { page, guide: page.locator("assembly-guide") };
}
test("in a tall film nothing that moves is cut off", async () => {
  const { page, guide } = await open("side-table");
  const seen = await guide.evaluate(async (g) => {
    await g.ready();
    // The room that is left between the title bar and what the apps cover.
    const host = Object.assign(document.createElement("div"), {
      style: "position:fixed;left:0;top:0;width:549px;height:545px;opacity:0",
    });
    const twin = document.createElement("assembly-guide");
    twin.style.minHeight = "0";
    const beyond = { top: 0, right: 128, bottom: 448, left: 44 };
    Object.assign(twin, { bare: true, ratio: 0.1, calm: false, source: g.everything, beyond });
    host.append(twin);
    document.body.append(host);
    await twin.ready();
    const out = [];
    for (const step of [2, 7, 9, twin.count + 1]) {
      twin.step = step;
      await twin.updateComplete;
      twin.settle();
      const { stage } = twin;
      const { framing, timeline } = stage;
      const end = step > twin.count;
      let over = 0;
      let pictures = 0;
      stage.drawn = () => {
        if (framing.flying && !end) {
          return;
        }
        pictures++;
        const { time } = twin;
        const runs = timeline.steps[step - 1].runs.filter((r) => r.from <= time && r.to >= time);
        const moving = new Set(runs.flatMap((r) => r.ways.flatMap((w) => timeline.members(w.what))));
        const whole = end || (!framing.view.on && !("ball" in framing.view));
        for (const [name, { shown, box }] of stage.state(step - 1, time)) {
          for (let i = 0; shown && (whole || moving.has(name)) && i < 8; i++) {
            const pick = (axis, bit) => (i & bit ? box.max[axis] : box.min[axis]);
            const { x, y } = framing.share(box.min.clone().set(pick("x", 1), pick("y", 2), pick("z", 4)));
            over = Math.max(over, -x, x - 1, -y, y - 1);
          }
        }
      };
      while (twin.advance(0.2)) {
        // every fifth picture of the film
      }
      out.push({ step, over: Math.round(over * 1000) / 1000, some: pictures > 10 });
    }
    host.remove();
    return out;
  });
  assert.deepEqual(
    seen,
    [2, 7, 9, 12].map((step) => ({ step, over: 0, some: true })),
  );
  await page.close();
});
