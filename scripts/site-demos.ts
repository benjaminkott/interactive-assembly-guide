/** The small models that show one idea each on the site: a wall shelf that hangs on two studs, a band round a box, a desk tray that is glued, a felt pad that is cut out, a light with its wires. */
import { mkdirSync, writeFileSync } from "node:fs";
import type { Vector3 } from "three";
import { hardware } from "./hardware.ts";
import { screwHead } from "./screws.ts";
import {
  circle,
  drill,
  glb,
  hole,
  type Hole,
  lathe,
  level,
  type Mesh,
  type Outline,
  type Part,
  placed,
  type Point,
  prism,
  ring,
  skin,
  v,
} from "./solids.ts";

const write = (name: string, parts: Part[]) => {
  const folder = new URL(`../site/demos/${name}/`, import.meta.url);
  mkdirSync(folder, { recursive: true });
  const file = glb(parts);
  writeFileSync(new URL(`${name}.glb`, folder), file);
  console.log(`${name}: ${parts.length} parts, ${Math.round(file.length / 1024)} KB`);
};
const arc = (x: number, y: number, r: number, from: number, to: number, n = 6): Outline =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [x + r * Math.cos(a), y + r * Math.sin(a)];
  });
const rounded = (x0: number, y0: number, x1: number, y1: number, r: number): Outline => [
  ...arc(x1 - r, y0 + r, r, -90, 0),
  ...arc(x1 - r, y1 - r, r, 0, 90),
  ...arc(x0 + r, y1 - r, r, 90, 180),
  ...arc(x0 + r, y0 + r, r, 180, 270),
];
/** Drawn as seen from the front, with its back at `y`, growing towards the reader. */
const upright = (outline: Outline, y: number, thick: number, c: number, holes: Hole[] = []) =>
  placed(prism(outline, 0, thick, c, holes), [0, y, 0], [0, -1, 0], [1, 0, 0]);
const through = (x: number, z: number, shape: Outline, thick: number) => [
  hole([x, z, thick], [0, 0, 1], [[shape, thick]], true),
  hole([x, z, 0], [0, 0, -1], [[shape.map(([a, b]): Point => [a, -b]).reverse(), 0]], true),
];

// ── The wall shelf: the heads of the studs go through the wide end of the keyholes, then the shelf comes down on them ──

const DROP = 13;
const STUD = 34;
const UP = 22;
const key = (() => {
  const slot = 3.6;
  const wide = 7.6;
  const a = (Math.asin(slot / wide) * 180) / Math.PI;
  return [...arc(0, 0, slot, 0, 180, 10), ...arc(0, -DROP, wide, 90 + a, 450 - a, 22)];
})();
write("shelf", [
  {
    name: "plate",
    color: "#4d6b80",
    points: [
      ...upright(rounded(-50, -4, 50, 40, 6), 6, 6, 1),
      ...[-STUD, STUD].flatMap((x) =>
        placed(
          lathe(
            [
              [0, 0],
              [3.2, 0],
              [3.2, 5.2],
              [6.4, 5.2],
              [6.4, 7.6],
              [5.6, 8.4],
              [0, 8.4],
            ],
            24,
          ),
          [x, 0, UP],
          [0, -1, 0],
          [1, 0, 0],
        ),
      ),
    ],
  },
  {
    name: "shelf",
    color: "#e0a03c",
    points: [
      ...upright(
        rounded(-62, -26, 62, 46, 7),
        -0.4,
        4.2,
        0.8,
        [-STUD, STUD].flatMap((x) => through(x, UP, key, 4.2)),
      ),
      ...prism(rounded(-62, -52, 62, -4.4, 7), -26, -20, 0.8),
    ],
  },
]);

// ── The band: made in the shape it ends in, with enough edges across it to bend ───────────────────────────────────────

const HALF = 23;
const TOP = 34;
const FOOT = 8;
const WIDE = 13;
const THICK = 1.8;
const ROUND = 3;
const line = [
  [-HALF, FOOT],
  ...Array.from({ length: 9 }, (_, i) => [-HALF, FOOT + ((TOP - ROUND - FOOT) * (i + 1)) / 9]),
  ...arc(-HALF + ROUND, TOP - ROUND, ROUND, 180, 90, 8).slice(1),
  ...Array.from({ length: 15 }, (_, i) => [-HALF + ROUND + ((2 * HALF - 2 * ROUND) * (i + 1)) / 15, TOP]),
  ...arc(HALF - ROUND, TOP - ROUND, ROUND, 90, 0, 8).slice(1),
  ...Array.from({ length: 9 }, (_, i) => [HALF, TOP - ROUND - ((TOP - ROUND - FOOT) * (i + 1)) / 9]),
];
const normals = line.map((_, i) => {
  const a = line[Math.max(0, i - 1)];
  const b = line[Math.min(line.length - 1, i + 1)];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
});
const band = (() => {
  const out: Mesh = [];
  const at = (i: number, x: number, off: number) =>
    v(x, line[i][0] + normals[i][0] * off, line[i][1] + normals[i][1] * off);
  const quad = (a: Vector3, b: Vector3, c: Vector3, d: Vector3) => out.push(a, b, c, a, c, d);
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b, c, d] = [at(i, -WIDE, THICK), at(i, WIDE, THICK), at(i + 1, WIDE, THICK), at(i + 1, -WIDE, THICK)];
    const [e, f, g, h] = [at(i, -WIDE, 0), at(i, WIDE, 0), at(i + 1, WIDE, 0), at(i + 1, -WIDE, 0)];
    quad(a, b, c, d);
    quad(f, e, h, g);
    quad(e, a, d, h);
    quad(b, f, g, c);
  }
  const n = line.length - 1;
  quad(at(0, -WIDE, 0), at(0, WIDE, 0), at(0, WIDE, THICK), at(0, -WIDE, THICK));
  quad(at(n, -WIDE, THICK), at(n, WIDE, THICK), at(n, WIDE, 0), at(n, -WIDE, 0));
  return out;
})();
write("band", [
  {
    name: "box",
    color: "#5b7f95",
    points: [
      ...prism(rounded(-40, -HALF + 0.2, 40, HALF - 0.2, 2), 0, 24.6, 0.8),
      ...prism(rounded(-41, -HALF, 41, HALF, 2), 25, TOP, 0.8),
    ],
  },
  { name: "band", color: "#e0a03c", points: band },
]);

// ── A desk tray, glued ─────────────────────────────────────────────────────────────────────────────────────────────────

write("glue", [
  { name: "board", color: "#d9c7a3", points: prism(rounded(-65, -42.5, 65, 42.5, 6), 0, 10, 1) },
  {
    name: "badge",
    color: "#c8553d",
    points: placed(prism(circle(28, 64), 0, 5, 0), [-10, 6, 10], [0, 0, 1], [1, 0, 0]),
  },
  {
    name: "block",
    color: "#4d6b80",
    points: prism(
      rounded(26, -4, 56, 30, 4),
      10,
      34,
      0,
      [33, 41, 49].map((x) => drill([x, 13, 34], [0, 0, 1], 3.2, 18)),
    ),
  },
  { name: "rail", color: "#5f8a6b", points: prism(rounded(-55, -37, 55, -28, 1.5), 10, 17, 0) },
]);

// ── A felt pad, cut out along a template and laid into a tray ─────────────────────────────────────────────────────────

/** A rounded rectangle round the middle: half its width, half its depth, the radius of its corners. */
const around = (x: number, y: number, r: number) => rounded(-x, -y, x, y, r);
const [FLOOR, FELT] = [3, 3];
const padded = around(58, 38, 10);
/** A plate with a hole through it, of the shape `inner` round [x, y]. */
const plate = (outline: Outline, z0: number, z1: number, c: number, inner: Outline, x = 0, y = 0) =>
  prism(outline, z0, z1, c, [
    hole([x, y, z1], [0, 0, 1], [[inner, z1 - z0]], true),
    hole([x, y, z0], [0, 0, -1], [[inner.map(([a, b]): Point => [a, -b]).reverse(), 0]], true),
  ]);
write("cut", [
  {
    name: "tray",
    color: "#d9c7a3",
    points: (() => {
      const out: Mesh = [];
      const wall = [
        ring(around(61, 41, 11), 0),
        ring(around(62, 42, 12), 1),
        ring(around(68, 48, 16), 21),
        ring(around(67.2, 47.2, 15.2), 22),
        ring(around(65.6, 45.6, 13.6), 22),
        ring(around(64.8, 44.8, 13), 21),
        ring(around(59, 39, 10.5), FLOOR),
      ];
      level(out, wall[0], null, false);
      skin(out, wall);
      level(out, wall.at(-1)!, null, true);
      const grip = plate(rounded(66, -24, 85, 24, 8), 16, 21, 0.8, around(3.5, 15, 3.4), 76);
      return [...out, ...grip, ...placed(grip, [0, 0, 0], [0, 0, 1], [-1, 0, 0])];
    })(),
  },
  { name: "pad", color: "#5f8a6b", points: prism(padded, FLOOR, FLOOR + FELT, 0) },
  // The rest of the sheet: its hole has the shape of the pad, without a gap.
  { name: "offcut", color: "#5f8a6b", points: plate(around(78, 56, 2), FLOOR, FLOOR + FELT, 0, padded) },
  { name: "template", color: "#b98d62", points: plate(padded, FLOOR + FELT, FLOOR + FELT + 1.5, 0, circle(9, 32)) },
]);

// ── A light in a cabinet, for the wires: a controller, a lamp, a switch and the plug of the power supply ──────────────

const PITCH = 5.08;
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0.6, c = 0.4) =>
  prism(rounded(x0, y0, x1, y1, r), z0, z1, c);
/** Pins that point up in a row to the front: the plastic they stand in, and their metal. The first is at `y`, a plug sits 2.5 above `z`. */
const pins = (x: number, y: number, z: number, n: number) => ({
  plastic: box(x - 2, y - PITCH * (n - 1) - 2, z, x + 2, y + 2, z + 2.5, 0.3, 0.2),
  metal: Array.from({ length: n }, (_, i) =>
    box(x - 0.4, y - i * PITCH - 0.4, z + 2.5, x + 0.4, y - i * PITCH + 0.4, z + 8.5, 0.1, 0),
  ).flat(),
});
const four = pins(-20, 14, 9, 4);
const two = pins(33, 14, 3, 2);
write("wires", [
  { name: "panel", color: "#d8b888", points: box(-70, -45, -8, 70, 45, 0, 3, 1) },
  { name: "controller", color: "#4d6b80", points: [...box(-50, -8, 0, -14, 22, 9, 2, 0.8), ...four.plastic] },
  { name: "controller-pins", color: "#d2ac4e", points: four.metal },
  { name: "lamp", color: "#b9bfc6", points: [...box(27, -30, 0, 56, 36, 3, 2, 0.5), ...two.plastic] },
  { name: "lamp-cover", color: "#ffe7a3", points: box(40, -27, 3, 53, 33, 9, 3, 1.5) },
  { name: "lamp-pins", color: "#d2ac4e", points: two.metal },
  {
    name: "switch",
    color: "#e4e4e2",
    points: [...box(-14, -38, 0, 16, -20, 9, 2, 0.8), ...box(-8, -20.5, 0, 10, -14, 6, 0.6, 0.4)],
  },
  {
    // The heads of two terminal screws M2.5, 4 mm wide as on small switches; the rest is inside. All assumed: the place gives the size.
    name: "switch-screws",
    color: "#8d949c",
    points: [-4, 6].flatMap((x) =>
      placed(screwHead({ head: [2, 0.8], cross: [1.25, 0.6] }), [x, -17, 6], [0, 0, 1], [1, 0, 0]),
    ),
  },
  { name: "switch-rocker", color: "#c8553d", points: box(-8, -34, 9, 10, -25, 11.5, 1, 0.8) },
  {
    name: "power-plug",
    color: "#2b2b31",
    points: placed(prism(circle(4, 32), 0, 16, 0.8), [-50, 7, 5], [-1, 0, 0], [0, 1, 0]),
  },
]);

// ── A parts box, for the movements: a box, a divider, a lid that slides under a lip, a latch, a knob and two handles ───

const flat = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) =>
  box(x0, y0, z0, x1, y1, z1, 0.4, 0.3);
const handle = (side: number) => {
  const x = (a: number, b: number): Point => (side < 0 ? [-b, -a] : [a, b]);
  const piece = ([x0, x1]: Point, y0: number, y1: number) => flat(x0, y0, 16, x1, y1, 20);
  return [...piece(x(50, 55), -13, -9), ...piece(x(50, 55), 9, 13), ...piece(x(55, 59), -13, 13)];
};
write("moves", [
  {
    name: "box",
    color: "#d9c7a3",
    points: [
      ...box(-50, -35, 0, 50, 35, 4, 2, 0.8),
      ...flat(-50, -35, 4, -46, 31, 30),
      ...flat(46, -35, 4, 50, 31, 30),
      ...flat(-46, -35, 4, 46, -31, 30),
      ...flat(-50, 31, 4, 50, 35, 36),
      ...flat(-50, 27, 34.2, 50, 31, 36),
    ],
  },
  { name: "divider", color: "#5f8a6b", points: flat(-45.8, -1.5, 4, 45.8, 1.5, 29.5) },
  { name: "lid", color: "#4d6b80", points: box(-50, -35, 30, 50, 31, 34, 1, 0.5) },
  {
    name: "latch",
    color: "#c8553d",
    points: [
      ...box(-4, -39, 20, 4, -35, 39, 2, 0.6),
      ...placed(prism(circle(3, 24), 0, 2, 0.4), [0, -39, 24], [0, -1, 0], [1, 0, 0]),
    ],
  },
  {
    name: "knob",
    color: "#c8553d",
    points: placed(
      lathe(
        [
          [0, 0],
          [3.5, 0],
          [3.5, 3],
          [7, 5],
          [7, 8],
          [5, 10],
          [0, 10],
        ],
        32,
      ),
      [0, -4, 34],
      [0, 0, 1],
      [1, 0, 0],
    ),
  },
  { name: "handle-left", color: "#8d949c", points: handle(-1) },
  { name: "handle-right", color: "#8d949c", points: handle(1) },
]);

// ── A coat rail, for the screws: two hooks with two screws each, and a name plate with two thumb screws ───────────────

/** A round hole that is open at both ends. */
const bore = (x: number, y: number, r: number, z0: number, z1: number) => [
  hole([x, y, z1], [0, 0, 1], [[circle(r), z1 - z0]], true),
  hole([x, y, z0], [0, 0, -1], [[circle(r), 0]], true),
];
/** The rail is metal and its holes are tapped, so they are as wide as the core of an M4 thread. The others let the thread through. */
const TAPPED = 1.65;
const CLEAR = 2.25;
/** The upper faces of the rail, of a hook's foot and of the name plate. The last two are what the heads are tightened on. */
const RAIL_TOP = 10;
const HOOK_TOP = RAIL_TOP + 5;
const PLATE_TOP = RAIL_TOP + 3;
const HOOKS = [-52, 52];
const ENDS = [-17, 17];
const THUMBS = [-22, 22];
const socket = await hardware("socket-head-cap-screw-m4x14");
const thumb = await hardware("knurled-thumb-screw-m4x10");
const hook = (x: number) => [
  ...prism(
    rounded(x - 12, -25, x + 12, 25, 5),
    RAIL_TOP,
    HOOK_TOP,
    0.6,
    ENDS.flatMap((y) => bore(x, y, CLEAR, RAIL_TOP, HOOK_TOP)),
  ),
  ...placed(
    lathe(
      [
        [0, 0],
        [4.5, 0],
        [4.5, 17],
        [8, 20],
        [8, 24],
        [6, 26],
        [0, 26],
      ],
      32,
    ),
    [x, 0, HOOK_TOP],
    [0, 0, 1],
    [1, 0, 0],
  ),
];
write("screws", [
  {
    name: "rail",
    color: "#818a93",
    points: prism(rounded(-80, -32, 80, 32, 5), 0, RAIL_TOP, 1, [
      ...HOOKS.flatMap((x) => ENDS.flatMap((y) => bore(x, y, TAPPED, 0, RAIL_TOP))),
      ...THUMBS.flatMap((x) => bore(x, 0, TAPPED, 0, RAIL_TOP)),
    ]),
  },
  { name: "hook-left", color: "#4d6b80", points: hook(HOOKS[0]) },
  { name: "hook-right", color: "#4d6b80", points: hook(HOOKS[1]) },
  ...HOOKS.flatMap((x, i) =>
    ENDS.map(
      (y, k): Part => ({
        name: `screw-${2 * i + k + 1}`,
        color: "#8d939c",
        points: socket,
        at: [x, y, HOOK_TOP - 14],
      }),
    ),
  ),
  {
    name: "plate",
    color: "#e4e4e2",
    points: prism(
      rounded(-32, -13, 32, 13, 3),
      RAIL_TOP,
      PLATE_TOP,
      0.5,
      THUMBS.flatMap((x) => bore(x, 0, CLEAR, RAIL_TOP, PLATE_TOP)),
    ),
  },
  ...THUMBS.map(
    (x, i): Part => ({ name: `thumb-${i + 1}`, color: "#c8553d", points: thumb, at: [x, 0, PLATE_TOP - 10] }),
  ),
]);
