/**
 * Writes examples/side-table/side-table.glb: a flat-pack side table of 450 x 450 x 468 mm, every part a named object in
 * its finished place. Run it with `node scripts/example-furniture.ts` after a build.
 *
 * Numbers are millimetres as in the guide: x to the right, y to the back, z up. Every wooden part is a prism (an outline
 * seen from above, pulled up) with chamfered edges, and holes that are drilled into any of its flat faces.
 */
import { writeFileSync } from "node:fs";
import type { Vector3 } from "three";
import { hardware } from "./hardware.ts";
import {
  circle,
  drill,
  glb,
  hole,
  type Mesh,
  patch,
  type Piece,
  type Outline,
  type Point,
  prism,
  rect,
  type Triple,
  v,
} from "./solids.ts";

// ── The wooden parts ──────────────────────────────────────────────────────────────────────────────────────────────────

const LEG = 183;
const FACE = 161; // the legs' middle, and their inner faces, both from the table's middle
const sides: [name: string, x: number][] = [
  ["left", -1],
  ["right", 1],
];
const ends: [name: string, y: number][] = [
  ["front", -1],
  ["back", 1],
];
const parts: (Piece & { name: string; color: string })[] = [];

/** Where a cam sits: its middle from the end of the rail, and the radius and the depth of its pocket. */
const CAM = 24;
const [POCKET, DEEP] = [7.6, 13.4];
/**
 * The round pocket for a cam and the bore for its bolt, 9 wide, which opens into the pocket's curved wall. `holes` are the two openings
 * for `prism`; `walls` is the skin inside. The pocket's wall has a corner wherever the bore has one, so that the two meet exactly.
 */
function camPocket(sx: number, sy: number) {
  const BORE = 4.5;
  const y = sy * LEG;
  const x = sx * (FACE - CAM);
  const side = sx * sy;
  const at = ([a, b]: Point, deep: number) => v(x + sy * a, y - sy * (9 - deep), 428 + b);
  // The corners of the bore from below to above, once towards the pocket's mouth and once towards its floor, 9 from the mouth. The bore is
  // 0.1 deeper than the pocket: that sliver is left out.
  const steps = Array.from({ length: 13 }, (_, i) => ((i - 6) * Math.PI) / 12);
  const mouth = steps.map((t): Point => [BORE * Math.sin(t), 9 - BORE * Math.cos(t)]);
  const floor = mouth.map(([b, deep]): Point => [b, Math.min(18 - deep, DEEP - 0.01)]);
  const near = mouth.map(([b]): Point => [side * Math.sqrt(POCKET ** 2 - b ** 2), b]);
  const edge = Math.asin(BORE / POCKET);
  const far = Array.from({ length: 19 }, (_, i) => edge + ((i + 1) * (2 * Math.PI - 2 * edge)) / 20).map(
    (t): Point => [side * POCKET * Math.cos(t), POCKET * Math.sin(t)],
  );
  const outline = [...near, ...far];
  const end = ([b, deep]: Point) => v(sx * FACE, y - sy * (9 - deep), 428 + b);
  // Two of the four pockets are mirror images, so their corners run the other way round.
  const walls: Mesh = [];
  const strip = ([a, b]: Vector3[], [c, d]: Vector3[]) =>
    side < 0 ? patch(walls, a, b, d, c) : patch(walls, c, d, b, a);
  const middle = at([0, 0], DEEP);
  outline.forEach((p, i) => {
    const j = (i + 1) % outline.length;
    const q = outline[j];
    if (i < 12) {
      strip([at(p, 0), at(p, mouth[i][1])], [at(q, 0), at(q, mouth[j][1])]);
      strip([at(p, mouth[i][1]), end(mouth[i])], [at(q, mouth[j][1]), end(mouth[j])]);
      strip([end(floor[i]), at(p, floor[i][1])], [end(floor[j]), at(q, floor[j][1])]);
      strip([at(p, floor[i][1]), at(p, DEEP)], [at(q, floor[j][1]), at(q, DEEP)]);
    } else {
      // The bore's two outermost corners lie on the edges of the walls beside it.
      strip([at(p, 0), at(p, 9)], [at(q, 0), at(q, 9)]);
      strip([at(p, 9), at(p, DEEP)], [at(q, 9), at(q, DEEP)]);
    }
    strip([at(p, DEEP), middle], [at(q, DEEP), middle]);
  });
  const ring = [...mouth, ...floor.slice(1, -1).reverse()].map(([b, deep]): Point => [side * (deep - 9), b]);
  return {
    walls,
    holes: [
      hole([x, y - sy * 9, 428], [0, -sy, 0], [[outline, 0]], true),
      hole([sx * FACE, y, 428], [sx, 0, 0], [[ring, 0]], true),
    ],
  };
}
/** Equal parts share their points: `place` says where they stand, as `glb` takes it. */
const add = (name: string, color: string, points: Mesh, place: Omit<Piece, "points"> = {}) =>
  parts.push({ name, color, points, ...place });

for (const [side, sx] of sides) {
  for (const [end, sy] of ends) {
    const x = sx * LEG;
    const y = sy * LEG;
    const h = 22;
    const c = 2;
    const outline: Outline = [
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
      // for the two side rails: dowels, and screws from outside, sunk 10 mm: the head is 10 wide
      ...[402, 438, 173].map((z) => drill([x, sy * FACE, z], [0, -sy, 0], 4, 15.5)),
      ...[420, 148].flatMap((z) => [
        hole(
          [x, sy * (LEG + h), z],
          [0, sy, 0],
          [
            [circle(5.5), 10],
            [circle(3.5), 34],
          ],
          true,
        ),
        hole([x, sy * FACE, z], [0, -sy, 0], [[circle(3.5), 0]], true),
      ]),
      // for the front or back rail: a dowel and a cam bolt
      drill([sx * FACE, y, 402], [-sx, 0, 0], 4, 15.5),
      drill([sx * FACE, y, 428], [-sx, 0, 0], 2.5, 11.5),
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
        drill([x, sy * FACE, 420], [0, sy, 0], 2.5, 26.5),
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
        drill([x, sy * FACE, 148], [0, sy, 0], 2.5, 26.5),
        drill([x - sx * 9, sy * 100, 159], [-sx, 0, 0], 4, 12.5),
      ]),
    ),
  );
}

for (const [end, sy] of ends) {
  const y = sy * LEG;
  const pockets = sides.map(([, sx]) => camPocket(sx, sy));
  const holes = pockets.flatMap((p) => p.holes);
  holes.push(...sides.map(([, sx]) => drill([sx * FACE, y, 402], [sx, 0, 0], 4, 15.5)));
  add(`Cross rail, ${end}`, "#e3c597", [
    ...prism(rect(-FACE, y - 9, FACE, y + 9), 390, 450, 1, holes),
    ...pockets.flatMap((p) => p.walls),
  ]);
}

{
  const a = 174;
  const b = FACE;
  const outline: Outline = [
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
  const outline = corners.flatMap(
    ([sx, sy], q): Outline =>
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

const dowel = await hardware("fluted-wooden-dowel-8x30");
const putDowel = (name: string, from: Triple, axis: Triple) =>
  add(`Dowel ${name}`, "#a8733f", dowel, { at: from, axis });
for (const [side, sx] of sides) {
  for (const [end, sy] of ends) {
    const where = `${end} ${side}`;
    for (const [n, z] of [
      ["high", 438],
      ["low", 402],
      ["shelf-rail", 173],
    ] as const) {
      putDowel(`rail ${n} ${where}`, [sx * LEG, sy * (FACE - 15), z], [0, sy, 0]);
    }
    putDowel(`cross ${where}`, [sx * (FACE - 15), sy * LEG, 402], [sx, 0, 0]);
    putDowel(`shelf ${where}`, [sx * (174 - 18), sy * 100, 159], [sx, 0, 0]);
    putDowel(`top ${where}`, [sx * LEG, sy * LEG, 435], [0, 0, 1]);
  }
}

// The cone below the screw's head lies on the edge of the 7 mm hole, 10 mm below the face. The screw goes 24.4 mm into the rail.
const screw = await hardware("furniture-connecting-screw-7x60");
for (const [side, sx] of sides) {
  for (const [end, sy] of ends) {
    for (const [n, z] of [
      ["upper", 420],
      ["lower", 148],
    ] as const) {
      add(`Screw ${n} ${end} ${side}`, "#8f969e", screw, { at: [sx * LEG, sy * (FACE - 24.4), z], axis: [0, sy, 0] });
    }
  }
}

/**
 * The thread of the cam bolt goes 11 mm into the leg, up to its collar; its head ends up in the cam. The cam's drive is level with the
 * inner face of the rail. The model shows it locked: 118 degrees clockwise, seen from the drive, from where its open side looks to the bolt.
 */
const bolt = await hardware("cam-bolt-for-a-5-mm-hole-24-mm-bolt");
const sleeve = await hardware("cam-bolt-for-a-5-mm-hole-24-mm-sleeve");
const cam = await hardware("cam-15-for-18-mm-wood");
const LOCKED = (118 * Math.PI) / 180;
for (const [side, sx] of sides) {
  for (const [end, sy] of ends) {
    const place: Omit<Piece, "points"> = { at: [sx * (FACE + 11), sy * LEG, 428], axis: [-sx, 0, 0] };
    add(`Bolt ${end} ${side}`, "#a9b0b8", bolt, place);
    add(`Sleeve ${end} ${side}`, "#4f8a5b", sleeve, place);
    add(`Cam ${end} ${side}`, "#7d858f", cam, {
      at: [sx * (FACE - CAM), sy * (LEG - 9), 428],
      axis: [0, sy, 0],
      x: [sx * Math.cos(LOCKED), 0, -sx * sy * Math.sin(LOCKED)],
    });
  }
}

// Spaces become underscores in three.js' glTF loader, so the names are read back with them; see guide.json.
const file = glb(parts.map((p) => ({ ...p, name: p.name.replace(/,/g, "").replace(/ /g, "-").toLowerCase() })));
writeFileSync(new URL("../examples/side-table/side-table.glb", import.meta.url), file);
console.log(`${parts.length} parts, ${Math.round(file.length / 1024)} KB`);
