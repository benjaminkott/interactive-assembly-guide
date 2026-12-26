/**
 * Draws the pictures and loops of the site, from the guides in examples/ and site/demos/, in a light and a dark look.
 *
 *   npm run site:media                  everything
 *   npm run site:media -- click parts   only these; the names are the keys of LOOPS and PICTURES below
 *   REEL_LOOK=12 npm run site:media -- reel   twelve single pictures of the film of the start page, to look at first
 *   REEL_FOR=240 npm run site:media -- reel     draws for so many seconds and goes on there the next time
 *
 * It needs Chrome and ffmpeg, and draws without a graphics card: a loop takes a minute or two.
 * Run it again after a guide has changed; `npm run site` says when a loop is older than its guide.
 */
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { constants, setPriority, tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Page, PageScreenshotOptions } from "@playwright/test";
import { build } from "esbuild";
import type { AssemblyGuide } from "../dist/index.js";
import type { Guide } from "../dist/format.js";
import { EXAMPLES } from "../site/examples.ts";
import type { Reel } from "./site-reel.ts";
import { ALL, LOOPS, MEDIA, REEL } from "./site-loops.ts";

declare global {
  /** What the pages of this script have. */
  var cuesOf: typeof import("../site/lines.js").cuesOf;
  interface Window {
    Reel: typeof Reel;
    reel: Reel;
  }
}
type Look = "light" | "dark";
interface Size {
  width: number;
  height: number;
  scale?: number;
  still?: boolean;
}

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const run = promisify(execFile);
const FPS = 20;
const HOLD = 1.2;
const REEL_FPS = 25;
/** The ground of the films of the start page; the page has the same colours round them. */
const GROUND = { light: "#eceef0", dark: "#17191c" };
const LOOKS: Look[] = ["light", "dark"];
const asked = process.argv.slice(2);
const wanted = (name: string) => !asked.length || asked.includes(name);
try {
  setPriority(constants.priority.PRIORITY_LOW);
} catch {
  /* not allowed here */
}
mkdirSync(MEDIA, { recursive: true });

// ── A page with one player, in the look of the site ───────────────────────────────────────────────────────────────────

const work = mkdtempSync(join(tmpdir(), "site-media-"));
await build({
  stdin: { contents: `import "./dist/index.js"; export { cuesOf } from "./site/lines.js";`, resolveDir: "." },
  outfile: join(work, "player.js"),
  bundle: true,
  format: "esm",
  minify: true,
  logLevel: "warning",
});
await build({
  entryPoints: { main: "site/bk.css" },
  outdir: work,
  bundle: true,
  loader: { ".woff2": "file", ".woff": "file" },
  assetNames: "fonts/[name]-[hash]",
  logLevel: "warning",
});
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".woff2": "font/woff2",
};
const page = (body: string, look: Look) =>
  `<!doctype html><html lang="en" data-theme="${look}"><meta charset="utf-8"><link rel="stylesheet" href="/main.css" data-bk-tokens><style>body{margin:0;background:var(--bk-surface);color:var(--bk-text);font-family:var(--bk-font)}assembly-guide{min-height:0!important}</style><script type="module">import { cuesOf } from "/player.js"; window.cuesOf = cuesOf;</script>${body}`;
const pages = new Map<string, string>();
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  if (pages.has(path)) {
    return res.writeHead(200, { "content-type": TYPES[".html"] }).end(pages.get(path));
  }
  const file = [work, "."]
    .map((root) => [resolve(root), resolve(root, `.${path}`)])
    .find(([root, f]) => f.startsWith(root + sep) && existsSync(f))?.[1];
  if (!file) {
    return res.writeHead(404).end();
  }
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
}).listen(0, "127.0.0.1");
await once(server, "listening");
const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const { chromium } = await import("@playwright/test");
const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
const browser = await chromium.launch({ channel: "chrome", args }).catch(() => chromium.launch({ args }));

async function opened<T>(
  body: string,
  look: Look,
  { width, height, scale = 1.5, still = true }: Size,
  use: (p: Page) => Promise<T>,
): Promise<T> {
  const path = `/${Math.random()}`;
  pages.set(path, page(body, look));
  const p = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: scale,
    colorScheme: look,
    locale: "en-GB",
    reducedMotion: still ? "reduce" : "no-preference",
  });
  try {
    await p.goto(address + path);
    await p.evaluate(async () => {
      await customElements.whenDefined("assembly-guide");
      await Promise.all([...document.querySelectorAll("assembly-guide")].map((g) => g.ready()));
      await document.fonts.ready;
    });
    return await use(p);
  } finally {
    pages.delete(path);
    await p.close();
  }
}
const player = (guide: string, step: number, more = "bare", style = "height:100vh") =>
  `<assembly-guide src="/${guide}/guide.json" step="${step}" ${more} style="${style}"></assembly-guide>`;
const settled = async (p: Page) => {
  await p.waitForFunction(
    () =>
      [...document.querySelectorAll("assembly-guide")].every((g) =>
        [...g.renderRoot.querySelectorAll(".pic:not(.cable, .none)")].every((x) => x.querySelector("img")?.complete),
      ),
    null,
    { timeout: 30000 },
  );
  await p.waitForTimeout(500);
};
const shot = (p: Page, file: string, more: PageScreenshotOptions = {}) =>
  p.screenshot({ path: file, type: "jpeg", quality: 86, animations: "disabled", ...more });

/** Puts numbers beside what the words `texts` name; the page explains them in this order. */
const numbered = async (p: Page, texts: string[]) => {
  const at: [x: number, y: number][] = [];
  for (const text of texts) {
    at.push(
      await p
        .locator(`text=${text}`)
        .locator("visible=true")
        .first()
        .evaluate((el): [number, number] => {
          const r = document.createRange();
          r.selectNodeContents(el);
          const { left, right, top, height } = r.getBoundingClientRect();
          return [right + 48 > innerWidth ? left - 40 : right + 10, top + height / 2];
        }),
    );
  }
  await p.evaluate((at) => {
    for (const [i, [x, y]] of at.entries()) {
      const b = document.createElement("b");
      b.textContent = String(i + 1);
      b.style.cssText = `position:fixed;z-index:9;left:${x}px;top:${y - 17}px;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-size:20px;background:var(--bk-text);color:var(--bk-surface)`;
      document.body.append(b);
    }
  }, at);
};
/** A guide of an example, changed for one picture. */
const changed = (name: string, from: string, change: (guide: Guide) => void) => {
  const folder = join(work, name);
  cpSync(from, folder, { recursive: true });
  const guide = JSON.parse(readFileSync(join(folder, "guide.json"), "utf8"));
  change(guide);
  writeFileSync(join(folder, "guide.json"), JSON.stringify(guide));
  return name;
};

/** Said in the file, or a browser guesses the colours of a small film wrongly. */
const BT709 = ["-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"];

// ── The loops ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const LIST = join(MEDIA, "loops.json");
interface Listed {
  guide: string;
  step: number;
  width: number;
  height: number;
  /** Which guide it was drawn from. */
  of: string;
  length: number;
  seconds: number;
  cues: Line[];
}
/** A line that plays: from when to when, as shares of the loop, and what is said. */
type Line = ReturnType<typeof cuesOf>["cues"][number];
const list: Record<string, Listed> = existsSync(LIST) ? JSON.parse(readFileSync(LIST, "utf8")) : {};
/** The film of a loop: `frame` puts one picture into it, `close` ends it. */
const filming = (p: Page, out: string, shot: PageScreenshotOptions = {}, crf = 27) => {
  const film = spawn(
    "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      "-f",
      "image2pipe",
      "-framerate",
      String(FPS),
      "-c:v",
      "mjpeg",
      "-i",
      "-",
      "-vf",
      `tpad=stop_mode=clone:stop_duration=${HOLD},scale=in_range=pc:out_range=tv:out_color_matrix=bt709`,
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      String(crf),
      "-pix_fmt",
      "yuv420p",
      ...BT709,
      "-movflags",
      "+faststart",
      `${out}.mp4`,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  return {
    frame: async () => {
      if (!film.stdin.write(await p.screenshot({ type: "jpeg", quality: 96, animations: "disabled", ...shot }))) {
        await Promise.race([
          once(film.stdin, "drain"),
          once(film, "close").then(() => {
            throw new Error(`ffmpeg could not write ${out}.mp4`);
          }),
        ]);
      }
    },
    close: async () => {
      film.stdin.end();
      const [code] = await once(film, "close");
      if (code) {
        throw new Error(`ffmpeg could not write ${out}.mp4`);
      }
    },
  };
};
/** Of a longer page only the first `cut` seconds, with the lines that play in them. */
const cutTo = ({ seconds: whole, cues }: ReturnType<typeof cuesOf>, cut: number) => {
  const own = (x: number) => +Math.min(1, (x * whole) / cut).toFixed(4);
  return {
    whole,
    seconds: cut,
    cues: cues.filter((c) => c.from * whole < cut).map((c) => ({ ...c, from: own(c.from), to: own(c.to) })),
  };
};
const listed = () =>
  writeFileSync(
    LIST,
    `${JSON.stringify(
      Object.fromEntries(
        Object.keys(LOOPS)
          .filter((k) => list[k])
          .map((k) => [k, list[k]]),
      ),
      null,
      1,
    )}\n`,
  );
async function loop(name: string) {
  const { guide, step, cut, width = 480, height = 360 } = LOOPS[name];
  if (LOOPS[name].take !== undefined) {
    return choosing(name);
  }
  if (LOOPS[name].tour) {
    return touring(name);
  }
  await Promise.all(
    LOOKS.map((look) =>
      opened(player(guide, step), look, { width, height, still: false }, async (p) => {
        const out = join(MEDIA, `${name}-${look}`);
        const film = filming(p, out);
        const all = await p.evaluate(async (step) => {
          const g = document.querySelector("assembly-guide")!;
          g.advance(0);
          g.step = 0;
          await g.updateComplete;
          g.step = step;
          await g.updateComplete;
          g.settle();
          return cuesOf(g, g.step);
        }, step);
        const told = cut ? cutTo(all, cut) : all;
        const frames = Math.ceil(told.seconds * FPS);
        for (let i = 0; i <= frames; i++) {
          await film.frame();
          await p.evaluate((dt) => document.querySelector("assembly-guide")!.advance(dt), 1 / FPS);
        }
        await film.close();
        // The still picture is the moment that tells the most: the middle of the way, or the one the list names.
        await p.evaluate(
          (at) => document.querySelector("assembly-guide")!.seek(at),
          ((LOOPS[name].still ?? 0.45) * told.seconds) / all.seconds,
        );
        await p.waitForTimeout(200);
        await shot(p, `${out}.jpg`);
        if (look === LOOKS[0]) {
          list[name] = {
            guide,
            step,
            width,
            height,
            of: hash(guide),
            length: +(told.seconds + HOLD).toFixed(2),
            ...told,
          };
        }
      }),
    ),
  );
  listed();
}
/** The player's picture alone, without the text beside it: 4 by 3, as the loops are. */
const PICTURE = { width: 960, height: 432, scale: 1.25 };
const bareStage = (p: Page) =>
  p.evaluate(() => {
    const g = document.querySelector("assembly-guide")!;
    const s = document.createElement("style");
    s.textContent = ".kept,.bar{display:none!important}";
    g.renderRoot.append(s);
    const { x, y, width, height } = g.renderRoot.querySelector(".stage")!.getBoundingClientRect();
    return { x: x + (width - 576) / 2, y: y + (height - 432) / 2, width: 576, height: 432 };
  });
/** A finger on the middle of something: a round mark, until it is lifted. */
const press = (p: Page, [x, y]: number[]) =>
  p.evaluate(
    ([x, y]) => {
      const b = document.createElement("i");
      b.id = "tap";
      b.style.cssText = `position:fixed;z-index:9;left:${x - 26}px;top:${y - 26}px;width:52px;height:52px;border-radius:50%;background:color-mix(in srgb,var(--bk-text) 35%,transparent);box-shadow:0 0 0 3px var(--bk-surface)`;
      document.body.append(b);
    },
    [x, y],
  );
/** A guide with chapters, whole: a finger opens the first chapter and goes through it, and the contents have its tick. */
async function touring(name: string) {
  const { guide } = LOOPS[name];
  await Promise.all(
    LOOKS.map((look) =>
      opened(player(guide, 0, ""), look, { width: 900, height: 660, scale: 1, still: false }, async (p) => {
        await settled(p);
        const out = join(MEDIA, `${name}-${look}`);
        const film = filming(p, out, {}, 32); // a long loop, of flat pictures
        // From here on this script has the clock; the small pictures are drawn by the same one.
        const move = (dt: number) =>
          p.evaluate((dt) => {
            const g = document.querySelector("assembly-guide")!;
            g.advance(dt);
            // biome-ignore lint/complexity/useLiteralKeys: it is private, as the player calls it by itself
            g["portray"]();
          }, dt);
        const rest = async (seconds: number, speed = 1) => {
          for (let i = 0; i < seconds * FPS; i++) {
            await move(speed / FPS);
            await film.frame();
          }
        };
        const tap = async (what: string) => {
          const at = await p.evaluate((what) => {
            const r = document
              .querySelector("assembly-guide")!
              .renderRoot.querySelector<HTMLElement>(what)!
              .getBoundingClientRect();
            return [r.x + r.width / 2, r.y + r.height / 2];
          }, what);
          await press(p, at);
          await rest(0.5);
          await p.evaluate((what) => {
            document.getElementById("tap")!.remove();
            document.querySelector("assembly-guide")!.renderRoot.querySelector<HTMLElement>(what)!.click();
          }, what);
          await move(0);
        };
        await move(0);
        await rest(1.8);
        await tap(".chapter");
        await rest(1.6);
        await tap(".next");
        while (await p.evaluate(() => document.querySelector("assembly-guide")!.number !== "end")) {
          // Twice as fast as it plays: what is shown here is the way through, not the step.
          await rest(
            (await p.evaluate(async () => {
              const g = document.querySelector("assembly-guide")!;
              await g.updateComplete;
              return cuesOf(g, g.step).seconds;
            })) /
              2.5 +
              0.3,
            2.5,
          );
          await tap(".next");
        }
        await rest(2.4);
        await p.evaluate(() => {
          document.querySelector("assembly-guide")!.step = 0;
        });
        await rest(1.8);
        await p.evaluate(() => document.querySelector("assembly-guide")!.settle());
        await move(0);
        await shot(p, `${out}.jpg`);
        await film.close();
      }),
    ),
  );
}
/** A question of the guide: each way plays, a finger takes one, and the guide goes on with it. */
async function choosing(name: string) {
  const { guide, step, take = 0, still = 0 } = LOOPS[name];
  const TAP = 3.4;
  const choice = JSON.parse(readFileSync(`${guide}/guide.json`, "utf8")).choices[0];
  const own = String.fromCharCode(65 + take);
  await Promise.all(
    LOOKS.map((look) =>
      opened(player(guide, step, ""), look, { ...PICTURE, still: false }, async (p) => {
        await p.evaluate(() =>
          Promise.all(
            [
              ...document
                .querySelector("assembly-guide")!
                .renderRoot.querySelectorAll<AssemblyGuide>(".way assembly-guide"),
            ].map((g) => g.ready()),
          ),
        );
        await settled(p);
        const clip = await bareStage(p);
        await settled(p); // the cards take the room of the bar that is gone
        const out = join(MEDIA, `${name}-${look}`);
        const film = filming(p, out, { clip });
        // Both ways begin at the same moment, and from here on this script has the clock.
        const move = (dt: number) =>
          p.evaluate((dt) => {
            const g = document.querySelector("assembly-guide")!;
            for (const x of [g, ...g.renderRoot.querySelectorAll<AssemblyGuide>(".way assembly-guide")]) {
              x.advance(dt);
            }
          }, dt);
        await p.evaluate(() => {
          for (const g of document
            .querySelector("assembly-guide")!
            .renderRoot.querySelectorAll<AssemblyGuide>(".way assembly-guide")) {
            g.advance(0);
            g.seek(0);
            g.toggle();
            g.settle();
          }
        });
        const way = await p.evaluate((i) => {
          const r = document
            .querySelector("assembly-guide")!
            .renderRoot.querySelectorAll<HTMLElement>(".way")
            [i].getBoundingClientRect();
          return [r.x + r.width / 2, r.y + r.height / 2];
        }, take);
        for (let i = 0; i < TAP * FPS; i++) {
          if (i === Math.round(still * TAP * FPS)) {
            await p.screenshot({ path: `${out}.jpg`, type: "jpeg", quality: 86, animations: "disabled", clip });
          }
          if (i === Math.round((TAP - 0.6) * FPS)) {
            await press(p, way);
          }
          await film.frame();
          await move(1 / FPS);
        }
        const seconds = await p.evaluate(async (take) => {
          const g = document.querySelector("assembly-guide")!;
          const there = new Promise((done) => g.addEventListener("choose", done, { once: true }));
          document.getElementById("tap")!.remove();
          g.renderRoot.querySelectorAll<HTMLElement>(".way")[take].click();
          await there;
          g.advance(0);
          g.settle();
          g.seek(0);
          g.toggle();
          return cuesOf(g, g.step).seconds;
        }, take);
        await bareStage(p);
        const all = TAP + seconds;
        const frames = Math.ceil(seconds * FPS) + 10;
        for (let i = 0; i <= frames; i++) {
          await film.frame();
          await move(1 / FPS);
        }
        await film.close();
        const at = (x: number) => +(x / all).toFixed(4);
        if (look === LOOKS[0]) {
          list[name] = {
            guide,
            step,
            width: 480,
            height: 360,
            of: hash(guide),
            length: +(all + HOLD).toFixed(2),
            seconds: +all.toFixed(2),
            cues: [
              { from: 0, to: at(1.2), path: "title", say: "The guide asks when the reader gets there." },
              { from: at(1.2), to: at(TAP - 0.6), path: "ways", say: "Each way shows its first step." },
              {
                from: at(TAP - 0.6),
                to: 1,
                path: `ways.${take}`,
                say: `The reader takes ${own}, “${choice.ways[take].title}”. The guide goes on with its steps.`,
              },
            ],
          };
        }
      }),
    ),
  );
  listed();
}
const hash = (guide: string) =>
  createHash("sha1")
    .update(readFileSync(`${guide}/guide.json`))
    .digest("hex")
    .slice(0, 8);

/**
 * The film of the start page, with its first picture as the still one. What is drawn is kept in .reel/ until the film is
 * whole, so it can be drawn in several runs.
 */
async function reel() {
  const { width, height, set } = REEL;
  const folder = ".reel";
  const things = Object.entries(REEL.things).map(([id, told]): [string, (typeof REEL.things)[string]] => [
    `examples/${id}`,
    told,
  ]);
  const own = createHash("sha1")
    .update(JSON.stringify([REEL, GROUND]))
    .update(readFileSync("scripts/site-reel.ts"));
  for (const [folder] of things) {
    own.update(readFileSync(`${folder}/guide.json`));
  }
  const mark = own.digest("hex");
  const look = Number(process.env.REEL_LOOK ?? 0);
  if (!existsSync(join(folder, mark))) {
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, mark), "");
  }
  const frames = look || Math.round(set.seconds * REEL_FPS);
  const file = (i: number, at: number) =>
    join(folder, `${look ? "look-" : ""}${LOOKS[at]}-${String(i).padStart(4, "0")}.jpg`);
  const left = Array.from({ length: frames }, (_, i) => i).filter((i) => look || !existsSync(file(i, 1)));
  const until = Date.now() + 1000 * Number(process.env.REEL_FOR ?? Infinity);
  if (left.length) {
    await build({
      entryPoints: ["scripts/site-reel.ts"],
      outfile: join(work, "reel.js"),
      bundle: true,
      format: "esm",
      logLevel: "warning",
    });
    pages.set(
      "/reel",
      `<!doctype html><meta charset="utf-8"><body style="margin:0"><script type="module">import { Reel } from "/reel.js"; window.Reel = Reel;</script>`,
    );
    const p = await browser.newPage({ viewport: { width: 400, height: 300 } });
    p.on("pageerror", (e) => console.error(e));
    try {
      await p.goto(`${address}/reel`);
      await p.waitForFunction(() => window.Reel);
      await p.evaluate(
        async (o) => {
          window.reel = await window.Reel.make(document.body, o);
        },
        { width, height, things, ground: LOOKS.map((l) => GROUND[l]) },
      );
      for (const i of left) {
        if (Date.now() > until) {
          break;
        }
        const both = await p.evaluate(
          ({ t, set }) => {
            window.reel.draw(t, set);
            return window.reel.picture();
          },
          { t: i / frames, set },
        );
        both.forEach((data, at) => {
          writeFileSync(file(i, at), Buffer.from(data, "base64"));
        });
      }
    } finally {
      await p.close();
    }
  }
  const missing = left.filter((i) => !existsSync(file(i, 1))).length;
  if (look || missing) {
    return console.log(look ? `${folder}/look-*.jpg` : `reel: ${missing} of ${frames} pictures to go; run it again`);
  }
  for (const [at, l] of LOOKS.entries()) {
    const out = join(MEDIA, `reel-${l}`);
    await run("ffmpeg", [
      ...["-y", "-loglevel", "error", "-framerate", String(REEL_FPS), "-i", join(folder, `${l}-%04d.jpg`)],
      ...["-vf", "scale=in_range=pc:out_range=tv:out_color_matrix=bt709", "-c:v", "libx264", "-preset", "veryslow"],
      ...["-crf", "27", "-pix_fmt", "yuv420p", ...BT709, "-movflags", "+faststart", `${out}.mp4`],
    ]);
    cpSync(file(0, at), `${out}.jpg`);
  }
}

// ── The pictures ──────────────────────────────────────────────────────────────────────────────────────────────────────

const seek = (p: Page, share: number) =>
  p.evaluate(async (share) => {
    const g = document.querySelector("assembly-guide")!;
    g.seek(share);
    await g.updateComplete;
  }, share);
const both = (name: string, body: string, size: Size, use: (p: Page) => Promise<unknown> = async () => {}) =>
  Promise.all(
    LOOKS.map((look) =>
      opened(body, look, size, async (p) => {
        await use(p);
        await settled(p);
        await shot(p, join(MEDIA, `${name}-${look}.jpg`));
      }),
    ),
  );
/** The sheet as the player makes it on this site, in its colour, with the typeface that the command brings along. */
const INTER = `<style>:root{--font:"Inter Variable",system-ui}@font-face{font-family:"Inter Variable";font-weight:100 900;src:url(data:font/woff2;base64,${readFileSync("dist/fonts/inter-latin-wght-normal.woff2").toString("base64")})}</style>`;
const sheet = (more = "", guide = "examples/side-table") =>
  opened(player(guide, 0, more), "light", { width: 1120, height: 640, scale: 1 }, async (p) =>
    (await p.evaluate(() => document.querySelector("assembly-guide")!.sheet())).replace(
      "</head>",
      (end) => INTER + end,
    ),
  );
/** A picture of a page of the sheet, as wide as the paper, with its margins. */
const paper = async (html: string, height: number, at: number, file: string) => {
  const p = await browser.newPage({ viewport: { width: 794, height } });
  await p.setContent(html);
  await p.emulateMedia({ media: "print" });
  await p.evaluate(() => document.fonts.ready.then(() => {}));
  await p.evaluate((at) => {
    document.body.style.cssText = "margin:0;padding:48px;max-width:none;background:#fff";
    const s = document.querySelectorAll("section")[at];
    if (at) {
      for (const e of [...document.body.querySelectorAll<HTMLElement>("*")]) {
        if (
          !e.contains(s) &&
          e.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING &&
          !/STYLE|SCRIPT/.test(e.tagName)
        ) {
          e.style.display = "none";
        }
      }
    }
  }, at);
  await shot(p, join(MEDIA, file));
  await p.close();
};
type Pose = NonNullable<Guide["steps"][number]["set"]>[string];
const flat = (x: number, y: number, z: number): Pose => ({
  move: [x, y, z],
  turn: { axis: [1, 0, 0], degrees: 90, at: [0, 0, 0] },
});
const LAID = {
  plate: flat(-35, 0, 0),
  hook: flat(5, 0, 25),
  "screw-1": flat(35, 7, -0.6),
  "screw-2": flat(35, -7, -0.6),
};
const PICTURES: Record<string, () => Promise<unknown>> = {
  /** The examples as they are when finished. */
  finished: async () => {
    for (const name of EXAMPLES.map((e) => e.id)) {
      await both(`finished-${name}`, player(`examples/${name}`, 99), { width: 560, height: 420, scale: 1.5 });
    }
  },
  /** One still picture for each feature, 16 by 9, for its card on the start page. */
  features: async () => {
    // The guide, the step, and how far the step is.
    const steps = async () => {
      for (const [id, guide, step, at] of [
        ["prepare", "site/demos/prepare", 1],
        ["movements", "examples/shelf-hook", 2, 0.62],
        ["screws", "examples/shelf-hook", 1, 0.6],
        ["glue", "examples/side-table", 11, 0.24],
        ["wires", "site/demos/wires", 1, 0.9],
        ["bending", "site/demos/band", 2, 0.6],
        ["cutting", "site/demos/cut", 1, 0.45],
      ] as [id: string, guide: string, step: number, at?: number][]) {
        await both(`feature-${id}`, player(guide, step), { width: 480, height: 270 }, async (p) => {
          if (at) {
            await seek(p, at);
          }
        });
      }
    };
    // Here the feature is in the words of the player: the first `count` of `what`, in a window where they are 16 by 9.
    const words = async () => {
      for (const [id, guide, step, what, count, width, height] of [
        ["choices", "examples/key-rail", 2, ".way", 2, 960, 412],
        ["chapters", "examples/toy-harbour", 0, ".chapter", 3, 460, 1100],
      ] as const) {
        await Promise.all(
          LOOKS.map((look) =>
            opened(player(guide, step, ""), look, { width, height, scale: 1.5 }, async (p) => {
              await settled(p);
              const clip = await p.evaluate(
                ({ what, count }) => {
                  const all = document.querySelector("assembly-guide")!.renderRoot.querySelectorAll(what);
                  const first = all[0].getBoundingClientRect();
                  const last = all[count - 1].getBoundingClientRect();
                  const width = last.right - first.left + 24;
                  const height = (width * 9) / 16;
                  return { x: first.left - 12, y: (first.top + last.bottom - height) / 2, width, height };
                },
                { what, count },
              );
              await shot(p, join(MEDIA, `feature-${id}-${look}.jpg`), { clip });
            }),
          ),
        );
      }
    };
    await Promise.all([
      steps(),
      words(),
      sheet("", "examples/shelf-hook").then((html) => paper(html, 447, 1, "feature-print.jpg")),
    ]);
  },
  /** Each part of the shelf hook alone, as the files that one begins with. */
  parts: () =>
    opened(player("examples/shelf-hook", 0), "light", { width: 480, height: 360 }, async (p) => {
      for (const id of ["plate", "hook", "screw-1"]) {
        writeFileSync(
          join(MEDIA, `part-${id}.png`),
          Buffer.from(
            (await p.evaluate((id) => document.querySelector("assembly-guide")!.portrait(id, 320), id)).split(",")[1],
            "base64",
          ),
        );
      }
    }),
  /** What `new` makes of the bare files, before anybody has written a word. */
  draft: async () => {
    const folder = join(work, "draft");
    mkdirSync(folder);
    for (const f of ["plate", "hook", "screw-top", "screw-bottom"]) {
      cpSync(`examples/shelf-hook/${f}.stl`, join(folder, `${f}.stl`));
    }
    const { stdout } = await run(process.execPath, ["dist/cli.js", "new", folder]);
    writeFileSync(join(MEDIA, "draft.txt"), stdout.replaceAll(folder, "guide"));
    const step = Number(process.env.DRAFT_STEP ?? 1);
    await both("draft", player("draft", step, ""), { width: 900, height: 520, scale: 1.25 }, (p) => seek(p, 0.45));
  },
  /** The player whole, at a step of the shelf hook. */
  served: () =>
    both("served", player("examples/shelf-hook", 2, ""), { width: 900, height: 520, scale: 1.25 }, (p) =>
      seek(p, 0.62),
    ),
  /** An invented page that has the player on it. */
  embedded: () =>
    both(
      "embedded",
      `<style>main{padding:28px 36px;display:grid;gap:16px}h1{margin:0;font-size:30px}nav{display:flex;gap:22px;align-items:center;padding:14px 36px;border-bottom:1px solid var(--bk-line);color:var(--bk-text-muted)}nav b{color:var(--bk-text);font-size:18px;margin-inline-end:auto}p{margin:0;color:var(--bk-text-muted)}.p{height:470px;border:1px solid var(--bk-line);border-radius:12px;overflow:hidden}</style><nav><b>My workshop</b><span>Furniture</span><span>Toys</span><span>About me</span></nav><main><h1>Side table</h1><p>Build it yourself</p><div class="p">${player("examples/side-table", 9, "", "height:100%")}</div></main>`,
      { width: 960, height: 680, scale: 1 },
      (p) => seek(p, 0.4),
    ),
  /** The printed sheet: a PDF to open, and a picture of its fourth page, the size it has on paper. */
  sheet: async () => {
    const html = await sheet();
    const p = await browser.newPage();
    await p.setContent(html);
    await p.evaluate(() => document.fonts.ready.then(() => {}));
    await p.pdf({ path: join(MEDIA, "side-table.pdf"), preferCSSPageSize: true, printBackground: true });
    await p.close();
    await paper(html, 1123, 3, "sheet-4.jpg");
  },
  /** A step as the film shows it, made by the player itself; always on white. */
  film: () =>
    opened(player("examples/side-table", 0), "light", { width: 1120, height: 640, scale: 1 }, async (p) => {
      const data = await p.evaluate(async () => {
        const blob = await document.querySelector("assembly-guide")!.film({ width: 960, height: 540, steps: [6] });
        const reader = new FileReader();
        return new Promise<string>((done) => {
          reader.onload = () => done(reader.result as string);
          reader.readAsDataURL(blob);
        });
      });
      const raw = join(work, "film.mp4");
      const out = join(MEDIA, "film");
      writeFileSync(raw, Buffer.from(data.slice(data.indexOf(",") + 1), "base64"));
      await run("ffmpeg", [
        "-y",
        "-loglevel",
        "error",
        "-i",
        raw,
        "-r",
        "24",
        "-c:v",
        "libx264",
        "-preset",
        "slow",
        "-crf",
        "27",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        `${out}.mp4`,
      ]);
      await run("ffmpeg", [
        "-y",
        "-loglevel",
        "error",
        "-ss",
        "3",
        "-i",
        raw,
        "-frames:v",
        "1",
        "-q:v",
        "4",
        `${out}.jpg`,
      ]);
    }),
  /** What the command `look` draws of a step. */
  look: async () => {
    await run(process.execPath, ["dist/cli.js", "look", "examples/shelf-hook", "--out", join(work, "look")]);
    await run("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-i",
      join(work, "look", "step-2.png"),
      "-vf",
      "scale=1000:-1",
      "-q:v",
      "4",
      join(MEDIA, "look.jpg"),
    ]);
  },
  /** The picture of the README. */
  readme: () =>
    opened(player("examples/side-table", 8, ""), "light", { width: 1200, height: 750, scale: 1 }, async (p) => {
      await seek(p, 0.35);
      await settled(p);
      await shot(p, "docs/media/player.jpg");
    }),
  /** Which key of the guide makes which part of the page, by number. */
  keys: async () => {
    await both(
      "keys-guide",
      player("examples/shelf-hook", 0, ""),
      { width: 900, height: 600, scale: 1.25 },
      async (p) => {
        await settled(p);
        await numbered(p, ["Shelf Hook", "A plate, a hook that turns", "All parts", "Screwdriver"]);
      },
    );
    await both(
      "keys-step",
      player("examples/shelf-hook", 2, ""),
      { width: 900, height: 600, scale: 1.25 },
      async (p) => {
        await seek(p, 1);
        await settled(p);
        const { title, text, notes, marks } = JSON.parse(readFileSync("examples/shelf-hook/guide.json", "utf8"))
          .steps[1];
        await numbered(p, [title, text.slice(0, 20), (notes[0].text ?? notes[0]).slice(0, 20), marks[0].text]);
      },
    );
  },
  /** One product from four sides. */
  views: async () => {
    for (const [name, view] of [
      ["front", { turn: 0, tilt: 20 }],
      ["corner", { turn: 35, tilt: 20 }],
      ["side", { turn: 90, tilt: 20 }],
      ["above", { turn: 35, tilt: 65 }],
    ] as const) {
      await both(
        `view-${name}`,
        player(
          changed(`view-${name}`, "examples/shelf-hook", (g) => {
            g.steps = [{ title: "The hook", show: ["plate", "hook", "screw-1", "screw-2"], view }];
          }),
          1,
        ),
        { width: 360, height: 300 },
      );
    }
  },
  /** The parts as a print plate has them, which is not how a guide needs them. */
  laid: () =>
    both(
      "laid",
      player(
        changed("laid", "examples/shelf-hook", (g) => {
          g.steps = [
            { title: "Flat", show: ["plate", "hook", "screw-1", "screw-2"], view: { turn: 25, tilt: 40 }, set: LAID },
          ];
        }),
        1,
      ),
      { width: 560, height: 420 },
    ),
  /** The player with the colours and corners that docs/embedding.md sets; always on a light page. */
  "own-look": () =>
    opened(
      `<style>:root{--bk-accent:#15803d;--bk-radius-scale:0}assembly-guide{--assembly-guide-stage-bg:#f4f1ea}</style>${player("examples/shelf-hook", 2, "")}`,
      "light",
      { width: 900, height: 520, scale: 1.25 },
      async (p) => {
        await seek(p, 0.62);
        await settled(p);
        await shot(p, join(MEDIA, "own-look.jpg"));
      },
    ),
  /** The same step as `served`, as wide as a phone. */
  narrow: () =>
    both("narrow", player("examples/shelf-hook", 2, ""), { width: 390, height: 700, scale: 1.25 }, (p) =>
      seek(p, 0.62),
    ),
  /** The top of a sheet that has a code to scan. */
  code: async () => paper(await sheet('link="https://example.com/side-table/"'), 430, 0, "code.jpg"),
  /** The first page: all parts on the table, those of every way. */
  table: () =>
    Promise.all(
      LOOKS.map((look) =>
        opened(player("examples/key-rail", 0, ""), look, PICTURE, async (p) => {
          await settled(p);
          await shot(p, join(MEDIA, `table-${look}.jpg`), { clip: await bareStage(p) });
        }),
      ),
    ),
  /** The page of the sheet that has both ways side by side. */
  "sheet-ways": async () => paper(await sheet("", "examples/key-rail"), 860, 1, "sheet-ways.jpg"),
  /** The page about print and film: a page of the sheet of the guide that its player shows. */
  "print-sheet": async () => paper(await sheet("", "examples/shelf-hook"), 860, 1, "print-sheet.jpg"),
  reel,
  /** What a link to the site shows where it is shared: the claim beside the first picture of the film. */
  sharing: () =>
    opened(
      `<style>body{position:relative;width:1200px;height:630px;overflow:hidden;background:${GROUND.light}}img{position:absolute;right:0;bottom:-24px;width:1200px}h1{position:absolute;left:64px;top:190px;margin:0;font:800 74px/1 var(--bk-font);letter-spacing:-.045em;color:#17191c}em{display:block;font-style:normal;color:#e04a18}p{position:absolute;left:66px;top:376px;margin:0;font-size:27px;color:#3b3f45}</style><img src="/site/media/reel-light.jpg"><h1>You made it.<em>Now others can.</em></h1><p>Interactive Assembly Guide</p>`,
      "light",
      { width: 1200, height: 630, scale: 1 },
      (p) => shot(p, "site/public/og.jpg"),
    ),
};
if (Object.keys(PICTURES).join() !== ALL.pictures.join()) {
  throw new Error("site-loops.ts names other pictures");
}
const unknown = asked.filter((n) => !LOOPS[n] && !PICTURES[n]);
try {
  if (unknown.length) {
    throw new Error(`no such picture: ${unknown.join(", ")}`);
  }
  const drawn = async (name: string, draw: () => Promise<unknown>) => {
    const from = Date.now();
    await draw();
    console.log(`${name}: ${Math.round((Date.now() - from) / 1000)} s`);
  };
  // Three at a time: one browser does not draw more than that any faster. `sharing` shows a picture of `reel`, so it waits.
  const all = [
    ...Object.keys(LOOPS).map((n): [string, () => Promise<unknown>] => [n, () => loop(n)]),
    ...Object.entries(PICTURES),
  ]
    .filter(([name]) => name !== "sharing" && wanted(name))
    .values();
  await Promise.all(
    [1, 2, 3].map(async () => {
      for (const [name, draw] of all) {
        await drawn(name, draw);
      }
    }),
  );
  if (wanted("sharing")) {
    await drawn("sharing", PICTURES.sharing);
  }
} finally {
  await browser.close();
  server.close();
  rmSync(work, { recursive: true, force: true });
}
