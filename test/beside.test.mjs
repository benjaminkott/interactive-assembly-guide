import assert from "node:assert/strict";
import { test } from "node:test";
import { beside } from "../dist/beside.js";

const view = { width: 700, height: 600 };
const word = { width: 80, height: 30 };
const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height });
const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;

test("a word stands over its part, and beside it where there is no room above", () => {
  const low = box(300, 300, 60, 60);
  const high = box(300, 10, 60, 60);
  assert.ok(beside(word, [[low]], [], view).bottom < low.top);
  assert.ok(beside(word, [[high]], [], view).left > high.right);
});
test("it covers no other part that moves, nor what is on the picture already", () => {
  const part = box(300, 300, 60, 60);
  const twin = box(280, 240, 100, 55);
  const bar = box(0, 540, 700, 60);
  const at = beside(word, [[part, twin]], [bar], view);
  for (const r of [part, twin, bar]) {
    assert.ok(apart(at, r));
  }
});
test("the side is the same all the way", () => {
  const way = [250, 150, 45, 5].map((y) => [box(300, y, 60, 60)]);
  for (const now of way) {
    assert.ok(beside(word, [now, ...way], [], view).left > now[0].right);
  }
});
test("a part as large as the picture leaves the word inside it", () => {
  const at = beside(word, [[box(-50, -50, 800, 700)]], [], view);
  assert.ok(at.left >= 0 && at.top >= 0 && at.right <= 700 && at.bottom <= 600);
});
test("beside the parts at rest goes before on them, and on them before far away", () => {
  const cap = box(200, 400, 200, 30);
  const above = box(200, 100, 200, 300);
  assert.ok(beside(word, [[cap]], [], view, [above]).left > cap.right);
  const all = box(0, 0, 700, 600);
  const at = beside(word, [[cap]], [], view, [all]);
  assert.ok(at.bottom < cap.top && at.bottom > cap.top - 20);
});
test("a corner with nothing in it goes before one on the parts at rest", () => {
  const part = box(250, 200, 200, 200);
  const sides = [box(200, 130, 300, 70), box(450, 200, 100, 200), box(150, 200, 100, 200), box(200, 400, 300, 70)];
  const upperRight = box(500, 0, 200, 100);
  const at = beside(word, [[part]], sides, view, [upperRight]);
  assert.ok(at.right < 350 && at.bottom < 100, JSON.stringify(at));
});
