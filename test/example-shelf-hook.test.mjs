import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (name) => {
  const b = readFileSync(new URL(`../examples/shelf-hook/${name}.stl`, import.meta.url));
  return Array.from({ length: b.readUInt32LE(80) }, (_, i) =>
    [1, 2, 3].map((k) => [0, 1, 2].map((m) => b.readFloatLE(84 + 50 * i + 12 * k + 4 * m))),
  );
};
const plate = read("plate");
const hook = read("hook");

test("plate and hook of the shelf hook are closed", () => {
  for (const [name, solid] of Object.entries({ plate, hook })) {
    const edges = new Map();
    const key = (p) => p.map((x) => Math.round(x * 1e4)).join();
    for (const t of solid) {
      t.forEach((p, i) => {
        const [a, b] = [key(p), key(t[(i + 1) % 3])];
        edges.set(`${a} ${b}`, (edges.get(`${a} ${b}`) ?? 0) + 1);
      });
    }
    for (const [edge, n] of edges) {
      assert.equal(edges.get(edge.split(" ").reverse().join(" ")), n, `${name}: ${edge}`);
    }
  }
});

/** The outline of a solid at a height y, as pairs of points [x, z]. */
const cut = (solid, y) =>
  solid.flatMap((t) => {
    const points = t.flatMap((p, i) => {
      const q = t[(i + 1) % 3];
      const k = (y - p[1]) / (q[1] - p[1]);
      return p[1] < y !== q[1] < y ? [[p[0] + k * (q[0] - p[0]), p[2] + k * (q[2] - p[2])]] : [];
    });
    return points.length === 2 ? [points] : [];
  });
/** Where a line at a height z is inside an outline: from x to x, pair by pair. */
const inside = (outline, z) =>
  outline
    .flatMap(([a, b]) => (a[1] < z !== b[1] < z ? [a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0])] : []))
    .sort((a, b) => a - b);
const GRID = 0.1;
const cuts = new Map();
/** What hook and plate share, in mm³, where the hook stands `back` mm before its place and is turned by `degrees` about y. */
const shared = (back, degrees) => {
  const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  let sum = 0;
  for (let y = -5 + GRID / 2; y < 0; y += GRID) {
    const own = (name, solid, at) => {
      const key = `${name} ${at.toFixed(4)}`;
      cuts.has(key) || cuts.set(key, cut(solid, at));
      return cuts.get(key);
    };
    const there = own("plate", plate, y);
    const here = own("hook", hook, y + back).map((e) => e.map(([x, z]) => [x * c + z * s, z * c - x * s]));
    for (let z = -11 + GRID / 2; here.length && z < 11; z += GRID) {
      const [p, q] = [inside(there, z), inside(here, z)];
      for (let i = 0; i + 1 < p.length; i += 2) {
        for (let k = 0; k + 1 < q.length; k += 2) {
          sum += Math.max(0, Math.min(p[i + 1], q[k + 1]) - Math.max(p[i], q[k])) * GRID * GRID;
        }
      }
    }
  }
  return sum;
};

test("the hook goes into the plate, turns, passes the bump, and is stopped", () => {
  // The guide pushes it in turned by 90 degrees and then turns it back to 0.
  for (let back = 50; back >= 0; back -= 1) {
    assert.ok(shared(back, 90) < 0.01, `${back} mm before its place: ${shared(back, 90)}`);
  }
  const way = Array.from({ length: 46 }, (_, i) => 90 - 2 * i).map((degrees) => [degrees, shared(0, degrees)]);
  const bump = way.filter(([, much]) => much > 0.01);
  assert.ok(bump.length && bump.every(([degrees, much]) => degrees >= 2 && degrees <= 50 && much < 3), String(bump));
  assert.ok(shared(0, -5) > 1, "the end of the pocket stops it");
  assert.ok(shared(1, 0) > 1, "it cannot be pulled out");
  // The collar lets it go 0.15 mm further in, and even there the bump is felt.
  assert.equal(shared(-0.14, 0), 0);
  assert.ok(shared(-0.14, 20) > 0.1, "it cannot turn past the bump unfelt");
});
