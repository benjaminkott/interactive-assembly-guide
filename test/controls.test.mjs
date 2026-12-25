/** The controls at the bottom of the picture, in a real browser: where they stand and what they say. What a finger does on a phone is in phone.test.mjs. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-controls-"));
const WIDE = { width: 1200, height: 750 };
const PHONE = { width: 390, height: 844 };
const LONG = "Lift the right side over the shelf and the cross rails and press it down until no gap is left anywhere";
let browser;
const urls = {};
const pack = (name, folder) => {
  const file = join(dir, `${name}.html`);
  const r = spawnSync(process.execPath, [join(root, "dist/cli.js"), "build", folder, "--single", file], {
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
  urls[name] = `file://${file}`;
};
before(async () => {
  for (const name of ["side-table", "toy-harbour"]) {
    pack(name, join(root, "examples", name));
  }
  const folder = join(dir, "long");
  cpSync(join(root, "examples/side-table"), folder, { recursive: true });
  const guide = JSON.parse(readFileSync(join(folder, "guide.json"), "utf8"));
  guide.steps[7].title = LONG;
  writeFileSync(join(folder, "guide.json"), JSON.stringify(guide));
  pack("long", folder);
  const many = join(dir, "many");
  mkdirSync(many);
  const block = {
    box: [
      [0, 0, 0],
      [40, 30, 20],
    ],
  };
  const lid = {
    box: [
      [0, 0, 20],
      [40, 30, 26],
    ],
  };
  const steps = Array.from({ length: 30 }, (_, i) => ({
    title: `Step with the name ${i + 1}`,
    show: i < 14 ? ["block"] : ["block", "lid"],
    ...(i === 14 && { moves: [{ what: "lid", from: [0, 0, 40] }] }),
  }));
  const thirty = { format: "assembly-guide", version: 1, title: "Many steps", parts: { block, lid }, steps };
  writeFileSync(join(many, "guide.json"), JSON.stringify(thirty));
  pack("many", many);
  const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  browser = await chromium.launch({ channel: "chrome", args });
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true });
});
async function open(name, hash = "", options = {}) {
  const page = await browser.newPage({ viewport: WIDE, locale: "en-GB", reducedMotion: "reduce", ...options });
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
  return { page, guide, problems };
}
/** Where things stand, and which of them are seen. */
const look = (guide) =>
  guide.evaluate(async (g) => {
    await g.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const box = (s) => {
      const el = g.renderRoot.querySelector(s);
      if (!el?.checkVisibility({ visibilityProperty: true })) {
        return null;
      }
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return { left, top, right, bottom };
    };
    const text = (s) => g.renderRoot.querySelector(s)?.textContent.replace(/\s+/g, " ").trim() ?? null;
    return {
      stage: box(".stage"),
      room: g.renderRoot.querySelector(".room-low").getBoundingClientRect().top,
      now: box(".now"),
      title: box("h2"),
      play: box(".bar bk-button"),
      line: box(".line"),
      slider: box(".bar bk-input-slider"),
      take: box(".along"),
      side: box(".side"),
      back: box(".nav bk-button"),
      next: box(".next"),
      says: { where: text(".where"), number: text(".number"), title: text("h2"), spoken: text(".spoken") },
    };
  });

test("wide, the words, the play button and the slider stand in the room at the bottom of the picture on every page", async () => {
  for (const name of ["side-table", "toy-harbour", "long"]) {
    const { page, guide, problems } = await open(name);
    const count = await guide.evaluate((g) => g.count);
    const places = new Set();
    const buttons = new Set();
    for (let step = 0; step <= count + 1; step++) {
      await guide.evaluate((g, step) => {
        g.step = step;
      }, step);
      const at = await look(guide);
      const about = `${name} ${step}: ${JSON.stringify(at)}`;
      assert.equal(at.stage.top, 0, about);
      assert.ok(at.now.top >= at.room - 1 && at.now.bottom < at.stage.bottom - 30, about);
      assert.ok(at.title.right <= at.stage.right, about);
      if (at.play) {
        assert.ok(at.play.right < at.now.left && at.play.bottom <= at.stage.bottom, about);
        assert.ok(at.slider.left >= at.line.left && at.slider.right <= at.line.right, about);
        buttons.add(at.play.top);
      }
      assert.ok(at.line.top >= at.now.bottom && at.line.bottom <= at.stage.bottom, about);
      assert.ok(at.line.left === at.now.left && at.line.right === at.now.right, about);
      // The last line of the title is where it is on every page, with a movement or without.
      places.add(Math.round(at.title.bottom));
      if (at.next) {
        assert.ok(at.next.left > at.side.left && at.next.bottom <= at.side.bottom, about);
      }
    }
    assert.equal(places.size, 1, `${name}: the titles end at ${[...places]}`);
    assert.equal(buttons.size, 1, `${name}: the play button is at ${[...buttons]}`);
    assert.deepEqual(problems, []);
    await page.close();
  }
});
test("the words name the guide, the chapter, the step and its title, and the chapter leads to the list", async () => {
  const table = await open("side-table", "#step-8");
  assert.deepEqual((await look(table.guide)).says, {
    where: "Side Table",
    number: "8 / 11",
    title: "Put the right side on",
    spoken: "Step 8 of 11",
  });
  await table.page.close();
  const { page, guide } = await open("toy-harbour");
  assert.deepEqual((await look(guide)).says, {
    where: "4 chapters",
    number: null,
    title: "Toy harbour",
    spoken: "",
  });
  await page.goto(`${urls["toy-harbour"]}#chapter-3-step-4`);
  const asked = await look(guide);
  assert.match(asked.says.where, /^Toy harbour ?· ?Chapter 3 · The lighthouse$/);
  assert.deepEqual([asked.says.number, asked.says.title], ["4 / 4", "Which roof does the lighthouse get?"]);
  assert.deepEqual([asked.play, asked.slider], [null, null]);
  await page.getByRole("button", { name: "Chapter 3 · The lighthouse" }).click();
  assert.equal(await guide.evaluate((g) => g.step), 0);
  await page.close();
});
test("wide, the button plays, the slider goes to a moment, and the model can be turned through the words", async () => {
  const { page, guide } = await open("side-table", "#step-8");
  await guide.locator(".bar bk-input-slider").click({ position: { x: 125, y: 18 } });
  const share = await guide.evaluate((g) => g.share);
  assert.ok(share > 0.3 && share < 0.6, String(share));
  await guide.locator(".bar bk-button").click();
  await page.waitForFunction((was) => document.querySelector("assembly-guide").share > was, share);
  const hit = await guide.evaluate((g) => {
    const r = g.renderRoot.querySelector("h2").getBoundingClientRect();
    return g.renderRoot.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2).localName;
  });
  assert.equal(hit, "canvas");
  await page.close();
});
test("wide, the download is an icon above the panel that says its name", async () => {
  const { page, guide } = await open("side-table", "#step-8");
  const at = await look(guide);
  assert.ok(at.take.left > at.side.left && at.take.bottom <= at.side.top, JSON.stringify(at));
  const button = page.getByRole("button", { name: "Download" });
  assert.equal((await button.innerText()).trim(), "");
  const tip = guide.locator("[role=tooltip]", { hasText: "Download" });
  assert.equal(await tip.isVisible(), false);
  await button.hover();
  await tip.waitFor();
  await button.click();
  await guide.locator(".kinds .kind").first().waitFor();
  await page.close();
});
test("a player that becomes narrow has the words over the text and the switch on the picture, and the other way round", async () => {
  const { page, guide, problems } = await open("side-table", "#step-8");
  await guide.evaluate((g) => g.seek(0.4));
  await page.setViewportSize(PHONE);
  await page.waitForTimeout(150);
  const narrow = await look(guide);
  const about = JSON.stringify(narrow);
  assert.ok(narrow.stage.top === 0 && narrow.stage.right === 390 && narrow.side.top === narrow.stage.bottom, about);
  assert.ok(narrow.now.top >= narrow.room - 1 && narrow.line.bottom <= narrow.stage.bottom, about);
  assert.ok(narrow.play.right < narrow.now.left && narrow.take.bottom < narrow.now.top, about);
  assert.equal(await guide.locator("h2").count(), 1);
  await page.setViewportSize(WIDE);
  await page.waitForTimeout(150);
  const wide = await look(guide);
  assert.ok(wide.stage.bottom === 750 && wide.side.left === wide.stage.right, JSON.stringify(wide));
  assert.deepEqual(
    await guide.evaluate((g) => [g.step, g.share, g.renderRoot.querySelector("bk-input-slider").value]),
    [8, 0.4, 0.4],
  );
  assert.deepEqual(problems, []);
  await page.close();
});

/** The line, piece by piece: its state, how wide it is, and whether the slider stands in its place. */
const line = (guide) =>
  guide.evaluate(async (g) => {
    await g.updateComplete;
    const all = [...g.renderRoot.querySelectorAll(".piece")];
    const playing = g.renderRoot.querySelector(".playing");
    const seen = [...all.filter((p) => !p.hidden), ...(playing.hidden ? [] : [playing])]
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .sort((a, b) => a.r.left - b.r.left);
    return {
      width: g.renderRoot.querySelector(".line").clientWidth,
      states: all.map((p) =>
        p.classList.contains("out") ? "out" : (["done", "here"].find((s) => p.classList.contains(s)) ?? ""),
      ),
      titles: all.map((p) => p.title),
      now: seen.findIndex(({ el }) => el === playing || el.classList.contains("here")),
      slider: !playing.hidden,
      widths: seen.map(({ r }) => Math.round(r.width * 10) / 10),
      stops: all.filter((p) => p.firstElementChild.tabIndex >= 0).length,
    };
  });

test("the line has a piece for every page, and the slider takes the place of the one that is on", async () => {
  const { page, guide } = await open("side-table", "#step-8");
  const at = await line(guide);
  assert.deepEqual(at.states, ["done", ...Array(7).fill("done"), "here", "", "", "", ""]);
  assert.deepEqual([at.now, at.slider, at.stops], [8, true, 0]);
  assert.equal(at.widths.length, 13);
  const share = at.widths[8] / at.width;
  assert.ok(share > 0.38 && share < 0.45, String(share));
  await guide.evaluate((g) => {
    g.step = 0;
  });
  const first = await line(guide);
  assert.deepEqual([first.now, first.slider, first.states.filter(Boolean)], [0, false, ["here"]]);
  await guide.evaluate((g) => {
    g.step = g.count + 1;
  });
  const calm = await line(guide);
  assert.deepEqual([calm.now, calm.slider], [12, false]);
  await page.close();
  const moving = await open("side-table", "#step-end", { reducedMotion: "no-preference" });
  const end = await line(moving.guide);
  assert.deepEqual([end.now, end.slider], [12, true]);
  assert.ok(end.widths[12] / end.width > 0.38, JSON.stringify(end));
  await moving.page.close();
});
test("in a chapter its steps are pieces and each other chapter is one, and a question is a piece of its own", async () => {
  const { page, guide } = await open("toy-harbour", "#chapter-2-step-1");
  const at = await line(guide);
  assert.equal(at.titles.length, 1 + 1 + 6 + 2 + 1, at.titles.join(", "));
  assert.deepEqual([at.titles[0], at.titles[1], at.titles[8]], ["Toy harbour", "1 The quay", "3 The lighthouse"]);
  assert.deepEqual([at.now, at.states[2], at.states[4]], [3, "done", ""]);
  await guide.locator(".piece").nth(8).click();
  assert.equal(await guide.evaluate((g) => g.chapter), 3);
  await page.goto(`${urls["toy-harbour"]}#chapter-3-step-4`);
  const asked = await line(guide);
  assert.equal(asked.titles[asked.now], "Which roof does the lighthouse get?");
  assert.ok(!asked.slider && asked.widths[asked.now] / asked.width < 0.25, JSON.stringify(asked));
  await page.close();
});
test("a piece that is wide enough leads to its page, a narrow one only shows, and neither is a stop for the tab key", async () => {
  const { page, guide, problems } = await open("many", "#step-15");
  const many = await line(guide);
  assert.equal(many.widths.length, 32);
  assert.ok(
    many.widths.every((w, i) => i === many.now || (w >= 3 && w < 24)),
    JSON.stringify(many.widths),
  );
  assert.equal(many.stops, 0);
  const hit = async (n) => {
    const r = await guide.locator(".piece").nth(n).boundingBox();
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    return guide.evaluate((g) => g.step);
  };
  assert.equal(await hit(20), 15, "too narrow");
  await page.goto(`${urls.many}#step-end`);
  await page.setViewportSize({ width: 1900, height: 900 });
  await guide.evaluate((g) => g.ready());
  const roomy = await line(guide);
  assert.ok(roomy.widths[20] >= 24, JSON.stringify(roomy.widths));
  assert.equal(await hit(20), 20, "wide enough");
  assert.equal(await guide.evaluate((g) => g.renderRoot.activeElement?.classList.contains("next")), true);
  assert.deepEqual(problems, []);
  await page.close();
});
test("the pieces keep their widths while the reader drags through the step", async () => {
  const { page, guide } = await open("side-table", "#step-8");
  const before = (await line(guide)).widths;
  const track = await guide.locator(".playing").boundingBox();
  const y = track.y + track.height / 2;
  await page.mouse.move(track.x + 0.2 * track.width, y);
  await page.mouse.down();
  const shares = [];
  // Out over the neighbours on both sides as well: the hand stays on the knob.
  for (const k of [0.3, 0.6, 0.9, 1.2, 0.5, -0.2, 0.4]) {
    await page.mouse.move(track.x + k * track.width, y, { steps: 3 });
    shares.push(await guide.evaluate((g) => g.share));
    assert.deepEqual((await line(guide)).widths, before);
    assert.equal(await guide.evaluate((g) => g.step), 8);
  }
  await page.mouse.up();
  assert.ok(shares[0] < shares[1] && shares[1] < shares[2] && shares[3] === 1 && shares[5] === 0, String(shares));
  assert.equal(await guide.evaluate((g) => g.step), 8);
  // From the slider the arrow keys go through the motion.
  const was = await guide.evaluate((g) => g.share);
  await page.keyboard.press("ArrowRight");
  assert.ok((await guide.evaluate((g) => g.share)) > was);
  assert.equal(await guide.evaluate((g) => g.step), 8);
  await page.close();
});
