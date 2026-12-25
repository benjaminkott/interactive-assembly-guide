/** The list of all steps: what stands in it for the ways taken, and what is done. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { chosen, paged, placesOf } from "../dist/choices.js";
import { stepRows } from "../dist/step-list.js";

/** The list for the ways picked, as one line of text for each row. `answered` are the choices the reader has made. */
function listed(guide, { picks = [], answered = [], step = 0, asked = null, done = [], out = [] } = {}) {
  const places = placesOf(guide);
  const { pages, guide: own } = paged(chosen(guide, picks, places), guide, places);
  const names = [...new Set(guide.steps.flatMap((s) => (s.chapter ? [s.chapter.title] : [])))];
  const groups = stepRows({
    places,
    pages,
    chapters: names.map((title, index) => ({
      index,
      title,
      state: out.includes(index) ? "out" : done.includes(index) ? "done" : "open",
    })),
    answered: new Set(answered),
    step,
    asked: asked === null ? null : places.find((p) => p.choice === asked),
    titles: ["Overview", ...own.steps.map((s) => s.title), "End"],
    questions: (guide.choices ?? []).map((c) => c.title),
  });
  return groups.flatMap(({ chapter, now, rows }) => [
    ...(chapter ? [`# ${chapter.title}${now ? " *" : ""}`] : []),
    ...rows.map((r) =>
      [r.nr, r.title, r.question && `(${r.question})`, r.state === "now" ? "*" : r.state === "done" ? "+" : ""]
        .filter(Boolean)
        .join(" "),
    ),
  ]);
}
const move = (what) => [{ what, from: [0, 0, 9] }];
const rail = {
  format: "assembly-guide",
  version: 1,
  title: "Rail",
  parts: { board: { file: "a.stl" }, screws: { file: "b.stl" }, strips: { file: "c.stl" }, tray: { file: "d.stl" } },
  choices: [
    {
      title: "How does it hold?",
      ways: [
        { name: "screws", title: "Screws", parts: ["screws"] },
        { name: "strips", title: "Strips", parts: ["strips"] },
      ],
    },
    { title: "With the tray?", ways: [{ name: "tray", title: "With it", parts: ["tray"] }] },
  ],
  steps: [
    { title: "Mark", show: ["board"] },
    { title: "Drill", for: ["screws"] },
    { title: "Screw it on", moves: move("screws") },
    { title: "Stick it on", moves: move("strips") },
    { title: "Hang the tray", moves: move("tray") },
  ],
};

test("an open question stands once for the steps of all its ways", () => {
  assert.deepEqual(listed(rail, { step: 1 }), [
    "Overview +",
    "1 Mark *",
    "2 How does it hold? (open)",
    "3 With the tray? (open)",
    "End",
  ]);
  assert.deepEqual(listed(rail, { step: 1, asked: 0 }).slice(1, 3), ["1 Mark +", "2 How does it hold? (open) *"]);
  assert.equal(listed(rail)[0], "Overview *");
});

test("the way taken shows its steps, and what is left out can be asked about again", () => {
  assert.deepEqual(listed(rail, { picks: ["screws", "no tray"], answered: [0, 1], step: 3 }), [
    "Overview +",
    "1 Mark +",
    "2.1 Drill +",
    "2.2 Screw it on *",
    "3 With the tray? (out)",
    "End",
  ]);
  assert.deepEqual(listed(rail, { picks: ["strips", "tray"], answered: [0, 1], step: 4 }), [
    "Overview +",
    "1 Mark +",
    "2 Stick it on +",
    "3 Hang the tray +",
    "End *",
  ]);
});

/** Two chapters; the second is there with the tray alone. */
const chaptered = {
  ...rail,
  choices: [rail.choices[1]],
  steps: [
    { chapter: { title: "The board" }, title: "Mark", show: ["board"] },
    { title: "Fix it", moves: move("screws") },
    { chapter: { title: "The tray" }, title: "Hang it", moves: move("tray") },
    { title: "Fill it", for: ["tray"] },
  ],
};
test("a chapter has its question alone until it is answered, and keeps it when it is left out", () => {
  const board = ["Overview +", "# The board", "1 Mark +", "2 Fix it *"];
  assert.deepEqual(listed(chaptered, { step: 3 }), [...board, "# The tray", "? With the tray? (open)", "End"]);
  assert.deepEqual(listed(chaptered, { step: 3, picks: ["no tray"], answered: [0], out: [1] }), [
    ...board,
    "# The tray",
    "? With the tray? (out)",
    "End",
  ]);
  assert.deepEqual(listed(chaptered, { step: 3, picks: ["tray"], answered: [0] }), [
    ...board,
    "# The tray",
    "1 Hang it",
    "2 Fill it",
    "End",
  ]);
});

test("a chapter is marked on its first and last page, and stays done when the reader looks at it again", () => {
  const all = { picks: ["tray"], answered: [0] };
  assert.deepEqual(listed(chaptered, { ...all, step: 1 }).slice(0, 4), [
    "Overview +",
    "# The board *",
    "1 Mark",
    "2 Fix it",
  ]);
  assert.deepEqual(listed(chaptered, { ...all, step: 4, done: [0] }).slice(1, 4), [
    "# The board *",
    "1 Mark +",
    "2 Fix it +",
  ]);
  assert.deepEqual(listed(chaptered, { ...all, step: 2, done: [0] }).slice(1, 4), [
    "# The board",
    "1 Mark *",
    "2 Fix it +",
  ]);
});

test("a guide of 30 steps in chapters has a row for each, numbered in its chapter", () => {
  const steps = Array.from({ length: 30 }, (_, i) => ({
    title: `Step ${i + 1}`,
    ...(i ? {} : { show: ["board"] }),
    ...(i % 6 ? {} : { chapter: { title: `Part ${i / 6 + 1}` } }),
  }));
  const rows = listed({ ...rail, choices: undefined, steps }, { step: 11, done: [0] });
  assert.equal(rows.length, 30 + 5 + 2);
  assert.deepEqual(rows.slice(7, 13), ["6 Step 6 +", "# Part 2", "1 Step 7 +", "2 Step 8 *", "3 Step 9", "4 Step 10"]);
  assert.deepEqual(rows.slice(-3), ["5 Step 29", "6 Step 30", "End"]);
});

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-step-list-"));
let browser;
const urls = {};
const pack = (name, folder) => {
  const file = join(dir, `${name}.html`);
  const r = spawnSync(process.execPath, [join(root, "dist/cli.js"), "build", folder, "--single", file], {
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
  urls[name] = `file://${file}`;
};
before(async () => {
  for (const name of ["side-table", "toy-harbour"]) {
    pack(name, join(root, "examples", name));
  }
  const both = join(dir, "both");
  cpSync(join(root, "examples/shelf-hook"), both, { recursive: true });
  cpSync(join(root, "test/fixtures/shelf-hook.en-de.json"), join(both, "guide.json"));
  pack("both", both);
  const many = join(dir, "many");
  mkdirSync(many);
  const block = {
    box: [
      [0, 0, 0],
      [40, 30, 20],
    ],
  };
  const steps = Array.from({ length: 30 }, (_, i) => ({ title: `Step with the name ${i + 1}`, show: ["block"] }));
  const thirty = { format: "assembly-guide", version: 1, title: "Many steps", parts: { block }, steps };
  writeFileSync(join(many, "guide.json"), JSON.stringify(thirty));
  pack("many", many);
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true });
});
async function open(name, hash = "", options = {}) {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 750 },
    locale: "en-GB",
    reducedMotion: "reduce",
    ...options,
  });
  page.setDefaultTimeout(process.env.CI ? 30000 : 10000);
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await page.goto(`${urls[name]}${hash}`);
  const guide = page.locator("assembly-guide").first();
  await guide.locator("canvas").first().waitFor();
  await guide.evaluate((g) => g.ready());
  /** The title, which side of the switch is on, whether the list is there, and what has the focus. */
  const now = () =>
    guide.evaluate(async (g) => {
      await new Promise((r) => setTimeout(r, 80));
      const r = g.renderRoot;
      return {
        title: r.querySelector("h2").textContent,
        on: r.querySelector("bk-segmented").value,
        list: !!r.querySelector(".index"),
        body: !!r.querySelector(".body"),
        focus: ["next", "ways"].find((c) => r.activeElement?.classList.contains(c)) ?? null,
      };
    });
  return {
    page,
    guide,
    now,
    problems,
    side: (name) => page.getByRole("radio", { name }),
    row: (hasText) => guide.locator(".index .row", { hasText }),
  };
}
/** The switch as the browser tells it to a screen reader. */
async function told(page) {
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send("Accessibility.getFullAXTree");
  await session.detach();
  return nodes
    .filter((n) => ["radiogroup", "radio"].includes(n.role?.value))
    .map(
      (n) =>
        `${n.name.value}${n.properties?.some((p) => p.name === "checked" && p.value.value === "true") ? " *" : ""}`,
    );
}
/** The rows that are seen whole, by their numbers. */
const seen = (guide) =>
  guide.evaluate((g) => {
    const box = g.renderRoot.querySelector(".index").getBoundingClientRect();
    return [...g.renderRoot.querySelectorAll(".index .row")]
      .filter((r) => r.getBoundingClientRect().top >= box.top && r.getBoundingClientRect().bottom <= box.bottom)
      .map((r) => r.querySelector(".nr").textContent);
  });

test("the switch says what is shown, opens the list at the current step, and a click on a step goes there", async () => {
  const { page, guide, now, side, row, problems } = await open("side-table", "#step-8");
  const place = await guide.locator(".next").boundingBox();
  assert.deepEqual(await told(page), ["View", "Guide *", "All steps"]);
  assert.equal(await side("Guide").isChecked(), true);
  assert.equal(await side("All steps").isChecked(), false);
  await side("All steps").click();
  assert.equal(await side("All steps").isChecked(), true);
  assert.deepEqual(await told(page), ["View", "Guide", "All steps *"]);
  const opened = await now();
  assert.deepEqual([opened.title, opened.on, opened.list, opened.body], ["Put the right side on", "list", true, false]);
  assert.deepEqual(await guide.locator(".next").boundingBox(), place);
  assert.equal(await guide.locator(".index .row").count(), 13);
  const near = await seen(guide);
  assert.ok(
    ["7", "8", "9"].every((n) => near.includes(n)),
    near.join(),
  );
  assert.match(await guide.locator(".inside").textContent(), /Lift the right side.*do not force the last one/s);
  await row("Lock the cams").click();
  const gone = await now();
  assert.deepEqual([gone.title, gone.on, gone.list, gone.focus], ["Lock the cams", "guide", false, "next"]);
  assert.equal(await side("Guide").isChecked(), true);
  assert.deepEqual(await guide.locator(".next").boundingBox(), place);
  assert.deepEqual(problems, []);
  await page.close();
});

test("Next, Back, the switch, a piece of the line and the current step lead back to the guide", async () => {
  const { page, guide, now, side, row } = await open("side-table", "#step-8");
  for (const [close, title] of [
    [() => guide.locator(".next").click(), "Lock the cams"],
    [() => guide.locator(".nav bk-button").first().click(), "Put the right side on"],
    [() => side("Guide").click(), "Put the right side on"],
    [() => row("Put the right side on").click(), "Put the right side on"],
    [() => guide.locator(".piece").nth(7).click(), "Shelf and cross rails"],
  ]) {
    await side("All steps").click();
    assert.equal((await now()).list, true);
    await close();
    const at = await now();
    assert.deepEqual([at.title, at.on, at.list, at.body], [title, "guide", false, true]);
  }
  await page.close();
});

test("by keyboard the switch turns with the arrow keys and the page stays; the rows can be reached and pressed", async () => {
  const { page, guide, now, side } = await open("side-table", "#step-8");
  await side("Guide").focus();
  await page.keyboard.press("ArrowRight");
  let at = await now();
  assert.deepEqual([at.title, at.on, at.list], ["Put the right side on", "list", true]);
  assert.equal(await side("All steps").evaluate((e) => e.matches(":focus")), true);
  await page.keyboard.press("ArrowLeft");
  at = await now();
  assert.deepEqual([at.title, at.on, at.list], ["Put the right side on", "guide", false]);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Tab");
  const here = () => guide.evaluate((g) => g.renderRoot.activeElement.querySelector(".called")?.textContent);
  assert.equal(await here(), "Put the right side on");
  await page.keyboard.press("Home");
  assert.equal(await here(), "What you need");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  at = await now();
  assert.deepEqual([at.title, at.on, at.focus], ["Dowels into the rails", "guide", "next"]);
  await page.close();
});

test("with chapters and choices a row leads to its question, the answer brings the steps, and a chapter's name leads into it", async () => {
  const { page, guide, now, side, row } = await open("toy-harbour");
  await side("All steps").click();
  assert.equal(await guide.locator(".index .group").count(), 4);
  assert.equal(await row("Put the pointed roof on").count(), 0);
  assert.match(await row("Which roof").textContent(), /Yours to choose/);
  await row("Which roof").click();
  let at = await now();
  assert.deepEqual([at.title, at.on, at.focus], ["Which roof does the lighthouse get?", "guide", "ways"]);
  await side("All steps").click();
  assert.equal(await row("Which roof").getAttribute("aria-current"), "step");
  assert.equal(await guide.locator(".inside").count(), 0);
  await side("Guide").click();
  await guide.locator(".way").nth(1).click();
  await guide.locator("h2", { hasText: "Put the round roof on" }).waitFor();
  await side("All steps").click();
  assert.equal(await row("Put the round roof on").getAttribute("aria-current"), "step");
  assert.equal(await row("Which roof").count(), 0);
  await guide.locator(".group", { hasText: "The boat" }).click();
  at = await now();
  assert.deepEqual([at.title, at.on, at.list], ["The boat", "guide", false]);
  await page.close();
});

test("30 steps: the list opens where the reader is, at the beginning, in the middle and at the end", async () => {
  const { page, guide, side } = await open("many");
  for (const [step, has] of [
    [0, ["", "1", "2"]],
    [1, ["1", "2"]],
    [15, ["14", "15", "16", "17"]],
    [30, ["29", "30"]],
  ]) {
    await guide.evaluate((g, step) => {
      g.step = step;
    }, step);
    await side("All steps").click();
    await page.waitForTimeout(150);
    const near = await seen(guide);
    assert.ok(
      has.every((n) => near.includes(n)),
      `${step}: ${near}`,
    );
    const lefts = await guide
      .locator(".index .called")
      .evaluateAll((all) => all.map((e) => Math.round(10 * e.getBoundingClientRect().left)));
    assert.equal(new Set(lefts).size, 1, `${step}: the titles stand in one line`);
    if (step) {
      const [row, box] = await Promise.all(
        [".index [aria-current]", ".index"].map((s) => guide.locator(s).boundingBox()),
      );
      assert.ok(row.y - box.y < 0.4 * box.height || step === 30, `${step}: ${row.y - box.y} of ${box.height}`);
    }
    await side("Guide").click();
  }
  await page.close();
});

test("in German the switch has its words, and they fit in the narrowest wide player", async () => {
  for (const width of [1200, 800, 762]) {
    const { page, guide, side } = await open("both", "#step-2", { locale: "de-DE", viewport: { width, height: 700 } });
    await guide.evaluate(async (g) => {
      g.exports = true;
      await g.updateComplete;
    });
    assert.deepEqual(await told(page), ["Ansicht", "Anleitung *", "Alle Schritte"]);
    assert.equal(await side("Anleitung").isChecked(), true);
    await side("Alle Schritte").click();
    assert.match(await guide.locator(".index").textContent(), /Platte anschrauben.*Haken eindrehen.*Fertig/s);
    const [turn, last, load, panel] = await Promise.all(
      ["bk-segmented", "bk-segmented-item:last-child", ".along", ".tools"].map((s) => guide.locator(s).boundingBox()),
    );
    assert.ok(last.x + last.width <= turn.x + turn.width, `${width}: ${JSON.stringify([last, turn])}`);
    assert.ok(
      turn.x >= panel.x && turn.x + turn.width <= load.x && load.x + load.width <= panel.x + panel.width,
      `${width}: ${JSON.stringify([turn, load, panel])}`,
    );
    assert.equal(
      await guide.locator("bk-segmented-item").evaluateAll((all) => all.some((e) => e.scrollWidth > e.clientWidth + 1)),
      false,
      `${width}: a word is cut`,
    );
    await page.close();
  }
});

test("an open list stays open when the player gets narrow or wide, with the current step in sight", async () => {
  const { page, guide, now, side, row } = await open("side-table", "#step-8");
  await side("All steps").click();
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1200, height: 750 },
  ]) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(150);
    const at = await now();
    assert.deepEqual([at.on, at.list, at.body], ["list", true, false]);
    assert.ok((await seen(guide)).includes("8"), JSON.stringify(viewport));
  }
  await row("Lock the cams").click();
  assert.deepEqual([(await now()).title, (await now()).list], ["Lock the cams", false]);
  await page.close();
});

test("a player without words has no switch and no list", async () => {
  const { page, guide, side } = await open("side-table", "#step-8");
  await side("All steps").click();
  await guide.evaluate(async (g) => {
    g.bare = true;
    await g.updateComplete;
  });
  assert.equal(await guide.locator("bk-segmented, .tools, .index").count(), 0);
  await page.close();
});
