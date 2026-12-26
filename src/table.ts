/** All parts laid out on a table, at their true size and in their true number, and the way from there into the product. */
import { Box3, MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { ConvexHull } from "three/addons/math/ConvexHull.js";
import type { Bent } from "./bend.js";
import { bodies } from "./shells.js";
import { GATHER } from "./ending.js";
import { Stand } from "./timeline.js";

/**
 * A part as the table needs it: its points, and the boxes of the bodies it is made of. `index` says which points make
 * its triangles; without it, every three do. `bent` is the shape it has before it is built in.
 */
export interface Loose {
  name: string;
  points: ArrayLike<number>;
  shells: Box3[];
  bent: Bent | null;
  index?: ArrayLike<number> | null;
  color?: string;
}
/** What the hands take, and the side of it that lies on the table where the guide says so: a direction in the product. */
export interface Taken {
  parts: Loose[];
  down?: Vector3 | null;
}
/** Something to lay down: what it is alike with, its look among those, and the room it takes. */
export interface Lying {
  id: string;
  kind: number;
  look?: string;
  box: Box3;
}

/** What turns a direction down to the table. */
function lower(down: Vector3): Matrix4 {
  const own = down.clone().normalize();
  // Turned right over, the long side that goes across still does.
  return own.z > 0.999
    ? new Matrix4().makeRotationX(Math.PI)
    : new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(own, new Vector3(0, 0, -1)));
}

interface Side {
  /** Out of the part. */
  way: Vector3;
  area: number;
}
/** The flat sides of a hull: its triangles of one direction together. */
function sidesOf(hull: ConvexHull): Side[] {
  const sides: (Side & { sum: Vector3 })[] = [];
  for (const { normal, area } of [...hull.faces].sort((a, b) => b.area - a.area)) {
    let side = sides.find((s) => s.way.dot(normal) > 0.9995);
    if (!side) {
      sides.push((side = { way: normal.clone(), area: 0, sum: new Vector3() }));
    }
    side.area += area;
    side.sum.addScaledVector(normal, area);
  }
  return sides.map(({ sum, area }) => ({ way: sum.normalize(), area }));
}

/**
 * The side a part lies on by itself, as it comes off a printer: its largest flat one. Among sides about as large it is
 * the closed one, so that openings and what stands out look up, and then the one that is down in the product. None
 * where the part would stand like a tower, or is round. `faces` are its triangles, three points each.
 */
export function flatSide(hull: ConvexHull, points: Vector3[], faces: Vector3[]): Vector3 | null {
  const all = sidesOf(hull);
  const reach = (way: Vector3) => points.reduce((most, p) => Math.max(most, p.dot(way)), -Infinity);
  const shadow = (way: Vector3) => all.reduce((sum, s) => sum + s.area * Math.max(0, s.way.dot(way)), 0);
  const sides = all.filter(({ way, area }) => {
    const height = reach(way) + reach(way.clone().negate());
    return height <= 1.7 * Math.sqrt(area) && area >= 0.3 * shadow(way);
  });
  const largest = Math.max(...sides.map((s) => s.area));
  const a = new Vector3();
  const b = new Vector3();
  /** How much of what is seen from a side touches the table there: of a cup's open side only the rim. */
  const closed = ({ way, area }: Side) => {
    const edge = reach(way) - 0.02 * Math.sqrt(area);
    let sum = 0;
    for (let i = 0; i < faces.length; i += 3) {
      const [p, q, r] = [faces[i]!, faces[i + 1]!, faces[i + 2]!];
      if (p.dot(way) > edge && q.dot(way) > edge && r.dot(way) > edge) {
        sum += Math.max(0, a.subVectors(q, p).cross(b.subVectors(r, p)).dot(way)) / 2;
      }
    }
    return Math.min(1, sum / shadow(way));
  };
  const near = sides
    .filter((s) => s.area >= 0.7 * largest)
    .map((s) => {
      const other = all.find((o) => o.way.dot(s.way) < -0.9995);
      return { way: s.way, firm: closed(s) - (other ? closed(other) : 0) };
    });
  const firmest = Math.max(...near.map((s) => s.firm));
  // What is left alike is told apart by its direction, so that equal parts lie alike.
  const rank = ({ way }: { way: Vector3 }) => -way.z + 0.1 * way.y + 0.01 * way.x;
  return near.filter((s) => s.firm > firmest - 0.25).sort((x, y) => rank(y) - rank(x))[0]?.way ?? null;
}

/** How something lies that has no flat side, or bends: what is tall or stands on its edge lies down. */
function fallen(points: Vector3[]): Matrix4 {
  const size = new Box3().setFromPoints(points).getSize(new Vector3());
  if (size.z > 1.5 * Math.max(size.x, size.y) || (size.y < size.z / 3 && size.y <= size.x)) {
    return new Matrix4().makeRotationX(-Math.PI / 2);
  }
  return size.x < size.z / 3 ? new Matrix4().makeRotationY(Math.PI / 2) : new Matrix4();
}

/** Enough of the outermost points to find the flat sides by; a finely meshed ball has far too many. */
function outermost(points: Vector3[]): Vector3[] {
  const most = 1200;
  if (points.length <= most) {
    return points;
  }
  const box = new Box3().setFromPoints(points);
  const cell = box.getSize(new Vector3()).length() / 400 || 1;
  const cells = new Map<number, Vector3>();
  for (const p of points) {
    const [x, y, z] = [p.x - box.min.x, p.y - box.min.y, p.z - box.min.z].map((v) => Math.round(v / cell));
    const key = (x! * 512 + y!) * 512 + z!;
    if (!cells.has(key)) {
      cells.set(key, p);
    }
  }
  const few = [...cells.values()];
  if (few.length <= most) {
    return few;
  }
  // The farthest one each way, the ways spread evenly over a ball.
  const out = new Set<Vector3>();
  for (let i = 0; i < most; i++) {
    const z = 1 - (2 * i + 1) / most;
    const r = Math.sqrt(1 - z * z);
    const x = r * Math.cos(i * 2.399963);
    const y = r * Math.sin(i * 2.399963);
    let far = -Infinity;
    let best = few[0]!;
    for (const p of few) {
      const d = p.x * x + p.y * y + p.z * z;
      if (d > far) {
        far = d;
        best = p;
      }
    }
    out.add(best);
  }
  return [...out];
}

/** How something lies: on the side `down`, or else on its flat side where its `faces` are given; and the long side goes across. */
export function straight(points: Vector3[], faces: Vector3[] | null = null, down: Vector3 | null = null): Matrix4 {
  const hull = faces && points.length > 3 ? new ConvexHull().setFromPoints(outermost(points)) : null;
  const corners = hull?.faces.length ? [...new Set(hull.faces.flatMap((f) => cornersOf(f)))] : points;
  const side = down ?? (hull?.faces.length ? flatSide(hull, corners, faces!) : null);
  const turned = side ? lower(side) : fallen(points);
  const laid = corners.map((p) => p.clone().applyMatrix4(turned));
  const at = new Vector3();
  const look = (turn: number) => {
    const box = new Box3();
    const m = new Matrix4().makeRotationZ(turn);
    for (const p of laid) {
      box.expandByPoint(at.copy(p).applyMatrix4(m));
    }
    return { turn, box, wide: box.max.x - box.min.x, deep: box.max.y - box.min.y };
  };
  let best: ReturnType<typeof look> | null = null;
  // The long edges are tried too: what is turned against the product's axes lies straight all the same.
  const edges = (hull?.faces ?? [])
    .flatMap((f) => cornersOf(f).map((p, i, own) => at.subVectors(own[(i + 1) % own.length]!, p).clone()))
    .sort((a, b) => b.length() - a.length())
    .slice(0, 12)
    .map((e) => e.transformDirection(turned))
    .filter((e) => Math.hypot(e.x, e.y) > 0.5 && Math.abs(e.x) > 1e-6)
    .map((e) => -Math.atan(e.y / e.x));
  const eighths = Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 8);
  for (const [i, turn] of [...eighths, ...edges.flatMap((e) => [e, e + Math.PI / 2])].entries()) {
    const own = look(turn);
    const less = i < eighths.length ? 0.99 : 0.95;
    if (own.wide >= own.deep * 0.999 && (!best || own.wide * own.deep < best.wide * best.deep * less)) {
      best = own;
    }
  }
  if (!best) {
    return turned;
  }
  // Parts of one kind lie the same way round, a bow's belly to the back.
  const m = new Matrix4().makeRotationZ(best.turn).multiply(turned);
  const lean = points.reduce((sum, p) => sum + at.copy(p).applyMatrix4(m).y, 0) / points.length;
  const over = lean - (best.box.min.y + best.box.max.y) / 2 < -0.02 * best.deep;
  return over ? new Matrix4().makeRotationZ(Math.PI).multiply(m) : m;
}
function cornersOf(face: ConvexHull["faces"][number]): Vector3[] {
  const out: Vector3[] = [];
  let edge = face.edge;
  do {
    out.push(edge.head().point);
    edge = edge.next;
  } while (edge !== face.edge);
  return out;
}

/**
 * Lays things on the ground round [0, 0], to be read like a page: those of one kind in a block, the blocks in the order
 * they are given, from the back left to the front right. The blocks of a row have their front edges in line.
 */
export function lay(items: Lying[], aspect: number): Map<string, Vector3> {
  const kinds = new Map<number, (Lying & { size: Vector3 })[]>();
  for (const x of items) {
    kinds.set(x.kind, [...(kinds.get(x.kind) ?? []), { ...x, size: x.box.getSize(new Vector3()) }]);
  }
  const area = [...kinds.values()].flat().reduce((sum, { size }) => sum + size.x * size.y, 0);
  const gap = 0.3 * Math.sqrt(area / items.length);
  const between = 2 * gap;
  const all = [...kinds.values()].map((own) => {
    const looks = [...new Set(own.map((x) => x.look))];
    return {
      own: own.sort((a, b) => looks.indexOf(a.look) - looks.indexOf(b.look)),
      wide: Math.max(...own.map(({ size }) => size.x)),
      // What stands up hides what lies behind it, so it gets room there.
      deep: Math.max(...own.map(({ size }) => size.y + Math.max(0, 0.75 * size.z - gap))),
    };
  });
  type Block = (typeof all)[number] & { across: number; width: number; depth: number };
  type Row = { width: number; depth: number; own: [number, Block][] };
  /** The rows when none is wider than `most`, and equal parts go in lines one behind the other as far as `depth`. */
  const rowsOf = (most: number, depth: number): Row[] => {
    const rows: Row[] = [];
    for (const kind of all) {
      const { own, wide, deep } = kind;
      const lines = Math.max(1, Math.floor((depth + gap) / (deep + gap) + 1e-6));
      const fit = Math.max(1, Math.floor((most + gap) / (wide + gap) + 1e-6));
      const across = Math.min(fit, Math.ceil(own.length / lines));
      const block = {
        ...kind,
        across,
        width: across * (wide + gap) - gap,
        depth: Math.ceil(own.length / across) * (deep + gap) - gap,
      };
      let row = rows.at(-1);
      if (!row || row.width + between + block.width > most * 1.0001) {
        rows.push((row = { width: -between, depth: 0, own: [] }));
      }
      row.own.push([row.width + between, block]);
      row.width += between + block.width;
      row.depth = Math.max(row.depth, block.depth);
    }
    return rows;
  };
  const deepOf = (rows: Row[]) => rows.reduce((sum, r) => sum + r.depth + between, -between);
  const least = Math.max(...all.map((k) => k.wide));
  const side = Math.sqrt(area * aspect);
  const depths = [...new Set(all.flatMap((k) => k.own.map((_, i) => (i + 1) * (k.deep + gap) - gap)))];
  let rows: Row[] = [];
  let best = Infinity;
  // Of all these pages the one that is seen largest, rather with full lines.
  for (let i = 0; i <= 40; i++) {
    const most = Math.max(least, side * (0.8 + i * 0.06));
    for (const depth of depths.length > 40
      ? depths.filter((_, k) => k % Math.ceil(depths.length / 40) === 0)
      : depths) {
      const own = rowsOf(most, depth);
      const ragged = own.flatMap((r) => r.own).filter(([, b]) => b.own.length % b.across).length;
      const size = Math.max(Math.max(...own.map((r) => r.width)) / (aspect * 0.85), deepOf(own)) * (1 + 0.03 * ragged);
      if (size < best * 0.999) {
        best = size;
        rows = own;
      }
    }
  }
  const out = new Map<string, Vector3>();
  const left = -Math.max(...rows.map((r) => r.width)) / 2;
  let back = deepOf(rows) / 2;
  for (const row of rows) {
    const front = back - row.depth;
    for (const [from, { own, wide, deep, across }] of row.own) {
      const lines = Math.ceil(own.length / across);
      own.forEach(({ id, box }, i) =>
        out.set(
          id,
          new Vector3(
            left + from + (i % across) * (wide + gap) - box.min.x,
            front + (lines - 1 - Math.floor(i / across)) * (deep + gap) - box.min.y,
            -box.min.z,
          ),
        ),
      );
    }
    back = front - between;
  }
  return out;
}

/** The boxes of bodies that belong together: four feet are four things, the letters of a word are one. */
function clusters(boxes: Box3[]): number[][] {
  const wide = boxes.map((b) => {
    const size = b
      .getSize(new Vector3())
      .toArray()
      .sort((x, y) => x - y);
    return b.clone().expandByScalar(0.3 * size[1]!);
  });
  const own = bodies(wide);
  return own.length > 40 ? [boxes.map((_, i) => i)] : own;
}

export class Table {
  /** Where every part lies. */
  readonly places = new Map<string, Stand>();
  /** Parts of several bodies that lie apart: how far each body goes, by its box in the product. */
  readonly spread = new Map<string, { boxes: Box3[]; by: Vector3[] }>();
  /** What a part turns about on its way: the middle of the body it belongs to, in the product. */
  private middles = new Map<string, Vector3>();

  /** `pieces` are what the hands take, in the order the steps do. `at` is where the middle of the table is, on the ground. */
  constructor(pieces: Taken[], aspect: number, at: Vector3) {
    const lying: Lying[] = [];
    const laid: { piece: Loose[]; turn: Matrix4; body: number[]; middles: Vector3[]; first: number[] }[] = [];
    const kinds: Vector3[] = [];
    pieces.forEach(({ parts: piece, down }, k) => {
      const boxes: Box3[] = [];
      const first = piece.map((p) => {
        const n = boxes.length;
        boxes.push(...(p.bent ? [new Box3().setFromArray(p.points as number[])] : p.shells));
        return n;
      });
      const groups = clusters(boxes);
      const body = boxes.map((_, i) => groups.findIndex((g) => g.includes(i)));
      const points: Vector3[][] = groups.map(() => []);
      const wholes = groups.map((g) => g.reduce((all, i) => all.union(boxes[i]!), new Box3()));
      const size = (b: Box3) => b.getSize(new Vector3()).length();
      const largest = wholes.reduce((best, b, i) => (size(b) > size(wholes[best]!) * 1.001 ? i : best), 0);
      const faces: Vector3[] = [];
      piece.forEach((p, n) => {
        const all: Vector3[] = [];
        const of: number[] = [];
        eachPoint(p.points, p.bent ? [] : p.shells, (v, shell) => {
          const own = body[first[n]! + shell]!;
          const at = v.clone();
          points[own]!.push(at);
          all.push(at);
          of.push(own);
        });
        for (let i = 0; i < (p.index ?? all).length; i++) {
          const corner = p.index ? p.index[i]! : i;
          const lead = p.index ? p.index[i - (i % 3)]! : i - (i % 3);
          if (of[lead] === largest) {
            faces.push(all[corner]!);
          }
        }
      });
      const turn = straight(points[largest]!, piece.some((p) => p.bent) ? null : faces, down);
      points.forEach((own, i) => {
        const box = new Box3();
        for (const p of own) {
          box.expandByPoint(p.applyMatrix4(turn));
        }
        const size = box.getSize(new Vector3());
        const slack = 0.01 * Math.max(size.x, size.y, size.z);
        let kind = kinds.findIndex((o) => size.toArray().every((x, n) => Math.abs(x - o.getComponent(n)) <= slack));
        if (kind < 0) {
          kind = kinds.push(size) - 1;
        }
        lying.push({ id: `${k} ${i}`, kind, look: piece[0]!.color, box });
      });
      laid.push({ piece, turn, body, first, middles: wholes.map((b) => b.getCenter(new Vector3())) });
    });
    if (!lying.length) {
      return;
    }
    const by = lay(lying, aspect);
    laid.forEach(({ piece, turn, body, first, middles }, k) =>
      piece.forEach((p, n) => {
        const main = body[first[n]!]!;
        const place = by.get(`${k} ${main}`)!;
        const stand = new Stand();
        stand.copy(turn).setPosition(place.clone().add(at));
        stand.bent = p.bent;
        const own = p.bent ? [] : p.shells.map((_, i) => body[first[n]! + i]!);
        if (own.some((b) => b !== main)) {
          const home = turn.clone().invert();
          this.spread.set(p.name, {
            boxes: p.shells,
            by: own.map((b) => by.get(`${k} ${b}`)!.clone().sub(place).applyMatrix4(home)),
          });
          stand.spread = 1;
        }
        this.places.set(p.name, stand);
        this.middles.set(p.name, middles[main]!);
      }),
    );
  }

  /**
   * Where a part is on its way from the table into the product, `share` from 0 to 1. It comes in from the side it is
   * put on from: `over` is a place on that side, seen from its place in the product.
   */
  between(name: string, share: number, home: Stand, over: Vector3, bent: Bent | null): Stand {
    const from = this.places.get(name);
    if (!from || share >= 1) {
      return home;
    }
    if (share <= 0) {
      return from;
    }
    const k = MathUtils.smootherstep(share, 0, 1);
    const middle = this.middles.get(name)!;
    const a = middle.clone().applyMatrix4(from);
    const b = middle.clone().applyMatrix4(home);
    const via = b.clone().add(over);
    const q = new Quaternion().setFromRotationMatrix(from).slerp(new Quaternion().setFromRotationMatrix(home), k);
    const now = a
      .multiplyScalar((1 - k) ** 2)
      .addScaledVector(via, 2 * k * (1 - k))
      .addScaledVector(b, k * k);
    const out = new Stand();
    out.compose(now.sub(middle.clone().applyQuaternion(q)), q, new Vector3(1, 1, 1));
    out.bent = bent;
    out.spread = from.spread * (1 - MathUtils.smoothstep(share, 0, 0.75));
    return out;
  }
}

/** Every point of a part with the body it is of; bodies are told apart by their boxes. */
export function eachPoint(
  points: ArrayLike<number>,
  boxes: Box3[],
  use: (at: Vector3, body: number, index: number) => void,
): void {
  const near = boxes.map((b) => b.clone().expandByScalar(0.02));
  const v = new Vector3();
  let last = 0;
  for (let i = 0; i < points.length; i += 3) {
    v.set(points[i]!, points[i + 1]!, points[i + 2]!);
    if (near.length && !near[last]!.containsPoint(v)) {
      last = Math.max(
        0,
        near.findIndex((b) => b.containsPoint(v)),
      );
    }
    use(v, last, i);
  }
}

/** When the `i`-th of `count` pieces is how far on its way. */
export const shareAt = (time: number, i: number, count: number): number =>
  (time - GATHER.from - (GATHER.spread * i) / Math.max(1, count - 1)) / GATHER.each;
