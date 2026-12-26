import { Box3, Quaternion, Vector3 } from "three";
import { times, type Shape, type V } from "./shapes.js";
import { Along } from "./ways.js";

/**
 * A flat lug can pass through a slot sideways, then turn in the pocket behind it.
 * Work backwards from the assembled position. Only suggest a turn if the pocket
 * distinguishes the two directions and the whole part can leave after turning.
 */
export function quarterTurn(part: Shape, plate: Shape, others: Shape[], out: V) {
  const k = out.findIndex((x) => Math.abs(x) === 1);
  if (k < 0 || !others.includes(plate)) {
    return null;
  }
  const i = (k + 1) % 3;
  const j = (k + 2) % 3;
  const thickness = plate.high[k]! - plate.low[k]!;
  if (thickness >= Math.min(plate.high[i]! - plate.low[i]!, plate.high[j]! - plate.low[j]!)) {
    return null;
  }
  // Estimate the spindle from the portion inside the plate, not from the handle.
  const lug = new Box3();
  const p = new Vector3();
  const points = part.body.points;
  for (let n = 0; n < points.length; n += 3) {
    if (points[n + k]! >= plate.low[k]! && points[n + k]! <= plate.high[k]!) {
      lug.expandByPoint(p.fromArray(points, n));
    }
  }
  const size = lug.getSize(new Vector3()).toArray();
  if (lug.isEmpty() || Math.max(size[i]!, size[j]!) < 1.5 * Math.min(size[i]!, size[j]!) || !size[i] || !size[j]) {
    return null;
  }
  const centre = lug.getCenter(new Vector3()).setComponent(k, 0);
  const axis = new Vector3(...out).negate();
  // Allow a shallow detent in the pocket. Check the withdrawal itself with a tighter tolerance.
  const clear = (degrees: number) => {
    const rotated = new Float32Array(points.length);
    const rotation = new Quaternion().setFromAxisAngle(axis, (degrees * Math.PI) / 180);
    for (let n = 0; n < points.length; n += 3) {
      p.fromArray(points, n).sub(centre).applyQuaternion(rotation).add(centre).toArray(rotated, n);
    }
    const moving = { ...part, body: { ...part.body, points: rotated } };
    const leaving = Math.abs(degrees) === 90;
    const touch = leaving ? 0.02 : Math.min(0.35, thickness * 0.07);
    const look = new Along([moving, ...others], out, touch).look(0, undefined, 120);
    return [...look.pairs.values()].every((pair) => !pair.within && (!leaving || !pair.ahead));
  };
  const fits = (sign: number) => {
    for (let angle = 90; angle > 0; angle -= 5) {
      if (!clear(sign * angle)) {
        return false;
      }
    }
    return true;
  };
  if (!clear(0)) {
    return null;
  }
  const positive = fits(1);
  if (positive === fits(-1)) {
    return null;
  }
  // The guide plays the reverse of the withdrawal.
  return { axis: times(out, -1), at: centre.toArray() as V, degrees: positive ? -90 : 90 };
}
