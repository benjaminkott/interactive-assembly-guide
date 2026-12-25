/** Which step the reader is at: the title bar of the player, the film, the sheet and the Markdown pictures. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL("..", import.meta.url));
const cli = join(root, "dist/cli.js");
const dir = mkdtempSync(join(tmpdir(), "guide-steps-"));
const run = promisify(execFile);
const command = (...args) => run(process.execPath, [cli, ...args]);
const PHONE = { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true };
const pages = {};
let browser;

async function packed(name, folder) {
  const file = join(dir, `${name}.html`);
  await command("build", folder, "--single", file);
  pages[name] = pathToFileURL(file).href;
}
/** A guide of 28 steps, more than stand side by side on a phone. */
async function longGuide() {
  const folder = mkdtempSync(join(dir, "long-"));
  const steps = Array.from({ length: 28 }, (_, i) => ({ title: `Step with the name ${i + 1}`, show: ["block"] }));
  const guide = {
    format: "assembly-guide",
    version: 1,
    title: "Long guide",
    parts: {
      block: {
        box: [
          [0, 0, 0],
          [10, 10, 10],
        ],
      },
    },
    steps,
  };
  writeFileSync(join(folder, "guide.json"), JSON.stringify(guide));
  await packed("long", folder);
}
before(async () => {
  const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  const examples = ["esp32-sensor", "side-table"].map((name) => packed(name, join(root, "examples", name)));
  browser = await chromium.launch({ channel: "chrome", args });
  await Promise.all([longGuide(), ...examples]);
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true });
});

async function open(name, step, options = {}) {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 720 },
    locale: "en-GB",
    reducedMotion: "reduce",
    ...options,
  });
  await page.goto(`${pages[name]}#step-${step}`);
  await page.locator("assembly-guide canvas").waitFor();
  return { page, guide: page.locator("assembly-guide") };
}

for (const [where, options, number, says, name] of [
  ["wide", {}, ".number", "3 / 6", "Weather Sensor"],
  ["on a phone", PHONE, ".number", "3 / 6", "Weather Sensor"],
]) {
  test(`${where} the player says the step, its title and the guide's name`, async () => {
    const { page, guide } = await open("esp32-sensor", 3, options);
    const text = (part) => guide.locator(part).textContent();
    assert.equal(await text(number), says);
    assert.equal(await text(".spoken"), "Step 3 of 6");
    assert.equal(await text("h2"), "Connect the power");
    assert.equal(await text(".name"), name);
    assert.equal(await guide.locator(number).getAttribute("aria-hidden"), "true");
    const heights = await guide.evaluate(async (g) => {
      const all = [];
      for (g.step = 0; ; g.step++) {
        await g.updateComplete;
        all.push(g.renderRoot.querySelector(".stage").getBoundingClientRect().top);
        if (g.step > g.count) {
          return all;
        }
      }
    });
    assert.equal(new Set(heights).size, 1, `the picture keeps its place: ${heights}`);
    await page.close();
  });
}

test("wide, a click on a piece of the line goes to every step", async () => {
  const { page, guide } = await open("side-table", 2);
  const pieces = guide.locator(".piece");
  assert.equal(await pieces.count(), 13);
  for (const i of [1, 11, 2, 10, 3, 9, 4, 8, 5, 7, 6]) {
    await pieces.nth(i).click();
    assert.equal(await guide.evaluate((g) => g.step), i);
  }
  await page.close();
});

test("on a phone a tap in the list goes to every step, and the arrow keys go on from there", async () => {
  const { page, guide } = await open("side-table", 2, PHONE);
  const step = () => guide.evaluate((g) => g.step);
  const rows = guide.locator(".index .row");
  for (let i = 0; i <= 12; i++) {
    await page.getByRole("radio", { name: "All steps" }).tap();
    assert.equal(await rows.count(), 13);
    await rows.nth(i).tap();
    assert.equal(await step(), i);
  }
  for (const [key, to] of [
    ["ArrowLeft", 11],
    ["ArrowLeft", 10],
    ["ArrowRight", 11],
    ["ArrowRight", 12],
  ]) {
    await page.keyboard.press(key);
    await guide.evaluate((g) => g.updateComplete);
    assert.equal(await step(), to, key);
    assert.ok(await guide.evaluate((g) => g.renderRoot.activeElement !== null), `the focus stays with ${key}`);
  }
  await page.close();
});

test("28 steps on a phone can be touched, and the one that is on is in sight", async () => {
  const { page, guide } = await open("long", 28, PHONE);
  for (const step of [28, 14, 1]) {
    await guide.evaluate(async (g, step) => {
      g.step = step;
      await g.updateComplete;
    }, step);
    await page.getByRole("radio", { name: "All steps" }).tap();
    await page.waitForTimeout(150);
    const list = await guide.locator(".index").boundingBox();
    const row = guide.locator(".index .row").nth(step);
    assert.equal(await row.getAttribute("aria-current"), "step");
    const { x, y, width, height } = await row.boundingBox();
    assert.ok(width >= 24 && height >= 44, `${width} × ${height}`);
    assert.ok(x >= 0 && x + width <= 390, `step ${step} at ${x}`);
    assert.ok(y >= list.y && y + height <= list.y + list.height, `step ${step} at ${y}`);
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.close();
});

test("the number can be read, light, dark and with a pale accent", async () => {
  for (const [colorScheme, accent] of [
    ["light"],
    ["dark"],
    ["light", "#f5e6a8"],
    ["dark", "#f5e6a8"],
    ["light", "#7dd3fc"],
  ]) {
    const { page, guide } = await open("side-table", 3, { colorScheme });
    const [paper, ink] = await guide.evaluate((g, accent) => {
      if (accent) {
        document.documentElement.style.setProperty("--bk-accent", accent);
      }
      return ["--bk-accent-solid", "--bk-on-accent"].map((token) => g.color(token));
    }, accent);
    const light = (hex) =>
      [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const [low, high] = [light(paper), light(ink)].sort((a, b) => a - b);
    const contrast = (high + 0.05) / (low + 0.05);
    assert.ok(contrast >= 4.5, `${colorScheme} ${accent ?? ""}: ${ink} on ${paper} is ${contrast.toFixed(2)}`);
    await page.close();
  }
});

test("a view the player chose shows all that stands still, above the slider", async () => {
  for (const [name, step, share] of [
    ["esp32-sensor", 3, 0.2],
    ["esp32-sensor", 4, 0.2],
    ["side-table", 11, 0.55],
  ]) {
    for (const options of [{}, PHONE]) {
      const { page, guide } = await open(name, step, options);
      const out = await guide.evaluate((g, share) => {
        g.seek(share);
        const { stage } = g;
        const root = g.renderRoot;
        const plan = stage.timeline.steps[g.step - 1];
        const { clientWidth: w, clientHeight: h } = root.querySelector(".stage");
        const moved = new Set(plan.runs.flatMap((r) => r.ways.flatMap((way) => stage.timeline.members(way.what))));
        // Where the room for the words begins; the ground that fades in above it covers nothing.
        const low = root.querySelector(".room-low").offsetTop;
        const over = [];
        stage.camera.updateMatrixWorld();
        for (const [part, { mesh, box }] of stage.parts) {
          if (mesh.visible && !moved.has(part)) {
            for (let i = 0; i < 8; i++) {
              const corner = box.min
                .clone()
                .set(...["x", "y", "z"].map((axis, k) => box[i & (1 << k) ? "max" : "min"][axis]));
              const { x, y } = corner.applyMatrix4(mesh.matrix).project(stage.camera);
              const px = ((x + 1) / 2) * w;
              const py = ((1 - y) / 2) * h;
              if (px < 0 || px > w || py < 0 || py > low) {
                over.push(`${part} ${Math.round(px)}, ${Math.round(py)}`);
              }
            }
          }
        }
        return over;
      }, share);
      assert.deepEqual(out, [], `${name} ${step}`);
      await page.close();
    }
  }
});

test("the film has the bar above the picture, not over it", async () => {
  const { page, guide } = await open("long", 1);
  const seen = await guide.evaluate(async (g) => {
    const video = Object.assign(document.createElement("video"), {
      muted: true,
      src: URL.createObjectURL(await g.film({ width: 640, height: 360, steps: [3] })),
    });
    document.body.append(video);
    const shown = new Promise((done) => video.requestVideoFrameCallback(done));
    await video.play();
    await shown;
    const pen = Object.assign(document.createElement("canvas"), { width: 640, height: 360 }).getContext("2d");
    pen.drawImage(video, 0, 0);
    const at = (x, y) => [...pen.getImageData(x, y, 1, 1).data].slice(0, 3);
    const hex = g.color("--bk-accent-solid");
    return {
      pill: at(19, 24),
      accent: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)),
      head: at(630, 24),
      ground: at(5, 350),
    };
  });
  const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 24);
  assert.ok(near(seen.pill, seen.accent), JSON.stringify(seen));
  assert.ok(near(seen.head, [255, 255, 255]) && seen.ground.every((x) => x > 225 && x < 250), JSON.stringify(seen));
  await page.close();
});

test("the sheet has the same number and brings its font", async () => {
  const file = join(dir, "sheet.html");
  await command("sheet", join(root, "examples/shelf-hook"), "--out", file);
  const text = readFileSync(file, "utf8");
  for (const step of [1, 2]) {
    assert.ok(text.includes(`<b>${step}</b><i>/</i><span>2</span>`), String(step));
  }
  assert.match(text, /@font-face\{font-family:"Inter Variable"/);
});
