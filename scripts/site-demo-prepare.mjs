/** The model of the page "Prepare your model": a footstool of four boards and six screws, every part an object with a name. */
import { mkdirSync, writeFileSync } from "node:fs";
import { circle, drill, glb, hole, lathe, placed, prism } from "./solids.mjs";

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
/** A screw of 35 mm with its head at `top`, pointing into the direction `into`. */
const screw = (top, into) =>
  placed(
    lathe(
      [
        [0, 0],
        [2.2, 4],
        [2.2, 32],
        [4.2, 35],
        [0, 35],
      ],
      20,
    ),
    top.map((a, i) => a + into[i] * 35),
    into.map((a) => -a),
    into[2] ? [1, 0, 0] : [0, 1, 0],
  );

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
  ...ENDS.map((at, i) => ({ name: `Screw ${i + 1}`, color: STEEL, points: screw(at, [-Math.sign(at[0]), 0, 0]) })),
  ...TOPS.map((at, i) => ({ name: `Screw ${i + 3}`, color: STEEL, points: screw(at, [0, 0, -1]) })),
];

const folder = new URL("../site/demos/prepare/", import.meta.url);
mkdirSync(folder, { recursive: true });
const file = glb(parts);
writeFileSync(new URL("stool.glb", folder), file);
console.log(`prepare: ${parts.length} parts, ${Math.round(file.length / 1024)} KB`);
