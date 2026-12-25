/** All parts laid out on a table, at their true size and in their true number, and the way from there into the product. */
import { Box3, MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { Bent } from "./bend.js";
import { bodies } from "./shells.js";
import { GATHER } from "./ending.js";
import { Stand } from "./timeline.js";

/** A part as the table needs it: its points, and the boxes of the bodies it is made of. `bent` is the shape it has before it is built in. */
export interface Loose {
  name: string;
  points: ArrayLike<number>;
  shells: Box3[];
  bent: Bent | null;
}
/** Something to lay down: what it is alike with, and the room it takes. */
export interface Lying {
  id: string;
  kind: string;
  box: Box3;
}

/** How something lies: what is tall or stands on its edge lies down, and the long side goes across. */
export function straight(points: Vector3[]): Matrix4 {
  const size = new Box3().setFromPoints(points).getSize(new Vector3());
  const down = new Matrix4();
  if (size.z > 1.5 * Math.max(size.x, size.y) || (size.y < size.z / 3 && size.y <= size.x)) {
    down.makeRotationX(-Math.PI / 2);
  } else if (size.x < size.z / 3) {
    down.makeRotationY(Math.PI / 2);
  }
  const laid = points.map((p) => p.clone().applyMatrix4(down));
  const at = new Vector3();
  const look = (turn: number) => {
    const box = new Box3();
    const m = new Matrix4().makeRotationZ(turn);
    let sum = 0;
    for (const p of laid) {
      at.copy(p).applyMatrix4(m);
      box.expandByPoint(at);
      sum += at.y;
    }
    const wide = box.max.x - box.min.x;
    const deep = box.max.y - box.min.y;
    return { turn, wide, deep, lean: sum / laid.length - (box.min.y + box.max.y) / 2 };
  };
  let best: ReturnType<typeof look> | null = null;
  for (let k = 0; k < 8; k++) {
    const own = look((k * Math.PI) / 8);
    if (own.wide >= own.deep * 0.999 && (!best || own.wide * own.deep < best.wide * best.deep * 0.99)) {
      best = own;
    }
  }
  if (!best) {
    return down;
  }
  // Parts of one kind lie the same way round, a bow's belly to the back.
  const turn = best.lean < -0.02 * best.deep ? best.turn + Math.PI : best.turn;
  return new Matrix4().makeRotationZ(turn).multiply(down);
}

/** Lays things in rows round [0, 0], on the ground: those of one kind in a block, the deepest blocks at the back. */
export function lay(items: Lying[], aspect: number): Map<string, Vector3> {
  const kinds = new Map<string, (Lying & { size: Vector3 })[]>();
  const sizeOf = (b: Box3) => b.getSize(new Vector3());
  for (const x of items) {
    kinds.set(x.kind, [...(kinds.get(x.kind) ?? []), { ...x, size: sizeOf(x.box) }]);
  }
  const all = [...kinds.values()];
  const area = all.flat().reduce((sum, { size }) => sum + size.x * size.y, 0);
  const gap = 0.3 * Math.sqrt(area / items.length);
  const blocks = all
    .map((own) => {
      const wide = Math.max(...own.map(({ size }) => size.x));
      // What stands up hides what lies behind it, so it gets room there.
      const deep = Math.max(...own.map(({ size }) => size.y + Math.max(0, 0.75 * size.z - gap)));
      const across = Math.max(1, Math.round(Math.sqrt(((own.length * (deep + gap)) / (wide + gap)) * 1.2)));
      return {
        own,
        wide,
        deep,
        across,
        width: Math.min(across, own.length) * (wide + gap) - gap,
        depth: Math.ceil(own.length / across) * (deep + gap) - gap,
      };
    })
    .sort((a, b) => b.depth - a.depth);
  const between = 2 * gap;
  const room = blocks.reduce((sum, b) => sum + (b.width + between) * (b.depth + between), 0);
  const most = Math.max(...blocks.map((b) => b.width), Math.sqrt(room * aspect * 0.85));
  const rows: { width: number; depth: number; own: [number, (typeof blocks)[number]][] }[] = [];
  for (const block of blocks) {
    let row = rows.find((r) => r.width + block.width <= most);
    if (!row) {
      rows.push((row = { width: 0, depth: block.depth, own: [] }));
    }
    row.own.push([row.width, block]);
    row.width += block.width + between;
  }
  const out = new Map<string, Vector3>();
  let back = (rows.reduce((sum, r) => sum + r.depth + between, 0) - between) / 2;
  for (const row of rows) {
    const left = -(row.width - between) / 2;
    for (const [from, { own, wide, deep, across }] of row.own) {
      own.forEach(({ id, box, size }, i) =>
        out.set(
          id,
          new Vector3(
            left + from + (i % across) * (wide + gap) + (wide - size.x) / 2 - box.min.x,
            back - Math.floor(i / across) * (deep + gap) - deep - box.min.y,
            -box.min.z,
          ),
        ),
      );
    }
    back -= row.depth + between;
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

  /** `pieces` are what the hands take, each with its parts. `at` is where the middle of the table is, on the ground. */
  constructor(pieces: Loose[][], aspect: number, at: Vector3) {
    const lying: Lying[] = [];
    const laid: { piece: Loose[]; turn: Matrix4; body: number[]; middles: Vector3[]; first: number[] }[] = [];
    pieces.forEach((piece, k) => {
      const boxes: Box3[] = [];
      const first = piece.map((p) => {
        const n = boxes.length;
        boxes.push(...(p.bent ? [new Box3().setFromArray(p.points as number[])] : p.shells));
        return n;
      });
      const groups = clusters(boxes);
      const body = boxes.map((_, i) => groups.findIndex((g) => g.includes(i)));
      const points: Vector3[][] = groups.map(() => []);
      piece.forEach((p, n) => {
        const own = p.bent ? [] : p.shells;
        eachPoint(p.points, own, (v, shell) => points[body[first[n]! + shell]!]!.push(v.clone()));
      });
      const wholes = groups.map((g) => g.reduce((all, i) => all.union(boxes[i]!), new Box3()));
      const size = (b: Box3) => b.getSize(new Vector3()).length();
      const largest = wholes.reduce((best, b, i) => (size(b) > size(wholes[best]!) * 1.001 ? i : best), 0);
      const turn = straight(points[largest]!);
      points.forEach((own, i) => {
        const box = new Box3();
        for (const p of own) {
          box.expandByPoint(p.applyMatrix4(turn));
        }
        lying.push({
          id: `${k} ${i}`,
          kind: box
            .getSize(new Vector3())
            .toArray()
            .map((x) => Math.round(x * 2))
            .join(),
          box,
        });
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
