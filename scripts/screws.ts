/**
 * Screws for the example models: a right-handed thread, a head and the hole for the tool, as one closed solid. Numbers are
 * millimetres. A screw stands on its end: the end at z = 0, the face below its head (or the top of a countersunk one) further up.
 *
 * The player draws a line wherever two faces meet at more than 38 degrees, so each crest and each root of a thread is a line. A coarse
 * thread is therefore easier to read than a true fine one, and has fewer triangles.
 */
import { Vector3 } from "three";
import { circle, level, type Mesh, type Outline, type Point, patch, ring, skin } from "./solids.ts";

type Drive = [outline: Outline, depth: number][];
interface Rod {
  /** How long it is. */
  long: number;
  /** The radius at the crest of the thread, and at its root. */
  r: number;
  core?: number;
  pitch: number;
  /** The corners of its circle. */
  n?: number;
}
type Head = [radius: number, height: number];

const mix = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, Math.max(0, k));

/** What one turn of a thread looks like, cut along the screw: [share of the turn, 0 at the root and 1 at the crest]. */
const CUTS: Record<"wood" | "machine", [share: number, height: number][]> = {
  /** Thin and sharp, with room for the wood between the turns. */
  wood: [
    [0, 0],
    [0.5, 0],
    [0.71, 1],
    [0.79, 1],
  ],
  /** The 60 degrees of a metric thread. */
  machine: [
    [0, 0],
    [0.25, 0],
    [0.5625, 1],
    [0.6875, 1],
  ],
};

/**
 * The threaded rod, open at its upper end, and the ring it ends in there. `r` and `core` are the radius at the crest and at the root,
 * `neck` the one below the head. A `pointed` one ends in a tip, the others are blunt.
 */
function rod(
  out: Mesh,
  {
    long,
    r,
    core,
    pitch,
    cut,
    pointed = false,
    neck = core,
    n,
  }: Required<Rod> & { cut: keyof typeof CUTS; pointed?: boolean; neck?: number },
): Vector3[] {
  const point = 2.6 * r;
  const runout = Math.min(1.1 * pitch, long / 4);
  const radius = (z: number, height: number) => {
    if (pointed && z < point) {
      // The thread begins just behind the tip and is as wide as the rod a little before the core is.
      const k = z / point;
      return mix(core * k, r * Math.min(1, 1.15 * k), height * Math.min(1, z / pitch));
    }
    const rest = (long - z) / runout;
    const own = mix(core, mix(core, r, rest), height);
    return Math.min(Math.max(own, mix(neck, core, 2 * rest)), pointed ? Infinity : core * 0.86 + z);
  };
  const corner = (i: number, turn: number, [share, height]: [number, number]) => {
    const z = Math.min(long, Math.max(0, (turn + i / n + share) * pitch));
    const a = (2 * Math.PI * (i % n)) / n;
    const s = z === long ? neck : radius(z, height);
    return s < 1e-9 ? new Vector3(0, 0, z) : new Vector3(s * Math.cos(a), s * Math.sin(a), z);
  };
  // Lines that wind up the rod, one for each corner of the cut; the last point of a line is the first of the one a turn higher.
  const lines: Vector3[][] = [];
  for (let turn = -2; turn * pitch < long; turn++) {
    lines.push(...CUTS[cut].map((c) => Array.from({ length: n + 1 }, (_, i) => corner(i, turn, c))));
  }
  lines.push(
    Array.from({ length: n + 1 }, (_, i) => new Vector3().copy(corner(i, Math.ceil(long / pitch) + 1, [0, 0]))),
  );
  for (let k = 0; k + 1 < lines.length; k++) {
    for (let i = 0; i < n; i++) {
      patch(out, lines[k][i], lines[k][i + 1], lines[k + 1][i + 1], lines[k + 1][i]);
    }
  }
  if (!pointed) {
    level(out, lines[0].slice(0, n), null, false);
  }
  return lines.at(-1)!.slice(0, n);
}

/** A cross whose four arms reach to `reach` and are `wide`, with the corner between two of them cut off. */
const cross = (reach: number, wide: number): Outline => {
  const w = wide / 2;
  const arm: Outline = [
    [reach, -w],
    [reach, w],
    [w * 1.9, w],
    [w, w * 1.9],
  ];
  const turns: ((x: number, y: number) => Point)[] = [
    (x, y) => [x, y],
    (x, y) => [-y, x],
    (x, y) => [-x, -y],
    (x, y) => [y, -x],
  ];
  return turns.flatMap((turn) => arm.map(([x, y]) => turn(x, y)));
};
/** The holes for the tool, from the face down: [outline, depth]. */
const DRIVES = {
  cross: (size: number, deep: number): Drive => [
    [cross(size, size * 0.42), 0],
    [cross(size * 0.55, size * 0.34), deep * 0.75],
    [cross(size * 0.24, size * 0.2), deep],
  ],
  /** `size` is the radius to the corners. The edge is broken, and the drill has left its cone. */
  hex: (size: number, deep: number): Drive => [
    [circle(size * 1.1, 6), 0],
    [circle(size, 6), size * 0.1],
    [circle(size, 6), deep - size * 0.25],
    [circle(size * 0.1, 6), deep],
  ],
};
/** The upper face of a head: from the ring at its edge to the bottom of the hole for the tool. */
function top(out: Mesh, edge: Vector3[], drive?: Drive): void {
  const z = edge[0].z;
  if (!drive) {
    level(out, edge, null, true);
    return;
  }
  const rings = drive.map(([outline, deep]) => ring(outline, z - deep));
  level(out, edge, rings[0], true);
  skin(out, rings);
  level(out, rings.at(-1)!, null, true);
}

/**
 * A countersunk screw for wood. Its length is that of the whole screw; `head` is [radius, height of the cone]. `neck` is the radius
 * just below the head. The hole for the tool is a `cross` of [radius to the ends of its arms, depth].
 */
export function woodScrew({
  long,
  r,
  core = r * 0.66,
  pitch,
  head: [wide, high],
  neck = r * 0.96,
  cross = [wide * 0.62, high * 0.95],
  n = 24,
}: Rod & { head: Head; neck?: number; cross?: Head }): Mesh {
  const out: Mesh = [];
  const end = rod(out, { long: long - high, r, core, pitch, cut: "wood", pointed: true, neck, n });
  const edge = [ring(circle(wide, n), long - 0.12), ring(circle(wide, n), long)];
  skin(out, [end, ...edge]);
  top(out, edge[1], DRIVES.cross(...cross));
  return out;
}

/** The rod of a machine screw below a head that is given by its rings, the lowest first: [outline, height above the rod]. */
function machine(
  { long, r, core = r * 0.78, pitch, n = 24 }: Rod,
  outlines: [outline: Outline, height: number][],
  drive?: Drive,
): Mesh {
  const out: Mesh = [];
  const neck = rod(out, { long, r, core, pitch, cut: "machine", n });
  const rings = outlines.map(([outline, z]) => ring(outline, long + z));
  level(out, rings[0], neck, false);
  skin(out, rings);
  top(out, rings.at(-1)!, drive);
  return out;
}

/** Only the low round head of a screw that is already in its place, with a cross. `head` is [radius, height]. */
export function screwHead({ head: [wide, high], cross, n = 24 }: { head: Head; cross: Head; n?: number }): Mesh {
  const out: Mesh = [];
  const rings = [
    [wide, 0],
    [wide, 0.5 * high],
    [0.93 * wide, 0.8 * high],
    [0.78 * wide, high],
  ].map(([a, z]) => ring(circle(a, n), z));
  level(out, rings[0], null, false);
  skin(out, rings);
  top(out, rings.at(-1)!, DRIVES.cross(...cross));
  return out;
}

/** A cap screw with a hole for a hex key. `long` is what is below the head; `head` is [radius, height], `key` [radius to the corners, depth]. */
export function socketScrew({ head: [wide, high], key, ...rod }: Rod & { head: Head; key: Head }): Mesh {
  const edge = 0.14 * high;
  return machine(
    rod,
    [
      [wide - edge / 2, 0],
      [wide, edge / 2],
      [wide, high - edge],
      [wide - 0.3 * edge, high - 0.3 * edge],
      [wide - edge, high],
    ].map(([a, z]) => [circle(a, 36), z]),
    DRIVES.hex(...key),
  );
}

/** A thumb screw: a collar, and above it a head with a straight knurl. */
export function thumbScrew({ head: [wide, high], teeth = 36, ...rod }: Rod & { head: Head; teeth?: number }): Mesh {
  const knurl = (a: number, deep: number): Outline =>
    circle(1, 2 * teeth).map(([x, y], i) => [(a - (i % 2) * deep) * x, (a - (i % 2) * deep) * y]);
  const collar = 0.66 * wide;
  const low = 0.28 * high;
  const deep = 0.055 * wide;
  return machine(rod, [
    [knurl(collar - 0.2, 0), 0],
    [knurl(collar, 0), 0.2],
    [knurl(collar, 0), low],
    [knurl(wide - deep - 0.5, 0), low],
    [knurl(wide, deep), low + 0.5],
    [knurl(wide, deep), high - 0.6],
    [knurl(wide - deep - 0.6, 0), high],
    // the face is turned a little deeper than its rim
    [knurl(0.72 * wide, 0), high],
    [knurl(0.66 * wide, 0), high - 0.4],
  ]);
}
