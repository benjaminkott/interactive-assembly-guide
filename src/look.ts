/** The guide in a browser without a window: the parts' measures and pictures of the steps. */
import { mkdirSync, writeFileSync } from "node:fs";
import { constants, setPriority } from "node:os";
import { join } from "node:path";
import { GuideError } from "./format.js";
import type { AssemblyGuide } from "./assembly-guide.js";

type Page = import("playwright-core").Page;
/** A guide on a page of its own, loaded and ready. */
export async function shown<T>(
  url: string,
  work: (page: Page) => Promise<T>,
  options: import("playwright-core").BrowserContextOptions = {},
): Promise<T> {
  // The drawing takes every core it gets: the browser, which inherits this, gives way to whatever else runs.
  try {
    setPriority(constants.priority.PRIORITY_LOW);
  } catch {
    /* not allowed here */
  }
  const { chromium } = await import("playwright-core").catch(() => {
    throw new GuideError(["this command needs a browser: npm install playwright-core, and Chrome"]);
  });
  const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  const browser = await chromium.launch({ channel: "chrome", args }).catch(() => chromium.launch({ args }));
  try {
    const page = await browser.newPage({ viewport: { width: 1120, height: 640 }, reducedMotion: "reduce", ...options });
    await page.goto(url);
    await page.locator("assembly-guide canvas, assembly-guide [role=alert]").first().waitFor();
    const wrong = page.locator("assembly-guide [role=alert]");
    if (await wrong.count()) {
      throw new GuideError([await wrong.innerText()]);
    }
    return await work(page);
  } finally {
    await browser.close();
  }
}

export const measure = (url: string) =>
  shown(url, (page) => page.locator("assembly-guide").evaluate((g: AssemblyGuide) => g.measure()));

/** One sheet per page of the guide, with a picture of every moment that matters. A page has the number that the reader sees, and its file the name of its address. */
export function look(
  url: string,
  out: string,
  pages: { page: number; number: string; name: string }[],
): Promise<string[]> {
  return shown(url, async (page) => {
    mkdirSync(out, { recursive: true });
    const guide = page.locator("assembly-guide");
    const stage = page.locator("assembly-guide .stage");
    const files: string[] = [];
    const sheet = await page.context().browser()!.newPage();
    for (const { page: step, number, name } of pages) {
      await guide.evaluate(async (g: AssemblyGuide, step) => {
        g.step = step;
        await g.updateComplete;
      }, step);
      const title = await page.locator("assembly-guide h2").innerText();
      const cells: string[] = [];
      for (const { share, what } of await guide.evaluate((g: AssemblyGuide, step) => g.moments(step), step)) {
        await guide.evaluate(async (g: AssemblyGuide, share) => {
          g.seek(share);
          for (let i = 0; i < 2; i++) {
            await new Promise(requestAnimationFrame);
          }
        }, share);
        await page.waitForTimeout(260);
        cells.push(
          `<figure><img src="data:image/png;base64,${(await stage.screenshot()).toString("base64")}"><figcaption></figcaption></figure>`,
        );
        cells[cells.length - 1] = cells.at(-1)!.replace("<figcaption>", `<figcaption>${what.replace(/[&<]/g, " ")}`);
      }
      await sheet.setViewportSize({ width: cells.length === 1 ? 760 : 1500, height: 400 });
      await sheet.setContent(
        `<style>body{margin:0;padding:12px;font:16px system-ui;background:#fff}h1{font-size:20px;margin:0 0 10px}main{display:grid;grid-template-columns:repeat(${Math.min(2, cells.length)},1fr);gap:10px}figure{margin:0}img{width:100%;display:block}figcaption{padding:4px 0}</style><h1>${number} · ${title.replace(/[&<]/g, " ")}</h1><main>${cells.join("")}</main>`,
      );
      const file = join(out, `${name}.png`);
      writeFileSync(file, await sheet.screenshot({ fullPage: true }));
      files.push(file);
    }
    return files;
  });
}
