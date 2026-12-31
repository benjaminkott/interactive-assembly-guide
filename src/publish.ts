/** The sheet, the film and the Markdown file. The player in the browser makes them, as it does for a reader. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import type { AssemblyGuide } from "./assembly-guide.js";
type Page = import("playwright-core").Page;
import type { FilmShape } from "./film-size.js";
import { shown as opened } from "./look.js";
import { markdownText } from "./markdown.js";
import type { Motion, MotionOptions } from "./motion.js";
import { motionGlb } from "./motion-glb.js";
import type { PaperPage } from "./paper.js";

/** Inter for Latin letters, umlauts too; other scripts are written in the computer's own fonts. */
const FONT = "Inter Variable";
const fontUrl = () =>
  `data:font/woff2;base64,${readFileSync(new URL("fonts/inter-latin-wght-normal.woff2", import.meta.url)).toString("base64")}`;
const fontFace = () => `@font-face{font-family:"${FONT}";font-weight:100 900;src:url(${fontUrl()}) format("woff2")}`;

/** The guide in a browser that has the font. */
const shown = <T>(url: string, work: (page: Page) => Promise<T>): Promise<T> =>
  opened(url, async (page) => {
    await page.evaluate(
      async ({ name, url }) => {
        const font = new FontFace(name, `url(${url})`, { weight: "100 900" });
        document.fonts.add(await font.load());
      },
      { name: FONT, url: fontUrl() },
    );
    return work(page);
  });

const withFont = (sheet: string) =>
  sheet.replace("</style></head>", () => `:root{--font:"${FONT}",system-ui}${fontFace()}</style></head>`);

/** On which page of a PDF each target of a link inside it is: Chrome writes them as "/name [12 0 R /XYZ …]". */
function pagesIn(pdf: Buffer): Map<string, number> {
  const text = pdf.toString("latin1");
  const sheets = [...text.matchAll(/(\d+) 0 obj\s*<<(?:(?!endobj)[\s\S])*?\/Type\s*\/Page\b/g)].map((m) => m[1]!);
  const out = new Map<string, number>();
  for (const [, name, sheet] of text.matchAll(/\/(chapter-\d+)\s*\[(\d+) 0 R/g)) {
    out.set(name!, sheets.indexOf(sheet!) + 1);
  }
  return out;
}

/** The sheet, or one chapter of it. In a PDF the contents say on which page each chapter begins. */
export const sheet = (
  url: string,
  out: string,
  { language, link, chapter }: { language: string; link?: string; chapter?: number },
): Promise<void> =>
  shown(url, async (page) => {
    const text = await page
      .locator("assembly-guide")
      .evaluate(
        async (g: AssemblyGuide, { language, link, one }) => {
          g.lang = language;
          g.link = link;
          return g.sheet(one);
        },
        { language, link: link ?? null, one: chapter === undefined ? {} : { chapter } },
      )
      .then(withFont);
    if (/\.html$/i.test(out)) {
      return writeFileSync(out, text);
    }
    const paper = await page.context().browser()!.newPage();
    await paper.setContent(text);
    await paper.evaluate(() => document.fonts.ready.then(() => {}));
    const pdf = () => paper.pdf({ preferCSSPageSize: true, printBackground: true });
    const first = await pdf();
    const at = [...pagesIn(first)].filter(([, page]) => page);
    if (!at.length) {
      return writeFileSync(out, first);
    }
    await paper.evaluate((at) => {
      for (const [name, page] of at) {
        for (const el of document.querySelectorAll(`[data-page="${name}"]`)) {
          el.textContent = String(page);
        }
      }
    }, at);
    writeFileSync(out, await pdf());
  });

/** Films, each with its own pages, one after the other in one browser. */
export const film = (
  url: string,
  films: { out: string; steps: number[] }[],
  options: {
    language: string;
    bar: boolean;
    opening: boolean;
    brand: boolean;
    shape?: FilmShape;
    width?: number;
    height?: number;
  },
): Promise<void> =>
  shown(url, async (page) => {
    for (const { out, steps } of films) {
      const data = await page.locator("assembly-guide").evaluate(
        async (g: AssemblyGuide, { language, ...o }) => {
          g.lang = language;
          const blob = await g.film(o);
          const reader = new FileReader();
          return new Promise<string>((done, fail) => {
            reader.onload = () => done(reader.result as string);
            reader.onerror = () => fail(reader.error);
            reader.readAsDataURL(blob);
          });
        },
        { ...options, steps, format: /\.webm$/i.test(out) ? ("webm" as const) : ("mp4" as const) },
      );
      writeFileSync(out, Buffer.from(data.slice(data.indexOf(",") + 1), "base64"));
    }
  });

/** Where everything is in each picture, as motion.json and motion.bin in a folder, or as one animated .glb. */
export const motion = (
  url: string,
  out: string,
  { language, chapter, ...options }: MotionOptions & { language: string; chapter?: number },
): Promise<Motion> =>
  shown(url, async (page) => {
    const { motion, data } = await page.locator("assembly-guide").evaluate(
      async (g: AssemblyGuide, { language, ...o }) => {
        g.lang = language;
        const { motion, binary } = await g.record(o);
        const reader = new FileReader();
        const data = await new Promise<string>((done, fail) => {
          reader.onload = () => done(reader.result as string);
          reader.onerror = () => fail(reader.error);
          reader.readAsDataURL(binary);
        });
        return { motion, data };
      },
      { ...options, language, ...(chapter !== undefined && { chapter }) },
    );
    const bytes = Buffer.from(data.slice(data.indexOf(",") + 1), "base64");
    if (/\.glb$/i.test(out)) {
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, motionGlb(motion, bytes));
      return motion;
    }
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "motion.bin"), bytes);
    writeFileSync(join(out, "motion.json"), `${JSON.stringify(motion, null, 1)}\n`);
    return motion;
  });

/** The folder of a .md file's pictures, beside it. */
export const picturesOf = (out: string): string => join(dirname(out), `${basename(out, extname(out))}-pictures`);

/** A .md file, and beside it a folder of its pictures, named after it. */
export const markdown = (
  url: string,
  out: string,
  { language, pictures, chapter }: { language: string; pictures: boolean; chapter?: number },
): Promise<void> =>
  shown(url, async (page) => {
    const guide = await page.locator("assembly-guide").evaluate(
      async (g: AssemblyGuide, { language, pictures, one }) => {
        g.lang = language;
        return g.paper(pictures, one);
      },
      { language, pictures, one: chapter === undefined ? {} : { chapter } },
    );
    const folder = picturesOf(out);
    /** Writes a page's picture and puts its path in its place. */
    const saved = <P extends PaperPage<string | null>>(p: P): P => {
      if (p.pictures === null) {
        return p;
      }
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, `${p.id}.jpg`), Buffer.from(p.pictures.slice(p.pictures.indexOf(",") + 1), "base64"));
      return { ...p, pictures: `${basename(folder)}/${p.id}.jpg` };
    };
    const alone = chapter !== undefined;
    const placed = (all: typeof guide.places) =>
      all.map((place) =>
        "steps" in place
          ? { ...place, steps: place.steps.map(saved) }
          : { ...place, ways: place.ways.map((way) => ({ ...way, steps: way.steps.map(saved) })) },
      );
    writeFileSync(
      out,
      markdownText(
        {
          ...guide,
          places: placed(guide.places),
          chapters: guide.chapters.map((c) => ({ ...saved(c), places: placed(c.places) })),
          ...(!alone && { whole: saved(guide.whole), end: saved(guide.end) }),
        },
        language,
        alone,
      ),
    );
  });
