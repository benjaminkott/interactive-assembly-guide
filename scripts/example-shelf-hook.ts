/**
 * Writes the plate and the two screws of examples/shelf-hook, and moves the lugs and the collar in hook.stl. Run it with
 * `node scripts/example-shelf-hook.ts` after a build. The plate is 32 x 5 x 68 mm, its back lies at y = 0 against the shelf.
 *
 * The hook goes in with its two lugs level, through the slot. Behind the slot there is a pocket, open to the back, in which the
 * lugs turn upright: it has only the two quarters that they pass, so its ends stop them. A bump on its floor makes the click.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { ShapeUtils, Vector2, Vector3 } from "three";
import { hardware } from "./hardware.ts";
import { type Mesh, type Outline, placed, type Point } from "./solids.ts";

/** How far a part that moves stays away from the plate. */
const PLAY = 0.15;
const FRONT = -5;
/** The lugs reach from here to y = -1; they are 4.4 mm wide, and their ends are 9 mm from the axis. */
const LUG = { front: -3.2, half: 2.2, reach: 9 };
const FLOOR = LUG.front - PLAY;
const SLOT = { half: 2.5, round: 4.5, reach: 10 };
const SCREWS = [-22, 22];
/**
 * The hole for a screw: 8.4 mm wide at the front for the head of 8, then a cone of 90 degrees down to 4.4. The head lies on the
 * cone, 0.4 mm below the front.
 */
const HOLE = { head: 4.2, thread: 2.2, cone: FRONT + 0.35 };
const HEAD = FRONT + 0.4;

const rad = Math.PI / 180;
const on = (r: number, degrees: number): Point => [r * Math.cos(degrees * rad), r * Math.sin(degrees * rad)];
/** The points of an arc, with those at every `by` degrees between its ends. */
const arc = (r: number, from: number, to: number, by: number) => {
  const out = [on(r, from)];
  for (let k = Math.floor(from / by) + 1; k * by < to - 1e-6; k++) {
    out.push(on(r, k * by));
  }
  return [...out, on(r, to)];
};
/** An outline that looks the same after half a turn, from its first half. */
const both = (half: Outline): Outline => [...half, ...half.map(([x, z]): Point => [-x, -z])];
const high = (z: number, r: number) => Math.asin(z / r) / rad;
const circle = (r: number, z: number, n = 60): Outline =>
  Array.from({ length: n }, (_, i) => on(r, (360 / n) * i)).map(([x, y]) => [x, y + z]);

const slot = both([
  ...arc(SLOT.reach, -high(SLOT.half, SLOT.reach), high(SLOT.half, SLOT.reach), 7.2),
  ...arc(SLOT.round, high(SLOT.half, SLOT.round), 180 - high(SLOT.half, SLOT.round), 7.2),
]);
// The pocket is a little wider than the slot everywhere, and has the quarter from level to upright.
const wide = SLOT.half + 0.1;
const far = LUG.reach + 0.2;
const side = LUG.half + PLAY;
const pocket = both([
  ...arc(SLOT.reach + 0.1, -high(wide, SLOT.reach + 0.1), high(wide, SLOT.reach + 0.1), 5),
  ...arc(far, high(wide, far), 90 + high(side, far), 5),
  ...arc(SLOT.round + 0.1, 90 + high(side, SLOT.round + 0.1), 180 - high(wide, SLOT.round + 0.1), 5),
]);
/** The bump stands beside an upright lug, on the side it came from. It is higher than all the play along the axis together. */
const bump = (x0: number, x1: number, z0: number, z1: number): Outline => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];
const foot = bump(side, side + 1.1, 5.4, 7.6);
const top = { at: FLOOR + 0.45, ring: bump(side + 0.35, side + 0.75, 5.75, 7.25) };
const turned = (ring: Outline): Outline => ring.map(([x, z]) => [-x, -z]);

const out: Mesh = [];
const triangle = (a: Vector3, b: Vector3, c: Vector3, n: Vector3) => {
  const normal = b.clone().sub(a).cross(c.clone().sub(a));
  out.push(a, ...(normal.dot(n) < 0 ? [c, b] : [b, c]));
};
/** A flat face at a height, with holes in it. `up` is the way it looks along y. */
const face = (outer: Outline, holes: Outline[], y: number, up: number) => {
  const all = [...outer, ...holes.flat()].map(([x, z]) => new Vector3(x, y, z));
  const flat = (ring: Outline) => ring.map((p) => new Vector2(...p));
  for (const t of ShapeUtils.triangulateShape(flat(outer), holes.map(flat))) {
    const [a, b, c] = t.map((i) => all[i]);
    triangle(a, b, c, new Vector3(0, up, 0));
  }
};
/** The wall between two rings of the same number of points; it looks towards the middle of the ring, or away from it. */
const wall = (a: Outline, ya: number, b: Outline, yb: number, inwards: boolean) =>
  a.forEach((p, i) => {
    const j = (i + 1) % a.length;
    const q = a[j];
    const s = inwards ? -1 : 1;
    // The rings run counterclockwise seen with x to the right and z up.
    const n = new Vector3(s * (q[1] - p[1]), 0, s * (p[0] - q[0]));
    const at = ([x, z]: Point, y: number) => new Vector3(x, y, z);
    const [p0, q0, q1, p1] = [at(p, ya), at(q, ya), at(b[j], yb), at(b[i], yb)];
    triangle(p0, q0, q1, n);
    triangle(p0, q1, p1, n);
  });

const edge = bump(-16, 16, -34, 34);
const heads = SCREWS.map((z) => circle(HOLE.head, z));
const holes = SCREWS.map((z) => circle(HOLE.thread, z));
face(edge, [slot, ...heads], FRONT, -1);
face(edge, [pocket, ...holes], 0, 1);
wall(edge, FRONT, edge, 0, false);
heads.forEach((head, i) => {
  const end = HOLE.cone + HOLE.head - HOLE.thread;
  wall(head, FRONT, head, HOLE.cone, true);
  wall(head, HOLE.cone, holes[i], end, true);
  wall(holes[i], end, holes[i], 0, true);
});
wall(slot, FRONT, slot, FLOOR, true);
wall(pocket, FLOOR, pocket, 0, true);
face(pocket, [slot, foot, turned(foot)], FLOOR, 1);
for (const [low, up] of [
  [foot, top.ring],
  [turned(foot), turned(top.ring)],
]) {
  wall(low, FLOOR, up, top.at, false);
  face(up, [], top.at, 1);
}

const folder = new URL("../examples/shelf-hook/", import.meta.url);
/** A binary STL: 80 bytes of anything, the number of triangles, and for each its normal and its corners. */
const stl = (points: Mesh) => {
  const file = Buffer.alloc(84 + (points.length / 3) * 50);
  file.write("Shelf hook, scripts/example-shelf-hook.ts");
  file.writeUInt32LE(points.length / 3, 80);
  for (let i = 0; i < points.length; i += 3) {
    const [a, b, c] = points.slice(i, i + 3);
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    [n, a, b, c].forEach((p, k) => {
      p.toArray().forEach((x, m) => file.writeFloatLE(x, 84 + (i / 3) * 50 + 12 * k + 4 * m));
    });
  }
  return file;
};
writeFileSync(new URL("plate.stl", folder), stl(out));

// The screws are 20 mm long: their tips are 15.4 mm deep in the shelf.
const screw = await hardware("countersunk-chipboard-screw-4x20");
["bottom", "top"].forEach((name, i) => {
  const points = placed(screw, [0, HEAD + 20, SCREWS[i]], [0, -1, 0], [1, 0, 0]);
  writeFileSync(new URL(`screw-${name}.stl`, folder), stl(points));
});

// Between the back of its lugs and its collar, the hook has points at two heights only: the front of the lugs and the back of the
// collar.
const hook = readFileSync(new URL("hook.stl", folder));
for (let at = 84; at < hook.length; at += 50) {
  for (let k = 1; k < 4; k++) {
    const y = at + 12 * k + 4;
    const now = hook.readFloatLE(y);
    if (now < -1.01 && now > -5.5) {
      hook.writeFloatLE(now > FRONT ? LUG.front : FRONT - PLAY, y);
    }
  }
}
writeFileSync(new URL("hook.stl", folder), hook);
