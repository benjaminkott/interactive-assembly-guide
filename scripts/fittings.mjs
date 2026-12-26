/**
 * Small things that hold others together and are no screws: a wall plug, and a cam lock with its bolt. Numbers are millimetres; each
 * stands on its lower end at z = 0. Every maker says where its sizes come from.
 */
import { Vector3 } from "three";
import { cross, DRIVES, machine } from "./screws.mjs";
import { circle, hole, lathe, loft, patch, prism } from "./solids.mjs";

/**
 * A nylon wall plug 6 x 30 with a rim, its tip at 0 and its rim at the top. For a hole of 6 mm, 30 long, for screws of 4 to 5 mm:
 * common products (fischer SX 6 x 30). The rim of 8 mm, the seven ribs, the slit and the bore are assumed.
 */
export function wallPlug() {
  const BORE = 1.3;
  const SLIT = 0.5;
  const LOW = 2.35; // the radius between the ribs
  const RIB = 3;
  const [from, to] = [3, 24];
  const out = lathe(
    [
      [0, 0],
      [1.7, 0],
      [LOW, 1.2],
      [LOW, from + 0.01],
      [0, from + 0.01],
    ],
    24,
  );
  // Two halves with a slit between them. A rib rises towards the rim and ends in a step, so that it goes in but not out.
  const half = (r) => {
    const a = Math.asin(SLIT / r);
    const b = Math.asin(SLIT / BORE);
    return [
      ...Array.from({ length: 9 }, (_, i) => a + ((Math.PI - 2 * a) * i) / 8).map((t) => [r, t]),
      ...Array.from({ length: 4 }, (_, i) => Math.PI - b - ((Math.PI - 2 * b) * i) / 3).map((t) => [BORE, t]),
    ].map(([s, t]) => [s * Math.cos(t), s * Math.sin(t)]);
  };
  const high = (to - from) / 7;
  const rings = Array.from({ length: 7 }, (_, i) => from + i * high).flatMap((z) => [
    [half(LOW), z],
    [half(RIB), z + 0.75 * high],
    [half(RIB), z + 0.9 * high],
    [half(LOW), z + 0.9 * high],
  ]);
  const one = loft([...rings, [half(LOW), to]]);
  out.push(...one, ...one.map((p) => new Vector3(-p.x, -p.y, p.z)));
  // The closed neck, and the rim with the hole for the screw in it.
  out.push(
    ...lathe(
      [
        [BORE, to - 0.01],
        [LOW, to - 0.01],
        [LOW, 28.4],
        [RIB, 29],
        [4, 29],
        [4, 29.8],
        [3.8, 30],
        [2.1, 30],
        [BORE, 28.5],
        [BORE, to - 0.01],
      ],
      24,
    ),
  );
  return out;
}

/**
 * The bolt of a cam lock, its thread at the bottom. For a hole of 5 mm, 11 mm of it in the wood, head 6.5: common products (Häfele
 * Minifix S200). They are sold for 24 and 34 mm from the wood to the middle of the cam; the example has room for 22. Thread 6 mm with
 * pitch 1.8 and core 4.2, collar 7.6, shaft 6 and neck 4: assumed.
 */
export function camBolt() {
  const rings = [
    [3.6, 0],
    [3.8, 0.2],
    [3.8, 1.3],
    [3.6, 1.5],
    [3, 1.5],
    [3, 13.5],
    [2, 14.5],
    [2, 20],
    [2.6, 20],
    [3.25, 20.8],
    [3.25, 23.4],
    [2.65, 24],
  ].map(([r, z]) => [circle(r, 24), z]);
  return machine({ long: 11, r: 3, core: 2.1, pitch: 1.8 }, rings, DRIVES.cross(2, 2));
}

/**
 * The cam, its lid at the top: a zinc housing 15 for wood of 18 mm. Hole 15 mm wide and 14 deep, the bolt 9 mm below the lid, for a
 * cross PZ2: common products (Häfele Minifix 15/18). The body of 14.8 x 13.5, its walls and the arrow are assumed.
 *
 * It is drawn locked: the bolt comes from +x and its neck lies in the slot. Half a turn back, the open side looks to +x and lets the
 * head in. The wall round the head comes nearer to it along the slot, that is what pulls.
 *
 * A real one grips the neck from both sides of the slot, so a locked cam cannot be lifted off the bolt. Without the `lower` side it
 * can: `new` takes a model apart by straight ways only.
 */
export function cam({ lower = true } = {}) {
  const R = 7.4;
  const [OPEN, SLOT, END] = [122, 238, 390]; // degrees: the open side begins, the slot begins, the slot ends
  const heights = [0.5, 2.6, 7.4, 11];
  const wall = Array.from({ length: 31 }, (_, i) => SLOT + ((OPEN + 360 - SLOT) * i) / 30);
  // The end of the slot is one of the angles.
  wall[wall.findIndex((a) => a > END - 4)] = END;
  const solid = (i, k) =>
    i >= 0 && i < wall.length - 1 && k >= 0 && k < 3 && (k === 2 || (k === 0 && lower) || wall[i] >= END);
  const at = (i, k, inside) => {
    const a = (wall[i] * Math.PI) / 180;
    const r = inside ? 4 + 0.8 * Math.max(0, (360 - wall[i]) / (360 - SLOT)) : R;
    return new Vector3(r * Math.cos(a), r * Math.sin(a), heights[k]);
  };
  const out = [];
  for (let i = 0; i < wall.length - 1; i++) {
    for (let k = 0; k < 3; k++) {
      if (!solid(i, k)) {
        continue;
      }
      const j = i + 1;
      const up = k + 1;
      patch(out, at(i, k), at(j, k), at(j, up), at(i, up));
      patch(out, at(j, k, true), at(i, k, true), at(i, up, true), at(j, up, true));
      if (!solid(i, up)) {
        patch(out, at(i, up), at(j, up), at(j, up, true), at(i, up, true));
      }
      if (!solid(i, k - 1)) {
        patch(out, at(j, k), at(i, k), at(i, k, true), at(j, k, true));
      }
      if (!solid(i - 1, k)) {
        patch(out, at(i, k, true), at(i, k), at(i, up), at(i, up, true));
      }
      if (!solid(j, k)) {
        patch(out, at(j, k), at(j, k, true), at(j, up, true), at(j, up));
      }
    }
  }
  // The arrow points to the open side: it looks to the bolt when that comes in.
  const arrow = [
    [-0.8, 0],
    [0.6, -1],
    [0.6, 1],
  ];
  const lid = prism(circle(R, 36), 11, 14, 0.3, [
    hole([0, 0, 14], [0, 0, 1], [[cross(4.2, 1.9), 2.4]]),
    hole([-5.7, 0, 14], [0, 0, 1], [[arrow, 0.4]]),
  ]);
  return [...out, ...lid];
}
