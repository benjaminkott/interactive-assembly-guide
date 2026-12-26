/** Plain solids for the example models: triangles, corner by corner, and the GLB they are written to. Numbers are millimetres, z up. */
import { Matrix4, Quaternion, ShapeUtils, Vector2, Vector3 } from "three";

/** A point of an outline. */
export type Point = [x: number, y: number];
export type Outline = Point[];
export type Triple = [x: number, y: number, z: number];
/** The corners of triangles, three for each. */
export type Mesh = Vector3[];
/** How deep a hole goes with one shape: [shape, depth, shape at the lower end]. */
export type Stage = [shape: Outline, depth: number, end?: Outline];
export interface Hole {
  at: Vector3;
  dir: Vector3;
  stages: Stage[];
  open: boolean;
  /** A bore from the side that comes out of the wall `edge` of the last stage. */
  port?: { edge: number; ring: Vector3[] };
  /** Set once a face has the hole. */
  found?: boolean;
}
/** A mesh and where it stands, as `placed` takes it. */
export interface Piece {
  points: Mesh;
  at?: Triple;
  axis?: Triple;
  x?: Triple;
}
export type Part = { name: string; color: string } & (
  | (Piece & { pieces?: undefined })
  | { pieces: Piece[]; points?: undefined }
);

export const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z),
  Z = v(0, 0, 1);
export const circle = (r: number, n = 24): Outline =>
  Array.from({ length: n }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)]);

/** The outline of a rectangle between two opposite corners, counterclockwise from the lower left. */
export const rect = (x0: number, y0: number, x1: number, y1: number): Outline => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** A triangle that is seen from the side `n` points to. */
function triangle(out: Mesh, a: Vector3, b: Vector3, c: Vector3, n: Vector3): void {
  const normal = b.clone().sub(a).cross(c.clone().sub(a));
  if (normal.lengthSq() < 1e-10) {
    return;
  }
  out.push(a, ...(normal.dot(n) < 0 ? [c, b] : [b, c]));
}
function quad(out: Mesh, a: Vector3, b: Vector3, c: Vector3, d: Vector3, n: Vector3): void {
  triangle(out, a, b, c, n);
  triangle(out, a, c, d, n);
}

/** The outline moved inwards by `c`, corner for corner; it runs counterclockwise. */
function inset(outline: Outline, c: number): Outline {
  return outline.map((p, i) => {
    const a = outline.at(i - 1)!;
    const b = outline[(i + 1) % outline.length];
    const one = new Vector2(p[0] - a[0], p[1] - a[1]).normalize();
    const two = new Vector2(b[0] - p[0], b[1] - p[1]).normalize();
    const left = new Vector2(-one.y, one.x);
    const k = c / (1 + one.dot(two));
    return [p[0] + k * (left.x - two.y), p[1] + k * (left.y + two.x)];
  });
}

/** A flat face with the holes drilled into it: `u` and `w` span it, `n` points out. */
function face(out: Mesh, points: Vector3[], n: Vector3, holes: Hole[]): void {
  const u = Math.abs(n.z) > 0.9 ? v(1, 0, 0) : Z.clone().cross(n).normalize();
  const w = n.clone().cross(u);
  const o = points[0];
  const flat = (p: Vector3) => new Vector2(p.clone().sub(o).dot(u), p.clone().sub(o).dot(w));
  const lift = (p: Vector2) => o.clone().addScaledVector(u, p.x).addScaledVector(w, p.y);
  const fill = (outer: Vector2[], inner: Vector2[][], at: (p: Vector2) => Vector3, normal: Vector3) => {
    const all = [...outer, ...inner.flat()];
    for (const t of ShapeUtils.triangulateShape(outer, inner)) {
      const [a, b, c] = t.map((i) => at(all[i]));
      triangle(out, a, b, c, normal);
    }
  };
  const own = holes.filter((h) => h.dir.dot(n) > 0.99 && Math.abs(h.at.clone().sub(o).dot(n)) < 0.01);
  for (const h of own) {
    h.found = true;
  }
  const rings = (h: Hole, shape: Outline) => shape.map(([x, y]) => flat(h.at).add(new Vector2(x, y)));
  fill(
    points.map(flat),
    own.map((h) => rings(h, h.stages[0][0])),
    lift,
    n,
  );
  for (const h of own) {
    let depth = 0;
    h.stages.forEach(([shape, length, end = shape], i) => {
      const ring = rings(h, shape);
      const low = rings(h, end);
      const top = depth;
      depth += length;
      const at = (p: Vector2, d: number) => lift(p).addScaledVector(n, -d);
      const middle = flat(h.at);
      if (length) {
        ring.forEach((p, k) => {
          const q = ring[(k + 1) % ring.length];
          const inward = lift(middle).sub(lift(p.clone().add(q).multiplyScalar(0.5)));
          const [a, b, c, d] = [at(p, top), at(q, top), at(low[(k + 1) % low.length], depth), at(low[k], depth)];
          const wall = [a, b, c, d];
          if (i !== h.stages.length - 1 || !h.port || k !== h.port.edge) {
            return quad(out, a, b, c, d, inward);
          }
          // a flat wall with a bore from the side coming out of it
          const e = b.clone().sub(a).normalize();
          const in2 = (s: Vector3) => new Vector2(s.clone().sub(a).dot(e), s.clone().sub(a).dot(n));
          const all = [...wall, ...h.port.ring];
          for (const t of ShapeUtils.triangulateShape(wall.map(in2), [h.port.ring.map(in2)])) {
            const [one, two, three] = t.map((i) => all[i]);
            triangle(out, one, two, three, inward);
          }
        });
      }
      const next = h.stages[i + 1];
      if (next) {
        if (next[0] !== end) {
          fill(low, [rings(h, next[0])], (p) => at(p, depth), n);
        }
      } else if (!h.open) {
        fill(low, [], (p) => at(p, depth), n);
      }
    });
  }
}

/** A hole at a point of a face. `dir` points out of the face; `stages` are [shape, depth], the widest first; a cone has its shape at the lower end too. */
export const hole = (at: Triple, dir: Triple, stages: Stage[], open = false): Hole => ({
  at: v(...at),
  dir: v(...dir),
  stages,
  open,
});
export const drill = (at: Triple, dir: Triple, r: number, depth: number): Hole => hole(at, dir, [[circle(r), depth]]);

export function prism(outline: Outline, z0: number, z1: number, c: number, holes: Hole[] = []): Mesh {
  const out: Mesh = [];
  const n = outline.length;
  const small = c ? inset(outline, c) : outline;
  const at = (p: Point, z: number) => v(p[0], p[1], z);
  face(
    out,
    small.map((p) => at(p, z1)),
    Z,
    holes,
  );
  face(
    out,
    small.map((p) => at(p, z0)),
    Z.clone().negate(),
    holes,
  );
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % n];
    const side = v(q[1] - p[1], p[0] - q[0], 0).normalize();
    face(out, [at(p, z0 + c), at(q, z0 + c), at(q, z1 - c), at(p, z1 - c)], side, holes);
    if (!c) {
      return;
    }
    quad(out, at(p, z1 - c), at(q, z1 - c), at(small[(i + 1) % n], z1), at(small[i], z1), side.clone().add(Z));
    quad(out, at(p, z0 + c), at(q, z0 + c), at(small[(i + 1) % n], z0), at(small[i], z0), side.clone().sub(Z));
  });
  const lost = holes.find((h) => !h.found);
  if (lost) {
    throw new Error(`no face for the hole at ${lost.at.toArray()}`);
  }
  return out;
}

/** A turned part: [radius, height] from the bottom middle to the top middle. */
export function lathe(profile: [radius: number, height: number][], n = 16): Mesh {
  const out: Mesh = [];
  const at = ([r, z]: Point, i: number) =>
    v(r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n), z);
  for (let k = 0; k + 1 < profile.length; k++) {
    for (let i = 0; i < n; i++) {
      const a = profile[k];
      const b = profile[k + 1];
      const mid = (2 * Math.PI * (i + 0.5)) / n;
      const normal = v((b[1] - a[1]) * Math.cos(mid), (b[1] - a[1]) * Math.sin(mid), a[0] - b[0]);
      quad(out, at(a, i), at(a, i + 1), at(b, i + 1), at(b, i), normal);
    }
  }
  return out;
}

const same = (a: Vector3, b: Vector3) => a.distanceToSquared(b) < 1e-12;
export const ring = (outline: Outline, z: number): Vector3[] => outline.map(([x, y]) => v(x, y, z));

/** A piece of a skin. The corners are in the order in which they run counterclockwise, seen from outside. What has no area is left out. */
export function patch(out: Mesh, a: Vector3, b: Vector3, c: Vector3, d: Vector3): void {
  for (const t of [
    [a, b, c],
    [a, c, d],
  ]) {
    if (!same(t[0], t[1]) && !same(t[1], t[2]) && !same(t[2], t[0])) {
      out.push(...t);
    }
  }
}
/** The skin through rings of the same number of points, one after the other; it looks outwards when they go up. */
export function skin(out: Mesh, rings: Vector3[][]): void {
  rings.slice(1).forEach((up, k) => {
    const low = rings[k];
    low.forEach((p, i) => {
      const j = (i + 1) % low.length;
      patch(out, p, low[j], up[j], up[i]);
    });
  });
}
/** A level face inside `outer`, round the hole `inner` where there is one. Both run counterclockwise. */
export function level(out: Mesh, outer: Vector3[], inner: Vector3[] | null, up: boolean): void {
  const flat = (points: Vector3[]) => points.map((p) => new Vector2(p.x, p.y));
  const all = [...outer, ...(inner ?? [])];
  for (const t of ShapeUtils.triangulateShape(flat(outer), inner ? [flat(inner)] : [])) {
    const [a, b, c] = t.map((i) => all[i]);
    const left = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
    out.push(...(left === up ? [a, b, c] : [a, c, b]));
  }
}

/** A closed solid through outlines of the same number of points: [outline, height], the lowest first. */
export function loft(outlines: [outline: Outline, height: number][]): Mesh {
  const out: Mesh = [];
  const rings = outlines.map(([outline, z]) => ring(outline, z));
  level(out, rings[0], null, false);
  skin(out, rings);
  level(out, rings.at(-1)!, null, true);
  return out;
}

/** Turns z to `axis`, and x to `x`. */
function turned(axis: Triple, x?: Triple): Matrix4 {
  const k = v(...axis);
  const i = x ? v(...x) : v(k.y, k.z, k.x);
  return new Matrix4().makeBasis(i, k.clone().cross(i), k);
}
/** Puts a mesh made along z so that z points along `axis` and it starts at `from`; `x` says where its x goes. */
export function placed(points: Mesh, from: Triple, axis: Triple, x?: Triple): Mesh {
  const m = turned(axis, x).setPosition(...from);
  return points.map((p) => p.clone().applyMatrix4(m));
}

/**
 * glTF counts in metres with y up, and its colours are linear. A part has its `points`, and may say where they stand with
 * `at`, and how they are turned with `axis` and `x` as in `placed`; or it has several `pieces` of that kind. Points that are used again are written once.
 */
export function glb(parts: Part[]): Buffer {
  const colors = [...new Set(parts.map((p) => p.color))];
  const linear = (hex: string) =>
    [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  const chunks: Buffer[] = [];
  const accessors: object[] = [];
  const views: object[] = [];
  const meshes: object[] = [];
  let offset = 0;
  const written = new Map<Mesh, number>();
  const write = (points: Mesh): number => {
    const before = written.get(points);
    if (before !== undefined) {
      return before;
    }
    const data = Float32Array.from(points.flatMap((p) => [p.x / 1000, p.z / 1000, -p.y / 1000]));
    const min = [0, 1, 2].map((k) => data.reduce((m, x, i) => (i % 3 === k ? Math.min(m, x) : m), Infinity));
    const max = [0, 1, 2].map((k) => data.reduce((m, x, i) => (i % 3 === k ? Math.max(m, x) : m), -Infinity));
    written.set(points, accessors.length);
    accessors.push({ bufferView: views.length, componentType: 5126, count: points.length, type: "VEC3", min, max });
    views.push({ buffer: 0, byteOffset: offset, byteLength: data.byteLength, target: 34962 });
    chunks.push(Buffer.from(data.buffer));
    offset += data.byteLength;
    return accessors.length - 1;
  };
  const known = new Map<string, number>();
  const meshOf = (points: Mesh, color: string) => {
    const primitive = { attributes: { POSITION: write(points) }, material: colors.indexOf(color) };
    const key = JSON.stringify(primitive);
    if (!known.has(key)) {
      known.set(key, meshes.length);
      meshes.push({ primitives: [primitive] });
    }
    return known.get(key);
  };
  interface Node {
    name?: string;
    mesh?: number;
    translation?: number[];
    rotation?: number[];
    children?: number[];
  }
  const rotation = (axis: Triple, x?: Triple) => {
    const q = new Quaternion().setFromRotationMatrix(turned(axis, x));
    return [q.x, q.z, -q.y, q.w];
  };
  const node = ({ points, at, axis, x }: Piece, color: string): Node => ({
    mesh: meshOf(points, color),
    ...(at ? { translation: [at[0] / 1000, at[2] / 1000, -at[1] / 1000] } : {}),
    ...(axis ? { rotation: rotation(axis, x) } : {}),
  });
  const nodes: Node[] = parts.map((p) => ({ name: p.name, ...(p.pieces ? {} : node(p, p.color)) }));
  parts.forEach((p, i) => {
    if (p.pieces) {
      nodes[i].children = p.pieces.map((piece) => nodes.push(node(piece, p.color)) - 1);
    }
  });
  const json = JSON.stringify({
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: parts.map((_, i) => i) }],
    nodes,
    meshes,
    materials: colors.map((c) => ({
      pbrMetallicRoughness: { baseColorFactor: [...linear(c), 1], metallicFactor: 0, roughnessFactor: 0.7 },
    })),
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: offset }],
  });
  const text = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
  const body = Buffer.concat(chunks);
  const header = (...words: number[]) => Buffer.from(Uint32Array.from(words).buffer);
  return Buffer.concat([
    header(0x46546c67, 2, 28 + text.length + body.length, text.length, 0x4e4f534a),
    text,
    header(body.length, 0x004e4942),
    body,
  ]);
}
