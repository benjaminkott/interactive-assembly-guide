/** What the tests in a real browser share: Chrome, the guides built as one page each, and how long to wait. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

export const root = fileURLToPath(new URL("..", import.meta.url));

/** How long a page may take, in milliseconds: a rented computer draws slowly. */
export const PATIENCE = process.env.CI ? 30000 : 10000;

/** Chrome, drawing without a graphics card unless other `args` are given. Whoever starts it closes it. */
export const launch = (args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]) =>
  chromium.launch({ channel: "chrome", args });

/** A folder for the pages of one test file, gone when its tests are done. Call it at the top of the file. */
export function singlePages(label) {
  const dir = mkdtempSync(join(tmpdir(), `guide-${label}-`));
  after(() => rmSync(dir, { recursive: true }));
  const urls = {};
  /** Builds a guide, an example unless a folder is given, as one page. Its address is returned and kept in `urls`. */
  const pack = (name, folder = join(root, "examples", name)) => {
    const file = join(dir, `${name}.html`);
    const r = spawnSync(process.execPath, [join(root, "dist/cli.js"), "build", folder, "--single", file], {
      encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stderr);
    urls[name] = `file://${file}`;
    return urls[name];
  };
  return { dir, urls, pack };
}

/** The share of the picture that is not its background. */
export async function drawn(page, guide) {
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

/** The shelf hook with German beside English, in a folder in `dir`; the examples are in English only. */
export function bilingual(dir) {
  const folder = join(dir, "bilingual");
  cpSync(join(root, "examples/shelf-hook"), folder, { recursive: true });
  cpSync(join(root, "test/fixtures/shelf-hook.en-de.json"), join(folder, "guide.json"));
  return folder;
}
