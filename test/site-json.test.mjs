import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { lineOf, readJson } from "../site/json.js";

const wrong = (text) => readJson(text).wrong?.message;
test("a mistake in the text is told in plain words, with its line", () => {
  assert.equal(wrong('{\n  "a": 1\n  "b": 2\n}'), "Line 2: a comma is missing at the end.");
  assert.equal(wrong('{\n  "a": [1, 2,]\n}'), "Line 2: the comma before “]” has nothing after it.");
  assert.equal(wrong('{\n  "a": 1,\n}'), "Line 2: the comma before “}” has nothing after it.");
  assert.equal(wrong('{\n  "a: 1\n}'), "Line 2: the closing quote of a key is missing.");
  assert.equal(wrong('{\n  "a": "one\n}'), "Line 2: the closing quote of a text is missing.");
  assert.equal(wrong('{\n  "a": {\n    "b": 1\n'), "Line 2: “{” is never closed.");
  assert.equal(wrong('{\n  "a" 1\n}'), 'Line 2: a colon is missing after "a".');
  assert.equal(wrong('{\n  "a": \n}'), 'Line 2: "a" has no value.');
  assert.match(wrong("{\n  a: 1\n}"), /Line 2: a key stands in straight quotes/);
  assert.match(wrong('{ "a": .5 }'), /not a number/);
  assert.match(wrong('{ "a": yes }'), /“yes” is not expected/);
  assert.match(wrong("  "), /field is empty/);
  assert.match(wrong("{} {}"), /after the end/);
});
test("it reads what the browser reads, and refuses what it refuses", () => {
  const text = readFileSync(new URL("../examples/shelf-hook/guide.json", import.meta.url), "utf8");
  assert.deepEqual(readJson(text).value, JSON.parse(text));
  for (let i = 3; i < text.length; i += 7) {
    const t = text.slice(0, i) + text.slice(i + 1);
    let good = true;
    try {
      JSON.parse(t);
    } catch {
      good = false;
    }
    assert.equal(!readJson(t).wrong, good, t.slice(i - 20, i + 20));
  }
});
test("a problem of the guide leads to its line", () => {
  const { lines } = readJson(
    '{\n  "title": "T",\n  "steps": [\n    {\n      "moves": [\n        { "what": "x" }\n      ]\n    }\n  ]\n}',
  );
  assert.equal(lineOf(lines, 'steps.0.moves.0: "x" is neither a part nor a group'), 6);
  assert.equal(lineOf(lines, "steps.0.title: required"), 4);
  assert.equal(lineOf(lines, "nothing known"), null);
});
