/** The shapes of a film: how many pixels each has, and what the apps cover with their own words and buttons. */
export interface Edges {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export interface FilmSize {
  width: number;
  height: number;
  /** Pixels at each edge that the title bar, the labels and the model keep out of. */
  covered?: Edges;
}
export type FilmShape = "wide" | "tall" | "portrait" | "square";

export const SHAPES: Record<FilmShape, FilmSize> = {
  wide: { width: 1920, height: 1080 },
  // The larger one of what two sources name for 1080x1920. Shorts: 288, 192, 672 and 48 pixels, measured in Google's
  // template, support.google.com/google-ads/answer/13547298. Reels: 14 % above, 35 % below and 6 % at each side,
  // facebook.com/business/ads-guide/update/video/instagram-reels.
  tall: { width: 1080, height: 1920, covered: { top: 288, right: 192, bottom: 672, left: 65 } },
  portrait: { width: 1080, height: 1350 },
  square: { width: 1080, height: 1080 },
};
export const isShape = (name: string): name is FilmShape => Object.hasOwn(SHAPES, name);

/** The least and the most pixels a side of a film may have: with fewer nothing is seen, with many more the browser gives up. */
export const SMALLEST = 16;
export const LARGEST = 8192;

/** The shorter side of the page that a film is laid out on; more pixels make it sharper, not its words smaller. */
export const LAID_OUT = 720;
/** Pixels of the film for one of the page. A smaller film is laid out in its own size. */
export const ratioOf = ({ width, height }: FilmSize): number => Math.max(1, Math.min(width, height) / LAID_OUT);

/** The same with other pixels: even numbers, as the encoders want them. */
export function scaled({ width, height, covered }: FilmSize, by = 1): FilmSize {
  const even = (x: number) => 2 * Math.floor((x * by) / 2 + 1e-6);
  return {
    width: even(width),
    height: even(height),
    ...(covered && {
      covered: {
        top: Math.round(covered.top * by),
        right: Math.round(covered.right * by),
        bottom: Math.round(covered.bottom * by),
        left: Math.round(covered.left * by),
      },
    }),
  };
}
