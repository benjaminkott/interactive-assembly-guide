/**
 * Writes examples/side-table/side-table.glb: a flat-pack side table of 450 x 450 x 468 mm, every part a named object in
 * its finished place. Run it with `node scripts/example-furniture.mjs`.
 *
 * Numbers are millimetres as in the guide: x to the right, y to the back, z up. Every wooden part is a prism (an outline
 * seen from above, pulled up) with chamfered edges, and holes that are drilled into any of its flat faces.
 */
import { writeFileSync } from "node:fs";
import { circle, drill, glb, hole, lathe, placed, prism, v } from "./solids.mjs";

/**
 * The lower part of a cam's hole: round, 7.5 wide, but for a flat wall 5.8 from its middle, through which the bolt's bore
 * comes in. `x` mirrors it. The wall is the shape's first edge.
 */
const flat = Math.acos(5.8 / 7.5);
const pocket = (x) => {
  const arc = Array.from({ length: 21 }, (_, i) => {
    const a = flat + ((2 * Math.PI - 2 * flat) * i) / 20;
    return [7.5 * Math.cos(a) * x, 7.5 * Math.sin(a)];
  });
  return [arc.pop(), ...arc];
};
/** The points of a round bore of radius `r` in a face that looks along x, as `face` makes them. */
const bore = (at, sx, r) => circle(r).map(([a, b]) => v(at[0], at[1] + sx * a, at[2] + b));

// ── The wooden parts ──────────────────────────────────────────────────────────────────────────────────────────────────

const LEG = 183;
const FACE = 161; // the legs' middle, and their inner faces, both from the table's middle
const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const sides = [
  ["left", -1],
  ["right", 1],
];
const ends = [
  ["front", -1],
  ["back", 1],
];
const parts = [];
const add = (name, color, points) => parts.push({ name, color, points });

for (const [side, sx] of sides) {
  for (const [end, sy] of ends) {
    const x = sx * LEG;
    const y = sy * LEG;
    const h = 22;
    const c = 2;
    const outline = [
      [-h + c, -h],
      [h - c, -h],
      [h, -h + c],
      [h, h - c],
      [h - c, h],
      [-h + c, h],
      [-h, h - c],
      [-h, -h + c],
    ].map(([a, b]) => [x + a, y + b]);
    const holes = [
      // for the two side rails: dowels, and screws from outside, sunk 10 mm
      ...[402, 438, 173].map((z) => drill([x, sy * FACE, z], [0, -sy, 0], 4, 15.5)),
      ...[420, 148].flatMap((z) => [
        hole(
          [x, sy * (LEG + h), z],
          [0, sy, 0],
          [
            [circle(5), 10],
            [circle(3.5), 34],
          ],
          true,
        ),
        hole([x, sy * FACE, z], [0, -sy, 0], [[circle(3.5), 0]], true),
      ]),
      // for the front or back rail: a dowel and a cam bolt
      drill([sx * FACE, y, 402], [-sx, 0, 0], 4, 15.5),
      drill([sx * FACE, y, 428], [-sx, 0, 0], 2.5, 11),
      drill([x, y, 450], [0, 0, 1], 4, 15.5),
    ];
    add(`Leg, ${end} ${side}`, "#c99a62", prism(outline, 0, 450, 1.5, holes));
  }
}

for (const [side, sx] of sides) {
  const x = sx * LEG;
  const outline = rect(x - 9, -FACE, x + 9, FACE);
  add(
    `Side rail, ${side}`,
    "#dcbb8a",
    prism(
      outline,
      390,
      450,
      1,
      ends.flatMap(([, sy]) => [
        ...[402, 438].map((z) => drill([x, sy * FACE, z], [0, sy, 0], 4, 15.5)),
        drill([x, sy * FACE, 420], [0, sy, 0], 3.5, 26.5),
      ]),
    ),
  );
  add(
    `Shelf rail, ${side}`,
    "#dcbb8a",
    prism(
      outline,
      135,
      185,
      1,
      ends.flatMap(([, sy]) => [
        drill([x, sy * FACE, 173], [0, sy, 0], 4, 15.5),
        drill([x, sy * FACE, 148], [0, sy, 0], 3.5, 26.5),
        drill([x - sx * 9, sy * 100, 159], [-sx, 0, 0], 4, 12.5),
      ]),
    ),
  );
}

for (const [end, sy] of ends) {
  const y = sy * LEG;
  add(
    `Cross rail, ${end}`,
    "#e3c597",
    prism(
      rect(-FACE, y - 9, FACE, y + 9),
      390,
      450,
      1,
      sides.flatMap(([, sx]) => [
        drill([sx * FACE, y, 402], [sx, 0, 0], 4, 15.5),
        hole([sx * FACE, y, 428], [sx, 0, 0], [[circle(4.5), 16.2]], true),
        {
          ...hole(
            [sx * (FACE - 22), y - sy * 9, 428],
            [0, -sy, 0],
            [
              [circle(7.6), 3.5],
              [pocket(sx * sy), 10.5],
            ],
          ),
          port: { edge: 0, ring: bore([sx * (FACE - 16.2), y, 428], sx, 4.5) },
        },
      ]),
    ),
  );
}

{
  const a = 174;
  const b = FACE;
  const outline = [
    [-b, -a],
    [b, -a],
    [b, -b],
    [a, -b],
    [a, b],
    [b, b],
    [b, a],
    [-b, a],
    [-b, b],
    [-a, b],
    [-a, -b],
    [-b, -b],
  ];
  add(
    "Shelf",
    "#d3ab74",
    prism(
      outline,
      150,
      168,
      1,
      sides.flatMap(([, sx]) => ends.map(([, sy]) => drill([sx * a, sy * 100, 159], [sx, 0, 0], 4, 18.5))),
    ),
  );
}
{
  const corners = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  const outline = corners.flatMap(([sx, sy], q) =>
    Array.from({ length: 7 }, (_, i) => {
      const t = ((q + i / 6) * Math.PI) / 2;
      return [sx * 209 + 16 * Math.cos(t), sy * 209 + 16 * Math.sin(t)];
    }),
  );
  add(
    "Top",
    "#c48f56",
    prism(
      outline,
      450,
      468,
      2,
      corners.map(([sx, sy]) => drill([sx * LEG, sy * LEG, 450], [0, 0, -1], 4, 15.5)),
    ),
  );
}

// ── The hardware ──────────────────────────────────────────────────────────────────────────────────────────────────────

const dowel = lathe([
  [0, 0],
  [3, 0],
  [4, 1.5],
  [4, 28.5],
  [3, 30],
  [0, 30],
]);
const putDowel = (name, from, axis) => add(`Dowel ${name}`, "#a8733f", placed(dowel, from, axis));
for (const [side, sx] of sides) {
  for (const [end, sy] of ends) {
    const where = `${end} ${side}`;
    for (const [n, z] of [
      ["high", 438],
      ["low", 402],
      ["shelf-rail", 173],
    ]) {
      putDowel(`rail ${n} ${where}`, [sx * LEG, sy * (FACE - 15), z], [0, sy, 0]);
    }
    putDowel(`cross ${where}`, [sx * (FACE - 15), sy * LEG, 402], [sx, 0, 0]);
    putDowel(`shelf ${where}`, [sx * (174 - 18), sy * 100, 159], [sx, 0, 0]);
    putDowel(`top ${where}`, [sx * LEG, sy * LEG, 435], [0, 0, 1]);
  }
}

// A screw 7 x 60 with a hex socket, its tip at 0 and its head at the top.
const thread = Array.from({ length: 13 }, (_, i) => [
  [2.5, 4 + 3 * i],
  [3.5, 5.5 + 3 * i],
]).flat();
const screw = [
  ...lathe([[0, 0], [2, 0], ...thread, [2.5, 43], [3.5, 44], [3.5, 55], [0, 55]]),
  ...prism(circle(4.8), 55, 60, 0.6, [hole([0, 0, 60], [0, 0, 1], [[circle(2.4, 6), 3.5]])]),
];
for (const [side, sx] of sides) {
  for (const [end, sy] of ends) {
    for (const [n, z] of [
      ["upper", 420],
      ["lower", 148],
    ]) {
      add(`Screw ${n} ${end} ${side}`, "#8f969e", placed(screw, [sx * LEG, sy * (LEG + 22 - 65), z], [0, sy, 0]));
    }
  }
}

// The cam bolt goes 11 mm into the leg; its head ends up in the middle of the cam.
const bolt = [
  ...lathe([
    [0, 0],
    [1.8, 0],
    [2.5, 1.5],
    [1.9, 3],
    [2.5, 4.5],
    [1.9, 6],
    [2.5, 7.5],
    [1.9, 9],
    [2.5, 11],
    [4.4, 11],
    [4.4, 12.5],
    [3, 12.5],
    [3, 31],
    [4.5, 31],
    [4.5, 35],
    [0, 35],
  ]),
];
// The cam: a lid with a cross in it, over a hook that leaves the bolt's way open while it turns half round.
const cross = [
  [1.3, 1.3],
  [1.3, 4.8],
  [-1.3, 4.8],
  [-1.3, 1.3],
  [-4.8, 1.3],
  [-4.8, -1.3],
  [-1.3, -1.3],
  [-1.3, -4.8],
  [1.3, -4.8],
  [1.3, -1.3],
  [4.8, -1.3],
  [4.8, 1.3],
];
const arc = (r, from, to) =>
  Array.from({ length: 9 }, (_, i) => {
    const a = ((from + ((to - from) * i) / 8) * Math.PI) / 180;
    return [r * Math.cos(a), r * Math.sin(a)];
  });
const cam = [
  ...prism(circle(7.4), 11, 14, 0.4, [hole([0, 0, 14], [0, 0, 1], [[cross, 2.5]])]),
  ...prism([...arc(7.4, 220, 320), ...arc(5, 320, 220)], 0, 11, 0),
];
for (const [side, sx] of sides) {
  for (const [end, sy] of ends) {
    add(`Cam bolt ${end} ${side}`, "#a9b0b8", placed(bolt, [sx * (FACE + 11), sy * LEG, 428], [-sx, 0, 0]));
    add(`Cam ${end} ${side}`, "#7d858f", placed(cam, [sx * (FACE - 22), sy * (LEG + 5), 428], [0, -sy, 0], [sx, 0, 0]));
  }
}

// Spaces become underscores in three.js' glTF loader, so the names are read back with them; see guide.json.
const file = glb(parts.map((p) => ({ ...p, name: p.name.replace(/,/g, "").replace(/ /g, "-").toLowerCase() })));
writeFileSync(new URL("../examples/side-table/side-table.glb", import.meta.url), file);
console.log(`${parts.length} parts, ${Math.round(file.length / 1024)} KB`);
