/** The editor's changes inside the text of a guide.json, and its undo. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { append, drop, find, insert, move, pieceOf, raw, remove, set, valueOf } from "../dist/editor/text.js";
import { differences, History } from "../dist/editor/history.js";

const EXAMPLES = readdirSync("examples").map((name) => [name, readFileSync(`examples/${name}/guide.json`, "utf8")]);
const table = EXAMPLES.find(([name]) => name === "side-table")[1];
/** The lines of `b` that `a` does not have, and the other way round. */
const diff = (a, b) => {
  const [x, y] = [a, b].map((t) => t.split("\n"));
  let from = 0;
  while (from < x.length && from < y.length && x[from] === y[from]) {
    from++;
  }
  let end = 0;
  while (end < x.length - from && end < y.length - from && x.at(-1 - end) === y.at(-1 - end)) {
    end++;
  }
  return [x.slice(from, x.length - end), y.slice(from, y.length - end)];
};

test("a changed value changes its line and no other", () => {
  for (const [name, text] of EXAMPLES) {
    const next = set(text, ["steps", 0, "title"], 'Say "hi", \\ and {go}');
    assert.equal(valueOf(next).steps[0].title, 'Say "hi", \\ and {go}', name);
    const [old, own] = diff(text, next);
    assert.deepEqual([old.length, own.length], [1, 1], name);
    assert.equal(set(next, ["steps", 0, "title"], valueOf(text).steps[0].title), text, name);
    assert.equal(set(text, ["steps", 0], valueOf(text).steps[0]), text, "the same value is no change");
  }
});

test("a new key stands among its neighbours, and goes without a trace", () => {
  const next = set(table, ["steps", 0, "notes"], ["Not too tight"]);
  const own = valueOf(next).steps[0];
  assert.deepEqual(own.notes, ["Not too tight"]);
  const keys = Object.keys(own);
  assert.equal(keys.indexOf("notes"), keys.indexOf("text") + 1);
  assert.equal(diff(table, next)[0].length, 0, "nothing else is written anew");
  assert.equal(remove(next, ["steps", 0, "notes"]), table);
  const first = set('{\n\t"steps": [\n\t\t{ "title": "A" }\n\t]\n}\n', ["title"], "T");
  assert.equal(first, '{\n\t"title": "T",\n\t"steps": [\n\t\t{ "title": "A" }\n\t]\n}\n');
});

test("holders that are not there are made", () => {
  const own = '{\n  "model": "a.glb",\n  "steps": [{ "title": "A" }]\n}';
  const next = set(own, ["parts", "leg", "name"], "Leg");
  assert.equal(
    next,
    '{\n  "model": "a.glb",\n  "parts": { "leg": { "name": "Leg" } },\n  "steps": [{ "title": "A" }]\n}',
  );
  assert.equal(drop(drop(next, ["parts", "leg", "name"]), ["parts"]), own);
});

test("a way of another kind takes the place of the old one", () => {
  const own =
    '{ "steps": [{ "title": "A", "moves": [{ "what": "a", "from": [1, 0, 0], "x-tool": 7, "end": "click" }] }] }';
  const next = set(own, ["steps", 0, "moves", 0, "legs"], [{ by: [-1, 0, 0] }], "from");
  assert.equal(
    next,
    '{ "steps": [{ "title": "A", "moves": [{ "what": "a", "legs": [{ "by": [-1, 0, 0] }], "x-tool": 7, "end": "click" }] }] }',
  );
});

test("items move letter by letter", () => {
  for (const [name, text] of EXAMPLES) {
    const n = valueOf(text).steps.length;
    const kept = raw(text, ["steps", 0]);
    const next = move(text, ["steps"], 0, n - 1);
    assert.equal(raw(next, ["steps", n - 1]), kept, name);
    assert.equal(next.length, text.length);
    assert.equal(move(next, ["steps"], n - 1, 0), text, name);
  }
});

test("what stands elsewhere comes with its own words and the space of its new place", () => {
  const own = `{
  "steps": [
    {
      "title": "A",
      "moves": [
        {
          "what": "a",
          "x-tool": { "keep":   "this" }
        }
      ]
    },
    { "title": "B", "moves": [{ "what": "b" }] }
  ]
}`;
  const piece = pieceOf(own, ["steps", 0, "moves", 0]);
  const next = append(own, ["steps", 1, "moves"], [piece]);
  assert.match(next, /"x-tool": { "keep": {3}"this" }[\s\S]*"x-tool": { "keep": {3}"this" }/);
  assert.deepEqual(valueOf(next).steps[1].moves[1], valueOf(own).steps[0].moves[0]);
  assert.match(next, /\n {6}{\n {8}"what": "a",\n/);
  const first = insert(own, ["steps"], 0, [{ value: { title: "New" } }]);
  assert.equal(remove(first, ["steps", 0]), own);
  const last = append(own, ["steps"], [{ value: { title: "New" } }]);
  assert.equal(remove(last, ["steps", 2]), own);
});

test("tabs, the line ends of Windows, a mark at the beginning and a file without spaces stay as they are", () => {
  const value = { format: "assembly-guide", version: 1, title: "T", steps: [{ title: "A" }, { title: "B" }] };
  const long = "A long sentence that says what the hands do. ".repeat(4).trim();
  const windows = `\uFEFF${JSON.stringify(value, null, "\t").replaceAll("\n", "\r\n")}\r\n`;
  const next = set(insert(windows, ["steps"], 1, [{ value: { title: "N", text: long } }]), ["steps", 0, "text"], "x");
  assert.ok(next.startsWith("\uFEFF{") && next.endsWith("}\r\n"));
  assert.ok(!/[^\r]\n/.test(next));
  assert.match(next, /\r\n\t\t\t"text": "x"/);
  assert.equal(valueOf(next).steps[1].text, long);
  const tight = JSON.stringify(value);
  const two = append(set(tight, ["intro"], "I"), ["steps"], [{ value: { title: "C", text: long } }]);
  assert.equal(two, JSON.stringify(valueOf(two)));
});

test("a key that is there twice counts as JSON counts it", () => {
  const own = '{ "title": "old", "title": "new" }';
  assert.equal(set(own, ["title"], "x"), '{ "title": "old", "title": "x" }');
});

test("a text that is no JSON says where", () => {
  assert.throws(() => find('{ "a": [1, }', ["a"]), /unexpected "}" at character 12/);
  assert.throws(() => find('{ "a": 1 } x', ["a"]), /unexpected "x"/);
  assert.throws(() => find('{ "a": "', ["a"]), /end of the file/);
});

test("many changes in a row mean the same as the same changes to the value, and undo goes back letter by letter", () => {
  let seed = 7;
  const any = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (const [name, text] of EXAMPLES) {
    const history = new History(text);
    const value = valueOf(text);
    const texts = [text];
    for (let i = 0; i < 120; i++) {
      const n = value.steps.length;
      const [a, b] = [any(n), any(n)];
      let next = history.text;
      let from;
      const what = any(6);
      if (what === 0) {
        next = set(next, ["steps", a, "text"], `text ${i}`);
        value.steps[a].text = `text ${i}`;
      } else if (what === 1) {
        next = move(next, ["steps"], a, b);
        value.steps.splice(b, 0, ...value.steps.splice(a, 1));
        from = value.steps.map((_, k) => k);
      } else if (what === 2 && n > 2) {
        next = remove(next, ["steps", a]);
        value.steps.splice(a, 1);
        from = value.steps.map((_, k) => k + (k >= a));
      } else if (what === 3) {
        next = insert(next, ["steps"], a, [pieceOf(next, ["steps", b])]);
        value.steps.splice(a, 0, structuredClone(value.steps[b]));
        from = value.steps.map((_, k) => (k === a ? null : k - (k > a)));
      } else if (what === 4 && value.steps[a].moves?.length) {
        next = append(next, ["steps", a, "moves"], [pieceOf(next, ["steps", a, "moves", 0])]);
        value.steps[a].moves.push(structuredClone(value.steps[a].moves[0]));
      } else if (what === 5) {
        next = remove(next, ["steps", a, "view"]);
        delete value.steps[a].view;
      }
      history.change({ text: next, from }, a);
      if (history.text !== texts.at(-1)) {
        texts.push(history.text);
      }
      assert.deepEqual(valueOf(history.text), value, `${name}, change ${i}`);
      assert.equal(history.ids.length, value.steps.length);
    }
    const all = [...texts];
    while (history.canUndo) {
      assert.equal(history.text, texts.pop());
      history.undo();
    }
    assert.equal(history.text, text);
    assert.equal(history.dirty, false);
    while (history.canRedo) {
      history.redo();
    }
    assert.equal(history.text, all.at(-1));
  }
});

test("letters typed in a row are one thing to undo", () => {
  const h = new History(table);
  for (const t of ["L", "Le", "Leg"]) {
    h.change({ text: set(h.text, ["title"], t) }, 0, "title");
  }
  h.change({ text: set(h.text, ["intro"], "I") }, 0, "intro");
  h.undo();
  assert.equal(valueOf(h.text).title, "Leg");
  h.undo();
  assert.equal(h.text, table);
  h.redo();
  assert.equal(valueOf(h.text).title, "Leg");
});

test("a step keeps its number when others move, also through undo and a file written elsewhere", () => {
  const h = new History(table);
  const before = [...h.ids];
  const n = before.length;
  h.change(
    { text: move(h.text, ["steps"], 2, 0), from: [2, 0, 1, ...before.keys()].filter((x, i) => i < 3 || x > 2) },
    2,
  );
  assert.deepEqual(h.ids.slice(0, 3), [before[2], before[0], before[1]]);
  assert.equal(h.undo(), 2);
  assert.deepEqual(h.ids, before);
  const other = remove(set(table, ["steps", 4, "title"], "Changed"), ["steps", 1]);
  h.take(other, null);
  assert.equal(h.dirty, false);
  assert.equal(h.ids.length, n - 1);
  assert.deepEqual([h.ids[0], h.ids[1], h.ids[2]], [before[0], before[2], before[3]]);
  assert.ok(!before.includes(h.ids[3]), "a step written anew is a new one");
  h.undo();
  assert.equal(h.text, table);
  assert.equal(h.dirty, true);
});

test("what differs from the file is told by its steps", () => {
  const other = set(set(table, ["steps", 4, "title"], "Changed"), ["intro"], "Other");
  assert.deepEqual(differences(table, other), { steps: [5], other: true });
  assert.deepEqual(differences(table, table), { steps: [], other: false });
});
