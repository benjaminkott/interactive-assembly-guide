import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("the skill has the form of agentskills.io, is in the package, and names only commands that there are", () => {
  assert.ok(JSON.parse(read("package.json")).files.includes("skills"));
  for (const folder of readdirSync(new URL("../skills", import.meta.url))) {
    const [, head, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(read(`skills/${folder}/SKILL.md`));
    const of = Object.fromEntries(head.split("\n").map((line) => /^([a-z-]+): (.*)$/.exec(line).slice(1)));
    assert.equal(of.name, folder);
    assert.match(of.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(of.name.length <= 64 && of.description.length <= 1024 && of.compatibility.length <= 500);
    assert.doesNotMatch(of.description, /: /, "a colon and a space end a plain text in YAML");
    const usage = /const USAGE = `([\s\S]*?)`;/.exec(read("src/cli.ts"))[1];
    for (const [, command] of body.matchAll(/npx assembly-guide (\w+)/g)) {
      assert.match(usage, new RegExp(`^  ${command}\\b`, "m"));
    }
  }
});
