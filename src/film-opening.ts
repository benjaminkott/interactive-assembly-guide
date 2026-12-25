/** The words that a film draws beside the model: the name of the guide in its opening, and who made the film. */
import type { Rect } from "./beside.js";
import { balanced, EDGE, lines } from "./drawn-bar.js";
import type { Edges } from "./film-size.js";
import { WORDMARK } from "./wordmark.js";

type Pen = CanvasRenderingContext2D;

/** The picture that the words stand in, in pixels of the film. */
export interface Picture {
  width: number;
  height: number;
  covered: Edges;
}
export interface Ink {
  family: string;
  strong: string;
  muted: string;
}
/** Something drawn that comes and goes: 0 is not there, 1 is all there. */
export interface Words {
  paint: (pen: Pen, there: number) => void;
}

/** Seconds of the opening: the product turns, then it comes apart. */
export const TURNS = 3;
export const APART = 1.3;
/** How long words take to come or go. */
export const FADE = 0.4;

/** Sizes in hundredths of the picture's shorter side, as in the title bar. */
const BRAND = { mark: 4.4, small: 2.5, gap: 1.3, air: 3 };
const TITLE = { most: 12, least: 6, word: 3, leading: 1.08, rows: 3 };
const COUNT = { size: 4.6, air: 2.2 };

const unitOf = ({ width, height }: Picture) => Math.min(width, height) / 100;
/** The picture without what is covered, and without a margin at each edge that is not. */
function free({ width, height, covered }: Picture, unit: number): Rect {
  const edge = EDGE * unit;
  return {
    left: covered.left + edge,
    top: covered.top + (covered.top ? 0 : edge),
    right: width - covered.right - edge,
    bottom: height - covered.bottom - (covered.bottom ? 0 : edge),
  };
}
/** Draws while `there` lasts, and leaves the pen as it was. */
const faded = (pen: Pen, there: number, draw: () => void) => {
  if (there <= 0) {
    return;
  }
  pen.save();
  pen.setTransform(1, 0, 0, 1, 0, 0);
  Object.assign(pen, { globalAlpha: Math.min(1, there), textBaseline: "alphabetic", textAlign: "left" });
  draw();
  pen.restore();
};

const brandPlace = (picture: Picture) => {
  const unit = unitOf(picture);
  const { left, bottom } = free(picture, unit);
  const scale = (BRAND.mark * unit) / WORDMARK.height;
  return { unit, left, scale, top: bottom - WORDMARK.bottom * scale };
};
/** Where the strip of the brand line begins; the model stays above it. */
export function brandTop(picture: Picture): number {
  const { unit, top } = brandPlace(picture);
  return top - BRAND.air * unit;
}
/** "Powered by" and the name, in one line at the lower left. It has the same place in the whole film. */
export function brandLine(picture: Picture, ink: Ink, text: string): Words {
  const { unit, left, scale, top } = brandPlace(picture);
  return {
    paint: (pen, there) =>
      faded(pen, there, () => {
        pen.font = `400 ${BRAND.small * unit}px ${ink.family}`;
        pen.fillStyle = ink.muted;
        pen.fillText(text, left, top + WORDMARK.baseline * scale);
        pen.translate(left + pen.measureText(text).width + BRAND.gap * unit, top);
        pen.scale(scale, scale);
        for (const { rule, fill, d } of WORDMARK.shapes) {
          pen.fillStyle = fill;
          pen.fill(new Path2D(d), rule);
        }
      }),
  };
}

/** The guide's name, large, and how long it is: on the left of the product in a wide picture, above it in a tall one. */
export function heading(
  pen: Pen,
  picture: Picture,
  ink: Ink,
  {
    title,
    count,
    below,
  }: { title: string; count: string /** where the strip of the brand line begins */; below: number },
): Words & { room: Rect; beside: boolean } {
  const unit = unitOf(picture);
  const all = free(picture, unit);
  const bottom = Math.min(all.bottom, below);
  const wide = all.right - all.left;
  const beside = wide > 1.2 * (all.bottom - all.top);
  const column = beside ? 0.42 * wide : wide;
  const font = (size: number) => `700 ${size * unit}px ${ink.family}`;
  // As large as it can be without becoming a block of text. Only a word that is too long by itself makes it smaller still.
  let size = TITLE.most;
  pen.font = font(size);
  const short = () => lines(pen, title, column).length <= (beside ? TITLE.rows : 2);
  const whole = () => title.split(/\s+/).every((word) => pen.measureText(word).width <= column);
  while ((size > TITLE.least && !short()) || (size > TITLE.word && !whole())) {
    size -= 0.5;
    pen.font = font(size);
  }
  const rows = balanced(pen, title, column);
  const step = size * TITLE.leading * unit;
  const height = rows.length * step + (COUNT.air + COUNT.size) * unit;
  const top = beside ? (all.top + bottom - height) / 2 : all.top;
  return {
    beside,
    room: beside
      ? { left: all.left + column + EDGE * unit, top: all.top, right: all.right, bottom }
      : { left: all.left, top: top + height + EDGE * unit, right: all.right, bottom },
    paint: (pen, there) =>
      faded(pen, there, () => {
        pen.font = font(size);
        pen.fillStyle = ink.strong;
        const first = top + 0.86 * size * unit;
        rows.forEach((row, i) => pen.fillText(row, all.left, first + i * step));
        pen.font = `400 ${COUNT.size * unit}px ${ink.family}`;
        pen.fillStyle = ink.muted;
        pen.fillText(count, all.left, top + height);
      }),
  };
}
