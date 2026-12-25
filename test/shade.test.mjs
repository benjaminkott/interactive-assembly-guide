import assert from "node:assert/strict";
import { test } from "node:test";
import { Color } from "three";
import { DARKEST, LIGHTEST, shade } from "../dist/shade.js";

const hex = (c) => `#${shade(c).getHexString()}`;
const hsl = (c) => c.getHSL({}, "srgb");

test("black and white are kept within what shows a shape, as greys", () => {
  for (const [from, lightness] of [
    ["#000000", DARKEST],
    ["#ffffff", LIGHTEST],
  ]) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex(from).slice(i, i + 2), 16));
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 1, hex(from));
    assert.ok(Math.abs(Math.cbrt(new Color(hex(from)).r) - lightness) < 0.01, hex(from));
  }
});
test("a colour that is neither stays as it is, a strong blue too", () => {
  for (const c of ["#1f60ff", "#d9c7a3", "#45454b", "#ff0000"]) {
    assert.equal(hex(c), c);
  }
});
test("a very dark red is lighter and still red", () => {
  const to = shade("#210000");
  assert.ok(to.r > new Color("#210000").r);
  assert.ok(Math.abs(hsl(to).h - 0) < 0.03 || hsl(to).h > 0.97, hex("#210000"));
});
test("a dark grey is a little lighter", () => {
  assert.equal(hex("#38383d"), "#3f3f44");
});
test("a colour that sRGB cannot show so light loses colourfulness and keeps its hue", () => {
  const hue = (c) => {
    const [l, m, s] = [
      0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b,
      0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b,
      0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b,
    ].map(Math.cbrt);
    return Math.atan2(
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    );
  };
  for (const from of ["#000080", "#ffff00"]) {
    assert.ok(Math.abs(hue(shade(from)) - hue(new Color(from))) < 0.01, hex(from));
  }
});
