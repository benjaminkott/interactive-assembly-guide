import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { licences, packagesIn } from "../scripts/licences.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the one-file player carries the licence of everything it contains", async () => {
  const { metafile } = await build({
    entryPoints: [new URL("../src/standalone.ts", import.meta.url).pathname],
    bundle: true,
    write: false,
    format: "esm",
    outfile: "player.js",
    metafile: true,
    conditions: ["bk-static", "bk-lang-de"],
  });
  const names = packagesIn(metafile);
  assert.ok(names.includes("three") && names.includes("lit"), names.join());
  const [own, player] = [read("dist/THIRD-PARTY-LICENSES.txt"), read("dist/standalone.js")];
  for (const text of [own, player]) {
    for (const name of [...names, "earcut"]) {
      assert.match(text, new RegExp(`^- ${name} \\d`, "m"), name);
    }
    assert.match(text, /Copyright 2026 Benjamin Kott/);
    for (const by of [
      /three\.js authors/,
      /Google LLC/,
      /Mapbox/,
      /Colin McDonnell/,
      /Arjun Barrett/,
      /Mozilla Public/,
      /Material Symbols/,
    ]) {
      assert.match(text, by);
    }
  }
  assert.equal(own, licences(metafile));
});

test("a package whose licence nobody has looked at stops the build", () => {
  const of = (name) => ({ outputs: { a: { inputs: { [`node_modules/${name}/index.js`]: {} } } } });
  assert.throws(() => licences(of("typescript-none")));
  assert.doesNotThrow(() => licences(of("jsqr")));
});
