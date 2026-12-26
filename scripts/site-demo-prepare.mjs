/** The model of the page "Prepare your model": a footstool of four boards and six screws, every part an object with a name. It needs a build first. */
import { mkdirSync, writeFileSync } from "node:fs";
import { hardware } from "./hardware.mjs";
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
const HEAD = 4.25;
const SHANK = 2.3;
const shank = circle(SHANK);
/** The head of a screw is 8 mm wide and lies on the cone of its hole, this far below the face. */
const SUNK = 0.1;
/** The holes that the threads cut into: wider than the core of 2.5 mm, deeper than the 17.1 mm that the tips reach. */
const PILOT = [1.4, 18];
/** A hole through a board of `thick` with a cone of 90 degrees for the head; `out` points out of the face the head is in. */
const countersunk = (at, out, thick) => [
  hole(
    at,
    out,
    [
      [circle(HEAD), HEAD - SHANK, shank],
      [shank, thick - HEAD + SHANK],
    ],
    true,
  ),
  hole(
    at.map((a, i) => a - out[i] * thick),
    out.map((a) => -a),
    [[shank, 0]],
    true,
  ),
];
const SCREW = await hardware("countersunk-chipboard-screw-4x35");
/** It in a hole that begins at `top`, pointing into the direction `into`. */
const screw = (top, into) => ({
  points: SCREW,
  at: top.map((a, i) => a + into[i] * (SUNK + 35)),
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
    ...[-60, 60].map((y) => drill([s * 139, y, 202], [0, 0, 1], ...PILOT)),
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
      drill([-130, 71, 30], [-1, 0, 0], ...PILOT),
      drill([130, 71, 30], [1, 0, 0], ...PILOT),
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
