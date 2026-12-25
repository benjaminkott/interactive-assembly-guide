/** What the tests of the feature pages share: the messages of `check`, and the examples in the tables of options. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseGuide, unknownNames } from "../dist/format.js";
import { remarks } from "../dist/remarks.js";

const at = (path) => new URL(`../${path}`, import.meta.url);

/** The page `site/features/<id>.html` and the guide of the folder `demo` that it is about. */
export function featurePage(id, demo) {
  const page = readFileSync(at(`site/features/${id}.html`), "utf8");
  const text = readFileSync(at(`${demo}/guide.json`), "utf8");
  const changed = (change) => {
    const data = JSON.parse(text);
    change(data);
    return data;
  };
  return {
    /** The messages on the page, in their order. */
    shown: [...page.matchAll(/<bk-code wrap>(.*?)<\/bk-code>/g)].map(([, message]) => message),
    /** What `check` says about the text alone after `change`. */
    said(change) {
      try {
        const guide = parseGuide(changed(change));
        const names = Object.keys(guide.parts);
        const unknown = unknownNames(guide, names).map(String);
        return unknown.length ? unknown : remarks(guide, new Set(names)).map((r) => `! ${r}`);
      } catch (e) {
        return e.message.split("\n");
      }
    },
    /** What the command itself says after `change`, for what only the model files tell. */
    checked(change) {
      const folder = mkdtempSync(join(tmpdir(), `${id}-`));
      try {
        cpSync(at(demo), folder, { recursive: true });
        writeFileSync(join(folder, "guide.json"), JSON.stringify(changed(change)));
        const cli = fileURLToPath(at("dist/cli.js"));
        const { stdout, stderr } = spawnSync(process.execPath, [cli, "check", folder], { encoding: "utf8" });
        return `${stdout}${stderr}`.split("\n");
      } finally {
        rmSync(folder, { recursive: true });
      }
    },
    /** Every example in a table of options fits the format; `places` says for each label where it belongs in the guide. */
    options(places, prepare = () => {}, inside = "") {
      const tables = [...page.matchAll(/<bk-table class="options" label="([^"]*)"(.*?)<\/bk-table>/gs)];
      assert.deepEqual(
        tables.map(([, label]) => label),
        Object.keys(places),
      );
      for (const [, label, rows] of tables) {
        for (const [, example] of rows.matchAll(/<bk-code variant="plain"[^>]*>(.*?)<\/bk-code>/g)) {
          const guide = changed(prepare);
          Object.assign(places[label](guide), JSON.parse(`{${example.replace("…", inside)}}`));
          assert.doesNotThrow(() => parseGuide(guide), `${label}: ${example}`);
        }
      }
    },
  };
}
/** Each message on the page is among those that its fault gives. */
export function sameMessages(shown, told) {
  assert.equal(shown.length, told.length);
  for (const [i, messages] of told.entries()) {
    assert.ok(messages.includes(shown[i]), `${shown[i]}\nis not in\n${messages.join("\n")}`);
  }
}
