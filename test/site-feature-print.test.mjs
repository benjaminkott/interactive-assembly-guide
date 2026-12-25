import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { featurePage, sameMessages } from "./feature-page.mjs";

const { shown } = featurePage("print", "examples/shelf-hook");
const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const page = readFileSync(at("site/features/print.html"), "utf8");
const run = (...args) => {
  const { stdout, stderr } = spawnSync(process.execPath, [at("dist/cli.js"), ...args], { encoding: "utf8" });
  return `${stdout}${stderr}`.replace(/^✖ /gm, "").split("\n");
};
const hook = at("examples/shelf-hook");

test("the messages on the page PDF and video are those of the command", () => {
  sameMessages(shown, [
    run("sheet", hook, "--out", "guide.doc"),
    run("film", hook, "--out", "guide.avi"),
    run("film", hook, "--out", "guide.mp4", "--size", "large"),
    run("sheet", hook, "--out", "guide.pdf", "--link", "example.com"),
  ]);
});
test("the command has every option on the page PDF and video", () => {
  const usage = run().join("\n");
  for (const [, option] of page.matchAll(/<th scope="row"><code>(--[a-z-]+)<\/code>/g)) {
    assert.ok(usage.includes(option), option);
  }
});
