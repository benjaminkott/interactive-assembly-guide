import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { featurePage, sameMessages } from "./feature-page.mjs";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const { shown, said, checked, options } = featurePage("screws", "site/demos/screws");
const move = (g, step) => g.steps[step].moves[0];

test("the demo of the page Screws has nothing to look at", () => {
  assert.match(checked(() => {}).join("\n"), /every part and file is there\n$/);
});
test("new finds the screws of the demo, as the page Screws shows it", () => {
  const folder = mkdtempSync(join(tmpdir(), "screws-"));
  try {
    copyFileSync(at("site/demos/screws/screws.glb"), join(folder, "screws.glb"));
    const { stdout } = spawnSync(process.execPath, [at("dist/cli.js"), "new", folder], { encoding: "utf8" });
    const page = readFileSync(at("site/features/screws.html"), "utf8");
    const [, lines] = /\$ assembly-guide new guide\n(.*?)<\/bk-code>/s.exec(page);
    assert.ok(stdout.includes(lines), stdout);
  } finally {
    rmSync(folder, { recursive: true });
  }
});
test("the messages on the page Screws are those of check", () => {
  sameMessages(shown, [
    said((g) => (move(g, 4).again = ["screw-3", "screw-4"])),
    said((g) => {
      const { again, ...first } = move(g, 4);
      g.steps[4].moves = [{ ...first, with: again }];
    }),
    checked((g) => {
      move(g, 4).again.pop();
      for (const step of g.steps) {
        step.show = step.show.filter((n) => n !== "screw-4");
      }
    }),
    said((g) => (g.steps[4].show = g.steps[4].show.filter((n) => n !== "screw-4"))),
    said((g) => (move(g, 2).end = "Screw")),
    said((g) => (move(g, 2).legs[1].turn.axis = [0, 0, 0])),
  ]);
});
test("the format has every option on the page Screws, as its example writes it", () => {
  options({
    "Options for a screw": (g) => move(g, 2),
    "Options for a turn": (g) => move(g, 2).legs[1].turn,
    "Options for a stage of a screw": (g) => move(g, 2).legs[1],
  });
});
