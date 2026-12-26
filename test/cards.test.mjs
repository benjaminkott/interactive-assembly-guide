/** The pictures on the cards of a question, in a real browser: what differs between the ways is in them, whole, for as long as it moves. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-cards-"));
let browser;
before(async () => {
  for (const name of ["toy-harbour", "key-rail"]) {
    const args = [
      join(root, "dist/cli.js"),
      "build",
      join(root, "examples", name),
      "--single",
      join(dir, `${name}.html`),
    ];
    const r = spawnSync(process.execPath, args, { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  }
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true });
});

/** For each card: the largest scale it may have, its own and its side, and how far what it shows lies from its middle at some moments; 1 is the edge. */
async function cards(name, choice, [width, height]) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(process.env.CI ? 30000 : 10000); // a rented computer draws slowly
  await page.goto(`file://${join(dir, `${name}.html`)}`);
  const guide = page.locator("assembly-guide").first();
  await guide.locator("canvas").first().waitFor();
  await guide.evaluate(async (g, c) => {
    await g.ready();
    g.ask(c);
  }, choice);
  await guide.locator(".way assembly-guide canvas").nth(1).waitFor();
  const seen = await guide.evaluate(async (g) => {
    const all = [...g.renderRoot.querySelectorAll(".way assembly-guide")];
    for (const own of all) {
      await own.ready();
    }
    return all.map((own) => {
      const { stage } = own;
      const plan = stage.timeline.steps[own.step - 1];
      const moving = plan.runs.flatMap((r) => r.ways.flatMap((w) => stage.timeline.members(w.what)));
      const out = { scale: stage.framing.most, own: stage.scale, side: [], model: [], moving: [] };
      for (const share of own.calm ? [1] : [0, 0.25, 0.5, 0.75, 1]) {
        if (own.calm) {
          own.settle();
        } else {
          own.seek(share);
          own.settle();
        }
        const { camera } = stage;
        camera.updateMatrixWorld();
        const { turn, tilt } = stage.framing.view;
        out.side = [turn, tilt];
        const spread = (names) => {
          const at = names.flatMap((n) => {
            const { min, max } = stage.parts.bounds([n], stage.now);
            return Array.from({ length: 8 }, (_, i) =>
              min
                .clone()
                .set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)
                .project(camera),
            );
          });
          return Math.max(...at.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)]));
        };
        out.moving.push(moving.length ? spread(moving) : 0);
        out.model.push(spread([...plan.visible]));
      }
      return out;
    });
  });
  await page.close();
  return seen;
}

const QUESTIONS = [
  ["toy-harbour", 0, "the roof"],
  ["toy-harbour", 1, "the crane"],
  ["key-rail", 0, "screws or strips"],
  ["key-rail", 1, "the letter tray"],
];
for (const size of [
  [1200, 750],
  [390, 844],
  [844, 390],
]) {
  test(`at ${size.join("x")} each card shows what differs whole from the first moment to the last`, async () => {
    const all = [];
    for (const [name, choice] of QUESTIONS) {
      all.push(await cards(name, choice, size));
    }
    for (const [i, [name, , what]] of QUESTIONS.entries()) {
      for (const [n, { moving, model }] of all[i].entries()) {
        const about = `${name}, ${what}, card ${n + 1}`;
        assert.ok(Math.max(...moving) <= 1, `${about}: what moves reaches ${moving.map((x) => x.toFixed(2))}`);
        assert.ok(Math.max(...model) <= 1, `${about}: the model reaches ${model.map((x) => x.toFixed(2))}`);
      }
      const [a, b] = all[i];
      if (what !== "screws or strips") {
        assert.deepEqual(a.side, b.side, `${name}, ${what}: seen from the same side`);
        assert.ok(a.scale < Infinity && a.scale === b.scale, `${name}, ${what}: one scale, ${a.scale} and ${b.scale}`);
      } else {
        // The strips go on the back, where the guide looks from another side: that picture may be larger, but not by much.
        assert.ok(b.scale > a.own && b.scale <= 1.51 * a.own, `${b.scale} beside ${a.own}`);
      }
    }
  });
}
