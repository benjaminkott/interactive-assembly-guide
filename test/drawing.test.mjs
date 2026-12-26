/** When the player has a drawing: in the page and out of it, and after the browser has taken the drawing away. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-drawing-"));
let browser;
let hook;
before(async () => {
  const folder = join(dir, "hook");
  cpSync(join(root, "examples/shelf-hook"), folder, { recursive: true });
  cpSync(join(root, "test/fixtures/shelf-hook.en-de.json"), join(folder, "guide.json"));
  const file = join(dir, "hook.html");
  const r = spawnSync(process.execPath, [join(root, "dist/cli.js"), "build", folder, "--single", file], {
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
  hook = `file://${file}`;
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true });
});

/** A page with the guide in it and one player that is ready. It counts the drawings made and the frames asked for. */
async function open(options = {}) {
  const page = await browser.newPage({
    viewport: { width: 900, height: 700 },
    locale: "en-GB",
    reducedMotion: "reduce",
    ...options,
  });
  page.setDefaultTimeout(process.env.CI ? 30000 : 10000); // a rented computer draws slowly
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await page.addInitScript(() => {
    window.made = window.asked = 0;
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
      const had = this.known;
      const own = getContext.call(this, kind, ...more);
      if (/webgl/.test(kind) && own && !had) {
        this.known = true;
        window.made++;
      }
      return own;
    };
    const ask = window.requestAnimationFrame;
    window.requestAnimationFrame = (f) => {
      window.asked++;
      return ask.call(window, f);
    };
    window.later = (ms) => new Promise((r) => setTimeout(r, ms));
  });
  await page.goto(hook);
  const guide = page.locator("assembly-guide").first();
  await guide.evaluate((g) => g.ready());
  return { page, guide, problems };
}
/** The share of the picture that is not its background. */
async function drawn(page, guide) {
  await page.waitForTimeout(300);
  const png = await guide.locator(".stage").screenshot();
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      n += Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 60;
    }
    return n / (d.length / 4);
  }, png.toString("base64"));
}
/** Goes to a step and leaves only the picture, without words. */
const alone = (guide) =>
  guide.evaluate(async (g) => {
    g.bare = true;
    g.step = 1;
    await g.updateComplete;
    g.renderRoot.querySelector(".over").style.visibility = "hidden";
  });

test("a player that is removed before it could begin does nothing, and begins when it comes back", async () => {
  const { page, problems } = await open();
  const out = await page.evaluate(async () => {
    const first = document.querySelector("assembly-guide");
    const { src } = first;
    first.remove();
    const g = document.createElement("assembly-guide");
    g.src = src;
    let before = 0;
    const idle = async () => {
      await window.later(1200);
      const [frames, made] = [window.asked, window.made];
      await window.later(300);
      return { frames: window.asked - frames, made: made - before, stage: g.stage !== null };
    };
    before = window.made;
    document.body.append(g);
    g.remove();
    const fresh = await idle();
    document.body.append(g);
    await g.ready();
    const back = g.stage !== null;
    before = window.made;
    g.src = `${src}`.replace("#", "./#");
    g.src = src;
    g.variant = "";
    g.remove();
    const changed = await idle();
    document.body.append(g);
    g.variant = null;
    await g.ready();
    return { fresh, back, changed, again: g.stage !== null };
  });
  const nothing = { frames: 0, made: 0, stage: false };
  assert.deepEqual(out, { fresh: nothing, back: true, changed: nothing, again: true });
  assert.deepEqual(problems, []);
  await page.close();
});
test("a drawing that the browser takes and gives back is drawn again", async () => {
  const { page, guide, problems } = await open();
  await alone(guide);
  const before = await drawn(page, guide);
  assert.ok(before > 0.02, `${before}`);
  await guide.evaluate(async (g) => {
    const lose = g.renderRoot.querySelector(".stage>canvas").getContext("webgl2").getExtension("WEBGL_lose_context");
    lose.loseContext();
    await window.later(300);
    lose.restoreContext();
  });
  const after = await drawn(page, guide);
  assert.ok(Math.abs(after - before) < 0.005, `${before} before, ${after} after`);
  assert.deepEqual(problems, []);
  await page.close();
});
test("a drawing that is lost for good is made anew when the player comes into view, and where it stood", async () => {
  const { page, guide, problems } = await open();
  await alone(guide);
  await guide.evaluate((g) => g.seek(0.5));
  const before = await drawn(page, guide);
  const seen = await guide.evaluate(async (g) => {
    const canvas = g.renderRoot.querySelector(".stage>canvas");
    const time = g.seconds;
    const made = window.made;
    canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext();
    await window.later(500);
    const atOnce = window.made - made;
    g.style.marginTop = "3000px";
    await window.later(300);
    const away = window.made - made;
    g.style.marginTop = "";
    await window.later(500);
    return { atOnce, away, back: window.made - made, same: g.seconds === time && g.step === 1 };
  });
  assert.deepEqual(seen, { atOnce: 0, away: 0, back: 1, same: true });
  const after = await drawn(page, guide);
  assert.ok(Math.abs(after - before) < 0.005, `${before} before, ${after} after`);
  assert.deepEqual(problems, []);
  await page.close();
});
test("more players than the browser draws for: they do not take the drawings from each other, and one that leaves makes room", async () => {
  const { page, guide, problems } = await open();
  await alone(guide);
  const out = await page.evaluate(async () => {
    const first = document.querySelector("assembly-guide");
    document.body.style.cssText = "display:grid;grid-template-columns:repeat(6,1fr);height:auto";
    first.style.cssText = "height:100px;min-height:0";
    const { src } = first;
    const others = [];
    for (let i = 0; i < 17; i++) {
      const g = document.createElement("assembly-guide");
      Object.assign(g, { src, bare: true, step: 1 });
      g.style.cssText = "height:100px;min-height:0";
      document.body.append(g);
      await g.ready();
      others.push(g);
    }
    const all = [first, ...others];
    const gone = (g) => g.renderRoot.querySelector(".stage>canvas").getContext("webgl2").isContextLost();
    const lost = () => all.filter((g) => g.isConnected && gone(g)).length;
    await window.later(500);
    const made = window.made;
    const crowded = { lost: lost(), first: gone(first) };
    await window.later(1500);
    const still = window.made - made;
    others.at(-1).remove();
    await window.later(500);
    const one = { lost: lost(), made: window.made - made };
    for (const g of others) {
      g.remove();
    }
    await window.later(500);
    first.style.cssText = "";
    document.body.style.cssText = "";
    return { crowded, still, one, all: { lost: lost(), made: window.made - made } };
  });
  assert.deepEqual(out, {
    crowded: { lost: 2, first: true },
    still: 0,
    one: { lost: 1, made: 1 },
    all: { lost: 0, made: out.all.made },
  });
  assert.ok(out.all.made <= 2, `${out.all.made} drawings made`);
  await guide.evaluate((g) => {
    g.renderRoot.querySelector(".over").style.visibility = "hidden";
  });
  assert.ok((await drawn(page, guide)) > 0.02);
  assert.deepEqual(problems, []);
  await page.close();
});
test("another language changes the words in the picture while the guide is paused", async () => {
  const { page, guide } = await open({ reducedMotion: "no-preference" });
  const words = () => guide.evaluate((g) => g.renderRoot.querySelector(".over").innerText.replace(/\s+/g, " ").trim());
  await guide.evaluate(async (g) => {
    g.step = 2;
    await g.updateComplete;
    await window.later(1500);
    g.seek(0.5);
    await window.later(300);
  });
  const english = await words();
  assert.match(english, /Turn 90°/);
  const say = (lang) =>
    guide.evaluate(async (g, lang) => {
      g.lang = lang;
      await g.updateComplete;
      await window.later(300);
    }, lang);
  await say("de");
  assert.match(await words(), /Drehen 90°/);
  await say("en");
  assert.equal(await words(), english);
  await page.close();
});
