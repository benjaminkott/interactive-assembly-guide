/** The guide as Markdown: the text alone, and the command with its pictures. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { marked } from "marked";
import { markdownText } from "../dist/markdown.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-"));
const run = (...args) => spawnSync(process.execPath, [join(root, "dist/cli.js"), ...args], { encoding: "utf8" });
after(() => rmSync(dir, { recursive: true }));
const page = (over) => ({
  title: "T",
  text: "",
  notes: [],
  parts: [],
  supplies: [],
  wiring: [],
  shares: [1],
  only: [],
  pictures: null,
  ...over,
});
/** A guide on paper: its first page, its steps and its end. */
const paper = (whole, steps = [], end = {}) => ({
  whole: page(whole),
  choices: [],
  chapters: [],
  count: 0,
  places: steps.map((s, i) => ({ no: i + 1, optional: false, steps: [page({ number: `${i + 1}`, ...s })] })),
  end: page({ title: "Done", ...end }),
});

test("title, parts, tools, numbered steps, notes and warnings", () => {
  const text = markdownText(
    paper(
      {
        title: "Table",
        text: "Four legs.",
        pictures: "my table-pictures/overview.jpg",
        parts: [{ name: "Leg", ids: ["a"], count: 4 }],
        supplies: [{ name: "Glue", ids: [], count: 1 }],
      },
      [
        {
          title: "Legs",
          text: "Push.\nThen turn.",
          pictures: "my table-pictures/step-1.jpg",
          parts: [{ name: "Leg", ids: ["a"], count: 4 }],
          notes: [
            { warning: false, text: "Soft" },
            { warning: true, text: "Hot" },
          ],
        },
      ],
      { text: "Sit down.", pictures: "my table-pictures/end.jpg" },
    ),
    "en",
  );
  assert.equal(
    text,
    `# Table

Four legs.

![Table](my%20table-pictures/overview.jpg)

## What you need

### All parts

- Leg × 4

### You also need

- Glue

## Steps

### 1. Legs

Push.

Then turn.

**Parts:** Leg × 4

> Soft

> **Warning:** Hot

![Legs](my%20table-pictures/step-1.jpg)

## Done

Sit down.

![Done](my%20table-pictures/end.jpg)
`,
  );
});
test("cables are a table: all of them in the overview, a step's own with the step", () => {
  const red = { from: "Board · 3V3", to: "Sensor · VIN", color: "red", hex: "#f00" };
  const odd = { from: "A | B", to: "C", color: "blue", hex: "#00f" };
  const text = markdownText(
    paper({ wiring: [red, odd] }, [{ title: "Power", wiring: [red] }, { title: "None" }]),
    "en",
  );
  assert.match(text, /### Wiring\n\n\| From \| To \| Colour \|\n/);
  assert.equal(text.split("| Board · 3V3 | Sensor · VIN | red |").length, 3);
  const html = marked.parse(text);
  assert.equal(html.match(/<table>/g).length, 2);
  assert.equal(html.match(/<td>/g).length, 9);
});
test("the guide's words are neither Markdown nor HTML", () => {
  const wild = "<b>*x*</b> & [y](z) `q` a_b_c";
  const text = markdownText(paper({ title: wild, text: "1. no list\n- none\n# no heading" }), "de");
  const html = marked.parse(text);
  assert.doesNotMatch(html, /<(b|em|a|code|ol|ul)>/);
  assert.equal(html.match(/<h1>/g).length, 1);
  assert.match(html, /1\. no list/);
  assert.match(text, /## Was du brauchst/);
  assert.doesNotMatch(text, /!\[/);
});
test("markdown writes the file and a picture for each page beside it", () => {
  const folder = join(dir, "bilingual");
  cpSync(join(root, "examples/shelf-hook"), folder, { recursive: true });
  cpSync(join(root, "test/fixtures/shelf-hook.en-de.json"), join(folder, "guide.json"));
  const out = join(dir, "out/hook.md");
  const r = run("markdown", folder, "--out", out, "--lang", "de");
  assert.equal(r.status, 0, r.stderr);
  const text = readFileSync(out, "utf8");
  for (const t of [
    "# Regalhaken",
    "### 1. Platte anschrauben",
    "### 2. Haken eindrehen",
    "Schraubendreher",
    "**Achtung:** ",
    "(hook-pictures/step-2.jpg)",
  ]) {
    assert.ok(text.includes(t), t);
  }
  assert.deepEqual(readdirSync(join(dir, "out/hook-pictures")).sort(), [
    "end.jpg",
    "overview.jpg",
    "step-1.jpg",
    "step-2.jpg",
  ]);
  assert.equal(readFileSync(join(dir, "out/hook-pictures/step-1.jpg")).subarray(0, 2).toString("hex"), "ffd8");
});
test("markdown without pictures, and a wrong name", () => {
  const out = join(dir, "bare/hook.md");
  assert.equal(run("markdown", join(root, "examples/shelf-hook"), "--out", out, "--no-pictures").status, 0);
  assert.doesNotMatch(readFileSync(out, "utf8"), /!\[/);
  assert.ok(!existsSync(join(dir, "bare/hook-pictures")));
  assert.equal(run("markdown", join(root, "examples/shelf-hook"), "--out", join(dir, "hook.txt")).status, 1);
});
test("every way of a choice is written, what one may leave out says so", () => {
  const out = join(dir, "rail/rail.md");
  const r = run("markdown", join(root, "examples/key-rail"), "--out", out);
  assert.equal(r.status, 0, r.stderr);
  const text = readFileSync(out, "utf8");
  const headings = [...text.matchAll(/^#{3,5} .*/gm)].map((m) => m[0]);
  assert.deepEqual(headings, [
    "### All parts",
    "### Yours to choose",
    "### 1. Push the pegs in",
    "### 2. How do you put it on the wall?",
    "#### A: Screws",
    "##### 2.1 Put the plugs into the wall",
    "##### 2.2 Screw the rail on",
    "#### B: Adhesive strips",
    "##### 2.1 Stick the strips on",
    "##### 2.2 Press the rail to the wall",
    "### 3. Set the tray on the rail (optional)",
  ]);
  assert.match(text, /Do \*\*A\*\* or \*\*B\*\*, then go on with step 3\./);
  assert.match(text, /- A: Screws \(.*Screwdriver\)/);
  assert.match(text, /## Done\n\nHang up/);
  assert.deepEqual(readdirSync(join(dir, "rail/rail-pictures")).sort(), [
    "end.jpg",
    "overview.jpg",
    "step-1.jpg",
    "step-2-a-1.jpg",
    "step-2-a-2.jpg",
    "step-2-b-1.jpg",
    "step-2-b-2.jpg",
    "step-3.jpg",
  ]);
});
test("chapters are headings of their own, with their parts; their steps count from 1 again", () => {
  const step = (title) => ({ no: 1, optional: false, steps: [page({ title, number: "1" })] });
  const chapter = (no, title, over) =>
    page({
      no,
      title,
      optional: false,
      builds: "",
      brings: 2,
      choices: [],
      parts: [{ name: "Leg", ids: ["a"], count: 2 }],
      places: [step(`Begin ${title}`)],
      ...over,
    });
  const guide = {
    ...paper({ title: "Harbour" }),
    count: 2,
    chapters: [chapter(1, "Quay"), chapter(2, "Crane", { optional: true, text: "Big." })],
  };
  const text = markdownText(guide, "en");
  assert.deepEqual(text.match(/^#+ .*$/gm), [
    "# Harbour",
    "## What you need",
    "### Chapters",
    "## 1. Quay",
    "### 1. Begin Quay",
    "## 2. Crane (optional)",
    "### 1. Begin Crane",
    "## Done",
  ]);
  assert.match(text, /^1\. Quay \(1 step, 2 parts\)\n2\. Crane \(Optional, 1 step, 2 parts\)$/m);
  assert.match(text, /\*\*Parts for this chapter\*\*\n\n- Leg × 2/);
  const one = markdownText({ ...guide, chapters: guide.chapters.slice(1) }, "de", true);
  assert.deepEqual(one.match(/^#+ .*$/gm), ["# Harbour", "## 2. Crane (zur Auswahl)", "### 1. Begin Crane"]);
});
