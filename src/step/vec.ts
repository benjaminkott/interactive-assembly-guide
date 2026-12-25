/** Points, directions and placements in space. */
export type Vec = [number, number, number];
export const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const long = (a: Vec): number => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const far = (a: Vec, b: Vec): number => long(sub(a, b));
export const unit = (a: Vec): Vec => {
  const l = long(a);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
};
export const mix = (a: Vec, b: Vec, t: number): Vec => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
/** Some direction square to this one. */
export const square = (z: Vec): Vec => unit(cross(Math.abs(z[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], z));

/** A place with its own axes. */
export interface Frame {
  o: Vec;
  x: Vec;
  y: Vec;
  z: Vec;
}
export function frame(o: Vec, z: Vec, toX?: Vec | null): Frame {
  const up = long(z) > 0 ? unit(z) : ([0, 0, 1] as Vec);
  let x = toX ? unit(add(toX, up, -dot(toX, up))) : square(up);
  if (!(long(x) > 0.5)) {
    x = square(up);
  }
  return { o, x, y: cross(up, x), z: up };
}
export const place = (f: Frame, a: number, b: number, c: number): Vec => [
  f.o[0] + f.x[0] * a + f.y[0] * b + f.z[0] * c,
  f.o[1] + f.x[1] * a + f.y[1] * b + f.z[1] * c,
  f.o[2] + f.x[2] * a + f.y[2] * b + f.z[2] * c,
];
export const within = (f: Frame, p: Vec): Vec => {
  const d = sub(p, f.o);
  return [dot(d, f.x), dot(d, f.y), dot(d, f.z)];
};

/** A movement: three rows of four numbers. */
export type Matrix = number[];
export const STILL: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const times = (a: Matrix, b: Matrix): Matrix =>
  [0, 1, 2].flatMap((r) =>
    [0, 1, 2, 3].map(
      (c) => a[4 * r]! * b[c]! + a[4 * r + 1]! * b[4 + c]! + a[4 * r + 2]! * b[8 + c]! + (c === 3 ? a[4 * r + 3]! : 0),
    ),
  );
export const matrix = (f: Frame, scale = 1): Matrix =>
  [0, 1, 2].flatMap((r) => [f.x[r]! * scale, f.y[r]! * scale, f.z[r]! * scale, f.o[r]!]);
export function inverse(m: Matrix): Matrix {
  const [a, b, c, x, d, e, f, y, g, h, i, z] = m as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const A = e * i - f * h;
  const B = f * g - d * i;
  const C = d * h - e * g;
  const det = a * A + b * B + c * C || 1;
  const r = [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(
    (v) => v / det,
  );
  return [0, 3, 6].flatMap((k) => [r[k]!, r[k + 1]!, r[k + 2]!, -(r[k]! * x + r[k + 1]! * y + r[k + 2]! * z)]);
}
export const upright = (m: Matrix): boolean =>
  m[0]! * (m[5]! * m[10]! - m[6]! * m[9]!) -
    m[1]! * (m[4]! * m[10]! - m[6]! * m[8]!) +
    m[2]! * (m[4]! * m[9]! - m[5]! * m[8]!) >
  0;
