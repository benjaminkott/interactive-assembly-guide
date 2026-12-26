/** The model of the page "Prepare your model": a footstool of four boards and six screws, every part an object with a name. */
import { mkdirSync, writeFileSync } from "node:fs";
import { woodScrew } from "./screws.mjs";
import { circle, drill, glb, hole, prism } from "./solids.mjs";

const box = (x0, y0, z0, x1, y1, z1, holes = []) =>
  prism(
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
    z0,
    z1,
    1,
    holes,
  );
const HEAD = 4.3;
const SHANK = 2.3;
/** A hole through a board of `thick` for a screw whose head ends flush; `out` points out of the face the head is in. */
const countersunk = (at, out, thick) => [
  hole(
    at,
    out,
    [
      [circle(HEAD), 3],
      [circle(SHANK), thick - 3],
    ],
    true,
  ),
  hole(
    at.map((a, i) => a - out[i] * thick),
    out.map((a) => -a),
    [[circle(SHANK), 0]],
    true,
  ),
];
/**
 * A countersunk chipboard screw 4 x 35 with a thread all the way up. Thread 4 mm, core 2.5, head 8, cross PZ2: common products (their
 * lists say 7.9 to 8 and 2.5). Pitch 1.8 and the 90 degrees of the head: usual, assumed here.
 */
const SCREW = woodScrew({
  long: 35,
  r: 2,
  core: 1.25,
  pitch: 1.8,
  head: [4, 2.72],
  neck: 1.4,
  cross: [2.2, 2.4],
  n: 20,
});
/** It with its head at `top`, pointing into the direction `into`. */
const screw = (top, into) => ({
  points: SCREW,
  at: top.map((a, i) => a + into[i] * 35),
  axis: into.map((a) => -a),
  x: into[2] ? [1, 0, 0] : [0, 1, 0],
});

const WOOD = "#d9b98a";
const DARK = "#b98a57";
const STEEL = "#8d949c";
const TOPS = [-139, 139].flatMap((x) => [-60, 60].map((y) => [x, y, 220]));
const ENDS = [-1, 1].map((s) => [s * 148, 71, 30]);

const side = (s, name) => ({
  name,
  color: DARK,
  points: box(Math.min(s * 130, s * 148), -90, 0, Math.max(s * 130, s * 148), 90, 202, [
    ...[-60, 60].map((y) => drill([s * 139, y, 202], [0, 0, 1], SHANK, 17)),
    ...countersunk([s * 148, 71, 30], [s, 0, 0], 18),
  ]),
});
const parts = [
  side(-1, "Left side"),
  side(1, "Right side"),
  {
    name: "Rail",
    color: WOOD,
    points: box(-130, 62, 0, 130, 80, 60, [
      drill([-130, 71, 30], [-1, 0, 0], SHANK, 17),
      drill([130, 71, 30], [1, 0, 0], SHANK, 17),
    ]),
  },
  {
    name: "Top",
    color: WOOD,
    points: box(
      -170,
      -105,
      202,
      170,
      105,
      220,
      TOPS.flatMap((at) => countersunk(at, [0, 0, 1], 18)),
    ),
  },
  ...ENDS.map((at, i) => ({ name: `Screw ${i + 1}`, color: STEEL, ...screw(at, [-Math.sign(at[0]), 0, 0]) })),
  ...TOPS.map((at, i) => ({ name: `Screw ${i + 3}`, color: STEEL, ...screw(at, [0, 0, -1]) })),
];

const folder = new URL("../site/demos/prepare/", import.meta.url);
mkdirSync(folder, { recursive: true });
const file = glb(parts);
writeFileSync(new URL("stool.glb", folder), file);
console.log(`prepare: ${parts.length} parts, ${Math.round(file.length / 1024)} KB`);
