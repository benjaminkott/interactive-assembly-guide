/**
 * What Bambu Studio writes over a picture of its assembly guide: the step's words above the product, warnings and tips
 * below it, and beside what moves its arrow, its word and Bambu Studio's sign for how it holds.
 *
 * A note stands so many pixels off the middle of the volumes it is bound to. The product grows with the window and the
 * pixels do not, so a note is bound to what keeps it clear of the product in a smaller and in a larger window.
 */
import type { Vector3 } from "three";
import { shared, type Rect } from "./beside.js";

export interface Point {
  x: number;
  y: number;
}
export type VolumeKey = [object: number, volume: number];
export type Sign = "clip" | "glue" | "screw";
/** A volume as it stands in one picture; `box` are the corners of its own box, turned with it. */
export interface Seen {
  key: VolumeKey;
  box: Vector3[] /** where it is seen now and in the next picture */;
  now: Point[];
  then: Point[];
  still: boolean;
}
/** A body that moves until the next picture: its outline now and then. */
export interface Going {
  keys: VolumeKey[];
  now: Point[];
  then: Point[];
  from: Point;
  to: Point /** its arrow goes before it, not behind */;
  pull: boolean;
}
export interface Happening {
  word: string;
  sign: Sign | null;
  ways: Going[];
}
export interface Mark {
  text: string;
  at: Point;
  key: VolumeKey;
}
export interface Picture {
  seen: Seen[];
  screen: (p: Vector3) => Point /** the room of the product under this camera, in all its pictures */;
  product: Rect /** what is told before the first step */;
  before: string[];
  text: string;
  warnings: string[];
  tips: string[];
  happening: Happening | null;
  marks: Mark[];
}

/** The window everything is laid out for. Its panels cover a strip on the left and on the right. */
export const WINDOW = { width: 1600, height: 1000 };
const PANELS = { left: 404, right: 340 };
const FREE = { left: PANELS.left, right: WINDOW.width - PANELS.right };
export const MIDDLE = { x: (FREE.left + FREE.right) / 2, y: WINDOW.height / 2 };
/** A window a note has to stand right in, in shares of WINDOW: its size, how large the product is and how far apart the notes' anchors are. */
interface Shown {
  width: number;
  height: number;
  product: number;
  across: number;
  down: number;
}
/** A picture that stands still: Bambu Studio draws the product as large as the window allows, and the notes go with it. */
const still = (s: number): Shown => ({ width: s, height: s, product: s, across: s, down: s });
/**
 * A step that plays: the product has the size of `camera_zoom` in every window, but the anchors of the notes are stretched
 * with the window, by `projection_matrix`. No matrix is right for all windows, so the notes get room for both.
 */
const playing = (width: number, height: number): Shown => ({ width, height, product: 1, across: width, down: height });
const STILL = [0.8, 0.9, 1, 1.1, 1.25].map(still);
const PLAYING = [playing(0.8, 0.75), playing(1.2, 1), playing(1.6, 1.35), playing(1.2, 1.53)];
/**
 * How much a fault while playing counts beside the same one in a picture that stands still. Little for the boxes above and
 * below and for arrows: where still pictures leave the choice open it decides, and it takes no room from the labels.
 */
const PLAYS = { bands: 0.1, labels: 0.5 };
const SET = [still(0.8), still(1), still(1.25), ...PLAYING];
/** Bambu Studio breaks a line that is too long inside a word, so lines are broken here, with room for its larger letters. */
const TEXT = { width: 480, letters: 60, line: 19, pad: 16, least: 48, letter: 7.5 };
const GAP = 12;
const ICON = 48;
const SHORT = 70;
const ARROW = 80;
const EDGE = 8;

interface Label {
  text: string;
  bound_volumes: VolumeKey[];
  pos_offset: [number, number];
  size: [number, number];
  color: Colour;
  background_color: Colour;
}
type Colour = [number, number, number, number];
const BLUE: Colour = [63, 130, 240, 255];
const RED: Colour = [205, 54, 48, 255];
const GREY: Colour = [72, 80, 95, 255];
const WHITE: Colour = [255, 255, 255, 255];
const CLEAR: Colour = [0, 0, 0, 0];

export const wrapped = (text: string, width: number): string[] =>
  text.split("\n").flatMap((part) =>
    part.split(" ").reduce<string[]>(
      (lines, word) => {
        const last = lines.at(-1)!;
        if (last && `${last} ${word}`.length > width) {
          lines.push(word);
        } else {
          lines[lines.length - 1] = last ? `${last} ${word}` : word;
        }
        return lines;
      },
      [""],
    ),
  );
export const outline = (points: Point[]): Rect =>
  points.reduce(
    (r, p) => ({
      left: Math.min(r.left, p.x),
      top: Math.min(r.top, p.y),
      right: Math.max(r.right, p.x),
      bottom: Math.max(r.bottom, p.y),
    }),
    { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
  );
const pair = (p: Point): [number, number] => [Math.round(p.x * 10) / 10 + 0, Math.round(p.y * 10) / 10 + 0];
const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });

/** The middle of what a note is bound to, as Bambu Studio works it out: of the box round the volumes' own boxes. */
function anchor(volumes: Seen[], screen: Picture["screen"]): Point {
  const all = volumes.flatMap((v) => v.box);
  const low = all[0]!.clone();
  const high = all[0]!.clone();
  for (const p of all) {
    low.min(p);
    high.max(p);
  }
  return screen(low.add(high).multiplyScalar(0.5));
}

const side = (a: Point, b: Point, p: Point): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
function hullOf(points: Point[]): Point[] {
  const order = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (all: Point[]) =>
    all.reduce<Point[]>((h, p) => {
      while (h.length > 1 && side(h.at(-2)!, h.at(-1)!, p) <= 0) {
        h.pop();
      }
      h.push(p);
      return h;
    }, []);
  return [...half(order).slice(0, -1), ...half(order.reverse()).slice(0, -1)];
}
/** How far the edge of what is seen lies from its middle, the way `d` goes. */
function edge(points: Point[], middle: Point, d: Point): number {
  const hull = hullOf(points);
  const end = { x: middle.x + d.x, y: middle.y + d.y };
  let far = 0;
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length]!;
    const u = side(middle, end, a);
    const v = side(middle, end, b);
    if (u * v > 0 || u === v) {
      return;
    }
    const k = u / (u - v);
    far = Math.max(far, (a.x + (b.x - a.x) * k - middle.x) * d.x + (a.y + (b.y - a.y) * k - middle.y) * d.y);
  });
  return far;
}

/** The cells of the window that the product covers, summed up so that any rectangle is read at once. */
const CELL = 8;
const ACROSS = WINDOW.width / CELL;
const DOWN = WINDOW.height / CELL;
function covered(shapes: Point[][]): (r: Rect) => number {
  const on = new Uint8Array(ACROSS * DOWN);
  const sum = new Float64Array((ACROSS + 1) * (DOWN + 1));
  for (const points of shapes) {
    const hull = hullOf(points);
    const r = outline(hull);
    for (let y = Math.max(0, Math.floor(r.top / CELL)); y < Math.min(DOWN, r.bottom / CELL); y++) {
      for (let x = Math.max(0, Math.floor(r.left / CELL)); x < Math.min(ACROSS, r.right / CELL); x++) {
        const p = { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL };
        if (!on[y * ACROSS + x] && hull.every((a, i) => side(a, hull[(i + 1) % hull.length]!, p) >= 0)) {
          on[y * ACROSS + x] = 1;
        }
      }
    }
  }
  for (let y = 0; y < DOWN; y++) {
    for (let x = 0; x < ACROSS; x++) {
      sum[(y + 1) * (ACROSS + 1) + x + 1] =
        on[y * ACROSS + x]! +
        sum[y * (ACROSS + 1) + x + 1]! +
        sum[(y + 1) * (ACROSS + 1) + x]! -
        sum[y * (ACROSS + 1) + x]!;
    }
  }
  const cell = (v: number, most: number) => Math.min(most, Math.max(0, Math.round(v / CELL)));
  return (r) => {
    const x0 = cell(r.left, ACROSS);
    const x1 = Math.max(x0, cell(r.right, ACROSS));
    const y0 = cell(r.top, DOWN);
    const y1 = Math.max(y0, cell(r.bottom, DOWN));
    const i = (y: number, x: number) => sum[y * (ACROSS + 1) + x]!;
    return (i(y1, x1) - i(y0, x1) - i(y1, x0) + i(y0, x0)) * CELL * CELL;
  };
}
const grown = (r: Rect, by: number): Rect => ({
  left: r.left - by,
  top: r.top - by,
  right: r.right + by,
  bottom: r.bottom + by,
});

const CENTRE = { x: WINDOW.width / 2, y: WINDOW.height / 2 };
/** Where a note bound to `at` begins in a window, from the middle of the window. */
const begins = (at: Point, off: Point, w: Shown): Point => ({
  x: (at.x - CENTRE.x) * w.across + off.x,
  y: (at.y - CENTRE.y) * w.down + off.y,
});
const worst = (windows: Shown[], cost: (w: Shown) => number) => Math.max(...windows.map(cost));
const overall = (cost: (w: Shown) => number) => worst(STILL, cost) + PLAYS.bands * worst(PLAYING, cost);

/** How far a note `height` high is on the product or out of the window, over all windows, when it is bound to `at`. */
function trouble(at: Point, off: Point, height: number, product: Rect, above: boolean): number {
  return overall((w) => {
    const { x, y } = begins(at, off, w);
    const half = CENTRE.y * w.height;
    const on = above
      ? y + height + GAP - (product.top - CENTRE.y) * w.product
      : (product.bottom - CENTRE.y) * w.product + GAP - y;
    const out = above ? -half + EDGE - y : y + height + EDGE - half;
    const aside = Math.abs(x + TEXT.width / 2 - (MIDDLE.x - CENTRE.x) * w.product);
    return Math.max(0, on) + 2 * Math.max(0, out) + 0.3 * aside;
  });
}

/**
 * Bambu Studio remembers a label's width by its number in the picture. Where the last picture had a narrower label of the
 * same number, it joins the lines of this one. So the wide ones come first, as many in every picture, blank ones added.
 */
export function even(pictures: { text_labels: Label[] }[]): void {
  const wide = ({ text_labels }: { text_labels: Label[] }) => text_labels.filter((l) => l.size[0] === TEXT.width);
  const most = Math.max(...pictures.map((p) => wide(p).length));
  for (const p of pictures) {
    const own = wide(p);
    const like = p.text_labels[0];
    if (!like) {
      continue;
    }
    p.text_labels = [
      ...own,
      ...Array.from({ length: most - own.length }, () => ({
        ...like,
        text: "",
        size: [TEXT.width, TEXT.least] as [number, number],
        color: CLEAR,
        background_color: CLEAR,
      })),
      ...p.text_labels.filter((l) => !own.includes(l)),
    ];
  }
}

export function notes({ seen, screen, product, before, text, warnings, tips, happening, marks }: Picture) {
  const labels: Label[] = [];
  const signs: object[] = [];
  const circles: object[] = [];
  const arrows: object[] = [];
  const taken: ((w: Shown) => Rect)[] = [];
  // What stands `off` pixels from a place of the product, from the middle of a window.
  const stays =
    (at: Point, off: Point, size: { width: number; height: number }) =>
    (w: Shown): Rect => {
      const { x: left, y: top } = begins(at, off, w);
      return { left, top, right: left + size.width, bottom: top + size.height };
    };
  const rests = seen.filter((v) => v.still);
  const hold = rests.length ? rests : seen;
  const places = [...hold.map((v) => [v]), ...hold.flatMap((a, i) => hold.slice(i + 1).map((b) => [a, b]))].map(
    (v) => ({
      keys: v.map((s) => s.key),
      at: anchor(v, screen),
    }),
  );
  const label = (words: string, size: [number, number], keys: VolumeKey[], off: Point, colour: Colour) =>
    labels.push({
      text: words,
      bound_volumes: keys,
      pos_offset: pair(off),
      size,
      color: WHITE,
      background_color: colour,
    });

  // The words above, what to mind below. Each band is bound as a whole, so its labels keep off each other.
  const band = (own: { lines: string[]; colour: Colour }[], above: boolean) => {
    if (!own.length || !places.length) {
      return;
    }
    const heights = own.map((o) => Math.max(TEXT.least, TEXT.line * o.lines.length + TEXT.pad));
    const height = heights.reduce((a, b) => a + b + EDGE, -EDGE);
    let best = { cost: Infinity, keys: [] as VolumeKey[], at: MIDDLE as Point, off: { x: 0, y: 0 } };
    for (const { keys, at } of places) {
      for (let y = EDGE; y <= WINDOW.height - EDGE - height; y += 4) {
        const off = minus({ x: MIDDLE.x - TEXT.width / 2, y }, at);
        const cost = trouble(at, off, height, product, above);
        if (cost < best.cost - 1e-6) {
          best = { cost, keys, at, off };
        }
      }
    }
    let y = best.off.y;
    own.forEach((o, i) => {
      label(o.lines.join("\n"), [TEXT.width, heights[i]!], best.keys, { x: best.off.x, y }, o.colour);
      y += heights[i]! + EDGE;
    });
    taken.push(stays(best.at, best.off, { width: TEXT.width, height }));
  };
  band(
    [
      ...(before.length ? [{ lines: wrapped(before.join("\n"), TEXT.letters), colour: GREY }] : []),
      ...(text ? [{ lines: wrapped(text, TEXT.letters), colour: BLUE }] : []),
    ],
    true,
  );
  band(
    [
      ...(warnings.length ? [{ lines: wrapped(warnings.join("\n"), TEXT.letters), colour: RED }] : []),
      ...(tips.length ? [{ lines: wrapped(tips.join("\n"), TEXT.letters), colour: GREY }] : []),
    ],
    false,
  );

  // Off the whole product, near what it is about, between the panels: over the sizes of windows, as its pixels stay as many.
  const free = [covered(seen.map((v) => v.now)), covered(seen.map((v) => v.then))];
  const set = (size: { width: number; height: number }, about: Rect, at: Point, by: Point): Point => {
    let best = { cost: Infinity, p: { x: 0, y: 0 } };
    const area = size.width * size.height;
    for (let y = EDGE; y <= WINDOW.height - EDGE - size.height; y += 10) {
      for (let x = FREE.left + EDGE; x <= FREE.right - EDGE - size.width; x += 10) {
        const off = minus({ x, y }, at);
        let cost = 0;
        for (const w of SET) {
          const there = stays(at, off, size)(w);
          const s = w.product;
          const own = {
            left: there.left / s + CENTRE.x,
            top: there.top / s + CENTRE.y,
            right: there.right / s + CENTRE.x,
            bottom: there.bottom / s + CENTRE.y,
          };
          const goes = { x: (by.x * w.across) / s, y: (by.y * w.down) / s };
          const k = area / (s * s);
          const out = Math.max(
            0,
            PANELS.left + 4 - CENTRE.x * w.width - there.left,
            there.right - CENTRE.x * w.width + PANELS.right + 4,
            EDGE - CENTRE.y * w.height - there.top,
            there.bottom - CENTRE.y * w.height + EDGE,
          );
          const away =
            Math.max(0, about.left - own.right, own.left - about.right) +
            Math.max(0, about.top - own.bottom, own.top - about.bottom);
          const fault =
            (300 * free[0]!(grown(own, 6))) / k +
            (120 *
              free[1]!({
                left: own.left + goes.x,
                top: own.top + goes.y,
                right: own.right + goes.x,
                bottom: own.bottom + goes.y,
              })) /
              k +
            (700 * taken.reduce((t, r) => t + shared(grown(there, 4), r(w)), 0)) / area +
            5 * out +
            0.4 * away;
          cost += PLAYING.includes(w) ? PLAYS.labels * fault : fault;
        }
        if (cost < best.cost - 1e-6) {
          best = { cost, p: { x, y } };
        }
      }
    }
    taken.push(stays(at, minus(best.p, at), size));
    return best.p;
  };
  const wide = (word: string) => Math.max(80, Math.ceil(word.length * TEXT.letter) + 28);
  // What a note that points at `p` is best bound to: where it stays nearest to it in all windows.
  const near = (p: Point) => {
    const strays = ({ at }: { at: Point }) =>
      overall((w) => {
        const is = begins(at, minus(p, at), w);
        return Math.hypot(is.x - (p.x - CENTRE.x) * w.product, is.y - (p.y - CENTRE.y) * w.product);
      });
    return places.reduce((a, b) => (strays(b) < strays(a) - 1e-6 ? b : a));
  };

  for (const m of marks) {
    const own = seen.find((v) => v.key[0] === m.key[0] && v.key[1] === m.key[1])!;
    const middle = anchor([own], screen);
    const r = 18;
    const round = { left: m.at.x - r, top: m.at.y - r, right: m.at.x + r, bottom: m.at.y + r };
    taken.push(stays(middle, minus({ x: round.left, y: round.top }, middle), { width: 2 * r, height: 2 * r }));
    const at = set({ width: wide(m.text), height: TEXT.least }, round, middle, { x: 0, y: 0 });
    circles.push({
      bound_volumes: [m.key],
      pos_offset: pair(minus({ x: round.left, y: round.top }, middle)),
      size: [2 * r, 2 * r],
      color: BLUE,
    });
    label(m.text, [wide(m.text), TEXT.least], [m.key], minus(at, middle), BLUE);
  }
  if (happening) {
    const { word, sign, ways } = happening;
    for (const w of ways) {
      const way = minus(w.to, w.from);
      const far = Math.hypot(way.x, way.y);
      if (far < 3) {
        continue;
      }
      const d = { x: way.x / far, y: way.y / far };
      const on = (p: Point, by: number): Point => ({ x: p.x + d.x * by, y: p.y + d.y * by });
      const back = { x: -d.x, y: -d.y };
      let tail = on(w.from, edge(w.now, w.from, d) + 4);
      let tip = on(w.to, edge(w.then, w.to, d));
      if (far < SHORT) {
        if (w.pull) {
          tip = on(tail, ARROW);
        } else {
          tip = on(w.from, -edge(w.now, w.from, back) - 4);
          tail = on(tip, -ARROW);
        }
      }
      // It stands still while the part follows it. Bambu Studio draws the head at the start.
      const { keys, at } = near(tip);
      arrows.push({
        bound_volumes: keys,
        arrow_start_offset: pair(minus(tip, at)),
        arrow_end_offset: pair(minus(tail, tip)),
        color: BLUE,
      });
      for (let i = 0; i <= 4; i++) {
        const x = tail.x + ((tip.x - tail.x) * i) / 4;
        const y = tail.y + ((tip.y - tail.y) * i) / 4;
        taken.push(stays(at, minus({ x: x - 14, y: y - 14 }, at), { width: 28, height: 28 }));
      }
    }
    if (ways.length && (word || sign)) {
      // The sign and its word, the sign on the side of the part: its lines lead to everything it is about.
      const own = (w: Going) => seen.filter((v) => w.keys.some((k) => k[0] === v.key[0] && k[1] === v.key[1]));
      const size = {
        width: Math.max(sign ? ICON : 0, word ? wide(word) : 0),
        height: (sign ? ICON : 0) + (sign && word ? 6 : 0) + (word ? TEXT.least : 0),
      };
      const middle = anchor(own(ways[0]!), screen);
      const at = set(size, outline(ways[0]!.now), middle, minus(ways[0]!.to, ways[0]!.from));
      const under = sign && middle.y > at.y + size.height / 2;
      const both = sign && word;
      if (word) {
        label(
          word,
          [wide(word), TEXT.least],
          ways[0]!.keys,
          minus({ x: at.x, y: at.y + (both && !under ? ICON + 6 : 0) }, middle),
          BLUE,
        );
      }
      if (sign) {
        const icon = { x: at.x + size.width / 2, y: at.y + ICON / 2 + (both && under ? TEXT.least + 6 : 0) };
        const rays = ways.map((w) => {
          const from = anchor(own(w), screen);
          return { bound_volumes: w.keys, arrow_start_offset: [0, 0], arrow_end_offset: pair(minus(icon, from)) };
        });
        signs.push({ svg_name: sign, label_size: [ICON, ICON], color: BLUE, rays, ...rays[0]! });
      }
    }
  }
  return {
    arrow_svgs: signs,
    text_labels: labels,
    circle_notes: circles,
    rectangle_notes: [],
    plain_arrows: arrows,
    part_number_labels: [],
    show_part_labels: false,
  };
}
