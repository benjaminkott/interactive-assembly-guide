#!/usr/bin/env node
import { createServer, type Server } from "node:http";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";
import { isZip, objectNames, readJson, unnamedObjects } from "./archive.js";
import { bambuGuide, plain3mf } from "./bambu.js";
import { whole } from "./broken.js";
import { GuideError, guideFiles, guideToWrite, parseGuide, partNames, readGuide, say, type Guide } from "./format.js";
import { problemsOf, type Problem } from "./resolve.js";
import { addressOf, chaptersOf, chosen, numbered, numberOf, paged, picksOf, placesOf, type Place } from "./choices.js";
import { type FilmShape, isShape, LARGEST, SHAPES, SMALLEST } from "./film-size.js";
import { filesOf, keep } from "./keep.js";
import { look, measure } from "./look.js";
import { begin, convert } from "./new.js";
import { given, isCommand } from "./options.js";
import { film, markdown, motion, picturesOf, sheet } from "./publish.js";
import { dry, remarks, unnamed } from "./remarks.js";
import { loadParts } from "./load.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const USAGE = `assembly-guide <command> <folder with guide.json>

To write a guide:
  instructions                    how to write one, for agents and people; read it first
  schema                          the format as a JSON schema, every key described
  new    <folder>                 a first guide.json from the model files in the folder: the parts,
                                  and a draft of the order and the movements, to be checked and
                                  corrected; --plain lists the parts only. A STEP file is turned into a GLB first
  step   <file.step> --out <glb>  a STEP assembly as a GLB with every part named; --up y if it lies on its back
  parts  <folder>                 every part and group with its place and size
  check  <folder>                 names what is missing or cannot be right
  look   <folder> --out <dir>     a sheet of pictures for every step; --step <n> for one,
                                  0 for the first page, end for the last

To show it:
  serve  <folder> [--port 4173]   shows it on this computer; reload the page after a change
  build  <folder> --out <dir>     a folder for any web server
  build  <folder> --single <file> one .html that opens without a server
  pack   <folder> --out <file>    one file for <assembly-guide src="…">

A guide for several sizes: --variant <name> picks one, else it is the first. check looks at
the files of all sizes, but at the movements of the first only; with --variant, at those of that size.
A guide with choices: --choose <way,way> picks them for look, film and motion, else it is the first way of each.
A guide with chapters: --chapter <n> takes one of them, for look, sheet, film, motion and markdown; --step then counts in it.

To give it along where no player runs; --lang <language> picks the texts:
  sheet  <folder> --out <file>    .pdf to print, or .html; --link <address> puts a QR code to it on it
  film   <folder> --out <file>    .mp4 or .webm; --size wide (1920x1080), tall for Shorts and Reels, portrait,
                                  square, or numbers like 1280x720, odd ones rounded down; --step <n> for one, --pieces for a
                                  file of each page beside --out, --no-bar without the title,
                                  --no-opening and --no-brand without the finished product at first and
                                  without "Powered by"; of the pieces, --opening is for the overview,
                                  --brand for that opening and the last page
  motion <folder> --out <file>    .glb: the guide as an animation for Blender and other 3D programs, with its camera;
                                  a folder gets motion.json and motion.bin, the same as data for a script;
                                  --fps <n>, else 30; --size as for a film
  markdown <folder> --out <file>  .md with a picture for each step beside it; --no-pictures
  bambu  <folder> --into <print.3mf> --out <file>
                                  the print file with the guide in it, for Bambu Studio's Overview
`;

/** The guide in a folder, with every problem found, not only the first. The files of all its sizes are looked at with `every`, else those of one. */
function open(
  folder: string,
  variant?: string,
  every = false,
): { guide: Guide; files: Record<string, Uint8Array>; names: Set<string>; said: Problem[] } {
  const path = join(folder, "guide.json");
  if (!existsSync(path)) {
    throw new GuideError([`${path} does not exist`]);
  }
  const text = readFileSync(path);
  const data = readJson(text);
  const read = new Map<string, string[] | null>();
  const objects = (file: string) => {
    if (!read.has(file)) {
      const path = join(folder, file);
      const bytes = existsSync(path) ? readFileSync(path) : null;
      if (bytes) {
        whole(file, bytes);
      }
      read.set(file, bytes && objectNames(bytes));
    }
    return read.get(file)!;
  };
  const first = (data as { variants?: string[] } | null)?.variants?.[0];
  const one = variant ?? (every ? undefined : first);
  const problems = problemsOf(data, { objects, ...(one !== undefined && { variant: one }) });
  const wrong = problems.filter((p) => p.kind !== "look");
  if (wrong.length) {
    throw new GuideError(wrong);
  }
  const guide = parseGuide(data, variant);
  return {
    guide,
    files: {
      "guide.json": text,
      ...Object.fromEntries(guideFiles(guide).map((f) => [f, readFileSync(join(folder, f))])),
    },
    names: partNames(guide, (guide.model && objects(guide.model)) || []),
    said: problems,
  };
}

const escape = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const page = (guide: Guide, element: string, script: string) => `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(say(guide.title, "en"))}</title>
<style>html,body,main{height:100%;margin:0}h1{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}</style><script>addEventListener("step", (e) => { document.documentElement.lang = e.target.language; });</script></head><body>
<main><h1>${escape(say(guide.title, "en"))}</h1>${element}</main>
${script}
</body></html>
`;
const hosted = (guide: Guide, variant?: string, ways?: string[]) =>
  page(
    guide,
    `<assembly-guide src="guide/guide.json"${variant ? ` variant="${escape(variant)}"` : ""}${ways?.length ? ` choices="${escape(ways.join())}"` : ""} hash></assembly-guide>`,
    `<script type="module" src="assembly-guide.js"></script>`,
  );
/** A page as the reader counts it; `step` is its place among the guide's own steps, -1 for a page that is none. */
type Shown = { page: number; number: string; name: string; place: Place | null; step: number };
/** The pages of the guide with these ways that a number names, or all of them: "0", "3", "3.2" or "end". A way's steps are all named by the choice's number. In a chapter the numbers are its own; without one they go through all chapters. */
function pagesOf(guide: Guide, ways: string[], asked: string | undefined, chapter: number | undefined): Shown[] {
  const places = placesOf(guide);
  const { pages, from } = paged(chosen(guide, ways, places), guide, places);
  const within = places.filter((p) => p.chapter === (chapter === undefined ? p.chapter : chapter - 1));
  const last = numbered(within).length;
  const inside = pages.map((p, i) => ({
    page: i + 1,
    number: `${p.place.chapter === null ? "" : `${p.place.chapter + 1} · `}${p.place.kind === "start" ? "0" : p.place.kind === "end" ? "end" : numberOf(p)}`,
    name: addressOf(p),
    place: p.place,
    step: from[i]!,
  }));
  const own =
    chapter === undefined
      ? [
          { page: 0, number: "0", name: "step-0", place: null, step: -1 },
          ...inside,
          { page: pages.length + 1, number: "end", name: "step-end", place: null, step: -1 },
        ]
      : inside.filter((p) => p.place.chapter === chapter - 1);
  const missing = (what: string) =>
    new GuideError([`${what} is not there with ${ways.join(", ")}: --choose picks other ways`]);
  if (!own.length) {
    throw missing(`chapter ${chapter}`);
  }
  if (asked === undefined) {
    return own;
  }
  const named = guide.steps.findIndex((step) => step.id === asked);
  if (named >= 0) {
    const at = own.filter((p) => p.step === named);
    if (at.length) {
      return at;
    }
    throw missing(`step ${asked}`);
  }
  const nr = /^(\d+)(\.\d+)?$/.exec(asked);
  const place = nr && Number(nr[1]) ? numbered(within)[Number(nr[1]) - 1] : undefined;
  const found = place
    ? own.filter((p) => p.place === place && (!nr![2] || p.number.endsWith(nr![2])))
    : chapter === undefined
      ? own.filter((p) => !p.place && p.number === asked)
      : own.filter((p) => p.place?.kind && p.number.endsWith(` ${asked}`));
  if (found.length) {
    return found;
  }
  throw place && !nr![2]
    ? missing(`step ${asked}`)
    : new GuideError([
        `--step is a number from 0 to ${last}, or end${guide.steps.some((s) => s.id) ? ", or the id of a step" : ""}`,
      ]);
}
/** The shape or the pixels that --size names. */
function sizeOf(asked = "wide"): { shape: FilmShape } | { width: number; height: number } {
  if (isShape(asked)) {
    return { shape: asked };
  }
  const size = /^(\d+)x(\d+)$/.exec(asked);
  if (!size) {
    throw new GuideError([`--size is ${Object.keys(SHAPES).join(", ")} or written like 1280x720`]);
  }
  const [width, height] = [Number(size[1]), Number(size[2])];
  if ([width, height].some((side) => side < SMALLEST || side > LARGEST)) {
    throw new GuideError([`--size ${asked}: each side has from ${SMALLEST} to ${LARGEST} pixels`]);
  }
  return { width, height };
}
/** The file of one page of a film, beside `out`: in the order of the pages, and named after what the page shows. */
function pieceOf(out: string, page: Shown, guide: Guide, language: string, all: Shown[]): string {
  const { place, step } = page;
  const chapter = place && place.chapter !== null ? chaptersOf(guide)[place.chapter] : undefined;
  const title =
    chapter && place!.kind
      ? `${say(chapter.title, language)} ${place!.kind}`
      : step >= 0
        ? say(guide.steps[step]!.title, language)
        : page.page
          ? "finished"
          : "overview";
  const words = title
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  const digits = Math.max(2, ...all.map((p) => String(p.page).length));
  const kind = extname(out);
  const name = [basename(out, kind), String(page.page).padStart(digits, "0"), [...words].slice(0, 50).join("")];
  return join(dirname(out), `${name.filter(Boolean).join("-").replace(/-$/, "")}${kind}`);
}
/** The longest address that fits into a QR code. */
const LONGEST = 2331;
/** A web address that fits into a QR code, also with `end`, which takes the place of its own hash. */
function linkable(s: string, end: string): boolean {
  if (!URL.canParse(s) || !/^https?:$/.test(new URL(s).protocol)) {
    return false;
  }
  const url = new URL(s);
  const own = url.href.length;
  url.hash = end;
  return Math.max(own, url.href.length) <= LONGEST;
}
const PLAYER = join(HERE, "standalone.js");
const SCHEMA = join(HERE, "../schema/guide-v1.schema.json");
const INSTRUCTIONS = join(HERE, "../AUTHORING.md");
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".json": "application/json",
  ".stl": "model/stl",
  ".3mf": "model/3mf",
  ".glb": "model/gltf-binary",
};

/** Its ending may be in capitals, as some CAD programs write it. */
const typeOf = (file: string): string | undefined => TYPES[extname(file).toLowerCase()];

function serve(folder: string, port: number, variant?: string, ways?: string[]): Promise<Server> {
  open(folder, variant);
  const root = resolve(folder);
  const server = createServer((req, res) => {
    const send = (status: number, type: string, body: string | Uint8Array) => {
      res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
      res.end(body);
    };
    try {
      const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
      if (path === "/") {
        return send(
          200,
          TYPES[".html"]!,
          hosted(parseGuide(readJson(readFileSync(join(root, "guide.json"))), variant), variant, ways),
        );
      }
      if (path === "/assembly-guide.js") {
        return send(200, TYPES[".js"]!, readFileSync(PLAYER));
      }
      const file = resolve(root, `.${path.replace(/^\/guide\//, "/")}`);
      if (
        !path.startsWith("/guide/") ||
        !file.startsWith(root + sep) ||
        !typeOf(file) ||
        !existsSync(file) ||
        !statSync(file).isFile()
      ) {
        return send(404, "text/plain", "not found");
      }
      send(200, typeOf(file)!, readFileSync(file));
    } catch (e) {
      send(500, "text/plain", e instanceof Error ? e.message : String(e));
    }
  });
  return new Promise((done, fail) => {
    server.once("error", (e: NodeJS.ErrnoException) =>
      fail(
        e.code === "EADDRINUSE"
          ? new GuideError([`port ${port} is in use: choose another one with --port`])
          : e.code === "EACCES"
            ? new GuideError([`port ${port} may not be used here: choose one from 1024 on with --port`])
            : e,
      ),
    );
    server.listen(port, "127.0.0.1", () => done(server));
  });
}
const address = (server: Server) => {
  const a = server.address();
  return `http://localhost:${typeof a === "object" && a ? a.port : ""}`;
};
async function served<T>(
  folder: string,
  variant: string | undefined,
  work: (url: string) => Promise<T>,
  ways?: string[],
): Promise<T> {
  const server = await serve(folder, 0, variant, ways);
  try {
    return await work(address(server));
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

async function main([command, ...rest]: string[]): Promise<void> {
  const help = [command, ...rest].some((arg) => arg === "--help" || arg === "-h");
  if (help || !isCommand(command)) {
    console.log(USAGE);
    process.exitCode = help || !command || command === "help" ? 0 : 1;
    return;
  }
  const { target: folder, option, has } = given(command, rest);
  if (command === "schema" || command === "instructions") {
    return void process.stdout.write(readFileSync(command === "schema" ? SCHEMA : INSTRUCTIONS));
  }
  if (!folder) {
    console.log(USAGE);
    process.exitCode = 1;
    return;
  }
  const variant = option("--variant");
  if (command === "serve") {
    const port = option("--port") ?? "4173";
    if (!/^\d+$/.test(port) || Number(port) > 65535) {
      throw new GuideError(["--port is a number from 0 to 65535; 0 takes any that is free"]);
    }
    return console.log(address(await serve(folder, Number(port), variant)));
  }
  const up = option("--up");
  if (up !== undefined && up !== "y" && up !== "z") {
    throw new GuideError(["--up is y or z"]);
  }
  if (command === "new") {
    return begin(folder, SCHEMA, { plain: has("--plain"), ...(up && { up }) });
  }
  if (command === "step") {
    const out = option("--out");
    if (!out || !/\.glb$/i.test(out)) {
      throw new GuideError(["step needs --out with a file that ends in .glb"]);
    }
    return void (await convert(folder, out, up));
  }
  if (command === "parts") {
    const round = (p: number[]) => `[${p.map((x) => Math.round(x * 100) / 100).join(", ")}]`;
    for (const p of await served(folder, variant, measure)) {
      console.log(
        `${p.group ? "group" : "part "}  ${p.name}  ${round(p.from)} to ${round(p.to)}  size ${round(p.to.map((x, i) => x - p.from[i]!))}  ${p.group ? "" : p.color}`,
      );
    }
    return;
  }
  const { guide, files, names, said: noted } = open(folder, variant, command === "check");
  const out = option("--out");
  const single = option("--single");
  const named = option("--choose")
    ?.split(",")
    .map((name) => name.trim());
  if (command === "check") {
    const said = [
      ...noted,
      ...remarks(guide, names),
      ...unnamed(
        (readJson(files["guide.json"]!) as { variants?: string[] }).variants?.map((v) =>
          parseGuide(readJson(files["guide.json"]!), v),
        ) ?? [guide],
        (f) => (existsSync(join(folder, f)) ? unnamedObjects(readFileSync(join(folder, f))) : 0),
      ),
      ...(await dry(guide, () => loadParts(guide, async (f) => files[f]!, plain3mf))),
    ];
    for (const r of said) {
      console.log(`! ${r}`);
    }
    return console.log(
      `${basename(resolve(folder))}: ${chaptersOf(guide).length ? `${chaptersOf(guide).length} chapters, ` : ""}${numbered(placesOf(guide)).length} steps${guide.choices ? `, ${guide.choices.length} to choose` : ""}, every part and file is there${said.length ? `; ${said.length} to look at` : ""}`,
    );
  }
  /** Every command from here on writes: it says first where to. */
  const own = filesOf(folder, readGuide(readJson(files["guide.json"]!)));
  const keeps = (...outputs: string[]) => keep(own, outputs);
  const many = chaptersOf(guide).length;
  const asked = option("--chapter");
  const chapter = asked === undefined ? undefined : Number(asked);
  if (chapter !== undefined && !(Number.isInteger(chapter) && chapter >= 1 && chapter <= many)) {
    throw new GuideError([many ? `--chapter is a number from 1 to ${many}` : "--chapter: the guide has no chapters"]);
  }
  if (command === "look") {
    if (!out) {
      throw new GuideError(["look needs --out"]);
    }
    const ways = picksOf(guide, named);
    const pages = pagesOf(guide, ways, option("--step"), chapter);
    keeps(...pages.map((p) => join(out, `${p.name}.png`)));
    return console.log((await served(folder, variant, (url) => look(url, out, pages), ways)).join("\n"));
  }
  if (command === "sheet" || command === "film") {
    const kinds = command === "sheet" ? /\.(pdf|html)$/i : /\.(mp4|webm)$/i;
    if (!out || !kinds.test(out)) {
      throw new GuideError([
        `${command} needs --out with a file that ends in ${command === "sheet" ? ".pdf or .html" : ".mp4 or .webm"}`,
      ]);
    }
    const ways = picksOf(guide, named);
    const pages = command === "film" ? pagesOf(guide, ways, option("--step"), chapter) : [];
    const size = sizeOf(option("--size"));
    const link = option("--link");
    const end = many ? `#chapter-${many}` : "";
    if (link !== undefined && !linkable(link, end)) {
      throw new GuideError([
        `--link is a web address like https://example.com/guide/, at most ${LONGEST - end.length} characters${end ? `, as the codes of the chapters add up to ${end} to it` : ""}`,
      ]);
    }
    const language = option("--lang") ?? "en";
    const pieces = has("--pieces");
    // Pieces are for a video of one's own, which has its own beginning.
    const wanted = (name: "opening" | "brand") => !has(`--no-${name}`) && (!pieces || has(`--${name}`));
    const films = pieces
      ? pages.map((p) => ({ out: pieceOf(out, p, guide, language, pages), steps: [p.page] }))
      : [{ out, steps: pages.map(({ page }) => page) }];
    keeps(...(command === "sheet" ? [out] : films.map((f) => f.out)));
    mkdirSync(dirname(resolve(out)), { recursive: true });
    await served(
      folder,
      variant,
      (url) =>
        command === "sheet"
          ? sheet(url, out, {
              language,
              ...(link !== undefined && { link }),
              ...(chapter !== undefined && { chapter }),
            })
          : film(url, films, {
              language,
              ...size,
              bar: !has("--no-bar"),
              opening: wanted("opening"),
              brand: wanted("brand"),
            }),
      ways,
    );
    return console.log(command === "sheet" ? out : films.map((f) => f.out).join("\n"));
  }
  if (command === "motion") {
    if (!out) {
      throw new GuideError(["motion needs --out with a file that ends in .glb, or a folder"]);
    }
    const fps = Number(option("--fps") ?? 30);
    if (!(fps >= 1 && fps <= 240)) {
      throw new GuideError(["--fps is a number from 1 to 240"]);
    }
    const size = sizeOf(option("--size"));
    const ways = picksOf(guide, named);
    const steps = pagesOf(guide, ways, option("--step"), chapter).map(({ page }) => page);
    keeps(...(/\.glb$/i.test(out) ? [out] : [join(out, "motion.json"), join(out, "motion.bin")]));
    const made = await served(
      folder,
      variant,
      (url) => motion(url, out, { language: option("--lang") ?? "en", fps, steps, ...size }),
      ways,
    );
    return console.log(
      `${out}: ${made.pages.length} pages, ${made.frames} frames, ${made.parts.length} parts${made.missing.length ? `; not in it: ${made.missing.join(", ")}` : ""}`,
    );
  }
  if (command === "markdown") {
    if (!out || !/\.md$/i.test(out)) {
      throw new GuideError(["markdown needs --out with a file that ends in .md"]);
    }
    const pictures = picturesOf(out);
    keeps(out, ...(existsSync(pictures) ? readdirSync(pictures).map((f) => join(pictures, f)) : []));
    mkdirSync(dirname(resolve(out)), { recursive: true });
    await served(folder, variant, (url) =>
      markdown(url, out, {
        language: option("--lang") ?? "en",
        pictures: !has("--no-pictures"),
        ...(chapter !== undefined && { chapter }),
      }),
    );
    return console.log(out);
  }
  if (command === "bambu") {
    const into = option("--into");
    if (!into || !out) {
      throw new GuideError(["bambu needs --into, the .3mf with the plates, and --out"]);
    }
    if (!guide.model) {
      throw new GuideError(['a guide for Bambu Studio needs a "model" with z up']);
    }
    if (existsSync(into) && statSync(into).isDirectory()) {
      throw new GuideError([`--into ${into} is a folder, not a .3mf`]);
    }
    keeps(out);
    const made = bambuGuide(readFileSync(into), guide, files[guide.model]!, option("--lang") ?? "en", files);
    mkdirSync(dirname(resolve(out)), { recursive: true });
    writeFileSync(out, made.file);
    return console.log(
      `${out}: ${made.steps} steps with ${made.frames} frames, ${made.parts.length} parts${made.flat.length ? `; seen flat in their own step only: ${made.flat.join(", ")}` : ""}${made.left.length ? `\nin no step, so "Unassembled" in Bambu Studio: ${made.left.join(", ")}` : ""}${made.copies.length ? `\nto be printed more than once: ${made.copies.map((c) => `${c.name} (${c.count} in all)`).join(", ")}` : ""}${made.wires ? `\n${made.wires} wires are not in the pictures; the steps that put them on say in words which pin goes to which` : ""}`,
    );
  }
  // What is given away is one variant, a guide of its own.
  if (guide.variants) {
    const { variants: _, ...alone } = guideToWrite(readJson(files["guide.json"]!), variant);
    files["guide.json"] = Buffer.from(`${JSON.stringify(alone, null, 2)}\n`);
  }
  const zip = () =>
    zipSync(Object.fromEntries(Object.entries(files).map(([n, b]) => [n, isZip(b) ? [b, { level: 0 as const }] : b])));
  const write = (file: string, data: string | Uint8Array) => {
    mkdirSync(dirname(resolve(file)), { recursive: true });
    writeFileSync(file, data);
    console.log(file);
  };
  if (command === "pack" && out) {
    keeps(out);
    return write(out, zip());
  }
  if (command === "build" && single) {
    keeps(single);
    return write(
      single,
      page(
        guide,
        `<script type="application/octet-stream" id="packed">${Buffer.from(zip()).toString("base64")}</script>\n<assembly-guide src="#packed" hash></assembly-guide>`,
        `<script type="module">${readFileSync(PLAYER, "utf8").replaceAll("</script", "<\\/script")}</script>`,
      ),
    );
  }
  if (command === "build" && out) {
    const [index, player] = [join(out, "index.html"), join(out, "assembly-guide.js")];
    const copies = Object.entries(files).map(([name, bytes]) => [join(out, "guide", name), bytes] as const);
    keeps(index, player, ...copies.map(([file]) => file));
    write(index, hosted(guide));
    cpSync(PLAYER, player);
    for (const [file, bytes] of copies) {
      write(file, bytes);
    }
    return;
  }
  throw new GuideError([`${command} needs ${command === "build" ? "--out or --single" : "--out"}`]);
}

/** What a mistake with a file or folder is in words; null for anything else, which is a fault of this program. */
function fileMistake(e: unknown): string | null {
  const { code, path, syscall } = e as NodeJS.ErrnoException;
  // Its own files are not the reader's to mend.
  if (!(e instanceof Error) || !syscall || path?.startsWith(HERE + sep)) {
    return null;
  }
  // Reading a folder as a file fails without its path.
  const what = path ?? "what was given as a file";
  switch (code) {
    case "ENOENT":
      return `${what} does not exist`;
    case "EISDIR":
      return `${what} is a folder, not a file`;
    case "ENOTDIR":
    case "EEXIST":
      return `${what}: a file is where a folder has to be`;
    case "EACCES":
    case "EPERM":
    case "EROFS":
      return `${what} may not be ${syscall === "scandir" || syscall === "read" ? "read" : "opened or written"}`;
    case "ENOSPC":
      return `${path ? `${path}: ` : ""}the disk is full`;
    default:
      return null;
  }
}

try {
  await main(process.argv.slice(2));
} catch (e) {
  const said = e instanceof GuideError || e instanceof SyntaxError ? e.message : fileMistake(e);
  if (said === null) {
    throw e;
  }
  console.error(
    said
      .split("\n")
      .map((l) => `✖ ${l}`)
      .join("\n"),
  );
  process.exitCode = 1;
}
