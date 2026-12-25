/** The player without a mouse, and what the browser tells a screen reader about it. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-keys-"));
const WIDE = [1200, 750];
const PHONE = [390, 844];
let browser;
const urls = {};
before(async () => {
  for (const name of ["side-table", "toy-harbour", "key-rail"]) {
    const file = join(dir, `${name}.html`);
    const folder = join(root, "examples", name);
    const r = spawnSync(process.execPath, [join(root, "dist/cli.js"), "build", folder, "--single", file], {
      encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stderr);
    urls[name] = `file://${file}`;
  }
  const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  browser = await chromium.launch({ channel: "chrome", args });
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true });
});
async function open(name, [width, height], hash = "", options = {}) {
  const page = await browser.newPage({
    viewport: { width, height },
    locale: "en-GB",
    reducedMotion: "reduce",
    ...options,
  });
  page.setDefaultTimeout(process.env.CI ? 30000 : 10000);
  await page.goto(`${urls[name]}${hash}`);
  const guide = page.locator("assembly-guide").first();
  await guide.locator("canvas").first().waitFor();
  await guide.evaluate(async (g) => {
    g.exports = true;
    await g.ready();
  });
  const press = async (...keys) => {
    for (const key of keys) {
      await page.keyboard.press(key);
      await guide.evaluate((g) => g.updateComplete);
    }
  };
  return { page, guide, press, focus: () => focused(guide) };
}
/** What has the focus: its name, whether it is seen with a ring, and what lies on it. */
const focused = (guide) =>
  guide.evaluate(async (g) => {
    await g.updateComplete;
    await new Promise((r) => setTimeout(r, 60));
    const outer = g.renderRoot.activeElement;
    if (!outer) {
      return { name: "" };
    }
    let el = outer;
    while (el.shadowRoot?.activeElement) {
      el = el.shadowRoot.activeElement;
    }
    const name = outer.matches("canvas")
      ? "model"
      : outer.matches("bk-segmented-item, bk-segmented")
        ? "switch"
        : outer.closest(".along")
          ? "download"
          : outer.matches(".bar bk-button")
            ? "play"
            : outer.matches("bk-input-slider")
              ? "slider"
              : outer.matches(".nav bk-button:not(.next)")
                ? "back"
                : outer.className.split(" ")[0];
    const ringed = [el, ...el.querySelectorAll("*"), ...(el.parentElement?.children ?? [])].some((e) =>
      [null, "::before", "::after"].some((pseudo) => {
        const s = getComputedStyle(e, pseudo);
        return (
          (s.outlineStyle !== "none" && Number.parseFloat(s.outlineWidth) > 0) || s.boxShadow.includes("0px 0px 0px")
        );
      }),
    );
    const box = el.getBoundingClientRect();
    return {
      name,
      row: outer.querySelector(".called, b")?.textContent,
      shown: el.matches(":focus-visible") && ringed && el.checkVisibility({ visibilityProperty: true }),
      inside: box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight,
    };
  });
/** The stops of the tab key from the start of the page. */
async function stops({ page, press, focus }) {
  await page.evaluate(() => {
    const start = document.createElement("button");
    document.body.prepend(start);
    start.focus();
    start.addEventListener("blur", () => start.remove(), { once: true });
  });
  const names = [];
  for (let i = 0; i < 20; i++) {
    await press("Tab");
    const at = await focus();
    if (!at.name) {
      break;
    }
    assert.ok(at.shown && at.inside, `the focus is not seen: ${JSON.stringify(at)}`);
    if (names.at(-1) !== at.name) {
      names.push(at.name);
    }
  }
  return names;
}
/** All that a screen reader finds, in its order: "button Next". */
async function tree(page) {
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send("Accessibility.getFullAXTree");
  await session.detach();
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const out = [];
  const walk = (n) => {
    if (!n.ignored && n.role && !["InlineTextBox", "generic", "none"].includes(n.role.value)) {
      const on = n.properties?.some((p) => ["checked", "pressed"].includes(p.name) && p.value.value === "true");
      out.push(`${n.role.value} ${n.name?.value ?? ""}${on ? " *" : ""}`.trim());
    }
    for (const id of n.childIds ?? []) {
      walk(byId.get(id));
    }
  };
  walk(nodes[0]);
  return out;
}

test("the stops of the tab key follow what one sees, each with a ring, wide and on a phone", async () => {
  const words = ["play", "above", "slider"];
  const under = ["tile", "back", "next"];
  const seen = {};
  for (const [where, size] of [
    ["wide", WIDE],
    ["phone", PHONE],
  ]) {
    const own = await open("toy-harbour", size, "#chapter-2-step-2");
    seen[where] = await stops(own);
    await own.page.getByRole("radio", { name: "All steps" }).click();
    seen[`${where}, list`] = await stops(own);
    await own.page.close();
    const asked = await open("key-rail", size, "#step-2");
    seen[`${where}, question`] = (await stops(asked)).filter((n) => n !== "body");
    await asked.page.close();
  }
  const top = ["switch", "download"];
  assert.deepEqual(seen, {
    wide: ["model", ...words, ...top, ...under],
    "wide, list": ["model", ...words, ...top, "row", "back", "next"],
    "wide, question": ["model", "way", ...top, "back"],
    phone: [...top, "model", ...words, ...under],
    "phone, list": [...top, "row", "back", "next"],
    "phone, question": [...top, "model", "way", "back"],
  });
});

for (const [where, size] of [
  ["wide", WIDE],
  ["on a phone", PHONE],
]) {
  test(`${where}, the list is one stop that begins at the current step, and its keys leave the page alone`, async () => {
    const { page, guide, press, focus } = await open("toy-harbour", size, "#chapter-2-step-2");
    const step = await guide.evaluate((g) => g.step);
    await page.getByRole("radio", { name: "Guide" }).focus();
    await press("ArrowRight", "Tab", "Tab");
    const row = async () => (await focus()).row;
    assert.equal(await row(), "Put the roof on the cabin");
    await press("ArrowUp", "ArrowUp");
    assert.equal(await row(), "The boat");
    // Under the chapter's name that stays at the top no row is hidden.
    for (let i = 0; i < 4; i++) {
      await press("ArrowUp");
      const free = await guide.evaluate((g) => {
        const r = g.renderRoot.activeElement.getBoundingClientRect();
        const at = g.renderRoot.elementFromPoint(r.left + 40, r.top + 4);
        return g.renderRoot.activeElement.contains(at);
      });
      assert.ok(free, `row ${i} is covered: ${await row()}`);
    }
    await press("Home", "ArrowUp");
    assert.equal(await row(), "What you need");
    await press("End", "ArrowDown");
    assert.equal(await row(), "The harbour is open");
    await press("ArrowLeft", "ArrowRight", "b");
    assert.deepEqual(await guide.evaluate((g) => [g.step, g.listing]), [step, true]);
    // Out and in again, the reader is where they were.
    await press("Tab", "Shift+Tab");
    assert.equal(await row(), "The harbour is open");
    await press("Home", "ArrowDown", "ArrowDown", "Enter");
    assert.equal(await guide.locator("h2").textContent(), "Set the quay on the water");
    const at = await focus();
    assert.ok(at.name === "next" && at.shown, JSON.stringify(at));
    await press("ArrowRight");
    assert.equal(await guide.locator("h2").textContent(), "Hang the ladder on");
    await page.close();
  });
  test(`${where}, a guide is gone through by keys alone, and the focus is never lost`, async () => {
    const { page, guide, press, focus } = await open("key-rail", size);
    await guide.locator(".next").evaluate((b) => b.focus());
    await press("Enter", "Enter");
    // The question has come; a second press takes no way.
    let at = await focus();
    assert.ok(at.name === "ways" && at.shown, JSON.stringify(at));
    await press("Enter");
    assert.equal((await focus()).name, "ways");
    await press("Tab", "Tab", "Enter");
    await guide.locator("h2", { hasText: "Stick the strips on" }).waitFor();
    at = await focus();
    assert.ok(at.name === "next" && at.shown, JSON.stringify(at));
    for (let i = 0; i < 9 && !(await guide.evaluate((g) => g.step > g.count)); i++) {
      if ((await focus()).name === "ways") {
        await press("Tab");
      }
      await press("Enter");
      at = await focus();
      assert.ok(at.name && at.shown, JSON.stringify(at));
    }
    assert.ok(await guide.evaluate((g) => g.step > g.count));
    // Back to the first page, where Back is turned off.
    await guide
      .locator(".nav bk-button")
      .first()
      .evaluate((b) => b.focus());
    for (let i = 0; i < 9 && (await guide.evaluate((g) => g.step > 0)); i++) {
      if ((await focus()).name === "ways") {
        await guide
          .locator(".nav bk-button")
          .first()
          .evaluate((b) => b.focus());
      }
      await press("Enter");
      assert.ok((await focus()).name);
    }
    assert.equal(await guide.evaluate((g) => g.step), 0);
    assert.equal((await focus()).name, "next");
    await page.close();
  });
}

test("a player that changes its size keeps the focus, or gives it to what is seen", async () => {
  const { page, guide, focus } = await open("toy-harbour", WIDE, "#chapter-2-step-2");
  const [phone, low, wide] = [PHONE, [360, 480], WIDE].map(([width, height]) => ({ width, height }));
  for (const [selector, size, expected] of [
    [".bar bk-button", phone, "play"],
    [".above", wide, "above"],
    [".above", low, "next"],
    ["bk-input-slider", wide, "slider"],
  ]) {
    await guide
      .locator(selector)
      .first()
      .evaluate((e) => e.focus());
    await page.setViewportSize(size);
    await page.waitForTimeout(150);
    assert.equal((await focus()).name, expected, `${selector} at ${size.width}`);
  }
  // The switch goes to another place in the order.
  await page.getByRole("radio", { name: "All steps" }).click();
  for (const size of [phone, wide]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(150);
    assert.equal((await focus()).name, "switch", `${size.width}`);
  }
  await guide.locator(".along > [slot=trigger]").evaluate((e) => e.focus());
  await page.setViewportSize(phone);
  await page.waitForTimeout(150);
  assert.equal((await focus()).name, "download");
  await page.setViewportSize(wide);
  await page.waitForTimeout(150);
  await guide.locator(".bar bk-button").evaluate((e) => e.focus());
  await page.setViewportSize(phone);
  await page.waitForTimeout(150);
  const at = await focus();
  assert.deepEqual([at.name, at.row], ["row", "Put the roof on the cabin"]);
  await page.close();
});

test("a screen reader finds step, title, switch and slider once, and the live words say the page", async () => {
  const { page, guide } = await open("side-table", WIDE, "#step-8");
  let all = await tree(page);
  const count = (what) => all.filter((n) => n === what).length;
  assert.equal(count("heading Put the right side on"), 1, all.join("\n"));
  assert.equal(count("StaticText Step 8 of 11"), 1);
  assert.equal(all.filter((n) => /8 \/|\/ 11/.test(n)).length, 0);
  // The slider stands for the piece of the step that is on.
  assert.equal(all.filter((n) => n.startsWith("button 8:")).length, 0);
  assert.equal(count("radio Guide *"), 1);
  assert.equal(count("radio All steps"), 1);
  assert.equal(count("slider Position in this step"), 1);
  await guide.evaluate((g) => g.seek(0.4));
  await guide.evaluate((g) => g.updateComplete);
  await page.waitForTimeout(100);
  const text = () => guide.evaluate((g) => g.renderRoot.querySelector("bk-input-slider").control.ariaValueText);
  assert.match(await text(), /^\d+ %$/);
  const live = await guide.locator(".now").evaluate((n) => [n.ariaLive, n.ariaAtomic]);
  assert.deepEqual(live, ["polite", "true"]);
  await guide.locator(".next").click();
  all = await tree(page);
  assert.equal(count("StaticText Step 9 of 11"), 1);
  await page.close();
});

test("from the open list a screen reader gets nothing that lies behind it, and hears where a row leads", async () => {
  const { page, guide, press } = await open("toy-harbour", PHONE, "#chapter-2-step-2");
  await page.getByRole("radio", { name: "All steps" }).click();
  const all = await tree(page);
  assert.ok(!all.some((n) => /^(application|slider|heading Put)|Play|Step 2 of|^group Steps/.test(n)), all.join("\n"));
  for (const one of [
    "radio All steps *",
    "navigation All steps",
    "button 1 The quay 3 steps Done",
    "button 1 Put the cabin on the hull Done",
    "button 2 Put the roof on the cabin",
    "button 4 Which roof does the lighthouse get? Yours to choose",
  ]) {
    assert.equal(all.filter((n) => n === one).length, 1, `${one} in\n${all.join("\n")}`);
  }
  const current = guide.locator('.index [aria-current="step"]');
  assert.equal(await current.locator(".called").textContent(), "Put the roof on the cabin");
  await current.focus();
  await press("ArrowDown", "Enter");
  const said = guide.locator(".told");
  assert.equal(await said.textContent(), "Step 3 of 4 Set up the mast and the flag");
  await page.waitForFunction(
    () => !document.querySelector("assembly-guide").renderRoot.querySelector(".told").textContent,
  );
  await page.close();
});

test("the ways of a question are called by their own names, and the one taken says so", async () => {
  const { page, guide, press } = await open("key-rail", WIDE, "#step-2");
  let all = await tree(page);
  assert.deepEqual(
    all.filter((n) => /Screws|Adhesive/.test(n) && n.startsWith("button")),
    ["button Screws", "button Adhesive strips"],
  );
  assert.ok(all.includes("group Ways to go on") && all.includes("heading How do you put it on the wall?"));
  await guide
    .locator(".nav bk-button")
    .first()
    .evaluate((b) => b.focus());
  await press("b");
  await guide.locator("h2", { hasText: "Stick the strips on" }).waitFor();
  await guide.locator(".body .change").click();
  await guide.locator(".way").first().waitFor();
  all = await tree(page);
  assert.ok(all.includes("button Adhesive strips, Chosen *"), all.join("\n"));
  // With the list open the letters take nothing.
  await page.getByRole("radio", { name: "All steps" }).click();
  await guide.locator(".next, .nav bk-button").first().focus();
  await press("a");
  assert.ok(await guide.evaluate((g) => g.listing));
  await page.close();
});

test("from right to left the arrow keys turn the page the way the line runs", async () => {
  const { page, guide, press } = await open("side-table", WIDE, "#step-3");
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
  });
  await guide.locator(".next").evaluate((b) => b.focus());
  await press("ArrowLeft");
  assert.equal(await guide.evaluate((g) => g.step), 4);
  await press("ArrowRight", "ArrowRight");
  assert.equal(await guide.evaluate((g) => g.step), 2);
  const [step, of] = await guide.locator(".number").evaluate((n) => {
    const range = document.createRange();
    return [n.firstChild, n.querySelector("i")].map((x) => {
      range.selectNodeContents(x);
      return range.getBoundingClientRect().left;
    });
  });
  assert.ok(step < of, `${step} ${of}`);
  await page.close();
});

test("in forced colours the side of the switch that is on, the current row and the focus are seen", async () => {
  const { page, guide, press, focus } = await open("toy-harbour", PHONE, "#chapter-2-step-2", {
    forcedColors: "active",
  });
  await page.getByRole("radio", { name: "All steps" }).click();
  await page.waitForTimeout(300);
  const [off, on] = await guide
    .locator("bk-segmented-item")
    .evaluateAll((all) => all.map((i) => getComputedStyle(i.shadowRoot.querySelector(".item")).backgroundColor));
  assert.match(off, /, 0\)$/);
  assert.doesNotMatch(on, /, 0\)$/);
  assert.equal(await guide.locator(".is-now").evaluate((r) => getComputedStyle(r).outlineStyle), "solid");
  await press("Tab", "Tab");
  assert.ok((await focus()).shown);
  await page.close();
});
