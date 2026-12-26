/**
 * Writes examples/toy-harbour/toy-harbour.glb: a wooden toy harbour of 220 x 160 mm, every part a named object in its
 * finished place. Run it with `node scripts/example-toy-harbour.ts`. The water is at z = 6, the quay lies at the back.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { circle, glb, lathe, type Mesh, type Outline, type Part, placed, type Point, prism, rect } from "./solids.ts";

const parts: Part[] = [];
const add = (name: string, color: string, points: Mesh) => parts.push({ name, color, points });
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, bevel = 0.8) =>
  prism(rect(x0, y0, x1, y1), z0, z1, bevel);
/** Something round that stands: [radius, height] from its foot up. */
const stand = (profile: Point[], x: number, y: number, z: number) =>
  placed(lathe([[0, profile[0][1]], ...profile, [0, profile.at(-1)![1]]]), [x, y, z], [0, 0, 1]);
const WATER = 6;
const QUAY = 30;
const WOOD = "#d3a56c";
const RED = "#c8483c";
const WHITE = "#f1ece1";
const STONE = "#a7a49c";
const DARK = "#5d6068";

add("Water", "#5f9fc4", box(-110, -80, 0, 110, 80, WATER, 1.5));
add("Quay, left", STONE, box(-110, 20, WATER, -0.2, 80, QUAY, 1.5));
add("Quay, right", STONE, box(0.2, 20, WATER, 110, 80, QUAY, 1.5));
add("Ladder", WOOD, [
  ...[-56, -42].flatMap((x) => box(x - 1.5, 16, WATER, x + 1.5, 19.8, 36, 0.4)),
  ...[12, 19, 26].flatMap((z) => box(-55, 17, z, -43, 19, z + 2.4, 0)),
]);
[-94, -22, 26].forEach((x, i) =>
  add(
    `Bollard ${i + 1}`,
    DARK,
    stand(
      [
        [4, 0],
        [3, 2],
        [3, 7],
        [4.6, 9],
        [4.6, 11],
      ],
      x,
      29,
      QUAY,
    ),
  ),
);

// The boat lies before the quay, its bow to the right.
const deck: Outline = [
  [-48, -48],
  [16, -48],
  [34, -42],
  [44, -32],
  [34, -22],
  [16, -16],
  [-48, -16],
];
add("Hull", RED, prism(deck, WATER, 20, 1.5));
add("Cabin", WHITE, box(-36, -43, 20, -6, -21, 38));
add("Cabin roof", WOOD, box(-39, -46, 38, -3, -18, 42));
add(
  "Mast",
  WOOD,
  stand(
    [
      [2, 0],
      [1.6, 52],
    ],
    10,
    -32,
    20,
  ),
);
add(
  "Flag",
  RED,
  placed(
    prism(
      [
        [0, 0],
        [20, 6],
        [0, 12],
      ],
      -0.6,
      0.6,
      0,
    ),
    [8.5, -32, 57],
    [0, -1, 0],
    [-1, 0, 0],
  ),
);

// The lighthouse on the right of the quay.
const L: Point = [72, 52];
add(
  "Lighthouse foot",
  STONE,
  stand(
    [
      [21, 0],
      [21, 5],
      [18, 9],
    ],
    ...L,
    QUAY,
  ),
);
[WHITE, RED, WHITE].forEach((color, i) =>
  add(
    `Ring ${i + 1}`,
    color,
    stand(
      [
        [16.5 - 1.7 * i, 0],
        [14.8 - 1.7 * i, 24],
      ],
      ...L,
      39 + 24 * i,
    ),
  ),
);
add(
  "Gallery",
  DARK,
  stand(
    [
      [17, 0],
      [17, 3],
    ],
    ...L,
    111,
  ),
);
add(
  "Lantern",
  "#f3d37a",
  stand(
    [
      [8, 0],
      [8, 13],
    ],
    ...L,
    114,
  ),
);
add(
  "Pointed roof",
  RED,
  stand(
    [
      [12, 0],
      [12, 1.5],
      [1, 17],
    ],
    ...L,
    127,
  ),
);
add(
  "Round roof",
  "#4f8a6b",
  stand(
    [
      [12, 0],
      [12, 1.5],
      [11, 6],
      [8.5, 9.8],
      [5, 12.2],
      [1, 13],
    ],
    ...L,
    127,
  ),
);

// The crane on the left, its arm out over the water.
add("Crane foot", DARK, box(-88, 42, QUAY, -60, 70, 37));
add("Crane tower", "#e0a63a", box(-79, 51, 37, -69, 61, 104));
add("Crane arm", "#e0a63a", box(-79.5, -42, 104, -68.5, 70, 112));
add("Hook", DARK, [
  ...prism(
    circle(0.8).map(([x, y]) => [x - 74, y - 34]),
    74,
    104,
    0,
  ),
  ...box(-78, -38, 66, -70, -30, 74),
]);

const folder = new URL("../examples/toy-harbour/", import.meta.url);
mkdirSync(folder, { recursive: true });
writeFileSync(new URL("toy-harbour.glb", folder), glb(parts));
