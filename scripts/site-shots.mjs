/** Takes pictures of the built site: `npm run site:shots -- [pages…] [--out folder] [--only light,dark,phone] [--at "css selector"] [--url http://…]`. */
import { once } from "node:events";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { serve } from "./serve.mjs";

const DIST = fileURLToPath(new URL("../site/dist", import.meta.url));
const wide = { viewport: { width: 1280, height: 800 } };
const KINDS = {
  light: { ...wide, colorScheme: "light" },
  dark: { ...wide, colorScheme: "dark" },
  phone: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: "light",
  },
};

/** Chrome draws no picture taller than this: further down it starts again at the top. */
const TALLEST = 16000;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: "string", default: "test-results/shots" },
    only: { type: "string", default: Object.keys(KINDS).join() },
    at: { type: "string" },
    url: { type: "string" },
  },
});
const kinds = values.only.split(",");
const unknown = kinds.find((k) => !Object.hasOwn(KINDS, k));
if (unknown !== undefined) {
  console.error(`--only knows ${Object.keys(KINDS).join(", ")}, not "${unknown}".`);
  process.exit(1);
}
if (!values.url && !existsSync(join(DIST, "index.html"))) {
  console.error("site/dist is not there. Build the site first: npm run site");
  process.exit(1);
}

/** Waits until all that a reader can scroll to is there and drawn. */
async function drawn(page) {
  await page.waitForLoadState("networkidle");
  // Our own elements and those of @bk2k/ui, also inside one another.
  await page.evaluate(async () => {
    const all = (root) =>
      [...root.querySelectorAll("*")].flatMap((e) => [e, ...(e.shadowRoot ? all(e.shadowRoot) : [])]);
    window.everything = () => all(document);
    for (const e of window.everything()) {
      if (e.localName === "img") {
        e.loading = "eager";
      }
      await e.updateComplete;
    }
  });
  await page.waitForFunction(
    () =>
      !("loading" in document.documentElement.dataset) &&
      !document.querySelector(".player:not([data-ready])") &&
      window.everything().every((e) => {
        if (e.localName === "img") {
          return e.complete;
        }
        // A player is there when it has its canvas, or says what is wrong.
        return e.localName !== "assembly-guide" || e.shadowRoot?.querySelector("canvas, [role=alert]");
      }),
  );
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(window.everything().map((e) => e.localName === "img" && e.decode().catch(() => {})));
    // Two frames: the one in which the players draw, and the one that shows it.
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}

let faults = 0;
const fault = (where, what) => {
  faults++;
  console.error(`${where}: ${what}`);
};

async function shoot(browser, address, name, kind) {
  const where = `${name} (${kind})`;
  const context = await browser.newContext({ ...KINDS[kind], locale: "en-GB", reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    page.on("pageerror", (e) => fault(where, `page error: ${e.message}`));
    // A file that does not come is told below, with its address.
    page.on("console", (m) => {
      if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) {
        fault(where, `console: ${m.text()}`);
      }
    });
    page.on("requestfailed", (r) => fault(where, `request failed: ${r.url()} ${r.failure()?.errorText}`));
    page.on("response", (r) => r.status() >= 400 && fault(where, `${r.status()} ${r.url()}`));
    await page.goto(address);
    await drawn(page);
    const stem = join(values.out, `${name.replace(/[^\w-]+/g, "-")}-${kind}`);
    const take = async (target, file, options) => {
      await target.screenshot({ path: file, animations: "disabled", ...options });
      console.log(`${resolve(file)}  ${Math.round(statSync(file).size / 1024)} kB`);
    };
    if (values.at) {
      if (!(await page.locator(values.at).count())) {
        return fault(where, `nothing matches ${values.at}`);
      }
      return await take(page.locator(values.at).first(), `${stem}.png`);
    }
    const { width, height, scale } = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      scale: devicePixelRatio,
    }));
    const part = TALLEST / scale;
    const parts = Math.ceil(height / part);
    for (let i = 0; i < parts; i++) {
      const y = i * part;
      const clip = { x: 0, y, width, height: Math.min(part, height - y) };
      await take(page, parts === 1 ? `${stem}.png` : `${stem}-${i + 1}.png`, { fullPage: true, clip });
    }
  } catch (e) {
    fault(where, e.message);
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  let base = values.url;
  if (!base) {
    server = serve(DIST, 0);
    await once(server, "listening");
    base = `http://127.0.0.1:${server.address().port}`;
  }
  base = base.replace(/\/?$/, "/");
  let names = positionals;
  if (!names.length) {
    const map = await (await fetch(new URL("sitemap.xml", base))).text();
    names = [...map.matchAll(/<loc>.*\/([^/<]*)<\/loc>/g)].map(([, file]) => file || "index");
    if (!names.length) {
      throw new Error(`No pages found in ${base}sitemap.xml`);
    }
  }
  const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  browser = await chromium.launch({ channel: "chrome", args }).catch(() => chromium.launch({ args }));
  mkdirSync(values.out, { recursive: true });
  for (const given of names) {
    // A page may come with a #part or ?query, and with or without .html.
    const [, page, rest] = /^([^#?]*)(.*)$/.exec(given);
    const name = page.replace(/\.html$/, "") || "index";
    for (const kind of kinds) {
      await shoot(browser, new URL(`${name}.html${rest}`, base).href, name + rest, kind);
    }
  }
} finally {
  await browser?.close();
  server?.close();
}
process.exitCode = faults ? 1 : 0;
