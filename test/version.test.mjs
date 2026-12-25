/** The version stands in package.json. Every text that names it has to follow: `npm version` sees to it. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const { version } = JSON.parse(read("package.json"));

test("every install command in the texts names the version of the package", () => {
  const files = [
    "README.md",
    "AUTHORING.md",
    ...readdirSync(new URL("../docs", import.meta.url)).map((f) => `docs/${f}`),
  ];
  const named = files
    .filter((file) => file.endsWith(".md"))
    .flatMap((file) => [...read(file).matchAll(/releases\/download\/v([^/\s]+)\/\S+?-guide-(\S+?)\.tgz/g)]);
  assert.ok(named.length > 0, "no text has an install command");
  for (const [address, tag, archive] of named) {
    assert.deepEqual([tag, archive], [version, version], address);
  }
});

test("the changelog begins with this version or with what comes next", () => {
  const headings = [...read("CHANGELOG.md").matchAll(/^## (\S+)/gm)].map((found) => found[1]);
  assert.ok(headings.slice(0, 2).includes(version), `CHANGELOG.md has no entry for ${version} at its top`);
});
