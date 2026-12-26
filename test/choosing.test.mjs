/** What the reader chooses, and the end, in a real browser: the question by keyboard and by click, and what stays of the answer. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const PHONE = { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true };

const root = fileURLToPath(new URL("..", import.meta.url));
const cli = join(root, "dist/cli.js");
const dir = mkdtempSync(join(tmpdir(), "guide-choosing-"));
let browser;
let rail;
const packed = (folder, name) => {
  const file = join(dir, `${name}.html`);
  const r = spawnSync(process.execPath, [cli, "build", folder, "--single", file], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return `file://${file}`;
};
before(async () => {
  rail = packed(join(root, "examples/key-rail"), "rail");
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true });
});

async function open(hash, options = {}) {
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
  const there = async () => {
    await guide.locator("canvas").first().waitFor();
    await guide.evaluate((g) => g.ready());
  };
  await page.goto(`${rail}${hash}`);
  await there();
  const now = () =>
    guide.evaluate(async (g) => {
      await g.ready();
      await new Promise((r) => setTimeout(r, 60));
      const root = g.renderRoot;
      const focus = root.activeElement;
      return {
        number: g.number,
        title: root.querySelector("h2").textContent,
        ways: g.ways,
        focus: focus?.classList[0] ?? null,
        live: root.querySelectorAll("[aria-live]").length,
        spoken: root.querySelector(".spoken").textContent,
        hash: location.hash,
      };
    });
  return { context, page, problems, guide, there, now };
}

test("the question by keyboard: a letter or Tab and Enter take a way, and the focus stays in the guide", async () => {
  const { context, page, problems, guide, there, now } = await open("#step-1");
  await guide.locator(".next").click();
  let at = await now();
  assert.deepEqual(
    [at.number, at.title, at.focus, at.hash],
    ["2", "How do you put it on the wall?", "ways", "#step-2"],
  );
  assert.equal(at.live, 1, "only the bar speaks");
  assert.equal(at.spoken, "Step 2 of 3");
  assert.equal(await guide.locator(".next").count(), 0, "nothing goes past the question unseen");
  await page.keyboard.press("b");
  at = await now();
  assert.deepEqual([at.number, at.title, at.focus, at.hash], ["2.1", "Stick the strips on", "next", "#step-2.1"]);
  await page.keyboard.press("ArrowRight");
  assert.equal((await now()).title, "Press the rail to the wall");
  await page.keyboard.press("ArrowRight");
  at = await now();
  assert.deepEqual([at.number, at.title], ["3", "Do you want the letter tray?"]);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  assert.equal((await now()).focus, "way");
  await page.keyboard.press("Enter");
  at = await now();
  assert.deepEqual([at.number, at.title, at.ways, at.focus], ["end", "Done", ["strips", "no tray"], "next"]);
  // Both answers are there after a reload, and the way back goes to the steps that were taken.
  await page.reload();
  await there();
  assert.deepEqual((await now()).ways, ["strips", "no tray"]);
  await guide.evaluate((g) => g.previous());
  assert.equal((await now()).number, "2.2");
  assert.deepEqual(problems, []);
  await context.close();
});
test("an answer can be changed on its steps, at the end and on the first page; the event tells the page", async () => {
  const { context, page, guide, now } = await open("#step-2");
  await guide.evaluate((g) => {
    window.told = [];
    g.addEventListener("choose", (e) => window.told.push(e.detail));
  });
  await guide.locator(".way").nth(0).click();
  let at = await now();
  assert.deepEqual([at.number, at.title], ["2.1", "Put the plugs into the wall"]);
  await guide.locator(".change").click();
  assert.equal((await now()).number, "2");
  assert.equal(await guide.locator('.way[aria-pressed="true"]').count(), 1);
  await guide.locator(".way").nth(1).click();
  assert.equal((await now()).title, "Stick the strips on");
  await guide.evaluate(async (g) => {
    g.step = g.count + 1;
    await g.updateComplete;
  });
  await guide.locator(".built .change").first().click();
  await page.keyboard.press("a");
  at = await now();
  assert.deepEqual([at.number, at.ways[0]], ["2.1", "screws"]);
  await guide.evaluate(async (g) => {
    g.step = 0;
    await g.updateComplete;
  });
  await guide.locator(".small", { hasText: "Adhesive" }).click();
  at = await now();
  assert.deepEqual([at.number, at.ways[0]], ["0", "strips"]);
  const list = await guide.locator(".list").allTextContents();
  assert.match(list.join(), /Adhesive strip\s×\s2/);
  assert.doesNotMatch(list.join(), /Screw|Drill/);
  assert.deepEqual(await page.evaluate(() => window.told.map((d) => d.way)), ["screws", "strips", "screws", "strips"]);
  await context.close();
});
test("the page around it may answer; numbers stay the same whatever is taken", async () => {
  const { context, guide, now } = await open("#step-0");
  const numbers = [];
  for (const ways of ["screws,tray", "strips,tray", "screws,no tray"]) {
    await guide.evaluate(async (g, ways) => {
      g.choices = ways;
      await g.updateComplete;
      await g.ready();
    }, ways);
    numbers.push(
      await guide.evaluate(async (g) => {
        const out = [];
        for (g.step = 0; ; g.step++) {
          await g.updateComplete;
          out.push(g.number);
          if (g.step > g.count) {
            return out.join(" ");
          }
        }
      }),
    );
    assert.equal((await now()).ways.join(), ways);
  }
  assert.deepEqual(numbers, ["0 1 2.1 2.2 3 end", "0 1 2.1 2.2 3 end", "0 1 2.1 2.2 end"]);
  assert.match(
    await guide.evaluate(async (g) => {
      g.choices = "nails";
      await g.updateComplete;
      return g.ready().then(
        () => "",
        (e) => e.message,
      );
    }),
    /no way "nails"/,
  );
  await context.close();
});
test("the first page has every part on the table, also of the ways still open, and nothing that only the end shows", async () => {
  const { context, guide } = await open("#step-0");
  const seen = () =>
    guide.evaluate((g) =>
      [...g.stage.parts]
        .filter(([, p]) => p.mesh.visible)
        .map(([n]) => n)
        .sort(),
    );
  const all = await seen();
  for (const n of ["Rail", "Peg 4", "Screw 1", "Strip 2", "Letter tray"]) {
    assert.ok(all.includes(n), n);
  }
  for (const n of ["Wall", "Key 1", "Letter 1"]) {
    assert.ok(!all.includes(n), n);
  }
  const list = (await guide.locator(".list").allTextContents()).join();
  assert.match(list, /Rail.*Peg\s×\s4/s);
  assert.doesNotMatch(list, /Key|Screw|Strip|tray/, "what is still open is asked, not ticked off");
  await context.close();
});
test("the end: the parts come together, the product is lit, then the things in use come, and it turns once and stands", async () => {
  const { context, guide } = await open("#step-0", { reducedMotion: "no-preference" });
  const seen = await guide.evaluate(async (g) => {
    g.choices = "strips,no tray";
    await g.updateComplete;
    await g.ready();
    g.step = g.count + 1;
    await g.updateComplete;
    g.settle();
    const out = [];
    const round = new Set();
    let time = 0;
    const state = () => ({
      time,
      peg: g.stage.parts
        .get("Peg 1")
        .mesh.matrix.elements.slice(12, 15)
        .map((x) => Math.round(x))
        .join(),
      key: g.stage.parts.get("Key 1").mesh.visible,
      letter: g.stage.parts.get("Letter 1").mesh.visible,
    });
    out.push(state());
    for (let i = 1; g.advance(0.1) && i < 600; i++) {
      time = i / 10;
      if (i % 5 === 0) {
        out.push(state());
        round.add(
          Math.round(
            (Math.atan2(g.stage.camera.matrixWorld.elements[8], -g.stage.camera.matrixWorld.elements[9]) * 4) / Math.PI,
          ),
        );
      }
    }
    out.push(state());
    return { out, sides: round.size, share: g.share };
  });
  const { out } = seen;
  const last = out.at(-1);
  const key = out.find((s) => s.key);
  const home = out.findIndex((s) => s.peg === last.peg);
  assert.equal(last.peg, "0,0,0");
  assert.notEqual(out[0].peg, "0,0,0");
  assert.ok(!out[0].key && last.key);
  assert.ok(key.time >= out[home].time, "the keys come when the product is together");
  assert.ok(
    out.every((s) => !s.letter),
    "no tray, no letters",
  );
  assert.ok(seen.sides >= 8, `seen from all sides: ${seen.sides}`);
  assert.equal(seen.share, 1);
  assert.ok(last.time > 15 && last.time < 35, String(last.time));
  // A moment has one picture, whether it was played to or the slider was drawn there.
  const from = (first) =>
    guide.evaluate((g, first) => {
      for (const share of [first, 0.6]) {
        g.seek(share);
        g.settle();
      }
      return g.stage.camera.matrixWorld.elements
        .slice(12, 15)
        .map((x) => Math.round(x / 5))
        .join();
    }, first);
  const there = await from(0.5);
  assert.equal(await from(0), there);
  assert.equal(await from(1), there);
  assert.notEqual(
    await from(0.5).then(() =>
      guide.evaluate((g) => {
        g.seek(0.9);
        return g.stage.camera.matrixWorld.elements
          .slice(12, 15)
          .map((x) => Math.round(x / 5))
          .join();
      }),
    ),
    there,
  );
  // Behind the wall it hangs on one would see nothing of the product.
  const wall = (share) =>
    guide.evaluate((g, share) => {
      g.seek(share);
      g.settle();
      g.advance(0);
      return g.stage.parts.get("Wall behind the strips").mesh.visible;
    }, share);
  assert.deepEqual([await wall(0.3), await wall(0.6), await wall(1)], [true, false, true]);
  const still = await open("#step-end");
  assert.deepEqual(
    await still.guide.evaluate((g) => [
      g.share,
      g.stage.parts.get("Key 1").mesh.visible,
      [".bar bk-button", ".bar bk-input-slider"].some((s) =>
        g.renderRoot.querySelector(s).checkVisibility({ visibilityProperty: true }),
      ),
    ]),
    [1, true, false],
  );
  assert.match(await still.guide.locator(".all p").textContent(), /All 3 steps done/);
  await still.context.close();
  await context.close();
});
test("a way of a part that several equal ones follow takes its own away, in with and in again", async () => {
  const folder = join(dir, "again");
  cpSync(join(root, "examples/key-rail"), folder, { recursive: true });
  const file = join(folder, "guide.json");
  const g = JSON.parse(readFileSync(file, "utf8"));
  g.choices.push({
    title: "How many pegs?",
    ways: [
      { name: "four", title: "Four", parts: ["Peg 3", "Peg 4"] },
      { name: "two", title: "Two" },
    ],
  });
  writeFileSync(file, JSON.stringify(g));
  const { context, page, guide } = await open("#step-0");
  await page.goto(`${packed(folder, "again")}#step-1`);
  await guide.locator("canvas").first().waitFor();
  const runs = (ways) =>
    guide.evaluate(async (g, ways) => {
      g.choices = ways;
      await g.updateComplete;
      await g.ready();
      return g.stage.timeline.steps[0].runs.length;
    }, ways);
  // One run for each peg.
  assert.equal(await runs("screws,tray,four"), 4);
  assert.equal(await runs("screws,tray,two"), 2);
  await context.close();
});
test("the tick is there whenever the parts are together: played to, dragged to or paused; before that its ring is open", async () => {
  const { context, guide } = await open("#step-end", { reducedMotion: "no-preference" });
  const tick = (share) =>
    guide.evaluate((g, share) => {
      g.seek(share);
      const [full, ring] = [".full", ".ring"].map(
        (c) => getComputedStyle(g.renderRoot.querySelector(`.tick ${c}`)).visibility,
      );
      return [full, ring];
    }, share);
  for (const [share, seen] of [
    [0.05, "hidden"],
    [0.6, "visible"],
    [0, "hidden"],
    [1, "visible"],
  ]) {
    assert.deepEqual(await tick(share), [seen, "visible"], String(share));
  }
  await guide.evaluate(async (g) => {
    g.requestUpdate();
    await g.updateComplete;
  });
  assert.deepEqual(await guide.evaluate((g) => g.renderRoot.querySelector(".all").className.trim()), "all on");
  await context.close();
});
test("whoever turns the picture by hand sees the product, not the back of its wall, at any moment and with less motion", async () => {
  for (const reducedMotion of ["reduce", "no-preference"]) {
    const { context, guide } = await open("#step-end", { reducedMotion });
    const wall = await guide.evaluate((g) =>
      [0.35, 0.6, 1].flatMap((share) => {
        g.seek(share);
        g.settle();
        const {
          camera,
          framing: {
            controls: { target },
          },
          parts,
        } = g.stage;
        const { mesh } = parts.get("Wall");
        const out = [];
        for (const [x, y] of [
          [0, -900],
          [0, 900],
          [300, 850],
          [0, -900],
        ]) {
          camera.position.set(target.x + x, target.y + y, target.z + 200);
          g.stage.stale = true;
          g.advance(0);
          out.push(mesh.visible);
        }
        return out;
      }),
    );
    assert.deepEqual(
      wall,
      [1, 2, 3].flatMap(() => [true, false, false, true]),
      reducedMotion,
    );
    await context.close();
  }
});
test("a label stuck on the front stays there at the end, and what is around the product is not on the table", async () => {
  const folder = join(dir, "label");
  cpSync(join(root, "examples/key-rail"), folder, { recursive: true });
  const file = join(folder, "guide.json");
  const g = JSON.parse(readFileSync(file, "utf8"));
  g.parts.Label = {
    box: [
      [-20, -78, 20],
      [20, -77, 40],
    ],
    kind: "context",
  };
  g.steps.push({ title: "Stick on the label", moves: [{ what: "Label", from: [0, -30, 0] }] });
  writeFileSync(file, JSON.stringify(g));
  const url = packed(folder, "label");
  for (const reducedMotion of ["reduce", "no-preference"]) {
    const { context, page, guide } = await open("#step-0", { reducedMotion });
    await page.goto(`${url}#step-end`);
    await page.reload();
    await guide.locator("canvas").first().waitFor();
    const seen = await guide.evaluate(async (g) => {
      await g.ready();
      return [0, 1].map((share) => {
        g.seek(share);
        g.settle();
        const {
          camera,
          framing: {
            controls: { target },
          },
          parts,
        } = g.stage;
        if (share) {
          camera.position.set(target.x, target.y - 900, target.z + 200);
        }
        g.stage.stale = true;
        g.advance(0);
        return ["Label", "Wall"].map((n) => parts.get(n).mesh.visible);
      });
    });
    assert.deepEqual(
      seen,
      [
        [false, false],
        [true, true],
      ],
      reducedMotion,
    );
    await context.close();
  }
});
test("in the small pictures of a question on a phone every arrow ends at its part", async () => {
  const { context, guide } = await open("#step-2", PHONE);
  await guide.locator(".way assembly-guide canvas").nth(1).waitFor();
  const seen = await guide.evaluate(async (g) => {
    const out = [];
    for (const own of g.renderRoot.querySelectorAll(".way assembly-guide")) {
      await own.ready();
      // With the strips the rail stands up first; then two parts come at once, as the plugs do.
      const plan = own.stage.timeline.steps[own.step - 1];
      const run = plan.runs.at(-1);
      const { from, to } = run.ways[0].stretches.at(-1);
      own.seek((run.from + from + 0.3 * (to - from)) / plan.length);
      own.settle();
      own.advance(0);
      const { clientWidth: w, clientHeight: h } = own.renderRoot.querySelector(".stage");
      const names = run.ways.map((x) => x.what);
      const spots = names
        .map((n) =>
          own.stage.parts
            .bounds([n], own.stage.now)
            .getCenter(own.stage.camera.position.clone())
            .project(own.stage.camera),
        )
        .map((v) => [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]);
      out.push(
        own.stage.overlay().arrows.map((a) => {
          const [from, to] = [a[0], a.at(-1)].map((p) =>
            Math.min(...spots.map(([x, y]) => Math.hypot(p.x * w - x, p.y * h - y))),
          );
          const long = Math.hypot((a.at(-1).x - a[0].x) * w, (a.at(-1).y - a[0].y) * h);
          return { comes: to < from, fits: long < 0.5 * h };
        }),
      );
    }
    return out;
  });
  assert.equal(seen.length, 2);
  for (const all of seen) {
    assert.deepEqual(all, [
      { comes: true, fits: true },
      { comes: true, fits: true },
    ]);
  }
  await context.close();
});
test("on a phone the guide's name keeps off the title, however long either is", async () => {
  const folder = join(dir, "long");
  const file = join(folder, "guide.json");
  cpSync(join(root, "examples/key-rail"), folder, { recursive: true });
  const g = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify({ ...g, title: "A key rail for the hallway of a big family" }));
  const { context, page, guide } = await open("#step-0", PHONE);
  await page.goto(packed(folder, "long"));
  await guide.locator("canvas").first().waitFor();
  for (const width of [390, 320, 600, 390]) {
    await page.setViewportSize({ width, height: 780 });
    await page.waitForTimeout(150);
    const [title, name, stage, seen] = await guide.evaluate((g) => {
      const words = document.createRange();
      words.selectNodeContents(g.renderRoot.querySelector("h2"));
      const name = g.renderRoot.querySelector(".name");
      return [words, name, g.renderRoot.querySelector(".stage")]
        .map((x) => {
          const { left, top, right, bottom } = x.getBoundingClientRect();
          return { left, top, right, bottom };
        })
        .concat(name.checkVisibility({ visibilityProperty: true }));
    });
    const about = `${width}: ${JSON.stringify([title, name, stage])}`;
    assert.ok(seen && name.bottom <= title.top + 4, about);
    assert.ok(name.right <= stage.right && title.right <= stage.right && title.bottom < stage.bottom - 30, about);
  }
  await context.close();
});

/** Opens the key rail with something changed in it, as a page would that has the guide already. */
const change = (guide, how, options = {}) =>
  guide.evaluate(
    async (g, { how, options }) => {
      const { guide: whole, read, parts } = g.everything;
      const own = structuredClone(whole);
      new Function("guide", how)(own);
      Object.assign(g, options);
      g.source = { guide: own, read, parts };
      await g.ready();
    },
    { how, options },
  );
/** The tray is asked about first; whether to polish the rail comes right after, and has a step only for the ones who do. */
const POLISH = `guide.choices = [guide.choices[1], { title: "Polish it?", ways: [{ name: "raw", title: "Raw" }, { name: "polished", title: "Polished" }] }, guide.choices[0]];
  const [pegs, a, b, c, d, tray] = guide.steps; guide.steps = [pegs, tray, { title: "Polish the rail", for: ["polished"], show: ["Rail"] }, a, b, c, d];`;
test("no question is passed over, wherever an answer leads", async () => {
  const { context, guide, now } = await open("#step-0");
  await change(guide, POLISH);
  const where = async () => {
    const { number, title } = await now();
    return [number, title];
  };
  await guide.evaluate(async (g) => {
    g.step = 1;
    await g.updateComplete;
  });
  await guide.locator(".next").click();
  assert.deepEqual(await where(), ["2", "Do you want the letter tray?"]);
  await guide.locator(".way").nth(1).click();
  assert.deepEqual(await where(), ["3", "Polish it?"]);
  await guide.locator(".way").nth(0).click();
  assert.deepEqual(await where(), ["4", "How do you put it on the wall?"]);
  // Leaving something out on its own step goes on in the same way.
  await context.close();
  const again = await open("#step-0");
  const title = async () => (await again.now()).title;
  await change(again.guide, POLISH);
  await again.guide.evaluate(async (g) => {
    g.step = 1;
    await g.updateComplete;
  });
  await again.guide.locator(".next").click();
  await again.guide.locator(".way").nth(0).click();
  assert.equal(await title(), "Set the tray on the rail");
  await again.guide.locator(".change").click();
  assert.equal(await title(), "Polish it?");
  await again.context.close();
});
test("a page that is set from outside takes the question away; a right answer brings the guide back after a wrong one", async () => {
  const { context, page, guide, now } = await open("#step-2");
  assert.equal(await guide.locator(".ways").count(), 1);
  await guide.evaluate(async (g) => {
    g.step = 1;
    await g.updateComplete;
  });
  assert.deepEqual([(await now()).number, await guide.locator(".ways").count()], ["1", 0]);
  await guide.locator(".next").click();
  assert.equal((await now()).number, "2");
  const choices = (ways) =>
    guide.evaluate(async (g, ways) => {
      g.choices = ways;
      await g.updateComplete;
      return g.ready().then(
        () => "",
        (e) => e.message,
      );
    }, ways);
  assert.match(await choices("nails"), /no way "nails"/);
  await page.waitForTimeout(100);
  assert.equal(await choices("strips"), "");
  assert.deepEqual((await now()).ways, ["strips", "tray"]);
  assert.equal(await guide.locator(".stage>canvas").count(), 1);
  await context.close();
});
test("whoever takes a way while the video is made still gets the video", async () => {
  const { context, guide } = await open("#step-0", { exports: true });
  const seen = await guide.evaluate(async (g) => {
    let stop;
    let done;
    g.film = ({ signal }) => {
      stop = signal;
      return new Promise((r) => {
        done = r;
      });
    };
    const made = g.make("film");
    await g.take(0, "strips");
    const during = [stop.aborted, g.making !== null];
    HTMLAnchorElement.prototype.click = () => {};
    done(new Blob());
    await made;
    const after = g.making;
    g.make("film");
    const away = stop;
    g.remove();
    return [...during, after, away === stop && stop.aborted];
  });
  assert.deepEqual(seen, [false, true, null, true]);
  await context.close();
});
test("what only a way needs is told with that way, whether the way names it or it names the way", async () => {
  const { context, guide } = await open("#step-0");
  await change(
    guide,
    `guide.parts["Peg 4"] = { name: "Peg", for: ["no tray"] }; guide.parts["Strip 2"].for = ["tray"]; guide.supplies.push({ name: "Cap", not: ["tray"] }, { name: "Pencil" });`,
  );
  const seen = () =>
    guide.evaluate(async (g) => {
      await g.updateComplete;
      const { parts, supplies } = g.about(0);
      const row = (r) => `${r.name} ${r.count}`;
      return {
        all: [...parts, ...supplies].map(row),
        table: g.laidOut().filter((n) => /Peg 4|Strip 2|Screw 1/.test(n)),
        ways: g.asked().map((c) => c.ways.map((w) => [...w.parts.map((p) => p.name), ...w.supplies].join("; "))),
      };
    });
  const open_ = await seen();
  assert.deepEqual(open_.all, ["Rail 1", "Peg 3", "Pencil 1"]);
  assert.deepEqual(open_.table, ["Peg 4", "Screw 1", "Strip 2"]);
  assert.deepEqual(open_.ways, [
    [
      "Wall plug 6 mm ×\u00a02; Screw 4 × 50 ×\u00a02; Drill with a 6 mm bit; Screwdriver",
      "Adhesive strip; Damp cloth",
    ],
    ["Letter tray; Adhesive strip (Only with: Adhesive strips)", "Peg; Cap"],
  ]);
  await guide.evaluate((g) => g.take(1, "no tray"));
  const none = await seen();
  assert.deepEqual(
    none.all,
    ["Peg 4", "Rail 1", "Cap 1", "Pencil 1"].sort((a, b) => none.all.indexOf(a) - none.all.indexOf(b)),
  );
  assert.deepEqual(none.table, ["Peg 4", "Screw 1"]);
  await guide.evaluate((g) => g.ask(1));
  assert.match(await guide.locator(".needs").innerText(), /Leave it out\s+Peg\s+.*Cap/s);
  await context.close();
});
test("a cable of one way is listed with it, not for everyone", async () => {
  const folder = join(dir, "cables");
  const file = join(folder, "guide.json");
  cpSync(join(root, "examples/esp32-sensor"), folder, { recursive: true });
  const g = JSON.parse(readFileSync(file, "utf8"));
  const at = g.steps.findIndex((s) => s.title.includes("data"));
  g.choices = [
    {
      title: "Which bus?",
      ways: [
        { name: "i2c", title: "I2C" },
        { name: "none", title: "Power only" },
      ],
    },
  ];
  g.steps[at].for = ["i2c"];
  writeFileSync(file, JSON.stringify(g));
  const { context, page, guide } = await open("#step-0");
  await page.goto(packed(folder, "cables"));
  await guide.locator("canvas").first().waitFor();
  const seen = () =>
    guide.evaluate(async (g) => {
      await g.ready();
      return [
        g
          .about(0)
          .wiring.map((c) => c.color)
          .join(),
        g.asked()[0].ways.map((w) => w.supplies.join()),
      ];
    });
  assert.deepEqual(
    await seen(),
    ["Red,Black", ["Jumper wire, yellow,Jumper wire, blue", ""]].map((x) =>
      typeof x === "string" ? x.toLowerCase() : x,
    ),
  );
  await guide.evaluate((g) => g.take(0, "i2c"));
  assert.equal((await seen())[0], "red,black,yellow,blue");
  await context.close();
});
test("the small pictures of a question speak the player's language", async () => {
  const { context, guide } = await open("#step-0");
  await guide.evaluate(async (g) => {
    g.lang = "de";
    await g.updateComplete;
    g.step = 2;
  });
  await guide.locator(".way assembly-guide").first().waitFor();
  assert.deepEqual(
    await guide.evaluate((g) => [...g.renderRoot.querySelectorAll(".way assembly-guide")].map((own) => own.language)),
    ["de", "de"],
  );
  await context.close();
});
test("the page behind a question is not seen again on the way out of it", async () => {
  const { context, guide } = await open("#step-1", { reducedMotion: "no-preference" });
  /** How much ink the picture that fades out has, at the moment something is done. */
  const parting = (what) =>
    guide.evaluate(async (g, what) => {
      const seen = [];
      new MutationObserver((all) => {
        for (const n of all.flatMap((m) => [...m.addedNodes])) {
          if (n.localName === "canvas" && n.classList.contains("left")) {
            seen.push([
              n
                .getContext("2d")
                .getImageData(0, 0, n.width, n.height)
                .data.some((x) => x),
              Number(getComputedStyle(n).opacity),
            ]);
          }
        }
      }).observe(g.renderRoot, { childList: true, subtree: true });
      if (what === "way") {
        g.renderRoot.querySelector(".way").click();
      } else {
        g.step = what;
      }
      await new Promise((r) => setTimeout(r, 900));
      await g.ready();
      return seen;
    }, what);
  await guide.locator(".next").click();
  await guide.locator(".way").first().waitFor();
  await guide.evaluate(() => new Promise((r) => setTimeout(r, 700)));
  const taken = await parting("way");
  assert.equal(taken.length, 1);
  assert.deepEqual(taken[0], [false, 0], "from the question to its step");
  assert.deepEqual((await parting(0)).at(-1)[0], true, "from any other page the old picture does fade out");
  await context.close();
});
test("the first page says that a question comes again only where it does", async () => {
  /** A guide with two questions; `asked` says which of them a step hangs on. */
  const guideOf = (name, asked) => {
    const folder = join(dir, `again-${name}`);
    const box = (x) => ({
      box: [
        [x, 0, 0],
        [x + 10, 10, 10],
      ],
    });
    const choice = (way, title) => ({ title, ways: [{ name: way, title: way, parts: [way] }] });
    mkdirSync(folder);
    writeFileSync(
      join(folder, "guide.json"),
      JSON.stringify({
        format: "assembly-guide",
        version: 1,
        title: name,
        parts: { base: box(0), lamp: box(20), flag: box(40) },
        choices: [choice("lamp", "A lamp?"), choice("flag", "A flag?")],
        steps: [
          { title: "Base", moves: [{ what: "base", from: [0, 0, 20] }] },
          ...asked.map((n) => ({ title: n, for: [n], moves: [{ what: n, from: [0, 0, 20] }] })),
        ],
      }),
    );
    return packed(folder, `again-${name}`);
  };
  for (const [name, asked, lines] of [
    ["none", [], []],
    ["some", ["flag"], ["A flag?"]],
    ["all", ["lamp", "flag"], [null]],
  ]) {
    const context = await browser.newContext({ locale: "en-GB", reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto(guideOf(name, asked));
    const guide = page.locator("assembly-guide");
    await guide.locator(".picks").waitFor();
    assert.deepEqual(
      await guide.evaluate((g) =>
        [...g.renderRoot.querySelectorAll(".later")].map(
          (p) => p.closest("fieldset")?.querySelector("legend").textContent ?? null,
        ),
      ),
      lines,
      name,
    );
    await context.close();
  }
});
/** A question between two cubes, of 100 mm and of `other` mm. */
function cubes(other) {
  const folder = join(dir, `cubes-${other}`);
  const cube = (s) => ({
    box: [
      [-s / 2, -s / 2, 0],
      [s / 2, s / 2, s],
    ],
  });
  const step = (name) => ({ title: name, show: [name], moves: [{ what: name, from: [0, 0, 20] }], for: [name] });
  mkdirSync(folder);
  writeFileSync(
    join(folder, "guide.json"),
    JSON.stringify({
      format: "assembly-guide",
      version: 1,
      title: "Cubes",
      parts: { big: cube(100), other: cube(other) },
      choices: [
        {
          title: "Which cube?",
          ways: [
            { name: "big", title: "Big", parts: ["big"] },
            { name: "other", title: "Other", parts: ["other"] },
          ],
        },
      ],
      steps: [step("big"), step("other")],
    }),
  );
  return packed(folder, `cubes-${other}`);
}
test("ways of a similar size share one scale, so the smaller one looks smaller; a tiny one keeps its own", async () => {
  const context = await browser.newContext({ viewport: { width: 1200, height: 760 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(process.env.CI ? 30000 : 10000); // a rented computer draws slowly
  /** How wide the cube is drawn in each picture. */
  const widths = async (other) => {
    await page.goto(`${cubes(other)}#step-1`);
    const guide = page.locator("assembly-guide").first();
    await guide.locator(".way assembly-guide canvas").nth(1).waitFor();
    return guide.evaluate(async (g) => {
      const own = [...g.renderRoot.querySelectorAll(".way assembly-guide")];
      for (const x of own) {
        await x.ready();
        x.settle();
      }
      return own.map((x) => {
        const from = x.picture();
        const to = Object.assign(document.createElement("canvas"), { width: from.width, height: from.height });
        const pen = to.getContext("2d");
        pen.drawImage(from, 0, 0);
        const { data } = pen.getImageData(0, 0, to.width, to.height);
        let left = to.width;
        let right = 0;
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] > 200) {
            const at = (i >> 2) % to.width;
            left = Math.min(left, at);
            right = Math.max(right, at);
          }
        }
        return right - left;
      });
    });
  };
  const [big, small] = await widths(75);
  assert.ok(small / big > 0.7 && small / big < 0.8, `${small} of ${big}`);
  const [whole, screw] = await widths(10);
  assert.ok(screw / whole > 0.4, `${screw} of ${whole}`);
  await context.close();
});
