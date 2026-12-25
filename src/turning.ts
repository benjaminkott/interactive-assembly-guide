/** How a part gets from one place to the next one, where both are told as turns, each about an axis of its own. */
import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { Bent } from "./bend.js";

export interface Place {
  move: Vector3;
  axis: Vector3;
  degrees: number;
  at: Vector3;
  bent?: Bent;
  /** How it is turned before it turns about the axis: only on its way between two axes. */
  before?: Quaternion;
}
/** A piece of a way, told about the one axis it turns about. */
export type Piece = [a: Place, b: Place];

const turnOf = (p: Place): Quaternion => {
  const q = new Quaternion().setFromAxisAngle(p.axis, MathUtils.degToRad(p.degrees));
  return p.before ? q.multiply(p.before) : q;
};
export const matrix = (p: Place): Matrix4 => {
  const q = turnOf(p);
  return new Matrix4().compose(p.move.clone().add(p.at).sub(p.at.clone().applyQuaternion(q)), q, new Vector3(1, 1, 1));
};
const alike = (a: Vector3, b: Vector3) => a.distanceToSquared(b) < 1e-12;
/** The same place, told with another point of the part. */
const about = (p: Place, at: Vector3): Vector3 => at.clone().applyMatrix4(matrix(p)).sub(at);

/**
 * The turn from one way to stand to another, the short way round. Half a turn is as short one way as the other: it goes
 * counter-clockwise for who looks from above; about a level axis, from the back; and about one from left to right, from the right.
 */
function shortest(a: Quaternion, b: Quaternion): { axis: Vector3; degrees: number } {
  const q = b.clone().multiply(a.clone().invert()).normalize();
  const v = new Vector3(q.x, q.y, q.z);
  const s = v.length();
  if (s < 1e-9) {
    return { axis: new Vector3(0, 0, 1), degrees: 0 };
  }
  // The turn and its opposite are one and the same: the one below half a turn is meant.
  let turned = q.w < 0;
  if (Math.abs(q.w) < 1e-6) {
    const first = [v.z, v.y, v.x].find((x) => Math.abs(x) > 1e-6 * s)!;
    turned = first < 0;
  }
  return {
    axis: v.multiplyScalar((turned ? -1 : 1) / s),
    degrees: MathUtils.radToDeg(2 * Math.atan2(s, Math.abs(q.w))),
  };
}
/** One piece of a way. About the same axis it turns by the difference of the two angles, however often that goes round; else the short way from the one to the other. */
export function pieceOf(a: Place, b: Place): Piece {
  // A place without a turn stands on the axis of the other one.
  const lead = b.degrees ? b : a;
  const [p, q] = [a, b].map((x) => (x.degrees ? x : { ...x, axis: lead.axis, at: lead.at })) as Piece;
  if (alike(p.axis, q.axis)) {
    return alike(p.at, q.at) ? [p, q] : [{ ...p, at: q.at, move: about(p, q.at) }, q];
  }
  const before = turnOf(p);
  const { axis, degrees } = shortest(before, turnOf(q));
  const { at } = q;
  return [
    { ...p, axis, at, degrees: 0, before, move: about(p, at) },
    { ...q, axis, degrees, before },
  ];
}
/** The pieces of a way whose places turn about more than one axis; null where one is enough. */
export function piecesOf(places: Place[]): Piece[] | null {
  const turned = places.filter((p) => p.degrees);
  return turned.every((p) => alike(p.axis, turned[0]!.axis) && alike(p.at, turned[0]!.at))
    ? null
    : places.slice(1).map((b, i) => pieceOf(places[i]!, b));
}
/** Where a part is on a piece of its way, `k` of it gone. */
export const on = ([a, b]: Piece, k: number): Place => ({
  move: a.move.clone().lerp(b.move, k),
  degrees: MathUtils.lerp(a.degrees, b.degrees, k),
  axis: b.axis,
  at: b.at,
  ...(b.before && { before: b.before }),
});
