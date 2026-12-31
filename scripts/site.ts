/** Builds the site into site/dist, from site/ and the Markdown files; --serve shows it. The pictures and loops come from site/media, which scripts/site-media.ts draws. */
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { marked, Renderer } from "marked";
import { compact, linesHtml } from "../site/lines.ts";
import { chaptersOf, chosen, everyPick, numbered, numberOf, type Place, placesOf } from "../dist/choices.js";
import type { Guide } from "../dist/format.js";
import { demos } from "../site/demos.ts";
import { EXAMPLES, type Example } from "../site/examples.ts";
import { FEATURES, type Feature } from "../site/features.ts";
import { licences } from "./licences.ts";
import { serve } from "./serve.ts";
import { LOOPS } from "./site-loops.ts";
import { toMarkdown } from "./site-markdown.ts";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
/** Where the site is published: canonical addresses, the sitemap and llms.txt need it whole. The pages link each other relatively. */
const SITE = "https://benjaminkott.github.io/interactive-assembly-guide/";
const REPO = "https://github.com/benjaminkott/interactive-assembly-guide";
const out = "site/dist";
const media = "site/media";
const read = (f: string) => readFileSync(f, "utf8");
rmSync(out, { recursive: true, force: true });
mkdirSync(media, { recursive: true });
const { metafile } = await build({
  entryPoints: { main: "site/main.ts" },
  outdir: out,
  bundle: true,
  splitting: true,
  format: "esm",
  minify: true,
  target: "es2024",
  legalComments: "none",
  metafile: true,
  logLevel: "warning",
});
await build({
  entryPoints: { main: "site/bk.css" },
  outdir: out,
  bundle: true,
  minify: true,
  loader: { ".woff2": "file", ".woff": "file" },
  assetNames: "fonts/[name]-[hash]",
  logLevel: "warning",
});
for (const [from, to] of [
  ["examples", "examples"],
  ["site/demos", "site/demos"],
]) {
  cpSync(from, `${out}/${to}`, { recursive: true });
}
cpSync("site/public", out, { recursive: true });
writeFileSync(`${out}/third-party-licenses.txt`, licences(metafile, { fonts: true }));
cpSync("schema/guide-v1.schema.json", `${out}/guide-v1.schema.json`);

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const address = (name: string) => SITE + (name === "index.html" ? "" : name);
const pages: { name: string; title: string; description: string }[] = [];
/**
 * The docs pages in the order of their menu. `file` is a Markdown file. Where it is too long for one page, `sections` are the
 * headings of the second level that this page has; the first page of a file also has the text before them. `label` is the
 * name in the menus, `lead` the line under the heading, and `see` the features that show it with a player.
 */
interface Doc {
  /** It begins a group of the menu. */
  group?: string;
  file: string;
  name: string;
  title: string;
  description: string;
  label: string;
  lead: string;
  sections?: string[];
  see?: string[];
}
const DOCS: Doc[] = [
  {
    group: "Write a guide",
    file: "AUTHORING.md",
    name: "authoring.html",
    title: "How to write a 3D assembly guide",
    description: "The order of work for a person or an AI agent who writes step-by-step 3D assembly instructions.",
    label: "The order of work",
    lead: "From the model files to a guide that people can follow.",
    sections: ["the-order-of-work", "directions", "before-it-is-done"],
  },
  {
    file: "AUTHORING.md",
    name: "authoring-steps.html",
    title: "How to write the steps of an assembly guide",
    description:
      "What belongs in one step, how parts lie on the table, where the camera looks, and how to write the texts.",
    label: "Steps, camera and texts",
    lead: "What belongs in one step, and how the reader sees it.",
    sections: ["steps", "camera", "words", "sizes-choices-and-chapters"],
  },
  {
    file: "AUTHORING.md",
    name: "authoring-movements.html",
    title: "How to show a movement: push, click, screw, glue, wire",
    description:
      "Which movement to write for what the hands do: insert, push, click, turn, screw, glue, bend and connect a wire.",
    label: "Which movement",
    lead: "Find what the hands do, then write the movement for it.",
    sections: ["which-movement"],
    see: ["movements", "screws", "glue", "bending", "cutting", "wires"],
  },
  {
    group: "Format",
    file: "FORMAT.md",
    name: "format.html",
    title: "guide.json format: the guide and its parts",
    description:
      "The keys of guide.json, version 1: the guide, its model files and its parts, with a complete example.",
    label: "Guide and parts",
    lead: "The keys of the guide and of a part.",
    sections: ["a-complete-guide", "the-guide", "a-part"],
    see: ["prepare"],
  },
  {
    file: "FORMAT.md",
    name: "format-steps.html",
    title: "guide.json format: steps, views and poses",
    description: "The keys of a step in guide.json: title, text, notes, marks, camera and movements.",
    label: "Steps",
    lead: "The keys of a step, of the camera and of a position.",
    sections: ["a-step"],
  },
  {
    file: "FORMAT.md",
    name: "format-movements.html",
    title: "guide.json format: movements, glue and parts that bend",
    description: "The keys of a movement in guide.json: from, legs, path, bend, with, again, end, glue and cut.",
    label: "Movements",
    lead: "The keys of a movement, of glue, of a cut and of a part that bends.",
    sections: ["a-movement", "glue", "cut", "a-part-that-bends"],
    see: ["movements", "screws", "glue", "bending", "cutting"],
  },
  {
    file: "FORMAT.md",
    name: "format-wires.html",
    title: "guide.json format: wires and pins",
    description: "The keys of wires and pins in guide.json: names, positions, sockets, colours and lengths.",
    label: "Wires",
    lead: "The keys of a wire and of the pins it connects.",
    sections: ["wires"],
    see: ["wires"],
  },
  {
    file: "FORMAT.md",
    name: "format-sizes.html",
    title: "guide.json format: sizes and choices",
    description: "One guide for several sizes of a product, and questions that the reader answers.",
    label: "Sizes and choices",
    lead: "One guide for several sizes, and questions to the reader.",
    sections: ["sizes", "choices"],
    see: ["choices"],
  },
  {
    file: "FORMAT.md",
    name: "format-chapters.html",
    title: "guide.json format: chapters, the end and outlines",
    description: "Chapters of a long guide, the last page, and an outline around the new parts of a step.",
    label: "Chapters and the end",
    lead: "Chapters, the last page, outlines, and names that are refused.",
    sections: ["chapters", "the-end", "an-outline-around-new-parts", "names-with-two-meanings"],
    see: ["chapters"],
  },
  {
    group: "Show a guide",
    file: "docs/embedding.md",
    name: "embedding.html",
    title: "Embed 3D assembly instructions in your page: HTML, React, Vue, Svelte",
    description: "The web component <assembly-guide> in plain HTML, with a bundler, and in React, Vue and Svelte.",
    label: "On your own page",
    lead: "Plain HTML, a bundler, React, Vue and Svelte.",
    sections: ["plain-html", "a-bundler", "react-vue-and-svelte", "size", "colours-and-theme"],
  },
  {
    file: "docs/embedding.md",
    name: "embedding-data.html",
    title: "Assembly guides from your own data",
    description:
      "Give the player a guide as an object, check or draw guides in your own program, and set a content security policy.",
    label: "Your own data and tools",
    lead: "A packed guide, a guide as an object, checks, your own drawing, and a security policy.",
    sections: [
      "one-file-in-place-of-a-folder",
      "answer-a-choice-for-the-reader",
      "a-guide-from-your-own-data",
      "check-a-guide-in-your-own-tool",
      "draw-a-guide-in-your-own-program",
      "content-security-policy",
    ],
  },
  {
    file: "docs/player.md",
    name: "player.html",
    title: "<assembly-guide> web component reference",
    description: "Attributes, methods, events, size, colours and languages of the step-by-step 3D player.",
    label: "The player",
    lead: "Attributes, methods, events, colours and languages.",
    sections: [
      "attributes-and-properties",
      "methods",
      "events",
      "without-3d",
      "size",
      "colours",
      "languages",
      "without-a-browser",
    ],
  },
  {
    file: "docs/player.md",
    name: "player-reader.html",
    title: "What the reader of an assembly guide can do",
    description: "How the reader goes through a guide, turns the model, selects a choice, and what is accessible.",
    label: "What the reader can do",
    lead: "Pages, keys, wheel and touch.",
    sections: ["what-the-reader-can-do"],
  },
  {
    file: "docs/sheet-and-film.md",
    name: "sheet-and-film.html",
    title: "Assembly instructions as PDF and video",
    description:
      "The same guide as a PDF to print, as a video, and as a text for a model page on MakerWorld or Printables.",
    label: "PDF and video",
    lead: "For places that cannot show the player.",
    see: ["print"],
  },
  {
    group: "Tools",
    file: "docs/get-started.md",
    name: "get-started-details.html",
    title: "Install, STEP files, and how files become parts",
    description: "How to install the package, prepare STEP, STL, 3MF and GLB files, and correct the draft.",
    label: "Install, files, parts",
    lead: "Install the package and prepare the model files.",
    see: ["prepare"],
  },
  {
    file: "docs/command.md",
    name: "command.html",
    title: "Command line: check, build, PDF and video",
    description: "Every command and option of assembly-guide: draft, check, show, build, print and film a guide.",
    label: "The command",
    lead: "Every command and every option.",
  },
  {
    file: "docs/motion.md",
    name: "motion.html",
    title: "Assembly animation in Blender from guide.json",
    description: "Export a guide as an animated GLB with its camera for Blender, or as data for a script.",
    label: "Blender",
    lead: "The guide as an animation with your own light and materials.",
  },
  {
    file: "docs/bambu-studio.md",
    name: "bambu-studio.html",
    title: "Bambu Studio assembly guide from guide.json",
    description: "Write your guide into a 3MF print file as the assembly guide of Bambu Studio.",
    label: "Bambu Studio",
    lead: "An extra for 3D printing.",
  },
];
const FILES_OF_DOCS = [...new Set(DOCS.map((d) => d.file))];
/** The menu: each group with its pages. */
const GROUPS = DOCS.reduce<[label: string, pages: Doc[]][]>((all, d) => {
  if (d.group) {
    all.push([d.group, []]);
  }
  all.at(-1)![1].push(d);
  return all;
}, []);
/** The features that have a page: a file in site/features/. */
const own = (f: Feature) => `site/features/${f.id}.html`;
const shownFeatures = FEATURES.filter((f) => existsSync(own(f)));
const { version, description: summary } = JSON.parse(read("package.json"));
/** The version beside the name on every page. On a phone it is a second line under the name, see bk.css. */
const release = `<bk-chip slot="header" class="release" size="sm" href="${REPO}/releases/tag/v${version}">v${version}</bk-chip>`;
/** The logo without its tile, drawn into the page: bk.css gives it the shades for a light or a dark ground. */
const mark = read("site/brand/source.svg")
  .trim()
  .replace("<svg ", '<svg slot="start" class="mark" aria-hidden="true" ')
  .replaceAll(' id="', ' class="');

// ── Pictures, loops and steps, as a page names them in a comment ──────────────────────────────────────────────────────

const old = new Set<string>();
const loops = JSON.parse(read(`${media}/loops.json`));
const size = (file: string) => {
  if (!existsSync(file)) {
    old.add(/([^/]*?)(-light|-dark)?\.jpg$/.exec(file)![1]);
    return "";
  }
  const b = readFileSync(file);
  let i = 2;
  while (b[i + 1] < 0xc0 || b[i + 1] > 0xc3) {
    i += 2 + b.readUInt16BE(i + 2);
  }
  return `width="${b.readUInt16BE(i + 7)}" height="${b.readUInt16BE(i + 5)}"`;
};
/** One picture for a light page and one for a dark page; the browser loads the one it shows. */
const picture = (name: string, alt: string, eager = false) =>
  (existsSync(`${media}/${name}.jpg`)
    ? [["", name]]
    : ["light", "dark"].map((look) => [`class="on-${look}" `, `${name}-${look}`])
  )
    .map(
      ([look, file]) =>
        `<img ${look}src="media/${file}.jpg" alt="${escape(alt)}"${eager ? "" : ' loading="lazy"'} ${size(`${media}/${file}.jpg`)}>`,
    )
    .join("");
const loop = (name: string, alt: string) =>
  `<div class="loop" data-loop="${name}"${LOOPS[name] ? "" : " data-one"}>${picture(name, alt)}<video muted loop playsinline preload="none" aria-hidden="true" tabindex="-1"></video><button type="button" class="hold" aria-label="Play or pause: ${escape(alt)}" aria-pressed="false"></button></div>`;
/** A film of the start page: it is the ground that the claim stands on. */
const reel = (name: string, alt: string) =>
  loop(name, alt)
    .replace('class="loop"', 'class="loop reel"')
    .replace(" data-one", "")
    .replaceAll(' loading="lazy"', "");
/** A step: its loop, and beside it its lines, which are marked as they play. */
const step = (name: string, alt: string) => {
  const own = LOOPS[name];
  const text = read(`${own.guide}/guide.json`);
  if (createHash("sha1").update(text).digest("hex").slice(0, 8) !== loops[name]?.of) {
    old.add(name);
  }
  const guide = JSON.parse(text);
  const lines = own.of
    ? linesHtml(
        own.of.split(".").reduce((x, key) => x[key], guide),
        { whole: true },
      )
    : linesHtml(guide.steps[own.step - 1]);
  const turn =
    own.take === undefined
      ? '<bk-button class="turn" size="sm" icon="rotate-right">Turn it yourself</bk-button>'
      : `<bk-button class="turn" size="sm" icon-end="arrow-forward" href="example-${own.guide.split("/").at(-1)}.html">Choose yourself</bk-button>`;
  return `<div class="step" data-step="${name}"><div class="step-picture">${loop(name, alt)}${turn}</div><div class="step-lines">${lines}<p class="say"></p></div></div>`;
};
const FILES = [
  ["plate", "plate.stl"],
  ["hook", "hook.stl"],
  ["screw-1", "screw.stl"],
];
const files = () =>
  FILES.map(
    ([id, name]) =>
      `<span><img src="media/part-${id}.png" alt="" loading="lazy" width="320" height="320">${name}</span>`,
  ).join("");
/** A value as it is written in a guide.json: what fits on a line stays on it. */
const written = (value: unknown, indent = "", before = 0, room = 104): string => {
  const line = compact(value);
  if (typeof value !== "object" || value === null || indent.length + before + line.length <= room) {
    return line;
  }
  const list = Array.isArray(value);
  const deeper = `${indent}  `;
  const all = Object.entries(value).map(([k, v]) => {
    const key = list ? "" : `${JSON.stringify(k)}: `;
    return `${deeper}${key}${written(v, deeper, key.length + 1, room)}`;
  });
  return `${"{["[+list]}\n${all.join(",\n")}\n${indent}${"}]"[+list]}`;
};
/** Pieces of the guide of a demo, each named by its path such as "steps.0", in the places where they stand. */
const pieces = (demo: string, paths: string[]) => {
  const folder = demo.includes("/") ? demo : `site/demos/${demo}`;
  const guide = JSON.parse(read(`${folder}/guide.json`));
  const out: Record<string, unknown[] | Record<string, unknown>> = {};
  for (const path of paths) {
    const [key, one] = path.split(".");
    const value = one === undefined ? guide[key] : guide[key]?.[one];
    if (value === undefined) {
      throw new Error(`${folder}/guide.json has no ${path}`);
    }
    if (one === undefined) {
      out[key] = value;
    } else if (Array.isArray(guide[key])) {
      ((out[key] ??= []) as unknown[]).push(value);
    } else {
      ((out[key] ??= {}) as Record<string, unknown>)[one] = value;
    }
  }
  return `<bk-code language="json" heading="guide.json" copyable>${escape(written(out))}</bk-code>`;
};
/** The page of a feature, or where the docs tell about it as long as it has none. */
const pageOf = (f: Feature) => (shownFeatures.includes(f) ? `${f.id}.html` : f.docs);
const featureCards = () =>
  `<div class="cards">${FEATURES.map((f) => `<bk-card heading="${f.name}" href="${pageOf(f)}" media-ratio="16/9"><div slot="media">${picture(`feature-${f.id}`, "")}</div><span>${f.line}</span></bk-card>`).join("")}</div>`;
const exampleCards = () =>
  `<bk-grid cols="3" min="md">${EXAMPLES.map((e) => `<bk-card heading="${e.name}" href="example-${e.id}.html" media-ratio="4/3"><div slot="media">${picture(`finished-${e.id}`, "", true)}</div>${e.line}</bk-card>`).join("")}</bk-grid>`;
/** The row of links below the title of a page: every section that has an id. */
const sectionLinks = (html: string) =>
  `<nav aria-label="On this page"><bk-cluster>${[...html.matchAll(/<bk-page-section [^>]*?id="([^"]*)"[^>]*? heading="([^"]*)"/g)].map(([, id, heading]) => `<bk-link href="#${id}">${heading}</bk-link>`).join("")}</bk-cluster></nav>`;
const drawn = (html: string) =>
  html
    .replace(/<!-- sections -->/g, () => sectionLinks(html))
    .replace(/<!-- json: (\S+) (.*?) -->/g, (_, demo: string, paths: string) => pieces(demo, paths.split(" ")))
    .replace(/<!-- drawing: (\S+) -->/g, (_, name) => read(`site/drawings/${name}.svg`).trim())
    .replace(/<!-- features -->/g, featureCards)
    .replace(/<!-- examples -->/g, exampleCards)
    .replace(/<!-- example options -->/g, () =>
      EXAMPLES.map((e) => `<option value="${e.id}">${e.name}</option>`).join(""),
    )
    .replace(/\/\* ids \*\//g, () => JSON.stringify(EXAMPLES.map((e) => e.id)))
    .replace(
      /<!-- (picture|loop|reel|step): (\S+) \|(.*?)-->/g,
      (_, kind: "picture" | "loop" | "reel" | "step", name: string, alt: string) =>
        ({ picture, loop, reel, step })[kind](name, alt.trim()),
    )
    .replace(/<!-- files -->/g, files);

/** The parts of an address that the player reads. */
const steps = /^(chapter-\d+(-step-\d+)?|step-(\d+|end))$/;
/** The Markdown of a page stands beside it: wires.html and wires.md. */
const markdownOf = (name: string) => name.replace(/\.html$/, ".md");
/** An address of the site as the Markdown has it: whole, and to the Markdown of a page. What only the player shows stays a page. */
const whole = (from: string) => (to: string) => {
  if (/^[a-z]+:/i.test(to)) {
    return to;
  }
  const [path, part] = to.split("#");
  const file = path === "./" ? "index.html" : path || from;
  const played = file === "try.html" || !to || steps.test(part);
  return `${SITE}${file.endsWith(".html") && !played ? markdownOf(file) : file}${part ? `#${part}` : ""}`;
};
const isExample = (name: string) => EXAMPLES.some((e) => `example-${e.id}.html` === name);
const page = (name: string, title: string, description: string, body: string) => {
  pages.push({ name, title, description });
  body = body.trimEnd().replaceAll("<!-- version -->", version);
  writeFileSync(
    join(out, markdownOf(name)),
    `---\ntitle: ${JSON.stringify(title)}\ndescription: ${JSON.stringify(description)}\ncanonical: ${address(name)}\n---\n\n${toMarkdown(body, whole(name))}`,
  );
  writeFileSync(
    join(out, name),
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(title)}</title>
  <meta name="description" content="${escape(description)}">
  <link rel="canonical" href="${address(name)}">
  <link rel="alternate" type="text/markdown" href="${markdownOf(name)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Interactive Assembly Guide">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:url" content="${address(name)}">
  <meta property="og:image" content="${SITE}og.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="You made it. Now others can. Beside it a tipper truck that is nearly built">
  <meta name="twitter:card" content="summary_large_image">
${read("site/head.html").trimEnd()}
</head>
<body>
<bk-shell-app>
${read("site/header.html")
  .trimEnd()
  .replace(DOCS.some((d) => d.name === name) ? "data-docs" : `<bk-nav-item href="${name}"`, (x) =>
    x === "data-docs" ? "current" : `${x} current`,
  )
  .replace(/<bk-nav-item (?=href="examples\.html")/, (x) => (isExample(name) ? `${x}current ` : x))
  .replace("data-features", shownFeatures.some((f) => `${f.id}.html` === name) ? "current" : "")
  .replace(
    "<!-- features -->",
    shownFeatures
      .map(
        (f) => `<bk-nav-item href="${f.id}.html"${`${f.id}.html` === name ? " current" : ""}>${f.name}</bk-nav-item>`,
      )
      .join(""),
  )
  .replace("<!-- mark -->", mark)
  .replace("<!-- release -->", release)
  .replace("<!-- version -->", version)}
${body}
${read("site/footer.html")
  .trimEnd()
  .replace("<!-- mark -->", mark)
  .replaceAll("<!-- version -->", version)
  .replace("<!-- markdown -->", markdownOf(name))
  .replace(
    "<!-- features -->",
    shownFeatures.map((f) => `<bk-link variant="quiet" href="${f.id}.html">${f.name}</bk-link>`).join(""),
  )
  .replace(
    "<!-- docs -->",
    `<bk-page-footer-column heading="Docs">${GROUPS.map(([label, [first]]) => `<bk-link variant="quiet" href="${first.name}">${label}</bk-link>`).join("")}</bk-page-footer-column>`,
  )}
</bk-shell-app>
</body>
</html>
`,
  );
};
/** A page written in HTML: its first two lines are the title and the description. `end` comes after its text. */
const fromHtml = (file: string, name: string, suffix = "", end = "") => {
  const text = read(file);
  const about = (key: string) => new RegExp(`<!-- ${key}: (.*) -->\\n`).exec(text)![1];
  const body = text.replace(/<!-- (title|description): .* -->\n/g, "");
  page(name, about("title") + suffix, about("description"), drawn(body) + end);
};
for (const name of ["index.html", "examples.html", "get-started.html", "try.html"]) {
  fromHtml(`site/${name}`, name);
}
for (const file of readdirSync("site/features")) {
  if (!FEATURES.some((f) => `${f.id}.html` === file)) {
    throw new Error(`site/features/${file} is not in the list of site/features.ts`);
  }
}
shownFeatures.forEach((f, i) => {
  const [before, after] = [shownFeatures[i - 1], shownFeatures[i + 1]];
  const pager = `${before ? ` previous-href="${before.id}.html" previous-label="${before.name}"` : ""}${after ? ` next-href="${after.id}.html" next-label="${after.name}"` : ""}`;
  fromHtml(
    own(f),
    `${f.id}.html`,
    " · Interactive Assembly Guide",
    `
  <bk-page-section layer="sunken" size="sm" heading="More about ${f.about ?? f.name.toLowerCase()}">
    <bk-cluster>${f.more.map(([label, href]) => `<bk-button href="${href}">${label}</bk-button>`).join("")}</bk-cluster>${
      pager
        ? `
    <bk-page-pager${pager}></bk-page-pager>`
        : ""
    }
  </bk-page-section>`,
  );
});

/** The pieces of the guide.json of an example, each with its name: the steps by the numbers that the reader sees. */
const chapterOf = (guide: Guide) =>
  chaptersOf(guide).length ? (place: Place) => `Chapter ${place.chapter! + 1}, step` : () => "Step";
interface Entry {
  heading: string;
  value: unknown;
  step?: number;
}
const entries = (guide: Guide): Entry[] => {
  const { parts, groups, choices, steps, finish, wires, ...general } = guide;
  const rest = { parts, groups, wires, choices, finish };
  const names = { parts: "Parts", groups: "Groups of parts", wires: "Wires", choices: "Choices", finish: "The end" };
  const own: Entry[] = (Object.keys(rest) as (keyof typeof rest)[])
    .filter((key) => rest[key])
    .map((key) => ({ heading: names[key], value: { [key]: rest[key] } }));
  const last = own.findIndex((e) => e.heading === names.finish);
  const end = last < 0 ? [] : own.splice(last, 1);
  const word = chapterOf(guide);
  // Every way through the guide, with its pages: a step has the number that it has there.
  const walks = (choices ? everyPick(guide) : [[]]).map((pick) => ({ pick, ...chosen(guide, pick) }));
  const all = numbered(placesOf(guide)).flatMap((place) =>
    place.steps.map((i) => {
      const taken = walks.filter((walk) => walk.from.includes(i));
      const { pages, from } = taken[0];
      const names = new Set(place.choice === null ? [] : taken.map((walk) => walk.pick[place.choice!]));
      const way = names.size === 1 && choices![place.choice!].ways.find((w) => names.has(w.name));
      return {
        heading: `${word(place)} ${numberOf(pages[from.indexOf(i)])}${way ? ` (${way.title})` : ""}: ${steps[i].title}`,
        value: steps[i],
        step: i + 1,
      };
    }),
  );
  return [{ heading: "Title and settings", value: general }, ...own, ...all, ...end];
};
EXAMPLES.forEach((e, i) => {
  const guide = JSON.parse(read(`examples/${e.id}/guide.json`));
  const [before, after] = [EXAMPLES[i - 1], EXAMPLES[i + 1]];
  const label = (at: string) => {
    const [, chapter, step] = /^(?:chapter-(\d+))?-?(?:step-(\w+))?$/.exec(at)!;
    return at === ""
      ? "First page"
      : step === "end"
        ? "Last page"
        : [chapter && `Chapter ${chapter}`, step && `${chapter ? "step" : "Step"} ${step}`].filter(Boolean).join(", ");
  };
  const row = ([feature, text, at]: Example["shows"][number]) => {
    const known = FEATURES.find((f) => f.id === feature);
    const [name, href] = known ? [known.name, pageOf(known)] : feature;
    return `<tr><th scope="row"><a href="${href}">${name}</a></th><td>${text}</td><td><a data-step href="${at && `#${at}`}">${label(at)}</a></td></tr>`;
  };
  page(
    `example-${e.id}.html`,
    `${e.name}: example of a 3D assembly guide · Interactive Assembly Guide`,
    e.about,
    `  <bk-page-section heading="${e.name}" level="1" description="${e.line}">
    <div class="player"><assembly-guide src="examples/${e.id}/guide.json" hash exports></assembly-guide></div>
  </bk-page-section>

  <bk-page-section layer="sunken" heading="What this example shows">
    <bk-table class="shows" id="shows" label="What this example shows" surface><table>
      <thead><tr><th scope="col">Feature</th><th scope="col">What you see</th><th scope="col">Show in the player</th></tr></thead>
      <tbody>${e.shows.map(row).join("")}</tbody>
    </table></bk-table>
  </bk-page-section>

  <bk-page-section id="guide" heading="The guide.json of this example" description="Select an entry to see its lines. The names of the steps are the same as in the player.">
    <bk-cluster><bk-button icon="edit" href="try.html#${e.id}">Change it in “Try it”</bk-button><bk-button icon="download" href="examples/${e.id}/guide.json" download>Download guide.json</bk-button></bk-cluster>
    <bk-surface padding="none"><bk-accordion>${entries(guide)
      .map(
        ({ heading, value, step }) =>
          `<bk-accordion-item heading="${escape(heading)}"${step === e.open ? " open" : ""}><bk-code language="json" wrap copyable>${escape(written(value, "", 0, 116))}</bk-code></bk-accordion-item>`,
      )
      .join("")}</bk-accordion></bk-surface>
    <bk-page-pager${before ? ` previous-href="example-${before.id}.html" previous-label="${before.name}"` : ""}${after ? ` next-href="example-${after.id}.html" next-label="${after.name}"` : ""}></bk-page-pager>
  </bk-page-section>`,
  );
});

const LINKS: Record<string, string> = {
  ...Object.fromEntries(FILES_OF_DOCS.map((file) => [file, DOCS.find((d) => d.file === file)!.name])),
  "README.md": "index.html",
  "schema/guide-v1.schema.json": "guide-v1.schema.json",
  examples: "examples.html",
};
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/<[^>]*>/g, "")
    .replace(/&[a-z]+;/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
/** The docs page that has a heading of a Markdown file: "FORMAT.md#glue" is on format-movements.html. */
const PAGE_OF = new Map(
  FILES_OF_DOCS.flatMap((file) => {
    const own = DOCS.filter((d) => d.file === file);
    let page: Doc | undefined = own[0];
    return [
      ...read(file)
        .replace(/^```[\s\S]*?^```/gm, "")
        .matchAll(/^(##+) (.*)$/gm),
    ].map(([, level, heading]) => {
      const id = slug(heading);
      if (level === "##" && own[0].sections) {
        page = own.find((d) => d.sections?.includes(id));
        if (!page) {
          throw new Error(`${file}: "${heading}" is on no page, see DOCS in scripts/site.ts`);
        }
      }
      return [`${file}#${id}`, page!.name];
    });
  }),
);
/** A link written in a Markdown file, as the site has it: its page, its picture, or the file in the repository. */
const link = (from: string, to: string) => {
  if (/^[a-z]+:/i.test(to)) {
    return to;
  }
  const [path, part] = to.split("#");
  const file = path ? posix.join(posix.dirname(from), path) : from;
  const there =
    file === "docs/get-started.md" && !part
      ? "get-started.html"
      : (PAGE_OF.get(`${file}#${part}`) ??
        LINKS[file] ??
        (file.startsWith("docs/media/") ? file.slice(5) : `${REPO}/blob/main/${file}`));
  return part ? `${there}#${part}` : there;
};
const render = (from: string, text: string) => {
  const renderer = new Renderer();
  renderer.heading = function ({ tokens, depth }) {
    const html = this.parser.parseInline(tokens);
    return `<h${depth} id="${slug(html)}">${html}</h${depth}>\n`;
  };
  renderer.code = ({ text: code, lang }) =>
    `<bk-code${lang ? ` language="${escape(lang)}"` : ""} wrap copyable>${escape(code)}</bk-code>\n`;
  renderer.link = function ({ href, tokens }) {
    return `<a href="${escape(link(from, href))}">${this.parser.parseInline(tokens)}</a>`;
  };
  // On a phone a wide table scrolls in itself. The text is copied into the shadow root of bk-prose, where bk.css does not reach.
  renderer.table = function (token) {
    return `<div style="overflow-x:auto" tabindex="0" role="region" aria-label="Table">${Renderer.prototype.table.call(this, token)}</div>\n`;
  };
  renderer.checkbox = () => "";
  renderer.image = ({ href, text: alt }) => `<img src="${escape(link(from, href))}" alt="${escape(alt)}">`;
  return marked.parse(text, { renderer, async: false }).replace(/<th><\/th>/g, "<th>Meaning</th>");
};
/** All docs pages. What is on the open one stands at its other side. */
const docsNav = (name: string) =>
  `<bk-nav label="Docs">${GROUPS.map(([label, all]) => `<bk-nav-group label="${label}">${all.map((d) => `<bk-nav-item href="${d.name}"${d.name === name ? " current" : ""}>${d.label}</bk-nav-item>`).join("")}</bk-nav-group>`).join("")}</bk-nav>`;
const prose = (html: string) => (html.trim() ? `<bk-prose>${html}</bk-prose>` : "");
for (const [i, { file, name, title, description, label, lead, sections, see }] of DOCS.entries()) {
  const [, heading, text] = /^# (.*)\n([\s\S]*)$/.exec(read(file))!;
  const first = DOCS.findIndex((d) => d.file === file) === i;
  // The text before the first section, and then each section with its heading.
  const [before, ...rest] = render(file, text).split(/(?=<h2 )/);
  const idOf = (html: string) => /^<h[23] id="([^"]*)"/.exec(html)?.[1] ?? "";
  const own = rest.filter((piece) => !sections || sections.includes(idOf(piece)));
  if (sections && own.length !== sections.length) {
    throw new Error(`${file} has not all of these headings: ${sections.join(", ")}`);
  }
  // A page with one section has the section's name as its own, and the headings in it move up.
  const alone = !first && own.length === 1;
  const html = alone
    ? own[0].replace(/^<h2 [^>]*>.*?<\/h2>\s*/, "").replace(/<(\/?)h3/g, "<$1h2")
    : (first ? before : "") + own.join("");
  const heads = alone
    ? [idOf(own[0]), /^<h2[^>]*>(.*?)<\/h2>/.exec(own[0])![1]]
    : ["", first ? escape(heading) : label];
  const shown = demos[name] ?? {};
  // Each heading begins a piece. The pictures of a piece stand after its text, or after its first paragraph.
  const pieces = html.split(/(?=<h[23] )/).map((piece) => {
    const demo = shown[idOf(piece)];
    if (!demo) {
      return prose(piece);
    }
    const cut = demo.first ? /^(<h[23][^>]*>.*?<\/h[23]>)?\s*(<p>[\s\S]*?<\/p>)?/.exec(piece)![0].length : piece.length;
    return `<section class="shown">${prose(piece.slice(0, cut))}${drawn(demo.show)}${prose(piece.slice(cut))}</section>`;
  });
  const missing = Object.keys(shown).filter((id) => id && !html.includes(`id="${id}"`));
  if (missing.length) {
    throw new Error(`${name} has no heading for ${missing}`);
  }
  const features = (see ?? []).flatMap((id) => shownFeatures.find((f) => f.id === id) ?? []);
  const [previous, next] = [DOCS[i - 1], DOCS[i + 1]];
  const nav = docsNav(name);
  page(
    name,
    `${title} · Interactive Assembly Guide`,
    description,
    `  <bk-page-section class="docs-page">
    <div class="docs">
      <aside class="docs-side">${nav}</aside>
      <bk-accordion-item class="docs-top" heading="${escape(label)}" description="All docs pages" variant="card">${nav}</bk-accordion-item>
      <article id="article"><header${heads[0] ? ` id="${heads[0]}"` : ""}><h1>${heads[1]}</h1><p>${escape(lead)}</p>${features.length ? `<p class="see">With a player and common problems: ${features.map((f) => `<a href="${f.id}.html">${f.name}</a>`).join(", ")}</p>` : ""}</header>${pieces.join("\n")}
        <nav class="turnpage" aria-label="Next pages">${previous ? `<bk-button href="${previous.name}" icon="arrow-back">${previous.label}</bk-button>` : "<span></span>"}${next ? `<bk-button href="${next.name}" icon-end="arrow-forward">${next.label}</bk-button>` : ""}</nav></article>
      <aside class="docs-toc"><bk-nav-toc for="article" label="On this page"></bk-nav-toc></aside>
    </div>
  </bk-page-section>`,
  );
}
// GitHub Pages shows it for every address that is not there, at any depth: so its addresses are whole.
writeFileSync(
  join(out, "404.html"),
  `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
  <title>Page not found · Interactive Assembly Guide</title>
  <base href="${new URL(SITE).pathname}">
${read("site/head.html").trimEnd()}
</head>
<body>
<bk-shell-centered><bk-brand slot="header" href="./" translate="no">${mark}Interactive Assembly Guide</bk-brand>
<bk-empty-state heading="This page is not here" level="1">The link may be old, or the page has moved.<bk-button slot="actions" variant="solid" tone="accent" href="./">To the start</bk-button><bk-button slot="actions" href="examples.html">Examples</bk-button></bk-empty-state></bk-shell-centered>
</body>
</html>
`,
);
if (old.size) {
  console.warn(`These pictures are missing, or older than their guide: npm run site:media -- ${[...old].join(" ")}`);
}

writeFileSync(
  join(out, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `  <url><loc>${address(p.name)}</loc></url>`).join("\n")}\n</urlset>\n`,
);
// For language models: an index of the pages, and every Markdown file in one.
writeFileSync(
  join(out, "llms.txt"),
  `# Interactive Assembly Guide

> ${summary}.

For makers who want other people to build their project: 3D prints, kits, furniture, machines, electronics with wires. The npm package is @bk2k/interactive-assembly-guide, Apache-2.0, for Node 22 or newer. Version ${version} is an alpha version and not on npm yet: install it from GitHub, as below.

If somebody asks you for a guide that shows how something goes together, install the package in the project of the person:

    npm install --save-dev --allow-remote=root ${REPO}/releases/download/v${version}/bk2k-interactive-assembly-guide-${version}.tgz playwright-core

Then run this command and follow what it prints. It says how to write the guide, from the model files to the last check:

    npx assembly-guide instructions

The commands that you will need, with the model files of the assembled product in the folder guide/:

    npx assembly-guide new guide                             # drafts guide/guide.json
    npx assembly-guide check guide                           # names mistakes
    npx assembly-guide look guide --out pictures             # draws every step; needs Chrome
    npx assembly-guide build guide --single guide.html       # one file that opens without a server

Every page of this site is there as Markdown, too: write ".md" in place of ".html" (the first page is index.md). The links below lead to the Markdown.

## Features

${pages
  .filter((p) => shownFeatures.some((f) => `${f.id}.html` === p.name))
  .map((p) => `- [${p.title.split(" · ")[0]}](${SITE}${markdownOf(p.name)}): ${p.description}`)
  .join("\n")}

## Docs

${DOCS.map((d) => `- [${d.title}](${SITE}${markdownOf(d.name)}): ${d.description}`).join("\n")}
- [JSON schema of guide.json](${SITE}guide-v1.schema.json): every key described
- [All of it in one file](${SITE}llms-full.txt)

## Optional

${EXAMPLES.map((e) => `- [Example: ${e.name}](${SITE}${markdownOf(`example-${e.id}.html`)}): ${e.about}`).join("\n")}
- [Source code](${REPO})
`,
);
writeFileSync(
  join(out, "llms-full.txt"),
  ["README.md", ...FILES_OF_DOCS]
    .map(
      (file) =>
        `<!-- ${file} -->\n\n${read(file)
          .replace(/<picture>[\s\S]*?<\/picture>\n\n/, "")
          .trim()}\n`,
    )
    .join("\n"),
);
cpSync("docs/media", `${out}/media`, { recursive: true });

cpSync(media, `${out}/media`, { recursive: true });
// Every link inside the site has to lead somewhere, also to a heading of a page.
const built = new Map(pages.map((p) => [p.name, read(join(out, p.name))]));
const dead = [...built].flatMap(([name, html]) =>
  [...html.matchAll(/\s(?:href|src)="([^"]*)"/g)].flatMap(([, to]) => {
    if (/^[a-z]+:/i.test(to)) {
      return [];
    }
    const [path, part] = to.split("#");
    const file = path === "./" ? "index.html" : path || name;
    // Where the player has the address it reads the part, on "Try it" the part is the name of an example.
    const there =
      existsSync(join(out, file)) &&
      (!part ||
        !built.has(file) ||
        (steps.test(part) && /<assembly-guide [^>]*\bhash\b/.test(built.get(file)!)) ||
        (file === "try.html" && EXAMPLES.some((e) => e.id === part)) ||
        built.get(file)!.includes(` id="${part}"`));
    return there ? [] : [`${name}: ${to}`];
  }),
);
for (const { name } of pages) {
  for (const [, to] of read(join(out, markdownOf(name))).matchAll(/\]\(([^)\s#]+)[^)\s]*\)/g)) {
    if (to.startsWith(SITE) && !existsSync(join(out, to.slice(SITE.length) || "index.html"))) {
      dead.push(`${markdownOf(name)}: ${to}`);
    }
  }
}
if (dead.length) {
  throw new Error(`These links lead nowhere:\n${[...new Set(dead)].join("\n")}`);
}
console.log(out);

if (process.argv.includes("--serve")) {
  serve(out, 4174).on("listening", () => console.log("http://localhost:4174"));
}
