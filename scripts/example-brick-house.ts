/**
 * Writes examples/brick-house/brick-house.glb: a small house of building bricks on a base plate of 128 x 128 mm, every
 * brick a named object in its finished place. Run it with `node scripts/example-brick-house.ts`.
 *
 * Bricks stand on a grid: x and y count studs from the front left corner of the base plate, z counts plates from its top;
 * a brick is three plates high. Before anything is written, `prove` works out that the house can be built as it is drawn.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  glb,
  hole,
  lathe,
  type Mesh,
  type Outline,
  type Part,
  type Piece,
  type Point,
  prism,
  type Triple,
} from "./solids.ts";

const PITCH = 8;
const PLATE = 3.2;
const BRICK = 3; // plates
const GAP = 0.1; // from the side of a brick to its place on the grid
const STUD = { r: 2.4, h: 1.8 };
const WALL = 1.5;
const TOP = 1.2;
const TUBE = { out: 3.25, in: 2.4 };
const PIN = 1.6;
const SIDES = 12; // of a stud
const UNDER = 8; // of a tube or a pin, which are hardly ever seen
const BASE = 16; // studs

const COLORS: Record<string, string> = {
  green: "#4c9f50",
  yellow: "#f2c84b",
  red: "#cf3e36",
  white: "#f4f2ea",
  brown: "#7d4f35",
  glass: "#a5d3ea",
};

/** Every brick: its name, colour, first stud [x, y, z], studs along x and y, height in plates, and what it is built in. */
export interface Brick {
  name: string;
  group: string;
  color: string;
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
}
export const bricks: Brick[] = [];
const count: Record<string, number> = {};
function put(group: string, color: string, [x, y, z]: Triple, [w, d]: Point, h = BRICK) {
  count[group] = (count[group] ?? 0) + 1;
  bricks.push({ name: `${group} ${count[group]}`, group, color, x, y, z, w, d, h });
}

// The walls: 8 x 6 studs and 5 bricks high. Each brick says how it lies, along the front or across it, then its x
// and y from the front left corner of the house, its studs and its colour. The back and the left wall come first in each layer.
const HX = 4;
const HY = 7;
const layers = [
  ["along 0 5 4", "along 4 5 3", "across 0 3 2", "across 0 0 3"],
  ["along 1 0 2 brown", "along 3 0 4", "across 7 0 2", "across 7 2 4"],
  ["across 0 2 4", "along 1 5 4", "along 5 5 3", "across 0 0 2"],
  ["along 1 0 2 brown", "along 3 0 3", "along 6 0 2", "across 7 1 4"],
  ["across 0 0 3", "across 0 3 2", "along 0 5 3", "along 3 5 2 glass", "along 5 5 2"],
  ["along 1 0 2 brown", "along 3 0 2", "along 5 0 2 glass", "across 7 0 2", "across 7 2 2 glass", "across 7 4 2"],
  ["across 0 0 2", "across 0 2 4", "along 1 5 2", "along 3 5 2 glass", "along 5 5 2"],
  ["along 1 0 2 brown", "along 3 0 2", "along 5 0 2 glass", "across 7 0 2", "across 7 2 2 glass", "across 7 4 2"],
  ["along 0 5 4 white", "along 4 5 4 white", "across 0 1 4 white"],
  ["along 0 0 4 white", "along 4 0 4 white", "across 7 1 4 white"],
];
layers.forEach((half, i) => {
  const layer = Math.floor(i / 2);
  for (const brick of half) {
    const [way, x, y, studs, color = "yellow"] = brick.split(" ");
    const size: Point = way === "along" ? [+studs, 1] : [1, +studs];
    put(`Layer ${layer + 1}`, color, [HX + +x, HY + +y, layer * BRICK], size);
  }
});

// The roof: each row of red bricks lies one stud further in than the one below; it reaches out by a stud on every side.
const rows = [
  [
    [-1, 5],
    [4, 2, 4],
  ],
  [
    [0, 4],
    [3, 4, 3],
  ],
  [
    [1, 3],
    [4, 2, 4],
  ],
  [[2], [3, 4, 3]],
];
rows.forEach(([ys, widths], i) => {
  const z = (5 + i) * BRICK;
  for (const y of ys) {
    let x = -1;
    for (const w of widths) {
      put("Roof", "red", [HX + x, HY + y, z], [w, 2]);
      x += w;
    }
  }
  const gable = 4 - 2 * i;
  if (gable > 0) {
    for (const x of [0, 7]) {
      put("Gable", "yellow", [HX + x, HY + 1 + i, z], [1, gable]);
    }
  }
});
put("Chimney", "brown", [HX + 5, HY + 2, 9 * BRICK], [2, 2]);
put("Chimney", "brown", [HX + 5, HY + 2, 10 * BRICK], [2, 2]);

// The garden.
put("Path", "white", [5, 4, 0], [2, 3], 1);
put("Path", "white", [5, 1, 0], [2, 3], 1);
put("Flower bed", "brown", [8, 6, 0], [4, 1]);
put("Stem", "green", [9, 6, BRICK], [1, 1]);
put("Flower", "red", [8, 6, BRICK], [1, 1]);
put("Flower", "yellow", [9, 6, 2 * BRICK], [1, 1]);
put("Flower", "white", [11, 6, BRICK], [1, 1]);
for (const x of [0, 3, 8, 15]) {
  put("Post", "white", [x, 0, 0], [1, 1]);
}
put("Post", "white", [11, 0, 0], [2, 1]);
for (const x of [0, 8, 12]) {
  put("Rail", "white", [x, 0, BRICK], [4, 1]);
}
put("Trunk", "brown", [1, 3, 0], [2, 2]);
put("Trunk", "brown", [1, 3, BRICK], [2, 2]);
put("Leaves", "green", [0, 2, 2 * BRICK], [4, 2]);
put("Leaves", "green", [0, 4, 2 * BRICK], [4, 2]);
put("Leaves", "green", [0, 2, 3 * BRICK], [2, 4]);
put("Leaves", "green", [2, 2, 3 * BRICK], [2, 4]);
put("Leaves", "green", [1, 3, 4 * BRICK], [2, 2]);

const cells = (b: Brick): Point[] =>
  Array.from({ length: b.w * b.d }, (_, i) => [b.x + (i % b.w), b.y + Math.floor(i / b.w)]);

/** That the house can be built with real bricks; throws with the first thing that is wrong. */
export function prove() {
  const wrong = (text: string): never => {
    throw new Error(`the brick house cannot be built: ${text}`);
  };
  // A stud fits between the wall and the tube, or between the wall and the pin of a narrow brick, and has room above.
  const room = PITCH / 2 - STUD.r;
  if (GAP + WALL > room + 1e-9 || Math.hypot(PITCH, PITCH) / 2 - STUD.r < TUBE.out || PIN > room + 1e-9) {
    wrong("a stud runs into what is under a brick");
  }
  if (STUD.h > PLATE - TOP) {
    wrong("a stud is higher than the hollow of a plate");
  }
  // No two share a place.
  const at = new Map<string, Brick>();
  for (const b of bricks) {
    for (const [x, y] of cells(b)) {
      if (b.z < 0 || (b.z === 0 && Math.min(x, y, BASE - 1 - x, BASE - 1 - y) < 0)) {
        wrong(`${b.name} is not on the base plate`);
      }
      for (let z = b.z; z < b.z + b.h; z++) {
        const key = `${x},${y},${z}`;
        const other = at.get(key);
        if (other) {
          wrong(`${b.name} is where ${other.name} is`);
        }
        at.set(key, b);
      }
    }
  }
  // Every brick sits on studs of what is there before it. The roof is built on the floor, its lowest row on nothing.
  const under = (b: Brick): (Brick | "base")[] =>
    cells(b).flatMap(([x, y]) => (b.z ? (at.get(`${x},${y},${b.z - 1}`) ?? []) : "base"));
  const inRoof = (b: Brick) => ["Roof", "Gable", "Chimney"].includes(b.group);
  const floor = Math.min(...bricks.filter(inRoof).map((b) => b.z));
  let studs = 0;
  bricks.forEach((b, i) => {
    const held = under(b);
    studs += held.length;
    if (!held.length) {
      wrong(`${b.name} floats`);
    }
    if (held.some((u) => u !== "base" && bricks.indexOf(u) >= i)) {
      wrong(`${b.name} comes before what it stands on`);
    }
    if (inRoof(b) && b.z > floor && !held.every((u) => u !== "base" && inRoof(u))) {
      wrong(`${b.name} joins the roof to the walls before the roof is lifted`);
    }
  });
  // Nothing in the way from above: what comes later never lies under what is there.
  bricks.forEach((b, i) => {
    for (const [x, y] of cells(b)) {
      for (let z = b.z + b.h; z < 12 * BRICK; z++) {
        const over = at.get(`${x},${y},${z}`);
        if (over && bricks.indexOf(over) < i && !(inRoof(over) && !inRoof(b))) {
          wrong(`${over.name} is in the way of ${b.name}`);
        }
      }
    }
  });
  // The roof, once it is lifted, is one piece, and so is the whole house.
  const pieces = (own: Brick[], base: boolean) => {
    const left = new Set(own);
    let n = 0;
    while (left.size) {
      n++;
      const todo: Brick[] = [left.values().next().value!];
      left.delete(todo[0]);
      while (todo.length) {
        const b = todo.pop()!;
        for (const o of [...left]) {
          if (under(b).includes(o) || under(o).includes(b) || (base && b.z === 0 && o.z === 0)) {
            left.delete(o);
            todo.push(o);
          }
        }
      }
    }
    return n;
  };
  if (pieces(bricks.filter(inRoof), false) !== 1 || pieces(bricks, true) !== 1) {
    wrong("it falls into pieces");
  }
  // Joints are staggered: where two bricks of the walls or the roof meet, a brick above or below goes across. Only beside
  // the door and the windows a joint runs up.
  const house = bricks.filter((b) => b.group.startsWith("Layer") || inRoof(b));
  const opening = (b: Brick) => b.color === "glass" || (b.color === "brown" && b.group !== "Chimney");
  const joints = new Map();
  for (const b of house) {
    for (const [x, y] of cells(b)) {
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ]) {
        const next = at.get(`${x + dx},${y + dy},${b.z}`);
        if (!next || next === b || !house.includes(next) || opening(b) || opening(next)) {
          continue;
        }
        const across = [b.z - 1, b.z + BRICK].some((z) => {
          const o = at.get(`${x},${y},${z}`);
          return o && o === at.get(`${x + dx},${y + dy},${z}`);
        });
        const key = `${b.name} and ${next.name}`;
        joints.set(key, joints.get(key) || across);
      }
    }
  }
  const open = [...joints].find(([, across]) => !across);
  if (open) {
    wrong(`the joint of ${open[0]} is not covered`);
  }
  return { bricks: bricks.length, studs };
}

const rect = (w: number, d: number): Outline => [
  [0, 0],
  [w, 0],
  [w, d],
  [0, d],
];
const moved = (points: Mesh, x: number, y: number) =>
  points.map((p) =>
    p
      .clone()
      .setX(p.x + x)
      .setY(p.y + y),
  );
const stud = (z: number): Mesh =>
  lathe(
    [
      [STUD.r, z],
      [STUD.r, z + STUD.h],
      [0, z + STUD.h],
    ],
    SIDES,
  );

/** A brick from below: hollow, with a tube between four studs, or a pin between two where it is one stud wide. */
const shapes = new Map();
function shape(w: number, d: number, h: number): Mesh {
  const key = `${w}x${d}x${h}`;
  if (shapes.has(key)) {
    return shapes.get(key);
  }
  const [W, D, H] = [w * PITCH - 2 * GAP, d * PITCH - 2 * GAP, h * PLATE];
  const inner = rect(W - 2 * WALL, D - 2 * WALL).map(([x, y]): Point => [x - W / 2 + WALL, D / 2 - WALL - y]);
  const points = prism(rect(W, D), 0, H, 0.25, [hole([W / 2, D / 2, 0], [0, 0, -1], [[inner, H - TOP]])]);
  const out = moved(points, GAP, GAP);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < d; y++) {
      out.push(...moved(stud(H), (x + 0.5) * PITCH, (y + 0.5) * PITCH));
    }
  }
  const narrow = Math.min(w, d) === 1;
  const tube: Point[] = narrow
    ? [
        [0, 0],
        [PIN, 0],
        [PIN, H - TOP],
      ]
    : [
        [TUBE.in, H - TOP],
        [TUBE.in, 0],
        [TUBE.out, 0],
        [TUBE.out, H - TOP],
      ];
  for (let x = w > 1 ? 1 : 0.5; x < w; x++) {
    for (let y = d > 1 ? 1 : 0.5; y < d; y++) {
      if (w * d > 1) {
        out.push(...moved(lathe(tube, UNDER), x * PITCH, y * PITCH));
      }
    }
  }
  shapes.set(key, out);
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const proof = prove();
  const row = Array.from({ length: BASE }, (_, x) => moved(stud(PLATE), (x + 0.5) * PITCH, PITCH / 2)).flat();
  const base: Part = {
    name: "Base plate",
    color: COLORS.green,
    pieces: [
      { points: prism(rect(BASE * PITCH, BASE * PITCH), 0, PLATE, 0.4) },
      ...Array.from({ length: BASE }, (_, y): Piece => ({ points: row, at: [0, y * PITCH, 0] })),
    ],
  };
  const parts: Part[] = [
    base,
    ...bricks.map(
      (b): Part => ({
        name: b.name,
        color: COLORS[b.color],
        points: shape(b.w, b.d, b.h),
        at: [b.x * PITCH, b.y * PITCH, PLATE + b.z * PLATE],
      }),
    ),
  ];
  const folder = new URL("../examples/brick-house/", import.meta.url);
  mkdirSync(folder, { recursive: true });
  const file = glb(parts);
  writeFileSync(new URL("brick-house.glb", folder), file);
  const triangles = parts.flatMap((p) => p.pieces ?? p).reduce((n, p) => n + p.points.length / 3, 0);
  const kinds = new Set(bricks.map((b) => `${[b.w, b.d].sort()} ${b.h}`)).size;
  console.log(
    `${proof.bricks} bricks of ${kinds} shapes on ${proof.studs} studs, ${triangles} triangles, ${Math.round(file.length / 1024)} KB`,
  );
}
