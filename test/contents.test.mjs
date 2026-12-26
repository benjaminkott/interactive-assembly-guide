/** A guide with chapters in a real browser: the contents, a page before and after each chapter, and going on where one was. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { zipSync } from "fflate";
import { qrSvg } from "../dist/qr.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-contents-"));
let browser;
let harbour;
const packed = (folder, name) => {
  const file = join(dir, `${name}.html`);
  const r = spawnSync(process.execPath, [join(root, "dist/cli.js"), "build", folder, "--single", file], {
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
  return `file://${file}`;
};
before(async () => {
  harbour = packed(join(root, "examples/toy-harbour"), "harbour");
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true });
});

/** An example with another guide.json. */
const changed = (example, name, change) => {
  const folder = join(dir, name);
  cpSync(join(root, "examples", example), folder, { recursive: true });
  const file = join(folder, "guide.json");
  const g = JSON.parse(readFileSync(file, "utf8"));
  change(g);
  writeFileSync(file, JSON.stringify(g));
  return packed(folder, name);
};
/** The crane is there with the second way, and its hook is up to the reader. */
const rare = (g) => {
  const [{ parts }] = g.choices[1].ways;
  g.choices[1].ways = [
    { name: "plain", title: "Without a crane" },
    { name: "crane", title: "With the crane", parts: parts.slice(0, 3) },
  ];
  g.choices.push({ title: "A hook?", ways: [{ name: "hook", title: "With a hook", parts: ["Hook"] }] });
  g.steps.slice(-3)[0].chapter.for = ["crane"];
};

async function open(hash = "", { url = harbour, ...options } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1200, height: 760 },
    locale: "en-GB",
    reducedMotion: "reduce",
    ...options,
  });
  const page = await context.newPage();
  const problems = [];
  page.setDefaultTimeout(process.env.CI ? 30000 : 10000); // a rented computer draws slowly
  page.on("pageerror", (e) => problems.push(e.message));
  const guide = page.locator("assembly-guide").first();
  /** Opens the page anew, as a reader does who comes back. */
  const visit = async (h) => {
    await page.goto("about:blank");
    await page.goto(`${url}${h}`);
    await guide.locator("canvas").first().waitFor();
    await guide.evaluate((g) => g.ready());
  };
  await visit(hash);
  const now = () =>
    guide.evaluate(async (g) => {
      await g.ready();
      await new Promise((r) => setTimeout(r, 60));
      const root = g.renderRoot;
      const text = (e) => e?.textContent.replace(/\s+/g, " ").trim() ?? null;
      return {
        title: text(root.querySelector("h2")),
        above: text(root.querySelector(".above")),
        next: text(root.querySelector(".next")),
        hash: location.hash,
        chapter: g.chapter,
        body: text(root.querySelector(".body")),
        lying: [...g.stage.parts].filter(([, p]) => p.mesh.visible).map(([n]) => n),
        heard: [...root.querySelector(".now").children]
          .filter((e) => !e.matches("[aria-hidden]"))
          .map((e) => e.innerText)
          .join(" "),
        spoken: text(root.querySelector(".spoken")),
        rows: [...root.querySelectorAll(".chapters .chapter")].map((c) => text(c.querySelector("small"))),
        resume: text(root.querySelector(".resume")),
        count: root.querySelector(".count, .number")?.textContent.replace(/\s+/g, "") ?? null,
      };
    });
  return { context, page, problems, guide, visit, now };
}
const pick = ({ title, above, hash }) => [title, above, hash];

test("by keyboard from the contents through a chapter to the next one", async () => {
  const { context, page, problems, guide, now } = await open();
  let at = await now();
  assert.deepEqual([at.title, at.above, at.next, at.resume], ["Toy harbour", "4 chapters", "Start", null]);
  assert.deepEqual(at.rows, ["3 steps, 7 parts", "4 steps, 5 parts", "4 steps, 7 parts", "3 steps, 4 parts"]);
  await guide
    .locator("canvas")
    .first()
    .focus()
    .catch(() => {});
  await guide.locator(".next").focus();
  const seen = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("ArrowRight");
    seen.push(pick(await now()));
  }
  assert.deepEqual(seen, [
    ["The quay", "Chapter 1 of 4", "#chapter-1"],
    ["Set the quay on the water", "Chapter 1 · The quay", "#chapter-1-step-1"],
    ["Hang the ladder on", "Chapter 1 · The quay", "#chapter-1-step-2"],
    ["Put the bollards on", "Chapter 1 · The quay", "#chapter-1-step-3"],
    ["The quay: done", "Chapter 1 of 4", "#chapter-1-end"],
    ["The boat", "Chapter 2 of 4", "#chapter-2"],
  ]);
  await page.keyboard.press("ArrowLeft");
  at = await now();
  assert.deepEqual([at.title, at.next], ["The quay: done", "Chapter 2"]);
  await guide.locator(".above").click();
  at = await now();
  assert.equal(at.title, "Toy harbour");
  assert.equal(at.rows[0], "Done");
  assert.equal(at.next, "Chapter 2");
  assert.deepEqual(problems, []);
  await context.close();
});
test("whoever comes back goes on where they were; after the end it begins anew", async () => {
  const { context, problems, guide, visit, now } = await open("#chapter-2-step-3");
  await visit("");
  let at = await now();
  assert.equal(at.next, "Go on with step 3");
  assert.match(at.resume, /^Go on where you were ?2 The boat ?Step 3 of 4: Set up the mast and the flag$/);
  assert.deepEqual(
    at.rows.slice(0, 2),
    ["Done", "Step 3 of 4"],
    "a link into the middle takes what comes before as done",
  );
  await guide.locator(".resume").click();
  assert.equal((await now()).hash, "#chapter-2-step-3");
  await visit("#step-end");
  at = await now();
  assert.equal(at.next, "Go on with step 3");
  assert.match(at.body, /^1 of 4 chapters done\./);
  await visit("");
  at = await now();
  assert.deepEqual(
    [at.next, ...at.rows.slice(0, 2)],
    ["Go on with step 3", "Done", "Step 3 of 4"],
    "the end ticks nothing and keeps the place",
  );
  for (const n of [2, 3, 4]) {
    await visit(`#chapter-${n}-end`);
  }
  await guide.evaluate(async (g) => {
    await g.take(1, "crane");
    g.step = g.count;
  });
  await now();
  await guide.locator(".next").click();
  at = await now();
  assert.deepEqual([at.hash, at.next], ["#step-end", "Start again"]);
  assert.match(at.body, /^All 4 chapters done\./);
  await visit("");
  at = await now();
  assert.deepEqual([at.resume, at.next], [null, "Start again"]);
  assert.ok(at.rows.every((r) => r === "Done"));
  await guide.locator(".next").click();
  at = await now();
  assert.equal(at.title, "The quay");
  await visit("");
  assert.equal((await now()).rows[1], "4 steps, 5 parts");
  assert.deepEqual(problems, []);
  await context.close();
});
test("what is built is seen whole at the end of every chapter, on a wide page and on a phone", async () => {
  for (const viewport of [
    { width: 1200, height: 760 },
    { width: 390, height: 844 },
  ]) {
    const { context, problems, guide, visit, now } = await open("#chapter-1-end", { viewport });
    for (const n of [1, 2, 3, 4]) {
      await visit(`#chapter-${n}-end`);
      await now();
      const { room, size } = await guide.evaluate((g) => {
        const whole = g.renderRoot.querySelector(".stage").getBoundingClientRect();
        // The model has what the page leaves free for it.
        const [above, below] = [".room-top", ".room-low"].map((x) => g.renderRoot.querySelector(x).offsetHeight);
        const r = new DOMRect(whole.x, whole.y + above, whole.width, whole.height - above - below);
        const seen = [...g.stage.state(g.step - 1).values()].filter((p) => p.shown);
        const spots = seen.flatMap(({ box: { min, max } }) =>
          [0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
            g.stage.project(min.clone().set(...["x", "y", "z"].map((k, b) => ((i >> b) & 1 ? max : min)[k]))),
          ),
        );
        const xs = spots.map((p) => p.x);
        const ys = spots.map((p) => p.y);
        const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        return {
          room: Math.min(left - r.left, r.right - right, top - r.top, r.bottom - bottom),
          size: Math.max((right - left) / r.width, (bottom - top) / r.height),
        };
      });
      const about = `chapter ${n} at ${viewport.width}: ${room} pixels are left at the nearest edge, it fills ${size}`;
      assert.ok(room >= 0 && size > 0.6, about);
    }
    assert.deepEqual(problems, []);
    await context.close();
  }
});
test("a chapter one may leave out is asked for before it begins, and its number stays", async () => {
  const { context, page, problems, guide, now } = await open("#chapter-3-end");
  await guide.locator(".next").click();
  let at = await now();
  assert.deepEqual([at.title, at.hash, at.chapter], ["Do you want the crane?", "#chapter-4", 4]);
  await page.keyboard.press("b");
  at = await now();
  assert.equal(at.hash, "#step-end");
  await guide.evaluate((g) => {
    g.step = 0;
  });
  at = await now();
  assert.equal(at.rows[3], "Not in yours");
  await guide.locator(".chapters .chapter").nth(3).click();
  assert.equal((await now()).title, "Do you want the crane?", "a chapter left out can still be taken");
  await page.keyboard.press("a");
  at = await now();
  assert.deepEqual(pick(at), ["The crane", "Chapter 4 of 4", "#chapter-4"]);
  assert.deepEqual(problems, []);
  await context.close();
});
test("a choice inside a chapter has one number there", async () => {
  const { context, page, problems, guide, now } = await open("#chapter-3-step-3");
  await guide.locator(".next").click();
  let at = await now();
  assert.deepEqual([at.title, at.hash], ["Which roof does the lighthouse get?", "#chapter-3-step-4"]);
  await page.keyboard.press("b");
  at = await now();
  assert.deepEqual([at.title, at.hash], ["Put the round roof on", "#chapter-3-step-4"]);
  await page.keyboard.press("ArrowRight");
  assert.equal((await now()).title, "The lighthouse: done");
  assert.deepEqual(problems, []);
  await context.close();
});
test("addresses from before the chapters count through the whole guide", async () => {
  const { context, visit, now } = await open("#step-5");
  assert.equal((await now()).hash, "#chapter-2-step-2");
  await visit("#chapter-9");
  assert.equal((await now()).title, "Toy harbour");
  await context.close();
});
test("an address leads from a question back to the page before it, and to the question again", async () => {
  const { context, page, problems, guide, now } = await open("#chapter-3-end", { reducedMotion: "no-preference" });
  await guide.evaluate((g) => {
    window.told = [];
    g.addEventListener("step", (e) => window.told.push(e.detail.step));
  });
  const { title } = await now();
  const went = async (hash) => {
    await page.evaluate((h) => {
      window.told = [];
      location.hash = h;
    }, hash);
    const at = await now();
    const own = await guide.evaluate((g) => ({
      asking: g.asking !== null,
      plays: g.playing,
      told: window.told.length,
    }));
    return { hash: at.hash, ...own };
  };
  const step = await guide.evaluate((g) => g.step);
  await guide.evaluate((g) => g.next());
  assert.equal((await now()).hash, "#chapter-4");
  const back = { hash: "#chapter-3-end", asking: false, plays: true, told: 1 };
  assert.deepEqual(await went("#chapter-3-end"), back);
  assert.equal((await now()).title, title);
  assert.deepEqual(await went("#chapter-4"), { hash: "#chapter-4", asking: true, plays: false, told: 1 });
  assert.deepEqual(await went("#chapter-3-end"), back);
  assert.equal(await guide.evaluate((g) => g.step), step);
  assert.deepEqual(problems, []);
  await context.close();
});
test("on a phone nothing is wider than the page; the player speaks German", async () => {
  const { context, page, problems, guide, now } = await open("#chapter-2-step-3", {
    viewport: { width: 360, height: 700 },
    hasTouch: true,
    isMobile: true,
  });
  await guide.evaluate((g) => {
    g.lang = "de";
  });
  await guide.evaluate((g) => {
    g.step = 0;
  });
  const at = await now();
  assert.equal(at.above, "4 Kapitel");
  assert.match(at.next, /Schritt 3/);
  for (const step of [0, 1, 5, 9]) {
    await guide.evaluate((g, s) => {
      g.step = s;
    }, step);
    await now();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(
      await guide.evaluate((g) =>
        [...g.renderRoot.querySelectorAll(".side .body, .side .body *")]
          .filter(
            (e) =>
              e.scrollWidth > e.clientWidth + 1 &&
              getComputedStyle(e).display !== "inline" &&
              getComputedStyle(e).overflow === "visible" &&
              e.clientWidth,
          )
          .map((e) => e.className),
      ),
      [],
    );
  }
  assert.deepEqual(problems, []);
  await context.close();
});
test("what is around the product is seen in the steps, but neither among a chapter's parts nor beside the chapters", async () => {
  const folder = join(dir, "label");
  cpSync(join(root, "examples/key-rail"), folder, { recursive: true });
  const file = join(folder, "guide.json");
  const g = JSON.parse(readFileSync(file, "utf8"));
  g.steps[0].chapter = "The rail";
  g.parts.Label = {
    box: [
      [-20, -78, 20],
      [20, -77, 40],
    ],
    kind: "context",
  };
  g.steps.push(
    { chapter: "The label", title: "Stick on the label", moves: [{ what: "Label", from: [0, -30, 0] }] },
    { title: "Look at it" },
  );
  writeFileSync(file, JSON.stringify(g));
  const url = packed(folder, "label");
  for (const reducedMotion of ["reduce", "no-preference"]) {
    const { context, guide, visit, problems } = await open("", { url, reducedMotion });
    const seen = (at = 1) =>
      guide.evaluate(async (g, at) => {
        await g.ready();
        g.seek(at);
        g.settle();
        g.stage.stale = true;
        g.advance(0);
        return ["Label", "Wall"].map((n) => g.stage.parts.get(n).mesh.visible);
      }, at);
    const all = {};
    for (const hash of ["", "#chapter-1", "#chapter-2", "#chapter-2-step-1", "#chapter-2-end", "#step-0"]) {
      await visit(hash);
      all[hash || "first"] = await seen();
    }
    await visit("#step-end");
    all.table = await seen(0);
    all.end = await seen(1);
    assert.deepEqual(
      all,
      {
        first: [false, false],
        "#chapter-1": [false, false],
        "#chapter-2": [false, false],
        "#chapter-2-step-1": [true, true],
        "#chapter-2-end": [true, true],
        "#step-0": [false, false],
        table: [false, false],
        end: [true, true],
      },
      reducedMotion,
    );
    assert.deepEqual(problems, []);
    await context.close();
  }
});
test("a chapter left out from the contents leads back to them; only what is finished has a tick", async () => {
  const { context, page, problems, guide, visit, now } = await open("#chapter-1-end");
  await guide.locator(".above").click();
  await guide.locator(".chapters .chapter").nth(3).click();
  assert.equal((await now()).title, "Do you want the crane?");
  await page.keyboard.press("b");
  let at = await now();
  const rows = ["Done", "4 steps, 5 parts", "4 steps, 7 parts", "Not in yours"];
  assert.deepEqual([at.title, at.next, at.rows], ["Toy harbour", "Chapter 2", rows]);
  await visit("");
  assert.deepEqual((await now()).rows, rows);
  // The place is in a chapter that is left out since: what the button says is where it leads.
  await guide.locator(".chapters .chapter").nth(3).click();
  await now();
  await page.keyboard.press("a");
  await now();
  await page.keyboard.press("ArrowRight");
  at = await now();
  assert.equal(at.hash, "#chapter-4-step-1");
  await guide.evaluate((g) => {
    g.step = 0;
  });
  assert.equal((await now()).next, "Go on with step 1");
  await guide.evaluate((g) => g.take(1, "no crane"));
  at = await now();
  assert.deepEqual([at.resume, at.next], [null, "Chapter 2"]);
  await guide.locator(".next").click();
  assert.equal((await now()).hash, "#chapter-2");
  assert.deepEqual(problems, []);
  await context.close();
});
test("a place the guide no longer has leads to its chapter, or to the first one that is open; every size keeps its own", async () => {
  const { context, page, problems, guide, visit, now } = await open("#chapter-2-step-3");
  const kept = (at, done) =>
    page.evaluate(
      (own) => {
        const key = Object.keys(localStorage).find((k) => k.endsWith(":at"));
        localStorage.setItem(key, JSON.stringify(own));
      },
      { at, done },
    );
  const after = async () => {
    await visit("");
    const { next, rows } = await now();
    await guide.locator(".next").click();
    return [next, (await now()).hash, rows.filter((r) => r === "Done").length];
  };
  await kept("chapter-2-step-9", [0]);
  assert.deepEqual(await after(), ["Chapter 2", "#chapter-2", 1]);
  await kept("chapter-9-step-1", [0, 7]);
  assert.deepEqual(await after(), ["Chapter 2", "#chapter-2", 1]);
  const g = JSON.parse(readFileSync(join(root, "examples/toy-harbour/guide.json"), "utf8"));
  g.variants = ["large", "small"];
  g.steps.at(-3).chapter.for = ["large"];
  g.steps[0].chapter.title = "Sizes";
  const zip = Buffer.from(
    zipSync({
      "guide.json": Buffer.from(JSON.stringify(g)),
      "toy-harbour.glb": readFileSync(join(root, "examples/toy-harbour/toy-harbour.glb")),
    }),
  ).toString("base64");
  const size = (variant) =>
    guide.evaluate(
      async (g, [zip, variant]) => {
        g.hash = false;
        g.step = 0;
        window.sizes ??= URL.createObjectURL(new Blob([Uint8Array.from(atob(zip), (c) => c.charCodeAt(0))]));
        g.src = window.sizes;
        g.variant = variant;
        await g.updateComplete;
        await g.ready();
      },
      [zip, variant],
    );
  await size("large");
  await guide.evaluate(async (g) => {
    g.choices = "crane";
    await g.updateComplete;
    await g.ready();
    g.exports = true;
    g.step = g.pageOfChapter(3) + 1;
    await g.updateComplete;
    g.step = 0;
    g.taking = 3;
  });
  assert.equal((await now()).next, "Go on with step 1");
  await size("small");
  const at = await now();
  assert.deepEqual([at.rows.length, at.next], [3, "Start"]);
  assert.equal(await guide.evaluate((g) => g.taking), null, "what to take along is chosen anew");
  await guide.locator(".next").click();
  assert.equal((await now()).title, "Sizes");
  await size("large");
  assert.equal((await now()).next, "Go on with step 1");
  assert.deepEqual(problems, []);
  await context.close();
});
test("what to take along goes with the chapter, and what fails is told", async () => {
  const { context, guide } = await open();
  assert.deepEqual(
    await guide.evaluate(async (g) => {
      g.exports = true;
      g.taking = 3;
      await g.take(1, "no crane");
      const after = g.taking;
      g.taking = 99;
      await g.make("sheet");
      return [after, g.making, typeof g.unmade];
    }),
    [null, null, "string"],
  );
  await context.close();
});
test("the code for the phone holds the first open chapter where none is begun", async () => {
  const { context, guide, now } = await open("#chapter-1-end");
  await guide.evaluate((g) => {
    g.link = "https://example.com/harbour/";
    g.step = 0;
  });
  await now();
  await guide.locator("summary", { hasText: "phone" }).click();
  const code = guide.locator(".code path").last();
  await code.waitFor();
  assert.ok(qrSvg("https://example.com/harbour/#chapter-2").svg.includes(await code.getAttribute("d")));
  await context.close();
});
test("going on where one was asks nothing about what lies before", async () => {
  const url = changed("toy-harbour", "asked", (g) => {
    g.choices.push({ title: "Build the quay?", ways: [{ name: "quay", title: "With the quay" }] });
    g.steps[0].chapter.for = ["quay"];
  });
  const { context, problems, guide, visit, now } = await open("#chapter-2-step-3", { url });
  await guide.evaluate((g) => {
    g.asking = null;
    g.step = g.pageOfChapter(1) + 3;
  });
  await now();
  await visit("");
  assert.equal((await now()).next, "Go on with step 3");
  await guide.locator(".next").click();
  const at = await now();
  assert.deepEqual([at.title, at.hash], ["Set up the mast and the flag", "#chapter-2-step-3"]);
  assert.deepEqual(problems, []);
  await context.close();
});
test("a chapter that brings only cables lists them; one that brings nothing shows the product as it stands then", async () => {
  const url = changed("esp32-sensor", "cables", (g) => {
    g.steps[0].chapter = "The boards";
    g.steps[2].chapter = "The cables";
    g.steps[4].chapter = "The case";
    g.steps.push({ chapter: "The test", title: "Look at the light" });
  });
  const { context, problems, guide, visit, now } = await open("#chapter-2", { url });
  const strung = () => guide.evaluate((g) => g.stage.wires.now?.all.length ?? 0);
  const drawn = (i) =>
    guide.evaluate(async (g, i) => {
      const im = new Image();
      im.src = g.chapterShot(i);
      await im.decode();
      const c = new OffscreenCanvas(im.width, im.height).getContext("2d");
      c.drawImage(im, 0, 0);
      return c.getImageData(0, 0, im.width, im.height).data.filter((x, k) => k % 4 === 3 && x > 0).length;
    }, i);
  let at = await now();
  assert.match(
    at.body,
    /Parts for this chapter.*Jumper wire, red.*Jumper wire, black.*Jumper wire, yellow.*Jumper wire, blue/,
  );
  assert.ok(at.lying.includes("esp32") && at.lying.includes("bme280") && !at.lying.includes("hood"));
  assert.equal(await strung(), 4);
  assert.ok((await drawn(1)) > 5000);
  await visit("#chapter-2-end");
  await guide.evaluate((g) => {
    g.step = 0;
  });
  await now();
  assert.equal(await strung(), 4, "beside the contents the cables hang where they were put");
  await visit("#chapter-4");
  at = await now();
  assert.doesNotMatch(at.body, /Parts for this chapter/);
  assert.ok(at.lying.includes("hood") && at.lying.includes("usb-plug"));
  assert.ok((await drawn(3)) > 5000);
  assert.deepEqual(problems, []);
  await context.close();
});
test("a chapter of an unusual way is open until the reader has answered, and is asked about in its turn", async () => {
  const { context, page, problems, guide, now } = await open("", { url: changed("toy-harbour", "rare", rare) });
  let at = await now();
  assert.equal(at.rows[3], "3 steps, 4 parts");
  await guide.evaluate((g) => {
    g.step = g.pageOfChapter(0) + 4;
  });
  at = await now();
  assert.match(at.body, /^1 of 4 chapters done/);
  await guide.evaluate((g) => {
    g.step = g.pageOfChapter(2) + 5;
  });
  at = await now();
  assert.equal(at.next, "Chapter 4");
  await guide.locator(".next").click();
  assert.equal((await now()).title, "Do you want the crane?");
  await page.keyboard.press("a");
  assert.equal((await now()).hash, "#step-end");
  await guide.evaluate((g) => {
    g.step = 0;
  });
  assert.equal((await now()).rows[3], "Not in yours");
  assert.deepEqual(problems, []);
  await context.close();
});
test("where the first step can be left out, the picture for that shows the parts on the table", async () => {
  const url = changed("key-rail", "first", (g) => {
    g.choices.push({ title: "With pegs?", ways: [{ name: "pegs", title: "With pegs" }] });
    g.steps[0].for = ["pegs"];
  });
  const { context, guide } = await open("#step-1", { url });
  assert.deepEqual(await guide.evaluate((g) => [...g.viewsOf(2).all.values()].map((v) => v.step)), [1, 0]);
  await context.close();
});
test("a screen reader hears once which chapter it is", async () => {
  const { context, guide, now } = await open("#chapter-2");
  for (const more of [0, 1]) {
    await guide.evaluate((g, more) => {
      g.step += more;
    }, more);
    const { heard } = await now();
    assert.equal(heard.match(/Chapter 2/g).length, 1, heard);
  }
  await context.close();
});
test("on paper a chapter lists by way what is to choose in it", () => {
  const md = (folder, name) => {
    const file = join(dir, `${name}.md`);
    const r = spawnSync(
      process.execPath,
      [join(root, "dist/cli.js"), "markdown", folder, "--no-pictures", "--out", file],
      {
        encoding: "utf8",
      },
    );
    assert.equal(r.status, 0, r.stderr);
    return (n) =>
      readFileSync(file, "utf8")
        .split(/^## /m)
        .find((s) => s.startsWith(`${n}. `))
        .split("### ")[0];
  };
  assert.match(
    md(join(root, "examples/toy-harbour"), "harbour")(3),
    /- Lantern\n\n\*\*Which roof does the lighthouse get\?\*\*\n\n- A: Pointed, in red \(Pointed roof\)\n- B: Round, in green \(Round roof\)/,
  );
  changed("toy-harbour", "rare-paper", rare);
  const crane = md(join(dir, "rare-paper"), "rare-paper")(4);
  assert.match(
    crane,
    /\*\*Parts for this chapter\*\*\n\n- Crane foot\n- Crane tower\n- Crane arm\n\n\*\*A hook\?\*\* \(Optional\)\n\n- With a hook \(Hook\)/,
  );
});
