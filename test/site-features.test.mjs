import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { FEATURES } from "../site/features.mjs";

test("every page of a feature is in the list, and has links for its end", () => {
  for (const file of readdirSync(new URL("../site/features", import.meta.url))) {
    assert.ok(FEATURES.find((f) => `${f.id}.html` === file)?.more?.length, file);
  }
});
