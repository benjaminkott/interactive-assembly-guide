/** The words at the model: whole in the free part of the picture, off each other, and on the model only where there is no free place. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-words-"));
let browser;
const urls = {};
before(async () => {
  for (const name of ["side-table", "shelf-hook"]) {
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
/** Every word at moments of the step, with the free part of the picture and what stands and moves in it, in pixels. */
async function words(name, step, [width, height], { label, from = 0 } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, locale: "en-GB", reducedMotion: "reduce" });
  page.setDefaultTimeout(process.env.CI ? 30000 : 10000);
  await page.goto(urls[name]);
  const guide = page.locator("assembly-guide").first();
  await guide.locator("canvas").first().waitFor();
  const seen = await guide.evaluate(
    async (g, { step, label, from }) => {
      await g.ready();
      if (label) {
        g.loaded.guide.steps[step - 1].marks[0].text = label;
      }
      g.step = step;
      await g.updateComplete;
      await g.ready();
      const host = g.renderRoot.querySelector(".stage");
      const high = (s) => host.querySelector(s)?.offsetHeight ?? 0;
      const free = [0, high(".room-top"), host.clientWidth, host.clientHeight - high(".room-low")];
      const px = (r) => [
        r.left * host.clientWidth,
        r.top * host.clientHeight,
        r.right * host.clientWidth,
        r.bottom * host.clientHeight,
      ];
      const out = [];
      for (let i = from; i <= 40; i++) {
        g.seek(i / 40);
        g.stage.tick(0);
        const { still, doing, end } = g.stage.overlay();
        const all = [...host.querySelectorAll(".mark.on span,.doing.on,.badge.on")].map((e) => {
          const [x, y] = e.matches("span") ? [e.parentElement.offsetLeft, e.parentElement.offsetTop] : [0, 0];
          const [l, t] = [x + e.offsetLeft, y + e.offsetTop];
          return { text: e.textContent.trim(), box: [l, t, l + e.offsetWidth, t + e.offsetHeight] };
        });
        out.push({ at: i / 40, all, still: still.map(px), moving: (doing ?? end)?.rooms[0].map(px) ?? [] });
      }
      return { free, out };
    },
    { step, label, from },
  );
  await page.close();
  return seen;
}
const shared = (a, b) =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const area = (a) => (a[2] - a[0]) * (a[3] - a[1]);

for (const size of [
  [800, 600],
  [390, 844],
  [360, 480],
  [320, 568],
]) {
  test(`at ${size.join(" x ")}, a long label is whole and no other word lies on it`, async () => {
    const label = "Dieses Ende zeigt nach oben";
    const { free, out } = await words("shelf-hook", 2, size, { label });
    assert.ok(out.some((o) => o.all.some((w) => w.text === label)));
    const sides = [];
    for (const { at, all } of out) {
      for (const { text, box } of all) {
        const inside = box[0] >= free[0] && box[1] >= free[1] && box[2] <= free[2] && box[3] <= free[3];
        assert.ok(inside, `${text} is cut at ${at}: ${box} in ${free}`);
        for (const other of all) {
          assert.ok(other.box === box || shared(other.box, box) === 0, `${text} and ${other.text} at ${at}`);
        }
        if (text === label) {
          sides.push(box);
        }
      }
    }
    // It goes along with its point, and does not change sides.
    const far = sides.slice(1).map((b, i) => Math.hypot(b[0] - sides[i][0], b[1] - sides[i][1]));
    assert.ok(far.filter((d) => d > 60).length <= 1, `${far.map(Math.round)}`);
  });
}
for (const size of [
  [360, 480],
  [320, 568],
  [844, 390],
]) {
  test(`at ${size.join(" x ")}, the word for a turn stands on free ground and not on what is built`, async () => {
    const { free, out } = await words("side-table", 8, size);
    const turns = out.flatMap(({ at, all, still, moving }) =>
      all.filter((w) => w.text.includes("Turn")).map(({ box }) => ({ at, box, still, moving })),
    );
    assert.ok(turns.length > 10);
    const on = (rects, box) => Math.max(0, ...rects.map((r) => shared(r, box))) / area(box);
    for (const { at, box } of turns) {
      assert.ok(box[1] >= free[1] && box[3] <= free[3] && box[0] >= 0 && box[2] <= free[2], `cut at ${at}: ${box}`);
    }
    const covering = turns.filter(({ box, still }) => on(still, box) > 0.1);
    assert.ok(covering.length <= 0.15 * turns.length, `on the table at ${covering.map((t) => t.at)}`);
    assert.ok(on(turns[0].moving, turns[0].box) === 0);
    // Whoever goes right into the step, with the slider, finds the word on free ground as well.
    for (const from of [6, 8, 11]) {
      const [{ all, still }] = (await words("side-table", 8, size, { from })).out;
      const word = all.find((w) => w.text.includes("Turn"));
      assert.ok(on(still, word.box) <= 0.1, `on the table when shown first at ${from / 40}: ${word.box}`);
    }
    const far = turns.slice(1).map((t, i) => Math.hypot(t.box[0] - turns[i].box[0], t.box[1] - turns[i].box[1]));
    assert.ok(far.filter((d) => d > 60).length <= 2, `${far.map(Math.round)}`);
  });
}
