import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { featurePage, sameMessages } from "./feature-page.mjs";

const { shown, checked, options } = featurePage("chapters", "examples/toy-harbour");
const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const said = (change) => checked(change).map((line) => line.replace(/^✖ /, ""));
/** The guide with `n` more steps that only say something. */
const longer = (guide, n) => guide.steps.splice(1, 0, ...Array(n).fill({ title: "Wait", text: "Wait." }));

test("the messages on the page Chapters are those of check", () => {
  const { stderr } = spawnSync(
    process.execPath,
    [at("dist/cli.js"), "sheet", at("examples/toy-harbour"), "--out", "x.pdf", "--chapter", "9"],
    { encoding: "utf8" },
  );
  sameMessages(shown, [
    said((g) => delete g.steps[0].chapter),
    said((g) => (g.steps[3].chapter.makes = "boats")),
    said((g) => (g.steps = g.steps.filter((s) => !(s.moves ?? []).some((m) => m.what === "boat")))),
    said((g) => longer(g, 30)),
    said((g) => {
      g.steps.forEach((s) => delete s.chapter);
      longer(g, 40);
    }),
    stderr.replace(/^✖ /gm, "").split("\n"),
  ]);
});
test("the format has every option on the page Chapters, as its example writes it", () => {
  options({
    "Options for a chapter": (g) => g.steps[3],
    "More options for a chapter": (g) => g.steps[3].chapter,
  });
});
