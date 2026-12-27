/** The page of the visual editor in a real browser. The folders are real ones too, in the browser's own storage. */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { routeOf } from "../dist/editor/route.js";
import { valueOf } from "../dist/editor/text.js";
import { editor } from "../scripts/editor.ts";
import { serve } from "../scripts/serve.ts";
import { launch } from "./browser.mjs";
import { stepFile } from "./step-file.mjs";

const built = fileURLToPath(new URL("../test-results/editor-page", import.meta.url));
const textOf = (name) => readFileSync(new URL(`../examples/${name}/guide.json`, import.meta.url), "utf8");
const BOXES = stepFile({
  name: "Two boxes",
  parts: [
    {
      name: "Base",
      blocks: [
        [
          [0, 0, 0],
          [60, 40, 10],
        ],
      ],
    },
    {
      name: "Lid",
      blocks: [
        [
          [0, 0, 0],
          [60, 40, 5],
        ],
      ],
    },
  ],
  placed: [
    ["Base", 0, 0, 0],
    ["Lid", 0, 0, 10],
  ],
});
let browser;
let server;
before(async () => {
  await editor(built);
  server = serve(built, 0);
  await new Promise((r) => server.on("listening", r));
  browser = await launch();
});
after(async () => {
  await browser?.close();
  server?.close();
  rmSync(built, { recursive: true, force: true });
});

const ready = (page) => page.locator("guide-picture canvas").waitFor();
async function open(query = "", { width = 1440, height = 900 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(process.env.CI ? 40000 : 20000);
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/${query}`);
  return page;
}
const text = (page) => page.evaluate(() => document.querySelector("guide-editor").work.text);
const button = (page, name) => page.getByRole("button", { name, exact: true });
const row = (page, n) => page.locator(".steps bk-item").nth(n);
const heading = (page, name) => page.getByRole("heading", { name, exact: true });
async function done(page) {
  assert.deepEqual(page.problems, []);
  await page.context().close();
}
/** Opens a folder of the browser's own with these files: `file` from an address of the page, or a text. */
async function folder(page, name, files) {
  await page.evaluate(
    async ([name, files]) => {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle(name, { create: true });
      window.write = async (file, data) => {
        const out = await (await dir.getFileHandle(file, { create: true })).createWritable();
        await out.write(data);
        await out.close();
      };
      window.read = async () => (await (await dir.getFileHandle("guide.json")).getFile()).text();
      window.showDirectoryPicker = async () => dir;
      for (const [file, { url, own }] of Object.entries(files)) {
        await window.write(file, own ?? (await (await fetch(url)).arrayBuffer()));
      }
    },
    [name, files],
  );
  await button(page, "Open a folder").click();
  await ready(page);
}
const inFile = (page) => page.evaluate(() => window.read());
const HOOK = (own) => ({
  "guide.json": { own },
  "plate.stl": { url: "examples/shelf-hook/plate.stl" },
  "hook.stl": { url: "examples/shelf-hook/hook.stl" },
  "screw-top.stl": { url: "examples/shelf-hook/screw-top.stl" },
  "screw-bottom.stl": { url: "examples/shelf-hook/screw-bottom.stl" },
});

test("a cancelled folder picker stays quiet and denied access explains how to continue", async () => {
  const page = await open();
  for (const name of ["AbortError", "NotAllowedError"]) {
    await page.evaluate((code) => {
      window.showDirectoryPicker = async () => {
        throw new DOMException("Folder not opened", code);
      };
    }, name);
    await button(page, "Open a folder").click();
    const alert = page.locator(".welcome bk-alert");
    if (name === "AbortError") {
      assert.equal(await alert.count(), 0);
    } else {
      await alert.waitFor();
      assert.match(await alert.textContent(), /Allow access to the folder/);
    }
  }
  await done(page);
});

test("a folder with a model alone gets a draft; joined and saved it is in the folder", async () => {
  const page = await open();
  await folder(page, "side-table", { "side-table.glb": { url: "examples/side-table/side-table.glb" } });
  await page.getByText("The editor found this order").waitFor();
  assert.equal(valueOf(await text(page)).title, "Side table");
  const before = valueOf(await text(page)).steps;
  await row(page, 3).click();
  await button(page, "More for this step").click();
  await page.getByRole("menuitem", { name: /Join with the step before/ }).click();
  await page.getByRole("menuitem", { name: "Delete this step" }).waitFor({ state: "hidden" });
  await heading(page, `Step 2 of ${before.length - 1}`).waitFor();
  await page.keyboard.press("Control+s");
  await page.locator("bk-toast", { hasText: "Saved in side-table/guide.json" }).waitFor();
  const saved = await inFile(page);
  assert.equal(saved, await text(page));
  assert.equal(valueOf(saved).steps[1].moves.length, before[1].moves.length + before[2].moves.length);
  await done(page);
});

const steps = async (page) => valueOf(await text(page)).steps;
/** Where the start and the stops of the last step are. */
const nodes = async (page) => routeOf((await steps(page)).at(-1).moves[0]).nodes.map((n) => n.move);
/** Opens the movement of the picked part, where its start and stops can be taken hold of. */
async function movement(page) {
  await button(page, "Change its movement").click();
  await page.locator("guide-picture .node.start").waitFor();
  await still(page);
}
/** Until the camera and the handles stand still. */
const still = (page) =>
  page.waitForFunction(() => {
    const { x, y } = document.querySelector("guide-picture").renderRoot.querySelector(".node").getBoundingClientRect();
    const was = window.stood;
    window.stood = was && Math.hypot(x - was.x, y - was.y) < 0.5 ? was : { x, y, since: Date.now() };
    return Date.now() - window.stood.since > 300;
  });
/** Until the picture shows what the hand or a key has done: the handles are put in their places as it is drawn. */
const drawn = (page) => page.waitForFunction(() => !document.querySelector("guide-picture").picture.stale);
const centre = async (own) => {
  const b = await own.boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};

test("the start of a movement stays under the hand, and the guide is written once, when the hand lets go", async () => {
  const page = await open("?example=side-table");
  await ready(page);
  await row(page, 11).click();
  await movement(page);
  const was = await text(page);
  await page.evaluate(() => {
    const { work } = document.querySelector("guide-editor");
    const { change } = work;
    window.changes = 0;
    work.change = function (...all) {
      window.changes++;
      return change.apply(this, all);
    };
  });
  const start = page.locator("guide-picture .node.start");
  const at = await centre(start);
  const go = async (dx) => {
    await page.mouse.move(...at);
    await page.mouse.down();
    await page.mouse.move(at[0] + dx / 2, at[1], { steps: 4 });
    await page.mouse.move(at[0] + dx, at[1], { steps: 4 });
    await drawn(page);
  };
  await go(90);
  const held = await centre(start);
  assert.ok(Math.hypot(held[0] - at[0] - 90, held[1] - at[1]) < 9, `under the pointer: ${at} to ${held}`);
  assert.equal(await text(page), was);
  // Escape puts it back as if nothing had been.
  await page.keyboard.press("Escape");
  await page.mouse.up();
  assert.equal(await text(page), was);
  assert.equal(await page.evaluate(() => window.changes), 0);
  await drawn(page);
  assert.ok(Math.hypot(...(await centre(start)).map((x, k) => x - at[k])) < 1);

  await go(90);
  await page.mouse.up();
  assert.equal(await page.evaluate(() => window.changes), 1);
  const [before, after] = [routeOf(valueOf(was).steps[10].moves[0]).nodes.map((n) => n.move), await nodes(page)];
  assert.equal(after[0][2], before[0][2], "its height stays");
  assert.ok(Math.hypot(after[0][0] - before[0][0], after[0][1] - before[0][1]) > 5);
  assert.deepEqual(after.slice(1), before.slice(1), "the stops stay where they were");
  await button(page, "Undo").click();
  assert.equal(await text(page), was);
  await done(page);
});

test("a movement gets a stop, turns on its way, and loses the stop again, with the keys alone", async () => {
  const page = await open("?example=side-table");
  await ready(page);
  const key = (k) => page.keyboard.press(k);
  // In the list of steps, down to the last one.
  await row(page, 0).focus();
  await key("End");
  await key("Enter");
  await heading(page, "Step 11 of 11").waitFor();
  const move = async () => (await steps(page))[10].moves[0];
  const [[x, y, z], ...stops] = await nodes(page);
  await button(page, "Change its movement").focus();
  await key("Enter");
  await page.locator("guide-picture .node.start:focus").waitFor();
  await key("PageUp");
  assert.deepEqual(await nodes(page), [[x, y, z + 10], ...stops]);
  await key("Shift+PageDown");
  assert.deepEqual((await nodes(page))[0], [x, y, z + 9]);
  await button(page, "Add a stop after start").last().focus();
  await key("Enter");
  const stop = page.locator("guide-picture .node.stop").first();
  await page.locator('guide-picture .node.stop[aria-pressed="true"]').waitFor();
  assert.equal((await nodes(page)).length, stops.length + 2);
  await stop.focus();
  const was1 = (await nodes(page))[1];
  await key("ArrowRight");
  await key("r");
  const own = routeOf(await move()).nodes;
  assert.equal(Math.abs(own[1].degrees - own[2].degrees), 90);
  assert.equal(Math.hypot(...own[1].move.map((v, k) => v - was1[k])), 10);
  await page.locator("guide-picture .turns").first().waitFor();
  await stop.focus();
  await key("Delete");
  await page.waitForFunction((n) => document.querySelectorAll(".nodes bk-item").length === n, stops.length + 1);
  await key("Escape");
  await button(page, "Change its movement").waitFor();
  while (await button(page, "Undo").isEnabled()) {
    await key("Control+z");
  }
  assert.equal(await text(page), textOf("side-table"));
  // A step goes one place up, and comes back.
  const order = async () => (await steps(page)).map((s) => s.title);
  const was = await order();
  await button(page, "More for this step").focus();
  await key("Enter");
  await page.getByRole("menuitem", { name: "Move earlier" }).waitFor();
  await key("Enter");
  await heading(page, "Step 10 of 11").waitFor();
  assert.deepEqual(await order(), [...was.slice(0, 9), was[10], was[9]]);
  await key("Escape");
  await key("Control+z");
  assert.equal(await text(page), textOf("side-table"));
  await done(page);
});

test("a stop turns about another axis than the start, with the keys alone", async () => {
  const page = await open("?example=side-table");
  await ready(page);
  await page.evaluate(() => {
    const { work } = document.querySelector("guide-editor");
    const guide = JSON.parse(work.text);
    guide.steps[10].moves[0] = {
      what: "top",
      path: [
        [0, -500, 300],
        [0, 0, 300],
        [0, 0, 0],
      ],
    };
    return work.retype(JSON.stringify(guide, null, 2));
  });
  await row(page, 11).click();
  await heading(page, "Step 11 of 11").waitFor();
  const path = async () => valueOf(await text(page)).steps[10].moves[0].path;
  const press = async (name) => {
    await button(page, name).focus();
    await page.keyboard.press("Enter");
  };
  await press("Change its movement");
  await press("Turn 90°");
  assert.deepEqual((await path())[0].turn.axis, [0, 0, 1]);
  await page
    .getByRole("button", { name: /^Stop 1/ })
    .first()
    .focus();
  await page.keyboard.press("Enter");
  await press("Turn over 90°");
  const [start, stop, end] = await path();
  assert.deepEqual(start.turn.axis, [0, 0, 1], "the start stays");
  assert.equal(stop.turn.axis[2], 0, "the stop is turned over");
  assert.deepEqual(end, [0, 0, 0]);
  await done(page);
});

test("a movement that the editor cannot change says so and shows its place in the file", async () => {
  const page = await open("?example=esp32-sensor");
  await ready(page);
  const at = await page.evaluate(() => {
    const { work } = document.querySelector("guide-editor");
    return JSON.parse(work.text).steps.findIndex((s) => s.moves?.some((m) => m.wire));
  });
  assert.ok(at >= 0);
  await row(page, at + 1).click();
  await page.evaluate(() => {
    const { work } = document.querySelector("guide-editor");
    work.pick(work.members().find((m) => !m.what));
  });
  await page.getByText("The editor cannot change this movement.").waitFor();
  assert.equal(await button(page, "Change its movement").count(), 0);
  await button(page, "Show in guide.json").click();
  await page.locator("bk-input-text.json").waitFor();
  assert.equal(await text(page), textOf("esp32-sensor"));
  await done(page);
});

test("a browser that only reads folders opens one, drafts from a STEP file and saves as downloads", async () => {
  const dir = `${built}/picked/two-boxes`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/boxes.step`, BOXES);
  const page = await open();
  await page.evaluate(() => {
    window.showDirectoryPicker = undefined;
  });
  const choosing = page.waitForEvent("filechooser");
  await button(page, "Open a folder").click();
  await (await choosing).setFiles(dir);
  await ready(page);
  const guide = valueOf(await text(page));
  assert.equal(guide.model, "boxes.glb");
  assert.equal(guide.title, "Two boxes");
  const files = [];
  page.on("download", (d) => files.push(d.suggestedFilename()));
  await button(page, "Download").click();
  await page.locator("bk-toast", { hasText: "in your downloads" }).waitFor();
  assert.deepEqual(files.toSorted(), ["boxes.glb", "guide.json"]);
  await done(page);
});

test("a step is split, a part that is simply there comes in, and the camera is where the hand has turned it", async () => {
  const page = await open("?example=side-table");
  await ready(page);
  const step = async (i) => valueOf(await text(page)).steps[i];
  await row(page, 2).click();
  await heading(page, "Step 2 of 11").waitFor();
  const { moves } = await step(1);
  const rows = page.locator('bk-item-group[label="Movements"]');
  await rows.locator("bk-item").last().click();
  await page.getByRole("button", { name: /^More for (?!this)/ }).click();
  await page.getByRole("menuitem", { name: /Split the step here/ }).click();
  await heading(page, "Step 3 of 12").waitFor();
  assert.deepEqual([...(await step(1)).moves, ...(await step(2)).moves], moves);
  await button(page, "Undo").click();

  // Without the move that sets the top down it is simply there, and the page offers to bring it in.
  await row(page, 11).click();
  await heading(page, "Step 11 of 11").waitFor();
  const top = (await step(10)).moves[0].what;
  await page.evaluate(() => {
    const { work } = document.querySelector("guide-editor");
    const guide = JSON.parse(work.text);
    guide.steps[10].show = [...Object.keys(guide.parts), guide.steps[10].moves.shift().what].filter(
      (n, i, all) => all.indexOf(n) === i,
    );
    return work.retype(JSON.stringify(guide, null, 2));
  });
  await page.getByRole("button", { name: /appears without a movement/ }).click();
  await button(page, "Add a movement").click();
  const own = (await step(10)).moves[0];
  assert.equal(own.what, top);
  assert.ok(own.from.some((x) => x !== 0));

  const { view } = await step(10);
  await page.locator("guide-picture canvas").focus();
  await page.keyboard.press("ArrowLeft");
  await button(page, "Use the current view").click();
  assert.notEqual((await step(10)).view.turn, view?.turn);
  await done(page);
});

test("a picture of another size is drawn before the browser shows it", async () => {
  const page = await open("?example=shelf-hook");
  await ready(page);
  // The page never gets its next frame, as on a computer that is busy: what is drawn now is all there is.
  const drawn = await page.evaluate(async () => {
    const own = document.querySelector("guide-picture");
    const { picture } = own;
    const stage = own.shadowRoot.querySelector(".stage");
    // Told of a new size after the picture is, and before the browser shows that size.
    let told;
    const sized = new ResizeObserver(() => told());
    const size = () => new Promise((r) => (told = r));
    const first = size();
    sized.observe(stage);
    await first;
    cancelAnimationFrame(own.raf);
    const { drawn } = picture;
    let times = 0;
    picture.drawn = (over) => {
      times++;
      drawn(over);
    };
    const next = size();
    stage.style.height = "80%";
    await next;
    sized.disconnect();
    return times;
  });
  assert.ok(drawn > 0);
  await done(page);
});

test("the picture gets another size, and the view stays as the hand has turned it", async () => {
  const page = await open("?example=side-table");
  await ready(page);
  await row(page, 11).click();
  await heading(page, "Step 11 of 11").waitFor();
  const seen = () => page.evaluate(() => document.querySelector("guide-picture").seen());
  const tall = () =>
    page.evaluate(() => document.querySelector("guide-picture").renderRoot.querySelector(".stage").clientHeight);
  const until = (h) =>
    page.waitForFunction(
      (h) => document.querySelector("guide-picture").renderRoot.querySelector("canvas").clientHeight !== h,
      h,
    );
  await page.locator("guide-picture canvas").focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("+");
  const own = await seen();
  /** What fills the picture may change with the step, and with it what a zoom of 1 is. */
  const turned = async () => {
    const { turn, tilt } = await seen();
    assert.deepEqual([turn, tilt], [own.turn, own.tilt]);
  };
  let was = await tall();
  // Without a movement the bar under the picture is gone; with the first one it is there again.
  await page.evaluate(() => {
    const { work } = document.querySelector("guide-editor");
    const guide = JSON.parse(work.text);
    const { what } = guide.steps[10].moves.shift();
    guide.steps[10].show = [...new Set([...Object.keys(guide.parts), what])];
    return work.retype(JSON.stringify(guide, null, 2));
  });
  await until(was);
  await turned();
  was = await tall();
  await button(page, "Undo").click();
  await until(was);
  await turned();
  was = await tall();
  const last = await seen();
  await page.setViewportSize({ width: 1300, height: 820 });
  await until(was);
  assert.deepEqual(await seen(), last);
  await done(page);
});

test("the menu of a movement closes, also where its own click disables the item", async () => {
  const page = await open("?example=side-table");
  await ready(page);
  await row(page, 2).click();
  await heading(page, "Step 2 of 11").waitFor();
  // The first movement of the new step cannot be split off or moved earlier: both items are disabled at once.
  await page.locator('bk-item-group[label="Movements"] bk-item').last().click();
  await page.getByRole("button", { name: /^More for (?!this)/ }).click();
  await page.getByRole("menuitem", { name: /Split the step here/ }).click();
  await heading(page, "Step 3 of 12").waitFor();
  await page.getByRole("menuitem", { name: /Split the step here/ }).waitFor({ state: "hidden", timeout: 3000 });
  await done(page);
});

test("the menu of a step closes, also where joining makes it the first step", async () => {
  const page = await open("?example=side-table");
  await ready(page);
  await row(page, 2).click();
  await heading(page, "Step 2 of 11").waitFor();
  await button(page, "More for this step").click();
  await page.getByRole("menuitem", { name: /Join with the step before/ }).click();
  await heading(page, "Step 1 of 10").waitFor();
  await page.getByRole("menuitem", { name: "Delete this step" }).waitFor({ state: "hidden", timeout: 3000 });
  await done(page);
});

test("a step shows how it begins and how it ends, and the keys go from one to the other", async () => {
  const page = await open("?example=side-table");
  await ready(page);
  await row(page, 8).click();
  await heading(page, "Step 8 of 11").waitFor();
  const own = page.locator("guide-picture");
  const [start, end] = [own.getByRole("button", { name: /^Start/ }), own.getByRole("button", { name: /^End/ })];
  await start.locator("img").waitFor();
  await end.locator("img").waitFor();
  assert.match(await start.innerText(), /Step 7 ended here/);
  assert.match(await end.innerText(), /The next step starts here/);
  assert.notEqual(await start.locator("img").getAttribute("src"), await end.locator("img").getAttribute("src"));
  // Where the right side is seen: on the floor beside the left one, and on it.
  const at = () =>
    page.evaluate(() => {
      const own = document.querySelector("guide-picture");
      return own.picture.state(own.at, own.time).get("leg-front-right").box.min.x;
    });
  await start.focus();
  await page.keyboard.press("Enter");
  assert.equal(await start.getAttribute("aria-pressed"), "true");
  const lies = await at();
  await end.focus();
  await page.keyboard.press("Enter");
  assert.equal(await end.getAttribute("aria-pressed"), "true");
  assert.equal(await start.getAttribute("aria-pressed"), "false");
  assert.ok(Math.abs((await at()) - lies) > 100);
  // Every step of the list gets its picture, and another word draws none of them anew.
  await page.waitForFunction(() => document.querySelectorAll(".steps img.end").length === 11);
  const pictures = () => page.locator(".steps img.end").evaluateAll((all) => all.map((x) => x.src));
  const was = await pictures();
  await page.getByLabel("Title", { exact: true }).fill("On with it");
  await page.waitForFunction(() =>
    [...document.querySelector("guide-picture").thumbs.open].every((k) => !k.endsWith("built")),
  );
  assert.deepEqual(await pictures(), was);
  await done(page);
});

test("joined parts have a name over the picture and in the step, and going on finishes the step", async () => {
  const page = await open("?example=side-table");
  await ready(page);
  await row(page, 2).click();
  const names = page.locator("guide-picture .word.thing");
  await names.filter({ hasText: "Left side" }).waitFor();
  await names.filter({ hasText: "Right side" }).waitFor();
  await page.locator("guide-picture .state", { hasText: "All parts are joined" }).waitFor();
  await button(page, "Change the name Left side").focus();
  await page.keyboard.press("Enter");
  await page.getByLabel(/^Name of these 10 parts/).waitFor();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Left frame");
  await page.keyboard.press("Enter");
  await names.filter({ hasText: "Left frame" }).waitFor();
  assert.equal(valueOf(await text(page)).groups["left-side"].name, "Left frame");
  await button(page, "Next step").click();
  await heading(page, "Step 3 of 11").waitFor();
  await page.getByText("1 of 11 steps finished").waitFor();
  await row(page, 2).click();
  await page.locator("guide-picture .state", { hasText: "Step finished" }).waitFor();

  // A part that stops beside its place holds the step open.
  await page.evaluate(() => {
    const { work } = document.querySelector("guide-editor");
    const guide = JSON.parse(work.text);
    guide.steps[10].moves = [
      {
        what: "top",
        path: [
          [0, 0, 500],
          [0, 0, 200],
        ],
      },
    ];
    return work.retype(JSON.stringify(guide, null, 2));
  });
  await row(page, 11).click();
  await page.locator("guide-picture .state", { hasText: "Top is not joined yet" }).waitFor();
  await page.locator("guide-picture .word", { hasText: "Not joined yet" }).waitFor();
  await button(page, "Finish this step").click();
  await page.getByText("1 of 11 steps finished").waitFor();
  await done(page);
});

test("a right click names everything under the pointer, and a part from another step says where it comes in", async () => {
  const page = await open("?example=side-table");
  await ready(page);
  await row(page, 11).click();
  await movement(page);
  // The camera glides to the step first: only where the part stands still is it hit on a busy machine too.
  const spot = await page.waitForFunction(() => {
    const own = document.querySelector("guide-picture");
    const { box } = own.picture.state(own.at, own.time).get("top");
    const { x, y } = own.picture.project(box.min.clone().add(box.max).multiplyScalar(0.5));
    const before = window.spot;
    window.spot = { x, y, since: before && Math.hypot(x - before.x, y - before.y) < 0.5 ? before.since : Date.now() };
    return Date.now() - window.spot.since > 300 && [x, y];
  });
  const on = await spot.jsonValue();
  const menu = page.locator("guide-picture .under");
  // The same button moves the model, and then nothing is asked for.
  await page.mouse.move(...on);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(on[0] + 60, on[1] + 20, { steps: 4 });
  await page.mouse.move(...on, { steps: 4 });
  await page.mouse.move(on[0] + 12, on[1], { steps: 2 });
  await page.mouse.up({ button: "right" });
  await page.waitForTimeout(400);
  assert.equal(await menu.isVisible(), false);
  on[0] += 12;
  await page.mouse.click(...on, { button: "right" });
  await menu.getByRole("menuitem").first().waitFor();
  await menu.locator('bk-menu-item[description="in this step"]').first().waitFor();
  await menu.getByRole("menuitem").last().click();
  await page.waitForFunction(() => document.querySelector("guide-editor").work.step !== null);
  await done(page);
});

test("a hint is one line; open, the picture names both parts, and its button solves it", async () => {
  const page = await open();
  const guide = textOf("toy-harbour").replace(/("what": "Flag",\s*)"path": .*?\n {10}\]/s, '$1"from": [35, 0, 0]');
  await folder(page, "harbour", {
    "guide.json": { own: guide },
    "toy-harbour.glb": { url: "examples/toy-harbour/toy-harbour.glb" },
  });
  await row(page, 6).click();
  const hint = button(page, "Flag goes through Mast.");
  await hint.waitFor();
  const words = page.locator("guide-picture .word");
  assert.equal(await page.getByText("Mast is in the way.").count(), 0);
  await hint.click();
  await words.filter({ hasText: "Mast is in the way" }).waitFor();
  await words.filter({ hasText: /^Flag$/ }).waitFor();
  await button(page, "Move Flag in from the left").click();
  await hint.waitFor({ state: "hidden" });
  assert.deepEqual(valueOf(await text(page)).steps[5].moves[1].from, [-35, 0, 0]);
  await page.waitForFunction(() => !document.querySelector("guide-editor").work.looks);
  assert.equal(await page.locator(".hints").count(), 0);
  await done(page);
});

test("steps are dragged to another place, and parts go to another step, out of the guide and back", async () => {
  const page = await open("?example=side-table");
  await ready(page);
  const titles = async () => valueOf(await text(page)).steps.map((s) => s.title);
  const was = await titles();
  const handle = async (n) => {
    const own = await button(page, `Move step ${n}`).boundingBox();
    return [own.x + own.width / 2, own.y + own.height / 2];
  };
  const [from, to] = [await handle(4), await handle(5)];
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0], from[1] + 20, { steps: 3 });
  await page.mouse.move(to[0], to[1] + 12, { steps: 6 });
  await page.mouse.up();
  await page.waitForFunction((t) => document.querySelector("guide-editor").work.steps[3].title === t, was[4]);
  assert.deepEqual(await titles(), was.toSpliced(3, 2, was[4], was[3]));
  await button(page, "Undo").click();

  const moves = async (i) => valueOf(await text(page)).steps[i].moves?.length ?? 0;
  await row(page, 11).click();
  await heading(page, "Step 11 of 11").waitFor();
  const [ten, eleven] = [await moves(9), await moves(10)];
  await button(page, "Move to another step").click();
  await page.getByRole("menuitem", { name: /^10\. / }).click();
  await page.waitForFunction((n) => (document.querySelector("guide-editor").work.steps[9].moves?.length ?? 0) > n, ten);
  assert.equal(await moves(10), eleven - 1);
  await button(page, "Undo").click();
  await page.getByRole("button", { name: /^More for (?!this)/ }).click();
  await page.getByRole("menuitem", { name: /Remove from this step/ }).click();
  await page.waitForFunction(
    (n) => (document.querySelector("guide-editor").work.steps[10].moves?.length ?? 0) < n,
    eleven,
  );
  // It is in no step now, and comes back with a way of its own.
  await page.locator(".tile").first().focus();
  await page.keyboard.press("Enter");
  await button(page, "Put it here").click();
  await page.waitForFunction(
    (n) => (document.querySelector("guide-editor").work.steps[10].moves?.length ?? 0) === n,
    eleven,
  );
  const back = valueOf(await text(page)).steps[10].moves.at(-1);
  assert.ok(back.from.some((x) => x !== 0));
  await done(page);
});

/** How many parts are in no step. */
const loose = (page) => page.evaluate(() => document.querySelector("guide-editor").work.loose.length);
const left = (page, n) =>
  page.waitForFunction((n) => document.querySelector("guide-editor").work.loose.length === n, n);
const tile = (page, name) => page.locator(".tile", { hasText: name }).first();
const moves = async (page) => (valueOf(await text(page)).steps[0].moves ?? []).map((m) => m.what);
async function apart(page) {
  await ready(page);
  await button(page, "Start with no steps").click();
  await heading(page, "Step 1 of 1").waitFor();
  await page.getByText("Nothing is here yet. Take a part.").waitFor();
}

test("a guide is built from nothing with the keys alone: parts are laid down, joined, rolled over and stood up", async () => {
  const page = await open("?example=side-table");
  const { keyboard } = page;
  await apart(page);
  const all = await loose(page);
  const take = async (name) => {
    await tile(page, name).focus();
    await keyboard.press("Enter");
    await button(page, "Cancel").waitFor();
  };
  await take("Leg A");
  await button(page, "Lay it on the floor").click();
  await left(page, all - 1);
  // Escape puts a part back, and nothing is written.
  const before = await text(page);
  await take("Side rail");
  await page.getByText("Goes here").waitFor();
  await keyboard.press("Escape");
  await button(page, "Cancel").waitFor({ state: "detached" });
  assert.equal(await text(page), before);
  await take("Side rail");
  await keyboard.press("Enter");
  await left(page, all - 2);
  await page.getByText("All parts are joined").waitFor();
  const focused = await page.evaluate(() => document.activeElement.dataset.tile);
  assert.equal(focused, "Side rail", "the next equal part can be taken at once");
  const lies = await text(page);
  await button(page, "Lay on another side").click();
  await page.waitForFunction((t) => document.querySelector("guide-editor").work.text !== t, lies);
  assert.equal((await moves(page)).length, 2, "it lies on another side, and nothing new moves");
  await button(page, "Take it out").click();
  await left(page, all - 1);
  await button(page, "Undo").click();
  await left(page, all - 2);
  await take("moves as one");
  await keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("guide-editor").work.steps[0].moves.length === 3);
  assert.equal((await moves(page)).at(-1), "assembly-1");
  assert.equal(await button(page, "Lay on another side").count(), 0, "it stands in its place");
  await done(page);
});

test("equal parts follow the first one in one go, and a whole step is done again with the equal parts that are left", async () => {
  const page = await open("?example=side-table");
  await apart(page);
  const all = await loose(page);
  const take = async (name, how) => {
    await tile(page, name).focus();
    await page.keyboard.press("Enter");
    await button(page, how).click();
  };
  await take("Side rail", "Lay it on the floor");
  await take("Dowel", "Put it here");
  await left(page, all - 2);
  const one = await text(page);
  await button(page, "Same for 3 more").click();
  await left(page, all - 5);
  assert.equal(valueOf(await text(page)).steps[0].moves[1].again.length, 3);
  await button(page, "Undo").click();
  assert.equal(await text(page), one, "it was one change");
  await button(page, "Redo").click();
  await left(page, all - 5);
  await button(page, "Do the same with these 5 parts").click();
  await left(page, all - 10);
  await page.getByText("Assembly 2").first().waitFor();
  assert.equal(await page.locator(".again").count(), 0, "there is no third side");
  await done(page);
});

test("a part is pulled to a blue place with the pointer, and is written once, when the hand lets go", async () => {
  const page = await open("?example=side-table");
  const { mouse } = page;
  await apart(page);
  await tile(page, "Leg A").focus();
  await page.keyboard.press("Enter");
  await button(page, "Lay it on the floor").click();
  const all = await loose(page);
  const canvas = await page.locator("guide-picture canvas").boundingBox();
  const pull = async (name) => {
    const own = await tile(page, name).boundingBox();
    await mouse.move(own.x + 20, own.y + 20);
    await mouse.down();
    await mouse.move(canvas.x + 60, canvas.y + 120, { steps: 5 });
  };
  /** Where the first place is in the window. */
  const spot = () =>
    page.evaluate(() => {
      const { hand } = document.querySelector("guide-picture");
      const was = hand.pick;
      hand.pick = 0;
      const { x, y } = hand.spot();
      hand.pick = was;
      return [x, y];
    });
  const before = await text(page);
  // Let go outside of the picture it goes back.
  await pull("Side rail");
  await mouse.move(canvas.x - 100, canvas.y + 200, { steps: 3 });
  await mouse.up();
  await button(page, "Cancel").waitFor({ state: "detached" });
  assert.equal(await text(page), before);

  await pull("Side rail");
  const [x, y] = await spot();
  await mouse.move(x + 12, y + 6, { steps: 4 });
  await page.getByText("Let go: it goes in here").waitFor();
  assert.equal(await text(page), before, "nothing is written while the hand has it");
  await mouse.up();
  await left(page, all - 1);
  assert.deepEqual(await moves(page), ["leg-front-left", "side-rail-left"]);
  await button(page, "Undo").click();
  assert.equal(await text(page), before, "it was one change");

  // Pressed and let go, the part waits, and a press on the place puts it there.
  await tile(page, "Side rail").click();
  await page.getByText("Bring it to a blue place").waitFor();
  await mouse.click(...(await spot()));
  await left(page, all - 1);
  await done(page);
});

test("words are typed into the text; a title is never empty, and undo works in the field", async () => {
  const page = await open("?example=shelf-hook");
  await ready(page);
  await row(page, 1).click();
  const title = page.getByLabel("Title", { exact: true });
  const was = await title.inputValue();
  await title.fill("Screw it on");
  assert.equal(valueOf(await text(page)).steps[0].title, "Screw it on");
  await title.fill("");
  await page.getByText("Enter a text").waitFor();
  assert.equal(valueOf(await text(page)).steps[0].title, "Screw it on");
  await title.blur();
  assert.equal(await title.inputValue(), "Screw it on");
  await title.focus();
  await page.keyboard.press("Control+z");
  assert.equal(await title.inputValue(), was);
  await button(page, "Add a tip").click();
  await page.getByLabel("Tip", { exact: true }).fill("Slowly");
  assert.deepEqual(valueOf(await text(page)).steps[0].notes.at(-1), { text: "Slowly", kind: "tip" });
  await done(page);
});

test("a file changed by another program is taken over, or asked about; nothing is lost silently", async () => {
  const page = await open();
  await folder(page, "hook", HOOK(textOf("shelf-hook")));
  const write = (t) => page.evaluate((x) => window.write("guide.json", x), t);
  const title = page.getByLabel("Title");
  await write(textOf("shelf-hook").replace('"Shelf Hook"', '"Theirs"'));
  await page.locator("bk-toast", { hasText: "You see the new version" }).waitFor();
  assert.equal(await title.inputValue(), "Theirs");
  await title.fill("Mine");
  const other = textOf("shelf-hook").replace('"Shelf Hook"', '"Theirs again"');
  await write(other);
  await page.keyboard.press("Control+s");
  await button(page, "Keep my changes").waitFor();
  assert.equal(await inFile(page), other);
  await button(page, "Use the file").click();
  await page.waitForFunction(() => /Theirs again/.test(document.querySelector("guide-editor").work.text));
  await button(page, "Undo").click();
  assert.equal(await title.inputValue(), "Mine");
  await page.keyboard.press("Control+s");
  await page.waitForFunction(async () => /"Mine"/.test(await window.read()));
  await done(page);
});

test("a movement in the hand is let go when another program changes the guide", async () => {
  const page = await open();
  await folder(page, "hook-held", HOOK(textOf("shelf-hook")));
  await row(page, 1).click();
  await movement(page);
  const [x, y] = await centre(page.locator("guide-picture .node.start"));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y, { steps: 4 });
  assert.equal(await page.evaluate(() => document.querySelector("guide-picture").handles.held), true);
  const guide = valueOf(textOf("shelf-hook"));
  const { moves } = guide.steps[0];
  [moves[0], moves[1]] = [moves[1], moves[0]];
  const theirs = JSON.stringify(guide, null, 2);
  await page.evaluate((t) => window.write("guide.json", t), theirs);
  await page.locator("bk-toast", { hasText: "You see the new version" }).waitFor();
  await page.mouse.move(x + 80, y, { steps: 2 });
  await page.mouse.up();
  assert.equal(await text(page), theirs);
  await done(page);
});

test("a folder that cannot be opened is named while a guide is open", async () => {
  const page = await open();
  await folder(page, "hook-kept", HOOK(textOf("shelf-hook")));
  const was = await text(page);
  await page.evaluate(async () => {
    const own = window.showDirectoryPicker;
    const root = await navigator.storage.getDirectory();
    const empty = await root.getDirectoryHandle("nothing-here", { create: true });
    window.showDirectoryPicker = async () => {
      window.showDirectoryPicker = own;
      return empty;
    };
  });
  await button(page, "More").click();
  await page.getByRole("menuitem", { name: "Open another folder" }).click();
  await page.locator("bk-toast", { hasText: "nothing-here" }).waitFor();
  assert.equal(await text(page), was);
  await done(page);
});

test("saving replaces a file that nobody can read, also without a change", async () => {
  const page = await open();
  await folder(page, "hook-broken", HOOK(textOf("shelf-hook")));
  const was = await text(page);
  const banner = page.locator('bk-alert[slot="banner"]');
  await page.evaluate(() => window.write("guide.json", "{ "));
  await banner.waitFor();
  await button(page, "Save").click();
  await page.locator("bk-toast", { hasText: "Saved in" }).waitFor();
  assert.equal(await inFile(page), was);
  await banner.waitFor({ state: "detached" });
  await done(page);
});

test("the text can be changed by hand; what cannot be read is said and waits", async () => {
  const page = await open("?example=shelf-hook");
  await ready(page);
  await row(page, 2).click();
  await page.getByRole("radio", { name: "guide.json" }).click();
  const field = page.locator(".json textarea");
  const was = await field.inputValue();
  assert.equal(JSON.parse(was).title, valueOf(textOf("shelf-hook")).steps[1].title);
  await field.fill(was.replace("{", "{ nonsense"));
  await field.blur();
  await button(page, "Discard this change").waitFor();
  assert.equal(await text(page), textOf("shelf-hook"));
  await field.fill(was.replace(JSON.parse(was).title, "By hand"));
  await field.blur();
  await page.waitForFunction(() => /By hand/.test(document.querySelector("guide-editor").work.text));
  await done(page);
});

/** The shelf hook in English and German, laid out as a person would. */
const spoken = (eol = "\n") => {
  const guide = valueOf(textOf("shelf-hook"));
  guide.title = { en: "Shelf hook", de: "Haken" };
  guide.steps.forEach((s, i) => {
    s.title = { en: `Step ${i + 1}`, de: `Schritt ${i + 1}` };
    s.text = { en: "Screw it on.", de: "Schraube es fest." };
  });
  return JSON.stringify(guide, null, 2).replaceAll("\n", eol);
};
/** A redraw as it comes when the hints are ready or a small picture is drawn. */
const redraw = (page) =>
  page.evaluate(async () => {
    const editor = document.querySelector("guide-editor");
    editor.requestUpdate();
    await editor.updateComplete;
  });
/** Until the file is as it should be. */
async function filed(page, right) {
  const end = Date.now() + 10000;
  while (!right(await inFile(page))) {
    assert.ok(Date.now() < end, "the file was not written");
    await page.waitForTimeout(50);
  }
}
const showText = (page) => page.getByRole("radio", { name: "guide.json" }).click();
const state = (page, name) => page.locator("bk-shell-app .file", { hasText: name }).waitFor();

test("a text in two languages is written anew in one of them, and the other never gets into the field", async () => {
  const page = await open();
  await folder(page, "hook", HOOK(spoken()));
  await row(page, 1).click();
  const field = page.getByLabel("Instruction", { exact: true });
  await field.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await redraw(page);
  assert.equal(await field.inputValue(), "");
  await page.keyboard.type("New");
  assert.equal(await field.inputValue(), "New");
  assert.deepEqual((await steps(page))[0].text, { en: "New", de: "Schraube es fest." });
  // Emptied by mistake: the words come back, and nothing else is undone.
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await page.keyboard.press("Control+z");
  assert.equal(await field.inputValue(), "New");
  assert.equal((await steps(page))[0].text.en, "New");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  assert.equal((await steps(page))[0].text.en, "New");
  await field.blur();
  assert.deepEqual((await steps(page))[0].text, { de: "Schraube es fest." });
  await redraw(page);
  assert.equal(await field.inputValue(), "");
  assert.equal(await field.getAttribute("placeholder"), "Schraube es fest.");
  await done(page);
});

test("a redraw takes no letters from a name or from guide.json, and undo in a name is the field's own", async () => {
  const page = await open();
  await folder(page, "hook", HOOK(spoken()));
  const title = page.getByLabel("Title", { exact: true });
  await title.fill("Changed before");
  await title.blur();
  const name = page.getByRole("textbox", { name: /^Name of / }).first();
  const was = await name.inputValue();
  await name.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" on");
  await redraw(page);
  await page.keyboard.type("e");
  assert.equal(await name.inputValue(), `${was} one`);
  await page.keyboard.press("Control+z");
  assert.equal(valueOf(await text(page)).title.en, "Changed before");
  await name.fill(`${was} two`);
  await name.press("Enter");
  await page.locator(`bk-input-text[aria-label="Name of ${was} two"]`).waitFor();
  assert.match(await text(page), new RegExp(`${was} two`));

  await row(page, 1).click();
  await showText(page);
  const json = page.locator(".json textarea");
  const old = await json.inputValue();
  const at = old.indexOf("Screw it on.");
  await json.focus();
  await json.evaluate((own, at) => own.setSelectionRange(at, at), at);
  await page.keyboard.type("Now ");
  await redraw(page);
  await page.keyboard.type("go: ");
  assert.equal(await json.inputValue(), old.replace("Screw it on.", "Now go: Screw it on."));
  await json.blur();
  await page.waitForFunction(() => /Now go: Screw/.test(document.querySelector("guide-editor").work.text));
  await done(page);
});

test("saving takes over what is typed in guide.json first; what cannot be read is not called saved", async () => {
  const page = await open();
  await folder(page, "hook", HOOK(spoken()));
  await row(page, 1).click();
  await showText(page);
  const json = page.locator(".json textarea");
  const old = await json.inputValue();
  await json.fill(old.replace("Screw it on.", "By hand."));
  await state(page, "Not saved");
  await page.keyboard.press("Control+s");
  await filed(page, (t) => t.includes("By hand."));
  await state(page, "· Saved");
  // Back to what the field had at first: the browser itself does not call that a change.
  await json.fill(old);
  await json.blur();
  await page.waitForFunction(() => !/By hand\./.test(document.querySelector("guide-editor").work.text));
  await page.keyboard.press("Control+s");
  await filed(page, (t) => !t.includes("By hand."));
  const file = await inFile(page);
  await json.fill(old.replace("{", "{ nonsense"));
  await page.keyboard.press("Control+s");
  await page.locator("bk-toast", { hasText: "Not saved" }).waitFor();
  await state(page, "Not saved");
  assert.equal(await inFile(page), file);
  await done(page);
});

test("a text of guide.json that cannot be read is said and waits, also while another step is looked at", async () => {
  const page = await open();
  await folder(page, "hook", HOOK(spoken()));
  await row(page, 1).click();
  await showText(page);
  const json = page.locator(".json textarea");
  const wrong = (await json.inputValue()).replace("Screw it on.", "A long edit.").replace(/\}$/, "");
  await json.fill(wrong);
  await row(page, 2).click();
  await heading(page, "Step 2 of 2").waitFor();
  await page.locator("bk-toast", { hasText: "step 1" }).waitFor();
  assert.doesNotMatch(await json.inputValue(), /A long edit/);
  await state(page, "Not saved");
  await row(page, 1).click();
  await heading(page, "Step 1 of 2").waitFor();
  assert.equal(await json.inputValue(), wrong);
  await button(page, "Discard this change").waitFor();
  await json.fill(`${wrong}}`);
  await json.blur();
  await page.waitForFunction(() => /A long edit/.test(document.querySelector("guide-editor").work.text));
  await button(page, "Discard this change").waitFor({ state: "hidden" });
  await done(page);
});

test("a word changed in guide.json leaves the line ends of the file as they are", async () => {
  const page = await open();
  const own = spoken("\r\n");
  await folder(page, "hook", HOOK(own));
  await row(page, 1).click();
  await showText(page);
  const json = page.locator(".json textarea");
  await json.fill((await json.inputValue()).replace("Screw it on.", "By hand."));
  await json.blur();
  await page.waitForFunction(() => /By hand/.test(document.querySelector("guide-editor").work.text));
  assert.equal(await text(page), own.replace("Screw it on.", "By hand."));
  await done(page);
});

test("in a window of middle width the steps and the step take turns beside the picture", async () => {
  const page = await open("?example=shelf-hook", { width: 800, height: 700 });
  await ready(page);
  await heading(page, "The whole guide").waitFor();
  assert.equal(await page.locator(".steps").count(), 0);
  await button(page, "Steps").click();
  await row(page, 2).click();
  await heading(page, "Step 2 of 2").waitFor();
  const [picture, step] = [
    await page.locator("guide-picture").boundingBox(),
    await page.locator("bk-panel").boundingBox(),
  ];
  assert.ok(picture.width > 300 && step.x >= picture.x + picture.width, "both have their room");
  await done(page);
});

test("in a narrow window it says so, keeps the work and shows the guide", async () => {
  const page = await open("?example=shelf-hook");
  await ready(page);
  await page.getByLabel("Title").fill("Kept");
  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByText("This window is too narrow").waitFor();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(wide <= 390, `${wide} pixels`);
  await button(page, "Show the guide").click();
  await page.locator("assembly-guide canvas").waitFor();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1024, height: 768 });
  await ready(page);
  assert.equal(await page.getByLabel("Title").inputValue(), "Kept");
  await done(page);
});
