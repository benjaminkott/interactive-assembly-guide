/** The standalone player in Firefox and in WebKit, the engine of Safari. Run separately from the Chrome suite. */
import assert from "node:assert/strict";
import { once } from "node:events";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { firefox, webkit } from "@playwright/test";
import { serve } from "../scripts/serve.ts";
import { bilingual, drawn, PATIENCE, singlePages } from "./browser.mjs";

/** With GUIDE_SHOTS=<folder> a picture of each engine is kept there. */
const SHOTS = process.env.GUIDE_SHOTS;

const { dir, pack } = singlePages("browsers");
let server;
let address;
before(async () => {
  pack("shelf-hook");
  pack("hook", bilingual(dir));
  pack("tipper-truck");
  pack("toy-harbour");
  server = serve(dir, 0);
  await once(server, "listening");
  address = `http://127.0.0.1:${server.address().port}`;
});
after(() => server?.close());

for (const engine of [firefox, webkit]) {
  const name = engine.name();
  // Firefox needs a display for WebGL. WebKit runs without one.
  const start = (options) => engine.launch({ headless: engine === webkit, ...options });

  /** A page with a guide in it; `problems` are the errors nobody caught. */
  async function open(browser, guideName, { script, ...options } = {}) {
    const page = await browser.newPage({ locale: "en", reducedMotion: "reduce", ...options });
    page.setDefaultTimeout(PATIENCE);
    const problems = [];
    page.on("pageerror", (e) => problems.push(e.message));
    await page.addInitScript(() => {
      window.later = (ms) => new Promise((r) => setTimeout(r, ms));
    });
    if (script) {
      await page.addInitScript(script);
    }
    await page.goto(`${address}/${guideName}.html`);
    const guide = page.locator("assembly-guide").first();
    return { page, guide, problems };
  }
  /** The same, once the picture is there. */
  async function ready(...args) {
    const opened = await open(...args);
    await opened.guide.evaluate((g) => g.ready());
    await opened.guide.locator("canvas").first().waitFor();
    return opened;
  }
  const shot = async (page, what) => {
    if (SHOTS) {
      await page.screenshot({ path: join(SHOTS, `${name}-${what}.png`) });
    }
  };
  /** Leaves only the picture of a step, without words. */
  const alone = (guide, step) =>
    guide.evaluate(async (g, step) => {
      g.bare = true;
      g.step = step;
      await g.updateComplete;
      g.renderRoot.querySelector(".over").style.visibility = "hidden";
    }, step);

  describe(name, () => {
    let browser;
    before(async () => {
      browser = await start();
    });
    after(() => browser?.close());

    test(`play the shelf hook in ${name}`, async () => {
      const { page, guide, problems } = await ready(browser, "shelf-hook");
      const title = guide.locator("h2");
      assert.equal(await title.textContent(), "What you need");
      for (const [button, expected] of [
        ["Start", "Screw the plate on"],
        ["Next", "Lock the hook in place"],
        ["Back", "Screw the plate on"],
      ]) {
        await page.getByRole("button", { name: button, exact: true }).click();
        assert.equal(await title.textContent(), expected);
      }
      assert.deepEqual(problems, []);
      await page.close();
    });

    test("a drawing that the browser takes and gives back is drawn again, and the guide goes on", async () => {
      const { page, guide, problems } = await ready(browser, "hook");
      await alone(guide, 1);
      const before = await drawn(page, guide);
      assert.ok(before > 0.02, `${before}`);
      const lost = await guide.evaluate(async (g) => {
        const gl = g.renderRoot.querySelector(".stage>canvas").getContext("webgl2");
        const lose = gl.getExtension("WEBGL_lose_context");
        lose.loseContext();
        await window.later(300);
        const lost = gl.isContextLost();
        lose.restoreContext();
        return lost;
      });
      assert.ok(lost, "the drawing was gone");
      const back = await drawn(page, guide);
      assert.ok(Math.abs(back - before) < 0.005, `${before} before, ${back} after`);
      await guide.evaluate((g) => g.next());
      assert.equal(await guide.evaluate((g) => g.step), 2);
      assert.ok((await drawn(page, guide)) > 0.02, "the next step is drawn too");
      assert.deepEqual(problems, []);
      await page.close();
    });

    test("a player can be removed right after it was added, and while it plays", async () => {
      const { page, guide, problems } = await ready(browser, "hook", { reducedMotion: "no-preference" });
      const moved = await guide.evaluate(async (g) => {
        g.step = 1;
        await g.updateComplete;
        const from = g.seconds;
        for (let i = 0; i < 50 && g.seconds === from; i++) {
          await window.later(100);
        }
        const moved = g.seconds !== from;
        g.remove();
        const other = document.createElement("assembly-guide");
        other.src = g.src;
        document.body.append(other);
        other.remove();
        await window.later(1000);
        document.body.append(other);
        await other.ready();
        return moved;
      });
      assert.ok(moved, "it was playing");
      await guide.locator("canvas").first().waitFor();
      assert.deepEqual(problems, []);
      await page.close();
    });

    test("another language changes the words in the picture while the guide is paused", async () => {
      const { page, guide, problems } = await ready(browser, "hook", { reducedMotion: "no-preference" });
      await guide.evaluate(async (g) => {
        g.step = 2;
        await g.updateComplete;
        await window.later(1500);
        g.seek(0.5);
      });
      const over = guide.locator(".over");
      await over.getByText("Turn 90°").first().waitFor();
      for (const [lang, words] of [
        ["de", "Drehen 90°"],
        ["en", "Turn 90°"],
      ]) {
        await guide.evaluate((g, lang) => {
          g.lang = lang;
        }, lang);
        await over.getByText(words).first().waitFor();
      }
      assert.deepEqual(problems, []);
      await page.close();
    });

    test("with `bare` switched on the picture takes all the room, and gives it back", async () => {
      const { page, guide, problems } = await ready(browser, "hook");
      const width = (bare) =>
        guide.evaluate(async (g, bare) => {
          g.bare = bare;
          await g.updateComplete;
          const { width, height } = g.renderRoot.querySelector(".stage").getBoundingClientRect();
          return { width: Math.round(width), full: height === g.clientHeight };
        }, bare);
      const beside = await width(false);
      assert.deepEqual(await width(true), { width: page.viewportSize().width, full: true });
      assert.deepEqual(await width(false), beside);
      assert.deepEqual(problems, []);
      await page.close();
    });

    test("a 3MF with parts that bend is loaded and drawn", async () => {
      const { page, guide, problems } = await ready(browser, "tipper-truck");
      // The third step bends a band, the eleventh a cover over the load.
      for (const step of [3, 11]) {
        await alone(guide, step);
        const share = await drawn(page, guide);
        assert.ok(share > 0.02, `step ${step}: ${share}`);
      }
      await guide.evaluate(async (g) => {
        g.bare = false;
        g.renderRoot.querySelector(".over").style.visibility = "";
        await g.updateComplete;
      });
      await shot(page, "drawn");
      assert.deepEqual(problems, []);
      await page.close();
    });

    test("a guide with chapters asks its question, and the way that is pressed goes on", async () => {
      const { page, guide, problems } = await ready(browser, "toy-harbour");
      const next = guide.locator(".next");
      const title = () =>
        guide.evaluate((g) => g.updateComplete.then(() => g.renderRoot.querySelector("h2").textContent));
      const seen = [];
      while ((await guide.locator(".way").count()) === 0 && seen.length < 20) {
        await next.click();
        seen.push(await title());
      }
      assert.ok(seen.includes("Launch the boat"), seen.join());
      assert.equal(seen.at(-1), "Which roof does the lighthouse get?");
      await guide.locator(".way", { hasText: "Round, in green" }).click();
      assert.equal(await title(), "Put the round roof on");
      await next.click();
      assert.equal(await title(), "The lighthouse: done");
      await next.click();
      assert.equal(await title(), "Do you want the crane?");
      assert.deepEqual(problems, []);
      await page.close();
    });
  });

  // Firefox has a switch for WebGL. WebKit has none, so there the page is refused the drawing.
  const how = engine === firefox ? "switched off" : "refused by a script, as WebKit cannot switch it off";
  test(`${name} without WebGL (${how}) shows the steps as text`, async (t) => {
    const browser = await start(engine === firefox ? { firefoxUserPrefs: { "webgl.disabled": true } } : {});
    t.after(() => browser.close());
    const refuse = () => {
      for (const kind of [HTMLCanvasElement, window.OffscreenCanvas].filter(Boolean)) {
        const { getContext } = kind.prototype;
        kind.prototype.getContext = function (what, ...more) {
          return /webgl/.test(what) ? null : getContext.call(this, what, ...more);
        };
      }
    };
    const { page, guide, problems } = await open(browser, "hook", engine === webkit ? { script: refuse } : {});
    await guide.locator(".as-text").waitFor();
    assert.equal(await page.evaluate(() => document.createElement("canvas").getContext("webgl2")), null);
    assert.equal(
      (await guide.locator("bk-alert").first().textContent()).trim(),
      "This browser cannot show the 3D picture, so here are the steps as text.",
    );
    assert.equal(await guide.locator("canvas").count(), 0);
    const titles = await guide.locator(".steps h4 > span:last-child").allTextContents();
    assert.deepEqual(
      titles.map((s) => s.trim()),
      ["Screw the plate on", "Lock the hook in place"],
    );
    await shot(page, "text");
    assert.deepEqual(problems, []);
  });
}
