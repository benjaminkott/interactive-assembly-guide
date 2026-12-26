import assert from "node:assert/strict";
import { test } from "node:test";
import { beside, labelled } from "../dist/beside.js";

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
test("the nearest free ground goes before a corner, and before the parts at rest", () => {
  const part = box(250, 200, 200, 200);
  const sides = [box(200, 130, 300, 70), box(450, 200, 100, 200), box(150, 200, 100, 200), box(200, 400, 300, 70)];
  const upperRight = box(500, 0, 200, 100);
  const at = beside(word, [[part]], sides, view, [upperRight]);
  for (const r of [part, ...sides, upperRight]) {
    assert.ok(apart(at, r), JSON.stringify(at));
  }
  const gap = Math.hypot(Math.max(0, 250 - at.right), Math.max(0, 200 - at.bottom));
  assert.ok(gap < 120, `not in a corner far away: ${JSON.stringify(at)}`);
});

test("a word goes to free ground before it lies on the parts at rest, and stays there while its part goes by", () => {
  const part = box(300, 300, 60, 60);
  const table = box(180, 180, 300, 320);
  const kept = {};
  const way = [300, 260, 220].map((y) => [box(300, y, 60, 60)]);
  const first = beside(word, [[part], ...way], [], view, [table], kept);
  assert.ok(apart(first, table), JSON.stringify(first));
  for (const now of way) {
    const at = beside(word, [now, ...way], [], view, [table], kept);
    assert.ok(Math.hypot(at.left - first.left, at.top - first.top) <= 80 && apart(at, table), JSON.stringify(at));
  }
});
test("with no free ground a word lies on what is built and not on what moves", () => {
  const part = box(300, 300, 60, 60);
  const at = beside(word, [[part]], [], view, [box(0, 0, 700, 600)]);
  assert.ok(apart(at, part));
});
test("a word keeps to the part of the picture that is free", () => {
  const at = beside(word, [[box(300, 60, 60, 520)]], [], { ...view, top: 50, bottom: 80 });
  assert.ok(at.top >= 50 && at.bottom <= 520, JSON.stringify(at));
});
test("a label stands to the upper right, on the other side where it would be cut or lie on another, and never outside", () => {
  const size = { width: 180, height: 24 };
  const usual = labelled({ x: 200, y: 300 }, size, [], [], view, {});
  assert.deepEqual([usual.x, usual.y, usual.to], [29, -40, { x: 29, y: -24 }]);
  const right = labelled({ x: 650, y: 300 }, size, [], [], view, {});
  assert.deepEqual([right.x, right.to], [-209, { x: -29, y: -24 }]);
  const other = box(220, 250, 200, 40);
  const off = labelled({ x: 200, y: 300 }, size, [other], [], view, {});
  assert.ok(apart(box(200 + off.x, 300 + off.y, 180, 24), other));
  for (const [x, y] of [
    [5, 5],
    [150, 5],
    [150, 590],
    [195, 300],
  ]) {
    const at = labelled({ x, y }, size, [], [], { width: 200, height: 600, top: 40, bottom: 100 }, {});
    const put = box(x + at.x, y + at.y, 180, 24);
    assert.ok(put.left >= 0 && put.right <= 200 && put.top >= 40 && put.bottom <= 500, JSON.stringify(put));
  }
});
