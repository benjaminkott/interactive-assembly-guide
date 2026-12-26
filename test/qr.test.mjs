/** The QR code on the sheet: read back by a decoder of its own, and asked for by the option. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import jsQR from "jsqr";
import { qr } from "../dist/qr.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-"));
const run = (...args) => spawnSync(process.execPath, [join(root, "dist/cli.js"), ...args], { encoding: "utf8" });
after(() => rmSync(dir, { recursive: true }));
function decode(dark, scale = 3) {
  const side = (dark.length + 8) * scale;
  const rgba = new Uint8ClampedArray(side * side * 4).fill(255);
  dark.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) {
        for (let j = 0; j < scale; j++) {
          for (let i = 0; i < scale; i++) {
            rgba.fill(
              0,
              ((y + 4) * scale + j) * side * 4 + ((x + 4) * scale + i) * 4,
              ((y + 4) * scale + j) * side * 4 + ((x + 4) * scale + i) * 4 + 3,
            );
          }
        }
      }
    }),
  );
  return jsQR(rgba, side, side)?.data;
}
const address = (n) => `https://example.com/?q=${"abcdefghij0123456789-_%20".repeat(100)}`.slice(0, n);

test("the code reads back, from a short address to the longest", () => {
  // These lengths pass through versions of every kind: one block and many, with and without alignment and version marks, both lengths of the count.
  for (const n of [23, 40, 80, 150, 213, 214, 300, 500, 800, 1200, 1700, 2331]) {
    assert.equal(decode(qr(address(n))), address(n), `${n} characters`);
  }
  assert.equal(qr(address(2331)).length, 177);
  assert.throws(() => qr(address(2332)), /too long/);
});
test("sheet has a code with --link only, and takes web addresses only", () => {
  const hook = join(root, "examples/shelf-hook");
  const plain = join(dir, "plain.html");
  const coded = join(dir, "coded.html");
  assert.equal(run("sheet", hook, "--out", plain).status, 0);
  const r = run("sheet", hook, "--out", coded, "--lang", "de", "--link", "https://example.com/hook/");
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(readFileSync(plain, "utf8"), /class="scan"/);
  const text = readFileSync(coded, "utf8");
  assert.match(text, /class="scan" href="https:\/\/example\.com\/hook\/"/);
  assert.match(text, /Scannen und am Handy ansehen/);
  for (const link of ["example.com", "javascript:alert(1)", address(2400)]) {
    const bad = run("sheet", hook, "--out", coded, "--link", link);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /--link/);
  }
});
test("a link leaves room for the chapters in their codes", () => {
  const harbour = join(root, "examples/toy-harbour");
  const out = join(dir, "harbour.html");
  const bad = run("sheet", harbour, "--out", out, "--link", address(2322));
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /^✖ --link .*at most 2321 characters.*#chapter-4/);
  const good = run("sheet", harbour, "--out", out, "--link", address(2321));
  assert.equal(good.status, 0, good.stderr);
  assert.match(readFileSync(out, "utf8"), /class="scan" href="[^"]*#chapter-4"/);
});
test("the player's attribute does the same, in the one-file player too", async () => {
  const file = join(dir, "one.html");
  assert.equal(run("build", join(root, "examples/shelf-hook"), "--single", file).status, 0);
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage();
    await page.goto(`file://${file}`);
    await page.locator("assembly-guide canvas").waitFor();
    const text = await page.locator("assembly-guide").evaluate(async (g) => {
      g.setAttribute("link", "https://example.com/hook/#step-2");
      return g.sheet();
    });
    assert.match(text, /class="scan" href="https:\/\/example\.com\/hook\/#step-2"/);
    assert.match(text, /<svg /);
  } finally {
    await browser.close();
  }
});
