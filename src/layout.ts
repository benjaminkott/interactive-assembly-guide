/** What the picture's sides are in the model, the corners of a box, and views that fill the picture with a ball. */
import { MathUtils, Matrix3, Vector3, type Box3, type Matrix4, type Sphere } from "three";
import type { View } from "./format.js";

/** The picture's own directions for a view, seen from far away. */
export function looking({ turn, tilt }: View): { right: Vector3; up: Vector3; eye: Vector3 } {
  const a = MathUtils.degToRad(turn);
  const e = MathUtils.degToRad(tilt);
  return {
    right: new Vector3(Math.cos(a), Math.sin(a), 0),
    up: new Vector3(-Math.sin(a) * Math.sin(e), Math.cos(a) * Math.sin(e), Math.cos(e)),
    eye: new Vector3(Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)),
  };
}
export const corners = (b: Box3): Vector3[] =>
  [0, 1, 2, 3, 4, 5, 6, 7].map(
    (i) => new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z),
  );

/** Where the sun stands, seen from what it shines on. */
export const SUN = new Vector3(-0.5, -0.75, 1.5);
/** Where the shadow of a point falls on the ground. */
export const shadowOf = (p: Vector3, floor: number): Vector3 => p.clone().addScaledVector(SUN, (floor - p.z) / SUN.z);

/** A view that fills the picture with a ball of its own. */
export interface Near extends View {
  ball: Sphere;
}

/** A direction as it is seen when what holds it stands so. */
export const facing = (d: Vector3, m: Matrix4): Vector3 => d.clone().applyMatrix3(new Matrix3().setFromMatrix4(m));
