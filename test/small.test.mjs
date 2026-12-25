/** Small and low players and long titles: the model keeps its share, nothing covers anything, all can be reached. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-small-"));
const NAME = "Das kleine Steckhaus mit rotem Dach, Garten und Zaun für die Ablage im Kinderzimmer";
const CHAPTER = "Das rote Dach mit First und Schornstein auf die Wände setzen";
const TITLE =
  "Das fertige Dach mit der untersten Reihe auf die weißen Steine der Hauswände setzen und ringsum gleichmäßig fest andrücken, bis nirgends mehr ein Spalt zu sehen ist";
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
  for (const name of ["side-table", "key-rail"]) {
    pack(name, join(root, "examples", name));
  }
  const folder = join(dir, "long");
  cpSync(join(root, "examples/side-table"), folder, { recursive: true });
  const guide = JSON.parse(readFileSync(join(folder, "guide.json"), "utf8"));
  guide.title = NAME;
  guide.steps[0].chapter = { title: "Anfang" };
  guide.steps[5].chapter = { title: CHAPTER };
  guide.steps[7].title = TITLE;
  writeFileSync(join(folder, "guide.json"), JSON.stringify(guide));
  pack("long", folder);
  const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  browser = await chromium.launch({ channel: "chrome", args });
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true });
});
async function open(name, [width, height], hash = "", locale = "en-GB") {
  const page = await browser.newPage({ viewport: { width, height }, locale, reducedMotion: "reduce" });
  page.setDefaultTimeout(process.env.CI ? 30000 : 10000);
  await page.goto(`${urls[name]}${hash}`);
  const guide = page.locator("assembly-guide").first();
  await guide.locator("canvas").first().waitFor();
  await guide.evaluate(async (g) => {
    g.exports = true;
    await g.ready();
  });
  return { page, guide };
}
/** Goes to the page with this title. */
const turnTo = (guide, title) =>
  guide.evaluate(async (g, title) => {
    for (g.step = 0; ; g.step++) {
      await g.updateComplete;
      if (g.renderRoot.querySelector("h2").textContent === title) {
        return;
      }
      if (g.step > g.count) {
        throw new Error(`no page is called ${title}`);
      }
    }
  }, title);
/** Where everything is that is seen now, and how much of the picture's height the words and buttons leave free. */
const look = (guide) =>
  guide.evaluate(async (g) => {
    await g.updateComplete;
    await new Promise((r) => setTimeout(r, 100));
    const root = g.renderRoot;
    const boxes = {};
    for (const [name, selector] of Object.entries({
      view: ".tools > :first-child",
      take: ".along",
      play: ".bar bk-button",
      now: ".now",
      line: ".line",
      nav: ".nav",
      body: ".body",
    })) {
      const el = root.querySelector(selector);
      const box = el?.getBoundingClientRect();
      // What the open list covers on a phone is not there for the reader.
      if (box?.width && el.checkVisibility({ visibilityProperty: true })) {
        const at = root.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
        const under = at && !el.contains(at) && !at.contains(el) && at.closest(".side");
        if (!under || el.closest(".side")) {
          boxes[name] = [box.left, box.top, box.right, box.bottom];
        }
      }
    }
    const stage = root.querySelector(".stage").getBoundingClientRect();
    const high = (s) => root.querySelector(s)?.offsetHeight ?? 0;
    const h2 = root.querySelector("h2");
    const whole = root.querySelector(".whole");
    const side = root.querySelector(".body, .list")?.getBoundingClientRect();
    return {
      boxes,
      width: g.clientWidth,
      height: g.clientHeight,
      picture: stage.height,
      share: (stage.height - high(".room-top") - high(".room-low")) / stage.height,
      text: side?.height,
      cut: h2.scrollHeight > h2.clientHeight + 1,
      whole: whole?.checkVisibility() ? whole.textContent : null,
    };
  });
function check(at, about) {
  const all = Object.entries(at.boxes);
  const said = `${about}: ${JSON.stringify(at)}`;
  for (const [name, [l, t, r, b]] of all) {
    assert.ok(l >= -1 && t >= -1 && r <= at.width + 1 && b <= at.height + 1, `${name} is outside, ${said}`);
    for (const [other, [l2, t2, r2, b2]] of all) {
      const over = Math.min(r, r2) - Math.max(l, l2) > 1 && Math.min(b, b2) - Math.max(t, t2) > 1;
      assert.ok(name === other || !over, `${name} and ${other} are over each other, ${said}`);
    }
  }
  assert.ok(at.share >= 0.5, `the model has less than half of the picture, ${said}`);
  assert.ok((at.share * at.picture) / at.height >= 0.25, `the model has less than a quarter of the player, ${said}`);
}
const SIZES = [
  [360, 480],
  [320, 480],
  [320, 568],
  [844, 390],
  [667, 375],
];

for (const size of SIZES) {
  test(`at ${size.join(" x ")}, everything has its place and the model half of the picture`, async () => {
    const { page, guide } = await open("side-table", size);
    for (const step of [0, 2, 8, 12]) {
      await guide.evaluate((g, step) => {
        g.step = step;
      }, step);
      const at = await look(guide);
      check(at, `page ${step}`);
      assert.equal(at.whole, at.cut ? await guide.locator("h2").textContent() : null, `page ${step}`);
      assert.ok(at.boxes.view && at.boxes.take && at.boxes.now && at.boxes.line && at.boxes.nav, `page ${step}`);
    }
    // The last line of the text can be scrolled to, above Back and Next.
    await guide.evaluate((g) => {
      g.step = 8;
    });
    await look(guide);
    const left = await guide.locator(".body").evaluate((body) => {
      const scroller = body.scrollHeight > body.clientHeight ? body : body.closest(".side");
      scroller.scrollTop = scroller.scrollHeight;
      const nav = body.getRootNode().querySelector(".nav").getBoundingClientRect();
      return body.lastElementChild.getBoundingClientRect().bottom - nav.top;
    });
    assert.ok(left <= 1, `${left}`);
    await page.close();
  });
  test(`at ${size.join(" x ")}, the open list leaves the switch and the buttons, and a step in it can be chosen`, async () => {
    const { page, guide } = await open("side-table", size, "#step-2");
    await page.getByRole("radio", { name: "All steps" }).click();
    const at = await look(guide);
    check(at, "list");
    assert.ok(at.boxes.view && at.boxes.take && at.boxes.nav, JSON.stringify(at));
    await page
      .getByRole("button", { name: /Put the right side on/ })
      .last()
      .click();
    assert.equal(await guide.evaluate((g) => g.step), 8);
    await page.getByRole("radio", { name: "Guide" }).click();
    check(await look(guide), "back in the guide");
    await page.close();
  });
  test(`at ${size.join(" x ")}, the two ways of a question stand side by side and clear of the words`, async () => {
    const { page, guide } = await open("key-rail", size, "#step-2");
    await guide.locator(".way").nth(1).waitFor();
    const at = await look(guide);
    check(at, "question");
    const [a, b] = await guide.locator(".way").evaluateAll((ways) =>
      ways.map((w) => {
        const { left, top, right, bottom, height } = w.getBoundingClientRect();
        return { left, top, right, bottom, height };
      }),
    );
    assert.ok(a.top === b.top && a.right < b.left, JSON.stringify([a, b]));
    assert.ok(a.height >= 120, JSON.stringify(a));
    assert.ok(a.bottom <= at.boxes.now[1] + 1, JSON.stringify([a, at]));
    if (at.boxes.view[0] < b.right) {
      assert.ok(a.top >= at.boxes.view[3] - 1, JSON.stringify([a, at]));
    }
    await guide.locator(".way").nth(1).click();
    await guide.locator(".way").first().waitFor({ state: "detached" });
    check(await look(guide), "chosen");
    await page.close();
  });
}
for (const size of [
  [390, 844],
  [360, 480],
  [320, 568],
  [844, 390],
  [667, 375],
  [1200, 750],
]) {
  test(`at ${size.join(" x ")}, a very long title leaves the model its half and can be read whole`, async () => {
    const { page, guide } = await open("long", size, "", "de-DE");
    for (const title of [TITLE, CHAPTER, NAME]) {
      await turnTo(guide, title);
      const at = await look(guide);
      check(at, title);
      assert.equal(at.whole, at.cut ? title : null, JSON.stringify(at));
      assert.ok(title !== TITLE || at.cut === (size[0] !== 1200), JSON.stringify(at));
    }
    // A page with a short title tells nothing twice.
    await turnTo(guide, "Anfang");
    assert.equal((await look(guide)).whole, null);
    await page.close();
  });
}
test("a title that is cut after the player got smaller is told whole then, and no longer when it is large again", async () => {
  const { page, guide } = await open("long", [1200, 750], "", "de-DE");
  await turnTo(guide, TITLE);
  assert.equal((await look(guide)).whole, null);
  await page.setViewportSize({ width: 360, height: 480 });
  assert.equal((await look(guide)).whole, TITLE);
  await page.setViewportSize({ width: 1200, height: 750 });
  assert.equal((await look(guide)).whole, null);
  await page.close();
});
