/** The plane that the lines of a bend lie in, or why they have none. Without three.js, so that a guide is checked without it. */
import type { Bend } from "./format.js";

type Three = [number, number, number];
export interface Plane {
  /** Along the first piece of the finished line, across it in the plane, and off the plane. */
  u: Three;
  v: Three;
  n: Three;
}

/** Points nearer to each other than this, in mm, are one. */
export const EPS = 1e-4;
const less = (a: Three, b: Three): Three => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Three, b: Three) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Three, b: Three): Three => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const long = (a: Three) => Math.sqrt(dot(a, a));
const unit = (a: Three): Three => {
  const by = 1 / long(a);
  return [a[0] * by, a[1] * by, a[2] * by];
};

/** The finished line, and then the line of each shape before it. */
export const linesOf = (bend: Bend): Three[][] => [bend.line, ...bend.from.map((f) => f.line ?? bend.line)];

/** What is wrong is a string. */
export function planeOf(bend: Bend): Plane | string {
  const lines = linesOf(bend);
  const first = lines[0]![0]!;
  const pieces = lines.map((l) => l.slice(1).map((p, i) => less(p, l[i]!)));
  const steps = pieces.flat().filter((d) => long(d) > EPS);
  const noLength = "a line of bend has no length: all its points are in one place";
  if (pieces.some((own) => own.every((d) => long(d) <= EPS))) {
    return noLength;
  }
  const u = unit(steps[0]!);
  const off = steps.map((d) => cross(u, d)).find((c) => long(c) > EPS);
  if (!off) {
    return "the lines of bend are all straight; use from, legs or path";
  }
  const n = unit(off);
  if (lines.some((l) => l.some((p) => Math.abs(dot(less(p, first), n)) > 0.01))) {
    return "the lines of bend do not lie in one plane";
  }
  const v = cross(n, u);
  // A line may be off the plane by a hair, and a hair is all that some are long.
  if (pieces.some((own) => own.every((d) => Math.hypot(dot(d, u), dot(d, v)) <= EPS))) {
    return noLength;
  }
  return { u, v, n };
}
