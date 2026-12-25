/** The colour a part is drawn in: its own, kept within a lightness at which its shape and its edges are still seen. */
import { Color } from "three";

/** OKLab's lightness, from 0 for black to 1 for white. */
export const DARKEST = 0.37,
  LIGHTEST = 0.92;

/** Hue stays; only a colour that is too dark or too light is changed, and it loses colourfulness where sRGB ends. */
export function shade(hex: string): Color {
  const color = new Color(hex);
  const { r, g, b } = color; // three keeps them linear
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const light = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const within = Math.min(LIGHTEST, Math.max(DARKEST, light));
  if (within === light) {
    return color;
  }
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  // The greatest share of the chroma that sRGB can show: cutting the channels would turn the hue. A grey always fits.
  let out = linear(within, x, y);
  if (!shown(out)) {
    let fits = 0;
    let over = 1;
    for (let i = 0; i < 12; i++) {
      const k = (fits + over) / 2;
      if (shown(linear(within, x * k, y * k))) {
        fits = k;
      } else {
        over = k;
      }
    }
    out = linear(within, x * fits, y * fits);
  }
  const channel = (v: number) => Math.min(1, Math.max(0, v));
  return color.setRGB(channel(out[0]), channel(out[1]), channel(out[2]));
}

const shown = (rgb: number[]): boolean => rgb.every((v) => v >= 0 && v <= 1);

/** Linear sRGB of an OKLab colour. */
function linear(light: number, x: number, y: number): [number, number, number] {
  const [L, M, S] = [
    light + 0.3963377774 * x + 0.2158037573 * y,
    light - 0.1055613458 * x - 0.0638541728 * y,
    light - 0.0894841775 * x - 1.291485548 * y,
  ].map((v) => v ** 3) as [number, number, number];
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}
