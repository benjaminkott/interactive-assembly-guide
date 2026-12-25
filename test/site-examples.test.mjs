import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { numbered, placesOf } from "../dist/choices.js";
import { parseGuide } from "../dist/format.js";
import { EXAMPLES } from "../site/examples.mjs";
import { FEATURES } from "../site/features.mjs";

const at = (f) => new URL(`../${f}`, import.meta.url);

test("every example has a page, its pictures and one open step", () => {
  assert.deepEqual(EXAMPLES.map((e) => e.id).sort(), readdirSync(at("examples")).sort());
  const media = readdirSync(at("site/media"));
  for (const { id, open } of EXAMPLES) {
    assert.ok(JSON.parse(readFileSync(at(`examples/${id}/guide.json`), "utf8")).steps[open - 1], `${id}: open`);
    for (const look of ["light", "dark"]) {
      assert.ok(media.includes(`finished-${id}-${look}.jpg`), `${id}: ${look}`);
    }
  }
});
test("what an example shows is a feature, on a page that its player has", () => {
  for (const { id, shows } of EXAMPLES) {
    const places = placesOf(parseGuide(JSON.parse(readFileSync(at(`examples/${id}/guide.json`), "utf8"))));
    const chapters = places.some((p) => p.chapter !== null);
    const all = new Set(["", "step-end"]);
    for (const { nr, chapter } of numbered(places)) {
      all.add(chapters ? `chapter-${chapter + 1}-step-${nr}` : `step-${nr}`);
      if (chapters) {
        all.add(`chapter-${chapter + 1}`);
      }
    }
    for (const [feature, , address] of shows) {
      assert.ok(Array.isArray(feature) || FEATURES.some((f) => f.id === feature), `${id}: ${feature}`);
      assert.ok(all.has(address), `${id}: ${address}`);
    }
  }
});
