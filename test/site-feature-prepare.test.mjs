import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { bodiesOf } from "../dist/bodies.js";
import { glb, prism } from "../scripts/solids.mjs";
import { featurePage, sameMessages } from "./feature-page.mjs";
import { stepFile } from "./step-file.mjs";

const { shown, checked, options } = featurePage("prepare", "site/demos/prepare");
const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const page = readFileSync(at("site/features/prepare.html"), "utf8");
const top = mkdtempSync(join(tmpdir(), "prepare-"));
after(() => rmSync(top, { recursive: true }));

/** The lines of a command on a folder "stool" with these files. */
function run(command, files) {
  const folder = join(mkdtempSync(join(top, "case-")), "stool");
  mkdirSync(folder);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(folder, name), content);
  }
  const { stdout, stderr } = spawnSync(process.execPath, [at("dist/cli.js"), command, "stool"], {
    cwd: join(folder, ".."),
    encoding: "utf8",
  });
  return `${stdout}${stderr}`.replace(/^✖ /gm, "").split("\n");
}
const block = (name, [x0, y0, z0], [x1, y1, z1]) => ({
  name,
  color: "#888888",
  points: prism(
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
    z0,
    z1,
    0,
  ),
});
const cube = (name, z = 0) => block(name, [0, 0, z], [10, 10, z + 10]);
const solid = (name) => ({
  name,
  blocks: [
    [
      [0, 0, 0],
      [10, 10, 10],
    ],
  ],
});
const model = readFileSync(at("site/demos/prepare/stool.glb"));

test("the messages on the page Prepare your model are those of the commands", () => {
  const said = (change) => checked(change).map((line) => line.replace(/^✖ /, ""));
  sameMessages(shown, [
    run("new", { "stool.glb": glb([cube("Base"), cube("", 10), cube("Lid", 20)]) }),
    run("new", { "a.step": stepFile({ parts: [solid("Stool")] }) }),
    run("new", {
      "a.step": stepFile({
        parts: [solid("Solid1"), solid("Body2")],
        placed: [
          ["Solid1", 0, 0, 0],
          ["Body2", 0, 0, 10],
        ],
      }),
    }),
    run("new", { "a.glb": glb([cube(""), cube("", 10)]) }),
    run("new", { "a.glb": glb([cube("A")]), "b.glb": glb([cube("B")]) }),
    run("new", {
      "a.glb": glb([block("Base", [0, 0, 0], [30, 30, 30]), block("Pin", [10, 10, 10], [20, 20, 20])]),
    }),
    said((g) => (g.parts["Screw 7"] = { name: "Screw" })),
    said((g) => (g.model = "stool.3mf")),
    said((g) => g.steps[3].moves[0].again.pop()),
  ]);
});
test("an object without a name is left out, and new says so", () => {
  const said = run("new", { "a.glb": glb([cube("Base"), cube("", 10), cube("Lid", 20)]) }).join("\n");
  assert.match(said, /2 parts in/);
  assert.match(said, /^! a\.glb: 1 object has no name, so it is left out/m);
});
test("the page shows what new and parts print for the model of its player", async () => {
  const terminal = [...page.matchAll(/<bk-code variant="terminal">\$ assembly-guide (\w+) stool\n(.*?)<\/bk-code>/gs)];
  const [made, listed] = terminal.map(([, , text]) => text.split("\n"));
  const folder = mkdtempSync(join(top, "new-"));
  copyFileSync(at("site/demos/prepare/stool.glb"), join(folder, "stool.glb"));
  assert.deepEqual(made, run("new", { "stool.glb": model }).filter(Boolean));
  const round = (x) => Math.round(x * 100) / 100;
  const bodies = await bodiesOf("stool.glb", model);
  for (const line of listed.filter((l) => l !== "…")) {
    const [, name, from] = /^part {3}(.*?) {2}\[(.*?)\] to/.exec(line);
    const { points } = bodies.find((b) => b.id === name);
    const low = [0, 1, 2].map((k) => round(points.reduce((m, x, i) => (i % 3 === k ? Math.min(m, x) : m), Infinity)));
    assert.equal(from, low.join(", "), name);
  }
});
test("the format has every option on the page Prepare your model, as its example writes it", () => {
  options({
    "Options for files and parts": (g) => g,
    "More options for files": (g) => g,
    "More options for a part": (g) => g.parts["Screw 1"],
  });
});
