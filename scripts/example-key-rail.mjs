/**
 * Writes examples/key-rail/key-rail.glb: a key rail of 240 x 60 mm for the wall, every part a named object in its
 * finished place. Run it with `node scripts/example-key-rail.mjs`. The wall is at y = 0, the rail stands in front of it.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { circle, drill, glb, hole, lathe, placed, prism } from "./solids.mjs";

const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const parts = [];
const add = (name, color, points) => parts.push({ name, color, points });
const FRONT = -19;
const BACK = -1;
const PEGS = [-75, -25, 25, 75];
const PEG = 24;
const SCREWS = [-100, 100];

/** A hole right through the rail, wider at the front for the screw's head. */
const through = (x) => [
  hole(
    [x, FRONT, 40],
    [0, -1, 0],
    [
      [circle(4.5), 5],
      [circle(2.6), 13],
    ],
    true,
  ),
  hole([x, BACK, 40], [0, 1, 0], [[circle(2.6), 0]], true),
];
add(
  "Rail",
  "#c99a62",
  prism(rect(-120, FRONT, 120, BACK), 0, 60, 1.5, [
    ...PEGS.map((x) => drill([x, FRONT, PEG], [0, -1, 0], 4, 12)),
    ...SCREWS.flatMap(through),
    ...[-80, 80].map((x) => drill([x, -10, 60], [0, 0, 1], 3, 12)),
  ]),
);
PEGS.forEach((x, i) =>
  add(
    `Peg ${i + 1}`,
    "#e3c597",
    placed(
      lathe([
        [0, 0],
        [3.9, 0],
        [3.9, 40],
        [6, 42],
        [6, 47],
        [4.5, 49],
        [0, 49],
      ]),
      [x, FRONT + 11, PEG],
      [0, -1, 0],
    ),
  ),
);

SCREWS.forEach((x, i) => {
  add(
    `Screw ${i + 1}`,
    "#8d939c",
    placed(
      lathe([
        [0, 0],
        [1.2, 3],
        [2.2, 6],
        [2.2, 44],
        [4.2, 47],
        [4.2, 48],
        [1.6, 48],
        [1.6, 46.5],
        [0, 46.5],
      ]),
      [x, 33.5, 40],
      [0, -1, 0],
    ),
  );
  add(
    `Wall plug ${i + 1}`,
    "#d9d9d4",
    placed(
      lathe([
        [0, 0],
        [2.4, 0],
        [3, 3],
        [3, 36],
        [0, 36],
      ]),
      [x, 36, 40],
      [0, -1, 0],
    ),
  );
});
[-60, 60].forEach((x, i) => add(`Strip ${i + 1}`, "#f2f2ee", prism(rect(x - 35, BACK, x + 35, 0), 18, 42, 0)));

// The tray in one piece: a floor, a lip in front, a back, and two pins that go into the rail.
const side = [
  [-76, 60],
  [-1, 60],
  [-1, 125],
  [-6, 125],
  [-6, 65],
  [-71, 65],
  [-71, 92],
  [-76, 92],
];
const tray = prism(side, -100, 100, 0.8).map((p) => p.clone().set(p.z, p.x, p.y));
add("Letter tray", "#dcbb8a", [
  ...tray,
  ...[-80, 80].flatMap((x) =>
    prism(
      circle(2.9).map(([a, b]) => [x + a, b - 10]),
      49,
      60.5,
      0,
    ),
  ),
]);

// What hangs and stands there in the end.
const key = [
  ...prism(circle(11), 0, 2.4, 0.4, [
    hole([0, 0, 2.4], [0, 0, 1], [[circle(5), 2.4]], true),
    hole([0, 0, 0], [0, 0, -1], [[circle(5), 0]], true),
  ]),
  ...prism(
    [
      [-2.5, -48],
      [2.5, -48],
      [2.5, -44],
      [7, -44],
      [7, -40],
      [2.5, -40],
      [2.5, -36],
      [6, -36],
      [6, -31],
      [2.5, -31],
      [2.5, -10],
      [-2.5, -10],
    ],
    0.2,
    2.2,
    0,
  ),
];
[
  [-75, "#b8953f"],
  [25, "#9aa0a8"],
].forEach(([x, color], i) => add(`Key ${i + 1}`, color, placed(key, [x, -40, PEG - 1], [0, -1, 0], [1, 0, 0])));
[
  [-35, 105, "#f4f1e8"],
  [-48, 95, "#dfe7ee"],
  [-58, 100, "#f1dcd2"],
].forEach(([y, high, color], i) =>
  add(`Letter ${i + 1}`, color, prism(rect(-70 + 12 * i, y - 0.6, 60 + 12 * i, y + 0.6), 65, 65 + high, 0)),
);

const folder = new URL("../examples/key-rail/", import.meta.url);
mkdirSync(folder, { recursive: true });
writeFileSync(new URL("key-rail.glb", folder), glb(parts));
