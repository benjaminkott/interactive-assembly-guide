/** Where an arrow stands and how long it is, without a browser. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { drawn, HALF, HEAD, LEAST, MOST, round, Sight, straight, within } from "../dist/arrow.js";

const sight = (far) => {
  const c = new PerspectiveCamera(20, 1, 1, 10000);
  c.up.set(0, 0, 1);
  c.position.set(0, -far, far * 0.3);
  c.lookAt(0, 0, 0);
  return new Sight(c, 640, 640);
};
const cube = (x = 0, y = 0, z = 0) => {
  const points = [0, 1, 2, 3, 4, 5, 6, 7].map(
    (i) => new Vector3(x + (i & 1 ? 5 : -5), y + (i & 2 ? 5 : -5), z + (i & 4 ? 5 : -5)),
  );
  return { points, middle: new Vector3(x, y, z), back: 5, front: 5 };
};
const long = (points, s) =>
  points
    .map((p) => s.px(p))
    .reduce((sum, p, i, all) => (i ? sum + Math.hypot(p.x - all[i - 1].x, p.y - all[i - 1].y) : 0), 0);

test("a push stands behind the part, a pull before it, and neither touches it", () => {
  const s = sight(200);
  const d = new Vector3(1, 0, 0);
  const [push] = straight(cube(), d, false, s);
  const [pull] = straight(cube(), d, true, s);
  assert.equal(push.kind, "behind");
  assert.ok(push.points.every((p) => p.x < -5));
  assert.ok(push.points.at(-1).x > push.points[0].x);
  assert.equal(pull.kind, "ahead");
  assert.ok(pull.points.every((p) => p.x > 5));
  assert.ok(pull.points.at(-1).x > pull.points[0].x);
});
test("its length keeps between a smallest and a largest, however near the camera is", () => {
  for (const far of [60, 200, 900, 5000]) {
    const s = sight(far);
    const l = long(straight(cube(), new Vector3(1, 0, 0), false, s)[0].points, s);
    assert.ok(l >= LEAST - 3 && l <= MOST * 1.3, `${far}: ${l}`);
  }
});
test("a turn about the part's own axis goes round it, the way it turns", () => {
  const s = sight(200);
  const axis = new Vector3(0, -1, 0);
  const way = (degrees) => {
    const p = round(cube(), axis, new Vector3(), degrees, new Vector3(), s)[0].points;
    assert.ok(p.every((q) => Math.hypot(q.x, q.z) > Math.hypot(5, 5)));
    return p.slice(1).reduce((sum, q, i) => sum + new Vector3().crossVectors(p[i], q).dot(axis), 0);
  };
  assert.ok(way(360) > 0);
  assert.ok(way(-360) < 0);
});
test("a turn leaves its part in sight, however small it is and also seen at a slant", () => {
  const slanted = new PerspectiveCamera(20, 1, 1, 10000);
  slanted.up.set(0, 0, 1);
  for (const far of [200, 900, 3000]) {
    for (const [x, z] of [
      [0, 0],
      [0.6, 0.4],
      [0.8, 0.5],
    ]) {
      slanted.position.set(x * far, -far, z * far);
      slanted.lookAt(0, 0, 0);
      const s = new Sight(slanted, 640, 640);
      const [{ points }] = round(cube(), new Vector3(0, -1, 0), new Vector3(), 360, new Vector3(), s);
      const middle = s.px(new Vector3(0, -5, 0));
      const near = Math.min(...points.map((p) => Math.hypot(s.px(p).x - middle.x, s.px(p).y - middle.y)));
      assert.ok(near > 2 * HALF, `${far}, ${x}: ${near}`);
    }
  }
});
test("a part that swings has its arrow past its far end", () => {
  const s = sight(300);
  const p = round(cube(0, 0, -20), new Vector3(1, 0, 0), new Vector3(), 35, new Vector3(), s)[0];
  assert.equal(p.kind, "rim");
  assert.ok(p.points.every((q) => Math.hypot(q.y, q.z) > 25));
});
test("what would leave the picture is cut at the tail, and an arrow without its head is none", () => {
  const s = sight(200);
  const at = (x) => new Vector3(x, 0, 0);
  const way = (a, b) => Array.from({ length: 21 }, (_, i) => at(a + ((b - a) * i) / 20));
  const cut = within(way(-60, 0), s);
  assert.ok(cut?.every((p) => s.inside(s.px(p))));
  assert.deepEqual(cut.at(-1).toArray(), [0, 0, 0]);
  assert.equal(within(way(0, 60), s), null);
  assert.ok(long(within(way(-34, 34).slice(0, 20), s), s) <= 2.2 * MOST);
});
test("the drawing ends at the tip, with both sides of the head behind it", () => {
  const all = [
    ...drawn(
      [
        { x: 0, y: 0 },
        { x: 60, y: 0 },
        { x: 120, y: 0 },
      ],
      1,
    ).matchAll(/([-\d.]+) ([-\d.]+)/g),
  ].map((m) => [Number(m[1]), Number(m[2])]);
  assert.equal(Math.max(...all.map((p) => p[0])), 120);
  const [a, , b] = all.slice(-3);
  assert.equal(a[1], -b[1]);
  assert.ok(a[0] < 120 && a[0] > 120 - HEAD);
});
