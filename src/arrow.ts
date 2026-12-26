/**
 * The arrows: where one stands and how long it is. All of them are one family. A push, a pull, a swing and a screw are the same
 * line with the same head, along the way the hand goes: straight, or round the axis. An arrow stands behind the part and
 * pushes it, before it only for a pull, beside it where there is no room. Its way lies in space and it is drawn flat on the
 * picture, so its head can be read from every side. The line is as wide in every picture, its length follows the part
 * between a smallest and a largest.
 */
import { MathUtils, Vector3, type PerspectiveCamera } from "three";

export interface Px {
  x: number;
  y: number;
}
export interface Room {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** How large arrows and words' lines are in a picture: 1 where it is 640 high. On a phone they keep a size one can read; in a picture as small as a button's they give way to the model. */
export const sizeIn = (width: number, height: number): number => {
  const side = Math.min(width, height);
  return side < 190 ? Math.max(0.36, side / 264) : MathUtils.clamp(side / 640, 0.72, 1.25);
};
/** The picture an arrow stands in, in pixels. */
export class Sight {
  readonly size: number;
  constructor(
    readonly camera: PerspectiveCamera,
    readonly width: number,
    readonly height: number,
    readonly taken: Room[] = [],
  ) {
    this.size = sizeIn(width, height);
    camera.updateMatrixWorld();
  }
  px(p: Vector3): Px {
    const v = p.clone().project(this.camera);
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height };
  }
  /** Pixels of one unit across the line of sight at `p`. */
  unit(p: Vector3): number {
    return (
      ((this.height / 2) * this.camera.projectionMatrix.elements[5]!) /
      Math.max(1e-6, -p.clone().applyMatrix4(this.camera.matrixWorldInverse).z)
    );
  }
  /** Pixels one unit along `d` has. */
  along(p: Vector3, d: Vector3): number {
    const e = 1 / this.unit(p);
    const a = this.px(p);
    const b = this.px(p.clone().addScaledVector(d, e));
    return Math.hypot(b.x - a.x, b.y - a.y) / e;
  }
  inside({ x, y }: Px, edge = EDGE * this.size): boolean {
    return x >= edge && y >= edge && x <= this.width - edge && y <= this.height - edge;
  }
  covers({ x, y }: Px): boolean {
    const m = 8;
    return this.taken.some((r) => x > r.left - m && x < r.right + m && y > r.top - m && y < r.bottom + m);
  }
}
/** Pixels at size 1: the line's width, the head's length and half its width, the air to the part and to the picture's edge, the shortest and the longest arrow, the smallest radius round a part. */
export const LINE = 7,
  HEAD = 23,
  HALF = 11.5,
  AIR = 9,
  EDGE = 14,
  LEAST = 66,
  MOST = 126,
  RING = 38;

/** What moves: points of its hull now, its middle, and how far its surface is from there on the line it moves along. */
export interface Body {
  points: Vector3[];
  middle: Vector3;
  back: number;
  front: number;
}
export interface Placed {
  points: Vector3[];
  kind: string;
}

const reach = (points: Vector3[], from: Vector3, d: Vector3) =>
  Math.max(...points.map((p) => p.clone().sub(from).dot(d)));
const line = (a: Vector3, b: Vector3, n = 10) => Array.from({ length: n + 1 }, (_, i) => a.clone().lerp(b, i / n));
/** How large a body is in the picture. */
const spread = (points: Vector3[], sight: Sight) => {
  const at = points.map((p) => sight.px(p));
  const x = at.map((p) => p.x);
  const y = at.map((p) => p.y);
  return Math.hypot(Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y));
};

/** The places for a straight way, best first. */
export function straight(body: Body, d: Vector3, pull: boolean, sight: Sight): Placed[] {
  const { middle, points } = body;
  const s = sight.size;
  const unit = sight.unit(middle);
  const own = sight.along(middle, d);
  const long = MathUtils.clamp(0.8 * spread(points, sight), LEAST * s, MOST * s);
  const length = Math.min(long / Math.max(own, 1e-6), (1.9 * long) / unit);
  const air = (AIR * s) / Math.max(own, 0.45 * unit);
  const on = (from: Vector3, a: number, b: number) =>
    line(from.clone().addScaledVector(d, a), from.clone().addScaledVector(d, b));
  const eye = sight.camera.position.clone().sub(middle).normalize();
  const side = d.clone().cross(eye);
  const behind = { kind: "behind", points: on(middle, -body.back - air - length, -body.back - air) };
  const ahead = { kind: "ahead", points: on(middle, body.front + air, body.front + air + length) };
  const out = pull ? [ahead] : [behind];
  if (side.length() > 0.2) {
    for (const e of [side.clone().normalize(), side.clone().normalize().negate()]) {
      const at = middle.clone().addScaledVector(e, reach(points, middle, e) + ((AIR + HALF) * s) / unit);
      out.push({ kind: "beside", points: on(at, -length / 2, length / 2) });
    }
  }
  if (!pull) {
    out.push(ahead);
  }
  return out;
}

/** The places for a turn: round the axis where that runs through the part, else past its far end, or from behind. */
export function round(body: Body, axis: Vector3, at: Vector3, degrees: number, go: Vector3, sight: Sight): Placed[] {
  const sign = Math.sign(degrees);
  const s = sight.size;
  const eye = sight.camera.position.clone().sub(at).normalize();
  const turn = Math.abs(MathUtils.degToRad(degrees));
  const u = new Vector3(Math.abs(axis.x) < 0.9 ? 1 : 0, Math.abs(axis.x) < 0.9 ? 0 : 1, 0).cross(axis).normalize();
  const v = axis.clone().cross(u);
  const polar = (p: Vector3) => {
    const q = p.clone().sub(at);
    const h = q.dot(axis);
    q.addScaledVector(axis, -h);
    return { h, r: q.length(), a: Math.atan2(q.dot(v), q.dot(u)) };
  };
  const all = body.points.map(polar);
  const far = Math.max(...all.map((p) => p.r));
  const low = Math.min(...all.map((p) => p.h));
  const high = Math.max(...all.map((p) => p.h));
  const mid = polar(body.middle);
  const arc = (h: number, r: number, from: number, to: number, climb = 0) =>
    Array.from({ length: 33 }, (_, i) => {
      const k = i / 32;
      const a = from + (to - from) * k;
      return at
        .clone()
        .addScaledVector(axis, h + climb * (k - 1))
        .addScaledVector(u, r * Math.cos(a))
        .addScaledVector(v, r * Math.sin(a));
    });
  const unit = sight.unit(at.clone().addScaledVector(axis, mid.h));
  const air = (AIR * s) / unit;
  const ends = eye.dot(axis) >= 0 ? [high + 0.4 * air, low - 0.4 * air] : [low - 0.4 * air, high + 0.4 * air];
  if (mid.r < 0.4 * far) {
    const flat = eye.clone().addScaledVector(axis, -eye.dot(axis));
    const side = Math.abs(eye.dot(axis));
    // Wide enough that the head, which reaches inwards, leaves the part in the middle in sight, however small it is. From
    // the side the round is flat, and needs more.
    const r = Math.max(far + ((HALF + AIR) * s) / unit, (RING * s) / unit) / MathUtils.clamp(side, 0.75, 1);
    const facing = MathUtils.clamp((side - 0.6) / 0.35, 0, 1);
    const long = Math.min(MathUtils.degToRad(170 + 80 * facing), (2.1 * MOST * s) / (r * unit));
    // Seen on its end the arc is open below, seen from the side it runs over the half that is before the part.
    const up = new Vector3(0, 1, 0).applyQuaternion(sight.camera.quaternion);
    const to = side > 0.75 ? up.addScaledVector(axis, -up.dot(axis)) : flat;
    const middle = Math.atan2(to.dot(v), to.dot(u));
    const climb = go.dot(axis) * Math.min(0.45 * r, 0.3 * long * r);
    const lag = 0.66 - 0.16 * facing; // the more from the side, the shorter the arc and the farther its head stands before the part, not at its edge where it points away
    return [...ends, (low + high) / 2].map((h, i) => ({
      kind: i < 2 ? "end" : "middle",
      points: arc(h, r, middle - sign * long * lag, middle + sign * long * (1 - lag), climb),
    }));
  }
  const r = 0.84 * far;
  const outer = all.filter((p) => p.r > 0.5 * far);
  const off = (a: number) => ((((a - mid.a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  const tail = Math.min(...outer.map((p) => sign * off(p.a)));
  const long = MathUtils.clamp(turn * r * unit, LEAST * s, MOST * s) / (r * unit);
  const tip = tail - air / r;
  const on = (h: number, from: number, to: number) => arc(h, r, mid.a + sign * from, mid.a + sign * to);
  const rim = far + ((AIR + HALF) * s) / unit;
  const wide = (long * r) / rim;
  return [
    { kind: "rim", points: arc(mid.h, rim, mid.a - sign * wide * 0.6, mid.a + sign * wide * 0.4) },
    { kind: "behind", points: on(mid.h, tip - long, tip) },
    ...ends.map((h) => ({ kind: "beside", points: on(h, -long / 2, long / 2) })),
  ];
}

/** Cuts off the tail what lies outside the picture; null when too little is left, or the head is outside. */
export function within(points: Vector3[], sight: Sight): Vector3[] | null {
  const at = points.map((p) => sight.px(p));
  if (!sight.inside(at.at(-1)!)) {
    return null;
  }
  let first = points.length - 1;
  while (first > 0 && sight.inside(at[first - 1]!)) {
    first--;
  }
  let long = 0;
  for (let i = first; i < at.length - 1; i++) {
    long += Math.hypot(at[i + 1]!.x - at[i]!.x, at[i + 1]!.y - at[i]!.y);
  }
  const most = 2.2 * MOST * sight.size;
  for (; long > most && first < points.length - 2; first++) {
    long -= Math.hypot(at[first + 1]!.x - at[first]!.x, at[first + 1]!.y - at[first]!.y); // near the camera things are larger than where they were measured
  }
  return long < (first ? 0.6 * LEAST : 0.3 * LEAST) * sight.size ? null : points.slice(first);
}

/** An arrow as a flat drawing: the line, and an open head. */
export function drawn(points: Px[], size: number): string {
  const tip = points.at(-1)!;
  let i = points.length - 2;
  while (i > 0 && Math.hypot(tip.x - points[i]!.x, tip.y - points[i]!.y) < HEAD * size * 0.8) {
    i--;
  }
  const a = Math.atan2(tip.y - points[i]!.y, tip.x - points[i]!.x);
  const put = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const barb = (by: number) => put(tip.x - Math.cos(a + by) * HEAD * size, tip.y - Math.sin(a + by) * HEAD * size);
  return `M${points.map((p) => put(p.x, p.y)).join("L")}M${barb(0.62)}L${put(tip.x, tip.y)}L${barb(-0.62)}`;
}
