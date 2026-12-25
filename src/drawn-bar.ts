/** The title bar drawn on a canvas: at the top of the film and of the pictures for a Markdown file. */
import { TICK_ICON, type TitleBar } from "./title-bar.js";

type Pen = CanvasRenderingContext2D;

export interface BarColors {
  ground: string;
  ink: string;
  pill: string;
  onPill: string;
  done: string;
  now: string;
  next: string;
}
export interface BarLook {
  /** Width of the bar; `unit` is the hundredth that every size in it is counted in. */
  width: number;
  unit: number;
  family: string;
  colors: BarColors;
  /** Where it begins in the picture; round it and above it is its own ground. */
  left?: number;
  top?: number;
}
/** One bar for all pages: as high as the longest title needs, so that the picture below keeps its size. */
export interface DrawnBar {
  /** down to its lower edge, with what is above it */
  height: number;
  paint: (pen: Pen, page: Page) => void;
}
/** What the bar says of a page: the same as the player's. */
export type Page = Pick<TitleBar, "number" | "count" | "title" | "stops"> & {
  /** the line over the title: which chapter it is */ above?: string;
};

/** Sizes in hundredths of the picture's shorter side. */
const TITLE = 5;
const ABOVE = 2.9;
const LEADING = 1.2;
const PILL = 4;
/** What the title and the brand line keep from the sides. */
export const EDGE = 4;
const GAP = 2.6;
const AIR = 3;
const LINE = 0.8;
const SLIT = 0.6;
const PILL_HEIGHT = 1.75 * PILL;
const PILL_SIDE = 0.78 * PILL;
const SLASH_AIR = 0.28 * PILL;

/** What stands in the pill of a page without a number. */
const icons: Record<string, string> = { list: "", done: TICK_ICON };

/** Breaks a text into lines no wider than `width`. */
export function lines(pen: Pen, text: string, width: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && pen.measureText(longer).width > width + 0.5) {
      out.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  return [...out, line];
}

/** Lines of about the same length, instead of a full one and a single word. */
export function balanced(pen: Pen, text: string, width: number): string[] {
  const count = lines(pen, text, width).length;
  if (count === 1) {
    return [text];
  }
  let narrow = width;
  while (narrow > width / 3 && lines(pen, text, narrow * 0.96).length === count) {
    narrow *= 0.96;
  }
  return lines(pen, text, narrow);
}

export function drawnBar(pen: Pen, pages: Page[], look: BarLook): DrawnBar {
  const { width, unit, family, colors, left: aside = 0, top: down = 0 } = look;
  const font = (weight: number, size: number) => `${weight} ${size * unit}px ${family}`;

  // Every digit counts as a 0, so that the pill is as wide on each page.
  pen.font = font(700, PILL);
  const wide = (text: string) => pen.measureText(text.replace(/\d/g, "0")).width;
  const most = Math.max(...pages.map((p) => p.count));
  const over = pages.some((p) => p.above) ? ABOVE * LEADING : 0;
  const widest = Math.max(wide(String(most)), ...pages.filter((p) => !(p.number in icons)).map((p) => wide(p.number)));
  const pillWidth = widest + wide("/") + wide(String(most)) + 2 * (PILL_SIDE + SLASH_AIR) * unit;
  const left = (EDGE + GAP) * unit + pillWidth;
  const room = width - left - EDGE * unit;

  pen.font = font(600, TITLE);
  const rows = Math.max(...pages.map((p) => lines(pen, p.title, room).length));
  const inner = Math.max(rows * TITLE * LEADING + over, PILL_HEIGHT) * unit;
  const height = Math.round(inner + (2 * AIR + LINE) * unit);
  const middle = AIR * unit + inner / 2;

  const paintPill = (pen: Pen, number: string, count: string) => {
    const x = EDGE * unit;
    const h = PILL_HEIGHT * unit;
    const icon = icons[number];
    pen.fillStyle = colors.pill;
    pen.beginPath();
    pen.roundRect(x, middle - h / 2, pillWidth, h, h / 2);
    pen.fill();
    if (icon) {
      paintIcon(pen, icon, colors.onPill, x + pillWidth / 2);
    } else {
      paintNumber(pen, number, count, x + pillWidth / 2);
    }
  };
  const paintNumber = (pen: Pen, number: string, count: string, centre: number) => {
    const air = SLASH_AIR * unit;
    const bold = font(700, PILL);
    const plain = font(500, PILL);
    pen.font = bold;
    const first = pen.measureText(number).width;
    pen.font = plain;
    const stroke = pen.measureText("/").width;
    const last = pen.measureText(count).width;
    let x = centre - (first + stroke + last + 2 * air) / 2;
    pen.fillStyle = colors.onPill;
    pen.font = bold;
    pen.fillText(number, x, middle);
    x += first + air;
    pen.font = plain;
    pen.globalAlpha = 0.7;
    pen.fillText("/", x, middle);
    x += stroke + air;
    pen.globalAlpha = 1;
    pen.fillText(count, x, middle);
  };
  const paintIcon = (pen: Pen, icon: string, ink: string, centre: number) => {
    const size = 1.05 * PILL * unit;
    pen.save();
    pen.translate(centre - size / 2, middle - size / 2);
    pen.scale(size / 16, size / 16);
    Object.assign(pen, { strokeStyle: ink, lineWidth: 1.9, lineCap: "round", lineJoin: "round" });
    pen.stroke(new Path2D(icon));
    pen.restore();
  };
  const paintTitle = (pen: Pen, title: string, above: string | undefined, left: number) => {
    pen.font = font(600, TITLE);
    pen.fillStyle = colors.ink;
    const all = balanced(pen, title, room);
    const step = TITLE * LEADING * unit;
    const up = above ? over * unit : 0;
    const first = middle + (up - (all.length - 1) * step) / 2;
    all.forEach((line, i) => pen.fillText(line, left, first + i * step));
    if (!above) {
      return;
    }
    pen.font = font(400, ABOVE);
    pen.globalAlpha = 0.72;
    pen.fillText(lines(pen, above, room)[0]!, left, first - (step + up) / 2);
    pen.globalAlpha = 1;
  };
  const paintSteps = (pen: Pen, stops: Page["stops"]) => {
    const each = width / stops.reduce((sum, stop) => sum + stop.share, 0);
    const top = height - LINE * unit;
    let x = 0;
    for (const [i, { state, share }] of stops.entries()) {
      const own = share * each;
      const slit = i < stops.length - 1 ? Math.min(SLIT * unit, own / 4) : 0;
      pen.fillStyle = state === "done" ? colors.done : state === "now" ? colors.now : colors.next;
      pen.fillRect(x, top, own - slit, LINE * unit);
      x += own;
    }
  };
  return {
    height: down + height,
    paint(pen, { number, count, title, above, stops }) {
      pen.save();
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.fillStyle = colors.ground;
      pen.fillRect(0, 0, pen.canvas.width, down + height);
      pen.translate(aside, down);
      Object.assign(pen, { textBaseline: "middle", textAlign: "left" });
      // The first page has no number: its title begins at the edge.
      const first = number === "list";
      if (!first) {
        paintPill(pen, number, String(count));
      }
      paintTitle(pen, title, above, first ? EDGE * unit : left);
      paintSteps(pen, stops);
      pen.restore();
    },
  };
}
