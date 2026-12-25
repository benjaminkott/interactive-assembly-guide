import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { featurePage, sameMessages } from "./feature-page.mjs";

const rail = featurePage("choices", "examples/key-rail");
const sizes = featurePage("choices", "site/demos/sizes");
const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const run = (...args) => {
  const { stdout, stderr } = spawnSync(process.execPath, [at("dist/cli.js"), ...args], { encoding: "utf8" });
  return `${stdout}${stderr}`.replace(/^✖ /gm, "").split("\n").filter(Boolean);
};
const said = (page, change) => page.checked(change).map((line) => line.replace(/^✖ /, ""));

test("the demo of sizes has nothing to say in any size", () => {
  for (const size of ["short", "long"]) {
    assert.deepEqual(run("check", at("site/demos/sizes"), "--variant", size), [
      "sizes: 2 steps, every part and file is there",
    ]);
  }
});
test("the messages on the page Choices and sizes are those of check", () => {
  sameMessages(rail.shown, [
    said(rail, (g) => (g.steps[1].for = ["screw"])),
    said(rail, (g) => (g.choices[0].ways[0].parts[0] = "Wallplug 1")),
    said(rail, (g) => (g.choices[1].ways[0].name = "screws")),
    said(rail, (g) => delete g.choices[1].ways[0].parts),
    said(rail, (g) => (g.changes = [{ for: ["screws"], without: ["Rail"] }])),
    said(sizes, (g) => (g.changes[0].without = ["Peg 9"])),
    said(sizes, (g) => (g.model = "rail_{variant}.glb")),
    run("check", at("site/demos/sizes"), "--variant", "xl"),
  ]);
});
test("the format has every option on the page Choices and sizes, as its example writes it", () => {
  const variants = (g) => (g.variants = ["short", "long"]);
  rail.options(
    {
      "Options for a way": (g) => g.choices[0].ways[1],
      "Options for a choice": (g) => g.choices[1],
      "Options for a step": (g) => g.steps[1],
      "Options for sizes": (g) => g,
    },
    variants,
  );
});
