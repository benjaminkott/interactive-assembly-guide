/** The guide as text, in a browser that cannot show the picture. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { bilingual, launch, PATIENCE, root, singlePages } from "./browser.mjs";

const { dir, urls, pack } = singlePages("as-text");
let browser;
before(async () => {
  pack("toy-harbour");
  pack("key-rail");
  pack("hook", bilingual(dir));
  browser = await launch(["--disable-gpu", "--disable-3d-apis"]);
});
after(() => browser?.close());

/** Opens a page and waits for the text, or for what else is to be there. */
async function open(name, { hash = "", wait = ".as-text", ...options } = {}) {
  const page = await browser.newPage({ locale: "en-GB", ...options });
  page.setDefaultTimeout(PATIENCE);
  const thrown = [];
  page.on("pageerror", (e) => thrown.push(e.message));
  await page.goto(urls[name] + hash);
  const guide = page.locator("assembly-guide");
  await guide.locator(wait).waitFor();
  assert.equal(await page.evaluate(() => document.createElement("canvas").getContext("webgl2")), null, "no WebGL here");
  return { page, guide, thrown };
}
const plain = (all) => all.map((s) => s.replace(/\s+/g, " ").trim());
const texts = async (guide, what) => plain(await guide.locator(what).allTextContents());
const titles = (guide) => texts(guide, ".steps h4 > span:last-child");

test("one sentence in the reader's language stands over the guide, and there is no picture", async () => {
  for (const [locale, sentence, title, step] of [
    [
      "en-GB",
      "This browser cannot show the 3D picture, so here are the steps as text.",
      "Shelf Hook",
      "Lock the hook in place",
    ],
    [
      "de-DE",
      "Dieser Browser kann das 3D-Bild nicht zeigen, darum stehen die Schritte hier als Text.",
      "Regalhaken",
      "Haken eindrehen",
    ],
  ]) {
    const { page, guide, thrown } = await open("hook", { locale });
    assert.equal((await texts(guide, "bk-alert"))[0], sentence);
    assert.deepEqual(await texts(guide, "h2"), [title]);
    assert.equal((await titles(guide)).at(-1), step);
    assert.equal(await guide.locator("canvas").count(), 0);
    assert.equal(await guide.locator("[role=alert].state").count(), 0);
    assert.deepEqual(thrown, []);
    await page.close();
  }
});

test("a guide with chapters has all its steps, each with its title and text, in their order", async () => {
  const { steps } = JSON.parse(readFileSync(join(root, "examples/toy-harbour/guide.json"), "utf8"));
  const own = steps.filter((s) => !/round/i.test(s.title));
  assert.equal(own.length, steps.length - 1, "one step is for the other roof");
  const { page, guide } = await open("toy-harbour", { viewport: { width: 390, height: 844 } });
  assert.deepEqual(await titles(guide), plain(own.map((s) => s.title)));
  assert.deepEqual(await texts(guide, ".steps li > div > .text"), plain(own.map((s) => s.text ?? "")));
  const chapters = own.filter((s) => s.chapter).map((s, i) => `${i + 1} ${s.chapter.title}`);
  assert.deepEqual((await texts(guide, "h3.part")).slice(0, -1), chapters);
  const [wide, room] = await guide.locator(".as-text").evaluate((e) => [e.scrollWidth, e.clientWidth]);
  assert.ok(wide <= room, "nothing is cut off at the side");
  await page.close();
});

test("another way changes the steps and the parts", async () => {
  const { page, guide, thrown } = await open("key-rail");
  const parts = () => texts(guide, ".list li");
  const has = (all, what) => all.some((s) => s.startsWith(what));
  assert.ok((await titles(guide)).includes("Screw the rail on"));
  assert.ok(has(await parts(), "Screw 4"));
  assert.ok(!has(await parts(), "Adhesive strip"));
  const strips = guide.getByRole("button", { name: /^Adhesive strips/ });
  await strips.click();
  await guide.locator("h4", { hasText: "Stick the strips on" }).waitFor();
  assert.equal(await strips.getAttribute("aria-pressed"), "true");
  assert.ok(!(await titles(guide)).includes("Screw the rail on"));
  assert.ok(!has(await parts(), "Screw 4"));
  assert.ok(has(await parts(), "Adhesive strip"));
  await guide.getByRole("button", { name: "Leave it out" }).click();
  await guide.locator("h4", { hasText: "Set the tray on the rail" }).waitFor({ state: "detached" });
  assert.ok(!has(await parts(), "Letter tray"));
  assert.deepEqual(thrown, []);
  await page.close();
});

test("the text is that of the size the page asks for", async () => {
  // A page in one file holds one size alone; this guide needs no files beside it.
  const sizes = readFileSync(join(root, "site/demos/sizes/guide.json"), "utf8");
  const { page, guide } = await open("key-rail");
  await guide.evaluate(
    (g, src) => {
      g.src = src;
    },
    `data:application/json,${encodeURIComponent(sizes)}`,
  );
  for (const [variant, pegs] of [
    ["long", 5],
    ["short", 3],
  ]) {
    await guide.evaluate((g, variant) => g.setAttribute("variant", variant), variant);
    await guide.locator(".list li", { hasText: `Peg ×\u00a0${pegs}` }).waitFor();
    assert.match((await texts(guide, ".needed")).at(-1), new RegExp(`Peg × ${pegs} `));
  }
  await page.close();
});

test("the address of a step and the arrow keys raise no error and leave the text as it is", async () => {
  const { page, guide, thrown } = await open("key-rail", { hash: "#step-3" });
  const all = await titles(guide);
  await guide.locator(".as-text").focus();
  for (const key of ["ArrowRight", "ArrowLeft", "b"]) {
    await page.keyboard.press(key);
  }
  await page.evaluate(() => {
    location.hash = "#step-2";
  });
  await guide.evaluate(async (g) => {
    g.next();
    await g.updateComplete;
    g.previous();
    await g.updateComplete;
  });
  assert.deepEqual(await titles(guide), all);
  assert.equal(await guide.locator(".as-text").count(), 1);
  assert.deepEqual(thrown, []);
  await page.close();
});

test("a broken guide says what is wrong with it, as with a picture", async () => {
  const { page, guide } = await open("key-rail");
  await guide.evaluate((g) => {
    const guide = { format: "assembly-guide", version: 1, title: "Broken", parts: {}, steps: [] };
    g.src = `data:application/json,${encodeURIComponent(JSON.stringify(guide))}`;
  });
  await guide.locator(".state[role=alert]").waitFor();
  const [said] = await texts(guide, ".problems");
  assert.match(said, /steps/);
  assert.doesNotMatch(said, /WebGL/);
  assert.equal(await guide.locator(".as-text").count(), 0);
  await page.close();
});

test("a player that shows the picture alone says that there is none", async () => {
  const { page, guide } = await open("key-rail");
  await guide.evaluate((g) => {
    const { src } = g;
    g.src = null;
    g.bare = true;
    return g.updateComplete.then(() => {
      g.src = src;
    });
  });
  await guide.locator(".state[role=alert]").waitFor();
  assert.match((await texts(guide, ".problems"))[0], /WebGL/);
  assert.equal(await guide.locator(".as-text").count(), 0);
  await assert.rejects(
    guide.evaluate((g) => g.ready()),
    /WebGL/,
  );
  await page.close();
});
