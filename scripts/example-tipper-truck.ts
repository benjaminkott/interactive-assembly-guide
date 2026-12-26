/**
 * Writes examples/tipper-truck/tipper-truck.3mf: a toy tipper truck to print, 70 mm wide and 156 mm long, every part a
 * named object in its finished place. Run it with `node scripts/example-tipper-truck.ts`. The truck faces -y.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import type { Vector3 } from "three";
import { strToU8, zipSync } from "fflate";
import {
  circle,
  hole,
  type Hole,
  lathe,
  type Mesh,
  type Outline,
  placed,
  type Point,
  prism,
  rect,
  v,
} from "./solids.ts";

const RED = "#d93a2b";
const YELLOW = "#f2b21b";
const GREY = "#565c65";
const DARK = "#262a30";
const STEEL = "#c3c8cf";
const GLASS = "#8fc7e8";
const WHITE = "#f4f1e8";
const GREEN = "#2f7d4f";
const STONE = "#8d8a86";

const parts: { name: string; color: string; points: Mesh }[] = [];
const add = (name: string, color: string, ...meshes: (Mesh | Mesh[])[]) =>
  parts.push({ name, color, points: meshes.flat(2) });
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c = 0.6, holes: Hole[] = []) =>
  prism(rect(x0, y0, x1, y1), z0, z1, c, holes);
/** A solid from its side view: the outline in [y, z], drawn out from x0 to x1. */
const side = (outline: Outline, x0: number, x1: number, c = 0.6, holes: Hole[] = []) =>
  placed(prism(outline, 0, x1 - x0, c, holes), [x0, 0, 0], [1, 0, 0], [0, 1, 0]);
/** A round bar or ring along x: [radius, distance from x0]. */
const along = (profile: Point[], x0: number, y: number, z: number, dir = 1, n = 24) =>
  placed(lathe(profile, n), [x0, y, z], [dir, 0, 0]);
/** A round hole through a side view's solid, from x0 to x1. */
const through = (y: number, z: number, r: number, x0: number, x1: number) => [
  hole([y, z, 0], [0, 0, -1], [[circle(r), x1 - x0]], true),
  hole([y, z, x1 - x0], [0, 0, 1], [[circle(r), 0]], true),
];
/** Points of a circle round [y, z], from one angle to another in degrees. */
const arc = (y: number, z: number, r: number, a: number, b: number, n = 12): Outline =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = ((a + ((b - a) * i) / n) * Math.PI) / 180;
    return [y + r * Math.cos(t), z + r * Math.sin(t)];
  });
/** A hole along x from the face at x0 to the face at x1. */
const bore = (x0: number, x1: number, y: number, z: number, r: number) => [
  hole([x0, y, z], [-1, 0, 0], [[circle(r), x1 - x0]], true),
  hole([x1, y, z], [1, 0, 0], [[circle(r), 0]], true),
];

// The chassis: a spine that carries the axles, a deck for the cab with two pegs and a ridge it snaps behind, two arms the
// bed rests on and two lugs for its pin. The lugs are round on top, or the bed's floor would hit them as it tips.
const FRONT_AXLE = -50;
const REAR_AXLE = 45;
const AXLE = 16;
const PEGS = [-16, 16];
const PEG = -48;
const HINGE: Point = [66, 44.6];
const REST = 45.6;
add(
  "Chassis",
  GREY,
  box(
    -15,
    -74,
    11,
    15,
    74,
    34,
    1.2,
    [FRONT_AXLE, REAR_AXLE].flatMap((y) => bore(-15, 15, y, AXLE, 3.6)),
  ),
  box(-31, -77, 34, 31, -26, 40, 1.2),
  box(-15, -26, 34, 15, 74, 40, 1),
  ...PEGS.map((x) => [
    ...box(x - 2, PEG - 2.5, 40, x + 2, PEG + 2.5, 43.7, 0),
    ...box(x - 4, PEG - 2.5, 43.7, x + 4, PEG + 2.5, 45.3, 0.4),
  ]),
  box(-10, -27.8, 40, 10, -26.4, 40.4, 0.2),
  box(-32, -18, 34, -15, -8, REST, 0.8),
  box(15, -18, 34, 32, -8, REST, 0.8),
  ...[
    [-15, -9],
    [9, 15],
  ].map(([x0, x1]) =>
    side(
      [[HINGE[0] - 4.8, 40], [HINGE[0] + 4.8, 40], ...arc(...HINGE, 4.8, 0, 180)],
      x0,
      x1,
      0,
      through(...HINGE, 2.8, x0, x1),
    ),
  ),
);

// The axles go through the spine; a small ridge at each end snaps out of the wheel's hub and holds it.
const axle: Point[] = [
  [0, 0],
  [2.6, 0],
  [3.35, 0.9],
  [3, 1.3],
  [3, 63.5],
  [3.35, 63.9],
  [2.6, 64.8],
  [0, 64.8],
];
add("Axle, front", STEEL, along(axle, -32.4, FRONT_AXLE, AXLE));
add("Axle, rear", STEEL, along(axle, -32.4, REAR_AXLE, AXLE));

// A wheel: a chamfered tyre, a dished face and a hub around the bore.
const wheel: Point[] = [
  [3.1, 0],
  [14, 0],
  [16, 2],
  [16, 9],
  [14, 11],
  [11, 11],
  [10, 8.5],
  [6.5, 8.5],
  [5.5, 12],
  [3.1, 12],
  [3.1, 0],
];
for (const [end, y] of [
  ["front", FRONT_AXLE],
  ["rear", REAR_AXLE],
] as const) {
  add(`Wheel, ${end} right`, DARK, along(wheel, 19, y, AXLE, 1, 40));
  add(`Wheel, ${end} left`, DARK, along(wheel, -19, y, AXLE, -1, 40));
}

// The cab: a floor with two keyholes for the pegs, and above it the body with a slanted front.
const SLOT = 8;
const keyhole = (flip: number): Outline =>
  [
    [-2.4, 3],
    [-2.4, -2.8],
    [-4.6, -2.8],
    [-4.6, -SLOT - 3],
    [4.6, -SLOT - 3],
    [4.6, -2.8],
    [2.4, -2.8],
    [2.4, 3],
  ].map(([x, y]) => [x, y * flip]);
const floor = box(
  -28,
  -74,
  40,
  28,
  -28,
  43.6,
  0.6,
  PEGS.flatMap((x) => [
    // on the face below, y is counted the other way
    hole([x, PEG, 40], [0, 0, -1], [[keyhole(-1), 3.6]], true),
    hole([x, PEG, 43.6], [0, 0, 1], [[keyhole(1), 0]], true),
  ]),
);
/** A rectangle round a point of the cab's underside, in the face's own directions: [y, x]. */
const pocket = rect(-SLOT - 4, -5.4, 4, 5.4);
const body = side(
  [
    [-74, 43.6],
    [-28, 43.6],
    [-28, 80],
    [-62, 80],
    [-74, 62],
  ],
  -28,
  28,
  1.4,
  // in the side view's own directions: x is the truck's y, y its z, z its x
  PEGS.map((x) => hole([PEG, 43.6, x + 28], [0, -1, 0], [[pocket, 6]])),
);
add("Cab", RED, floor, body);

// Glass lies on the cab's faces.
const out = v(0, -18, 12).normalize();
const middle = v(0, -68, 71);
const windscreen = prism(rect(-23, -8, 23, 8), 0, 1.4, 0.5);
add("Windscreen", GLASS, placed(windscreen, middle.toArray(), out.toArray(), [1, 0, 0]));
const pane: Outline = [
  [-57, 60],
  [-41, 60],
  [-41, 75],
  [-53, 75],
  [-57, 70],
];
add("Side window, right", GLASS, side(pane, 28, 29.4, 0.4));
add("Side window, left", GLASS, side(pane, -29.4, -28, 0.4));

/** Something flat on a face that looks to the front (dir -1) or the back (1). */
const badge = (x: number, z: number, w: number, h: number, y: number, dir: number) =>
  box(x - w / 2, Math.min(y, y + 1.6 * dir), z - h / 2, x + w / 2, Math.max(y, y + 1.6 * dir), z + h / 2, 0.5);
add(
  "Headlights",
  WHITE,
  placed(
    lathe(
      [
        [0, 0],
        [4.5, 0],
        [4.5, 1],
        [3.5, 2],
        [0, 2],
      ],
      24,
    ),
    [-19, -74, 50],
    [0, -1, 0],
  ),
  placed(
    lathe(
      [
        [0, 0],
        [4.5, 0],
        [4.5, 1],
        [3.5, 2],
        [0, 2],
      ],
      24,
    ),
    [19, -74, 50],
    [0, -1, 0],
  ),
  ...[46, 50, 54].map((z) => badge(0, z, 22, 2.4, -74, -1)),
);

/** The point of a plane at (u, w), `a` across it. */
type At = (u: number, w: number, a: number) => Vector3;
/** The two sides of a strip at one point of its line. */
interface Side {
  in: Point;
  out: Point;
}
/**
 * A thin strip along a line in a plane, from corner to corner with round corners, cut every millimetre or so, so that it
 * can bend. `at(u, w, a)` is the point of the plane at (u, w), `a` across it; `thick(s)` how thick it is there.
 */
function strip(corners: Outline, radius: number, at: At, a0: number, a1: number, thick: (s: number) => number): Mesh {
  const line: Outline = [];
  const unit = (a: Point, b: Point): Point => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const straight = (a: Point, b: Point) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5);
    for (let i = line.length ? 1 : 0; i <= n; i++) {
      line.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
    }
  };
  let from = corners[0];
  for (let i = 1; i < corners.length - 1; i++) {
    const p = corners[i];
    const one = unit(corners[i - 1], p);
    const two = unit(p, corners[i + 1]);
    const start: Point = [p[0] - one[0] * radius, p[1] - one[1] * radius];
    const end: Point = [p[0] + two[0] * radius, p[1] + two[1] * radius];
    straight(from, start);
    for (let k = 1; k <= 8; k++) {
      const t = k / 8;
      // a bezier is close enough to the quarter circle
      const on = (j: 0 | 1) => (1 - t) ** 2 * start[j] + 2 * t * (1 - t) * p[j] + t ** 2 * end[j];
      line.push([on(0), on(1)]);
    }
    from = end;
  }
  straight(from, corners.at(-1)!);
  let s = 0;
  const points = line.map((p, i): Side => {
    const d = unit(line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]);
    s += i ? Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0;
    // outwards is to the left of the way the line runs
    const t = thick(s);
    return { in: p, out: [p[0] - d[1] * t, p[1] + d[0] * t] };
  });
  return banded(points, at, a0, a1);
}
/** The mesh of a strip from the two sides of its cross-section, point by point. */
function banded(points: Side[], at: At, a0: number, a1: number): Mesh {
  const mesh: Mesh = [];
  const face = (a: Vector3, b: Vector3, c: Vector3, d: Vector3) => mesh.push(a, b, c, a, c, d);
  const corner = (i: number, key: keyof Side, a: number) => at(...points[i][key], a);
  for (let i = 0; i + 1 < points.length; i++) {
    face(corner(i, "out", a0), corner(i, "out", a1), corner(i + 1, "out", a1), corner(i + 1, "out", a0));
    face(corner(i, "in", a1), corner(i, "in", a0), corner(i + 1, "in", a0), corner(i + 1, "in", a1));
    face(corner(i, "in", a1), corner(i + 1, "in", a1), corner(i + 1, "out", a1), corner(i, "out", a1));
    face(corner(i + 1, "in", a0), corner(i, "in", a0), corner(i, "out", a0), corner(i + 1, "out", a0));
  }
  const last = points.length - 1;
  face(corner(0, "in", a0), corner(0, "in", a1), corner(0, "out", a1), corner(0, "out", a0));
  face(corner(last, "in", a1), corner(last, "in", a0), corner(last, "out", a0), corner(last, "out", a1));
  return mesh;
}
/** Triangles whose corners run the other way round look to the other side. */
const flipped = (mesh: Mesh) => mesh.map((_, i) => mesh[i - (i % 3) + [0, 2, 1][i % 3]]);

// The band over the cab's roof: printed flat, warmed and bent. It runs across, at y = -36.
add(
  "Roof band",
  WHITE,
  flipped(
    strip(
      [
        [-28, 63],
        [-28, 80],
        [28, 80],
        [28, 63],
      ],
      1.4,
      (x, z, y) => v(x, y, z),
      -40,
      -32,
      () => 1.2,
    ),
  ),
);
add(
  "Beacon",
  YELLOW,
  placed(
    lathe(
      [
        [0, 0],
        [6, 0],
        [6, 2],
        [4.5, 2.5],
        [4.5, 5],
        [3, 7],
        [0, 7.5],
      ],
      24,
    ),
    [0, -52, 80],
    [0, 0, 1],
  ),
);

// The track of the tarp, seen from the side: along the top of the walls, round the front corner, down the front wall and
// back under the floor. IN and OUT are its inner and outer face, R the corner's inner radius.
const [HY, HZ] = HINGE;
const R = 7;
const GAP = 2.2;
const BACK = 76;
const TRACK = { front: -17.8, top: 71, bottom: 50, end: 51 };
const TURN = TRACK.front + R;
const HIGH = TRACK.top - R;
const LOW = TRACK.bottom + R;
const GATE: Point = [73, 76.2];
const TOP = 80;

// The bed: walls with that track in them, 2 mm deep, a front wall, a floor that rises behind the track, so that no load
// gets into it, and the eye for the pin underneath.
const outside: Outline = [
  [-24, REST],
  [54, REST],
  [58, TRACK.bottom],
  [BACK, TRACK.bottom],
  [BACK, TOP],
  [-24, TOP],
];
const inside: Outline = [
  [BACK, TRACK.bottom],
  [BACK, TRACK.top],
  ...arc(TURN, HIGH, R, 90, 180),
  ...arc(TURN, LOW, R, 180, 270),
];
const around: Outline = [
  [BACK, TRACK.top + GAP],
  [BACK, TOP],
  [-24, TOP],
  [-24, REST],
  [54, REST],
  [58, TRACK.bottom],
  [TRACK.end, TRACK.bottom],
  [TRACK.end, TRACK.bottom - GAP],
  ...arc(TURN, LOW, R + GAP, 270, 180),
  ...arc(TURN, HIGH, R + GAP, 180, 90),
];
add(
  "Bed",
  YELLOW,
  [
    [-32, -30],
    [30, 32],
  ].map(([x0, x1]) => side(outside, x0, x1, 0, through(...GATE, 2.3, x0, x1))),
  [
    [-30, -28],
    [28, 30],
  ].map(([x0, x1]) => [...side(inside, x0, x1, 0), ...side(around, x0, x1, 0, through(...GATE, 2.3, x0, x1))]),
  box(-28, -24, REST, 28, TRACK.front - GAP, TOP, 0),
  side(
    [
      [BACK, TRACK.bottom],
      [BACK, 54],
      [TRACK.front + 4, 54],
      [TRACK.front + 2, 56],
      ...arc(TURN, HIGH, R - 2, 180, 130, 6),
      ...arc(TURN, HIGH, R, 130, 180, 6),
      ...arc(TURN, LOW, R, 180, 270),
    ],
    -28,
    28,
    0,
  ),
  along(
    [
      [2.8, 0],
      [4.2, 0],
      [4.2, 17.2],
      [2.8, 17.2],
      [2.8, 0],
    ],
    -8.6,
    HY,
    HZ,
  ),
  box(-8.6, HY - 3, HZ + 3.2, 8.6, HY + 3, TRACK.bottom, 0),
);

// The tarp, closed: stiff slats on a thin skin, 0.5 mm off the track's inner face. Its front end hangs in the front wall, its
// back end with the handle lies before the tailgate. The guide's `bend` runs along the same line.
const PLAY = 0.5;
const SKIN = 0.4;
const SLAT = 1.2;
const PITCH = 4;
const bow = ((R + PLAY) * Math.PI) / 2;
const rise = HIGH - 58;
const tarpEnd = 69.5;
const long = rise + bow + tarpEnd - TURN;
/** The tarp's inner side at a length from its front end, and the way outwards there. */
const lies = (s: number) => {
  if (s <= rise) {
    return { y: TRACK.front - PLAY, z: 58 + s, out: [-1, 0] };
  }
  if (s >= rise + bow) {
    return { y: TURN + s - rise - bow, z: TRACK.top + PLAY, out: [0, 1] };
  }
  const t = (s - rise) / (R + PLAY);
  const out = [-Math.cos(t), Math.sin(t)];
  return { y: TURN + (R + PLAY) * out[0], z: HIGH + (R + PLAY) * out[1], out };
};
const slats: Point[] = [];
for (let s = 0; s < long - PITCH - 1; s += PITCH) {
  slats.push([s, SLAT], [s + 2.6, SLAT], [s + 2.6, SKIN], [s + PITCH, SKIN]);
}
const lastSlat = slats.at(-1)![0];
slats.push([lastSlat, SLAT], [long, SLAT]);
const tarpSide = slats.map(([s, t]): Side => {
  const { y, z, out: o } = lies(s);
  return { in: [y, z], out: [y + o[0] * t, z + o[1] * t] };
});
add(
  "Tarp",
  GREEN,
  banded(tarpSide, (y, z, x) => v(x, y, z), -29.2, 29.2),
  box(-20, 65.5, TRACK.top + PLAY + SLAT, 20, 68.5, 76, 0.5),
);

add("Tailgate", YELLOW, box(-27.7, 70.5, 54.5, 27.7, 75.5, 79.7, 0.8, bore(-27.7, 27.7, ...GATE, 2.3)));
add("Tail lamps", RED, badge(-18, 61, 10, 7, 75.5, 1), badge(18, 61, 10, 7, 75.5, 1));

/** A pin with a head at its left end; the small ridge at its tip is pressed through the holes and snaps out at the other side. */
const pin = (r: number, head: number, x0: number, x1: number, y: number, z: number) => {
  const l = x1 - x0;
  return along(
    [
      [0, 0],
      [head - 0.6, 0],
      [head, 0.6],
      [head, 3],
      [r, 3],
      [r, l - 1.6],
      [r + 0.5, l - 1.1],
      [r - 0.4, l],
      [0, l],
    ],
    x0,
    y,
    z,
  );
};
add("Tailgate pin", STEEL, pin(2, 3.4, -35, 33.8, ...GATE));
add("Hinge pin", STEEL, pin(2.5, 3.8, -18, 16.8, HY, HZ));

// Not the truck's: a pebble to load.
add(
  "Example pebble",
  STONE,
  placed(
    lathe(
      [
        [0, 0],
        [5, 0],
        [8, 3],
        [6.5, 7],
        [2.5, 9],
        [0, 9],
      ],
      9,
    ),
    [6, 38, 58],
    [0, 0, 1],
  ),
);

// The .3mf: one object for each part, its colour a base material.
const text = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const num = (x: number) => String(Math.round(x * 1000) / 1000);
const colors = [...new Set(parts.map((p) => p.color))];
const objects = parts.map((part, i) => {
  const vertices: string[] = [];
  const seen = new Map();
  const corner = part.points.map((p) => {
    const key = `<vertex x="${num(p.x)}" y="${num(p.y)}" z="${num(p.z)}"/>`;
    if (!seen.has(key)) {
      seen.set(key, vertices.push(key) - 1);
    }
    return seen.get(key);
  });
  const triangles = [];
  for (let k = 0; k < corner.length; k += 3) {
    const [a, b, c] = corner.slice(k, k + 3);
    if (a !== b && b !== c && c !== a) {
      triangles.push(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`);
    }
  }
  return `<object id="${i + 2}" name="${text(part.name)}" type="model" pid="1" pindex="${colors.indexOf(part.color)}"><mesh>
<vertices>${vertices.join("")}</vertices>
<triangles>${triangles.join("")}</triangles>
</mesh></object>`;
});
const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Title">Toy Tipper Truck</metadata>
<resources>
<basematerials id="1">
${colors.map((c) => `<base name="${c}" displaycolor="${c.toUpperCase()}FF"/>`).join("\n")}
</basematerials>
${objects.join("\n")}
</resources>
<build>
${parts.map((_, i) => `<item objectid="${i + 2}"/>`).join("\n")}
</build>
</model>
`;
const files = {
  "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>
`,
  "_rels/.rels": `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model" Id="rel0"/>
</Relationships>
`,
  "3D/3dmodel.model": model,
};
mkdirSync("examples/tipper-truck", { recursive: true });
writeFileSync(
  "examples/tipper-truck/tipper-truck.3mf",
  // one date for all, so that the same script writes the same bytes
  zipSync(Object.fromEntries(Object.entries(files).map(([n, t]) => [n, strToU8(t)])), {
    level: 9,
    mtime: "1980-01-01T12:00:00",
  }),
);
