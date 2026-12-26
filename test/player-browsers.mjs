/** A small cross-browser check of the standalone player. Run separately from the Chrome suite. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { firefox, webkit } from "@playwright/test";
import { serve } from "../scripts/serve.mjs";

for (const engine of [firefox, webkit]) {
  test(`play the shelf hook in ${engine.name()}`, async (t) => {
    const folder = mkdtempSync(join(tmpdir(), "guide-browser-"));
    t.after(() => rmSync(folder, { recursive: true }));
    execFileSync(process.execPath, ["dist/cli.js", "build", "examples/shelf-hook", "--out", folder]);
    const server = serve(folder, 0);
    t.after(() => server.close());
    await once(server, "listening");
    // Firefox needs a display for WebGL. WebKit runs without one.
    const browser = await engine.launch({ headless: engine === webkit });
    t.after(() => browser.close());
    const page = await browser.newPage({ locale: "en", reducedMotion: "reduce" });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const guide = page.locator("assembly-guide");
    await guide.evaluate((el) => el.ready());
    await guide.locator("canvas").first().waitFor();
    const title = guide.locator("h2");
    assert.equal(await title.textContent(), "What you need");
    for (const [name, expected] of [
      ["Start", "Screw the plate on"],
      ["Next", "Turn the hook in"],
      ["Back", "Screw the plate on"],
    ]) {
      await page.getByRole("button", { name, exact: true }).click();
      assert.equal(await title.textContent(), expected);
    }
    assert.deepEqual(errors, []);
  });
}
