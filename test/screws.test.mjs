import assert from "node:assert/strict";
import { test } from "node:test";
import { cam, camBolt } from "../scripts/fittings.mjs";
import { hardware } from "../scripts/hardware.mjs";
import { screwHead, socketScrew, thumbScrew, woodScrew } from "../scripts/screws.mjs";

const screws = {
  wood: [woodScrew({ long: 19.4, r: 2, pitch: 1.8, head: [4, 2.4] }), 19.4, 4],
  socket: [socketScrew({ long: 14, r: 2, pitch: 1, head: [4.5, 3], key: [2.2, 2] }), 17, 4.5],
  "wood, with a shank": [
    woodScrew({ long: 48, r: 2, core: 1.25, pitch: 1.8, head: [4, 2.72], shank: 15, neck: 1.4, cross: [2.2, 2.4] }),
    48,
    4,
  ],
  furniture: [
    woodScrew({ long: 60, r: 3.5, pitch: 3, head: [5, 5], shank: 12, neck: 3.5, key: [2.31, 3.5], pointed: false }),
    60,
    5,
  ],
  "cam bolt": [camBolt(), 35, 3.8],
  "screw head": [screwHead({ head: [2, 0.8], cross: [1.25, 0.6] }), 0.8, 2],
  "chipboard screw 4 x 50": [await hardware("countersunk-chipboard-screw-4x50"), 50, 4],
  "wall plug": [await hardware("wall-plug-6x30-with-rim"), 30, 5.080354],
  cam: [cam(), 14, 7.4, 0.5],
  "cam without its lower side": [cam({ lower: false }), 14, 7.4, 0.5],
  thumb: [thumbScrew({ long: 11, r: 2, pitch: 1, head: [7.2, 6] }), 17, 7.2],
};
for (const [name, [points, high, wide, low = 0]] of Object.entries(screws)) {
  test(`${name}: it is closed, looks outwards and has its measures`, () => {
    const key = (p) =>
      p
        .toArray()
        .map((x) => Math.round(x * 1e4) + 0)
        .join();
    const edges = new Map();
    let volume = 0;
    for (let i = 0; i < points.length; i += 3) {
      const t = points.slice(i, i + 3);
      volume += t[0].dot(t[1].clone().cross(t[2])) / 6;
      t.forEach((p, k) => {
        const edge = `${key(p)} ${key(t[(k + 1) % 3])}`;
        edges.set(edge, (edges.get(edge) ?? 0) + 1);
      });
    }
    for (const [edge, n] of edges) {
      assert.equal(edges.get(edge.split(" ").reverse().join(" ")), n, edge);
    }
    assert.ok(volume > 0);
    assert.ok(points.length / 3 < 6000);
    assert.equal(Math.min(...points.map((p) => p.z)), low);
    assert.ok(Math.abs(Math.max(...points.map((p) => p.z)) - high) < 1e-6);
    assert.ok(Math.abs(Math.max(...points.map((p) => Math.hypot(p.x, p.y))) - wide) < 1e-6);
  });
}

test("the threads are right-handed", () => {
  // A crest that is followed counterclockwise, seen from the head, comes nearer to the head.
  const [points] = screws.socket;
  const crest = (degrees) =>
    points
      .filter((p) => Math.abs(Math.hypot(p.x, p.y) - 2) < 1e-3 && p.z > 5 && p.z < 9)
      .filter((p) => Math.abs(Math.atan2(p.y, p.x) - (degrees * Math.PI) / 180) < 1e-3)
      .map((p) => p.z);
  const [here, next] = [crest(0), crest(15)];
  assert.ok(here.length > 0);
  for (const z of here.filter((z) => z < 8)) {
    assert.ok(
      next.some((up) => Math.abs(up - z - 1 / 24) < 1e-3),
      String(z),
    );
  }
});
