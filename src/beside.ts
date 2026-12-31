/** Where a word stands in the picture: beside what moves, never on it while there is room elsewhere. */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Size {
  width: number;
  height: number;
}

/** The picture, and what of it the words above and below leave free. */
export interface View extends Size {
  top?: number;
  bottom?: number;
}
/** A place that was taken, for the next picture of the same word. */
export interface Kept {
  place: number;
  covers: number;
}

/** The first places are the four sides of the part itself; the others are far from it. */
const GAP = 10;
const NEAR = 4;
/** How much two rectangles have in common. */
export const shared = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** How much of the word lies on any of these, from 0 to 1. */
const covered = (at: Rect, on: Rect[]): number => {
  const near = on.filter((r) => shared(at, r) > 0);
  let hits = 0;
  for (let i = 0; near.length && i < 28; i++) {
    const x = at.left + ((at.right - at.left) * ((i % 7) + 0.5)) / 7;
    const y = at.top + ((at.bottom - at.top) * (Math.floor(i / 7) + 0.5)) / 4;
    hits += near.some((r) => x > r.left && x < r.right && y > r.top && y < r.bottom) ? 1 : 0;
  }
  return hits / 28;
};

/** The places to choose from, best first: round the part itself, round everything that moves, the corners; `more` places are along the sides, and all over the picture. */
function places(word: Size, rects: Rect[], view: View, more = false): Rect[] {
  const all = rects.reduce((a, b) => ({
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom),
  }));
  const { width: w, height: h } = word;
  const at = (x: number, y: number): Rect => {
    const left = Math.max(GAP, Math.min(x, view.width - w - GAP));
    const top = Math.max((view.top ?? 0) + GAP, Math.min(y, view.height - (view.bottom ?? 0) - h - GAP));
    return { left, top, right: left + w, bottom: top + h };
  };
  const round = (r: Rect) => {
    const x = (r.left + r.right - w) / 2;
    const y = (r.top + r.bottom - h) / 2;
    return [at(x, r.top - h - GAP), at(r.right + GAP, y), at(r.left - w - GAP, y), at(x, r.bottom + GAP)];
  };
  const usual = [
    ...round(rects[0]!),
    ...round(all),
    at(Infinity, 0),
    at(0, 0),
    at(Infinity, Infinity),
    at(0, Infinity),
  ];
  if (!more) {
    return usual;
  }
  const along = (r: Rect) => {
    const [x0, x1, y0, y1] = [r.left - w - GAP, r.right + GAP, r.top - h - GAP, r.bottom + GAP];
    return [y0, y1]
      .flatMap((y) => [x0, r.left, r.right - w, x1].map((x) => at(x, y)))
      .concat([x0, x1].flatMap((x) => [r.top, r.bottom - h].map((y) => at(x, y))));
  };
  const grid = Array.from({ length: 81 }, (_, i) =>
    at(((i % 9) / 8) * (view.width - w), (Math.floor(i / 9) / 8) * (view.height - h)),
  );
  return [...usual, ...along(rects[0]!), ...along(all), ...grid];
}

/**
 * The word's place now. `moments` hold what moves, the part itself first: how it is now, then how it will be and was. The
 * side that covers least over all of them is taken, so the word goes with its part and does not change sides on the way.
 * Of the sides that cover nothing moving, one beside `still`, the parts at rest, goes before one on them. So does a corner.
 * Where all of these cover something, free ground is looked for in the whole picture, the nearer the better.
 * `before` is the place this word had in the last picture: it stays there as long as it covers no more than it did.
 * `passing` are the arrows: a new place keeps off them, and one that is taken is left only when an arrow would lie under the word.
 */
export function beside(
  word: Size,
  moments: Rect[][],
  fixed: Rect[],
  view: View,
  still: Rect[] = [],
  before?: Partial<Kept>,
  passing: Rect[] = [],
): Rect {
  // The whole way decides, and not where the part is just now: so the word does not change sides on it.
  const way = moments.length > 1 ? moments.slice(1) : moments;
  /** The arrows go along with their part. */
  const arrows = (m: Rect[]) => {
    const [a, b] = [moments[0]![0]!, m[0]!];
    const [x, y] = [(b.left + b.right - a.left - a.right) / 2, (b.top + b.bottom - a.top - a.bottom) / 2];
    return passing.map((p) => ({ left: p.left + x, top: p.top + y, right: p.right + x, bottom: p.bottom + y }));
  };
  const along = new Map(way.map((m) => [m, passing.length ? arrows(m) : passing]));
  const now = (place: number) => places(word, moments[0]!, view, true)[place]!;
  const area = word.width * word.height;
  const busy = (at: Rect, m: Rect[], passed = passing) =>
    [...m, ...fixed, ...passed].reduce((s, r) => s + shared(at, r), 0) / area;
  const mean = (options: Rect[][], i: number, of: (at: Rect, m: Rect[]) => number) =>
    options.reduce((sum, o, k) => sum + of(o[i]!, way[k]!), 0) / way.length;
  /** What a place covers: what moves and what is written count ten times as much as what is at rest. */
  const covers = (options: Rect[][], i: number, keep = false) =>
    10 * mean(options, i, (at, m) => busy(at, m, keep ? [] : (along.get(m) ?? passing))) +
    mean(options, i, (at) => covered(at, still));
  const take = (place: number, covers: number): Rect => {
    if (before) {
      Object.assign(before, { place, covers });
    }
    return now(place);
  };

  if (before?.place !== undefined) {
    const all = way.map((m) => places(word, m, view, true));
    const at = now(before.place);
    // The ring round an arrow is its air. The word has to go only when it lies on the line itself.
    const hidden = passing.some(
      (p) => shared(at, { left: p.left + 14, top: p.top + 14, right: p.right - 14, bottom: p.bottom - 14 }) > 0,
    );
    const written = fixed.some((f) => shared(at, f) > 0);
    if (!hidden && (!written || before.covers! >= 1) && covers(all, before.place, true) <= before.covers! + 0.2) {
      return at;
    }
  }
  const options = way.map((m) => places(word, m, view));
  const costs = options[0]!.map((_, i) =>
    way.reduce((sum, m, k) => {
      const at = options[k]![i]!;
      const onOthers = Math.max(0, ...still.map((r) => shared(at, r)));
      return sum + 10 * area * busy(at, m, along.get(m)!) + onOthers + (i < NEAR ? 0 : area);
    }, 0),
  );
  const least = Math.min(...costs);
  const usual = costs.findIndex((c) => c <= least + area * 0.05 * way.length);
  const own = covers(options, usual);
  // A corner is far from the part: ground that is as free may be nearer to it.
  const corner = own < 0.1 && usual >= NEAR;
  /** On the whole way it may cover little, and yet lie on what stands there when it is shown first. */
  const first = (at: Rect) => {
    const on = covered(at, still);
    return on > 0.1 ? on : 0;
  };
  const begins = first(options[0]![usual]!);
  if (own < 0.1 && !corner && !begins) {
    return take(usual, own);
  }
  const all = way.map((m) => places(word, m, view, true));
  const long = Math.hypot(view.width, view.height);
  const away = (i: number) =>
    mean(all, i, (at, [r]) =>
      Math.hypot(
        Math.max(0, r!.left - at.right, at.left - r!.right),
        Math.max(0, r!.top - at.bottom, at.top - r!.bottom),
      ),
    ) / long;
  let best = usual;
  let price = own + begins + away(usual) - (corner || begins ? 0 : 0.15);
  for (let i = 0; i < all[0]!.length; i++) {
    const on = i === usual ? Infinity : covers(all, i) + first(all[0]![i]!);
    const p = corner && on > own + 0.01 ? Infinity : on + away(i);
    if (p < price - 1e-6) {
      best = i;
      price = p;
    }
  }
  return take(best, covers(all, best));
}

/** The label of a point: where its box stands, seen from the point, and where the line to it ends. */
export interface Label {
  x: number;
  y: number;
  to: { x: number; y: number };
}
/**
 * A label stands to the upper right of its point, and to the upper left where the point is far to the right. Where it
 * would be cut there or lie on `others`, it goes to another side, moved in from the edge as far as it must. `on` is what
 * it should rather not cover. `before` is the side it had in the last picture, and it keeps that while no arrow lies under it.
 */
export function labelled(
  at: { x: number; y: number },
  { width: w, height: h }: Size,
  others: Rect[],
  on: Rect[],
  view: View,
  before: { side?: number },
  arrows: { x: number; y: number }[] = [],
): Label {
  const [low, high] = [(view.top ?? 0) + 4, view.height - (view.bottom ?? 0) - 4];
  const sides = [
    [29, -16 - h],
    [-29 - w, -16 - h],
    [29, 16],
    [-29 - w, 16],
    [-w / 2, -24 - h],
    [-w / 2, 24],
    [29, -h / 2],
    [-29 - w, -h / 2],
  ].map(([x, y]) => {
    const left = Math.max(4, Math.min(at.x + x!, view.width - w - 4));
    const top = Math.max(low, Math.min(at.y + y!, high - h));
    return { left, top, right: left + w, bottom: top + h, moved: Math.hypot(left - at.x - x!, top - at.y - y!) };
  });
  const point = { left: at.x - 9, top: at.y - 9, right: at.x + 9, bottom: at.y + 9 };
  const bad = (r: Rect) => [...others, point].some((o) => shared(r, o) > 0);
  const usual = at.x > 0.6 * view.width ? 1 : 0;
  const fine = (i: number) => sides[i]!.moved < 1 && !bad(sides[i]!);
  const hides = (r: Rect) =>
    arrows.some((a) => a.x > r.left - 4 && a.x < r.right + 4 && a.y > r.top - 4 && a.y < r.bottom + 4);
  let side = before.side ?? usual;
  if (
    !fine(side) &&
    !(before.side !== undefined && sides[side]!.moved < 40 && !bad(sides[side]!) && !hides(sides[side]!))
  ) {
    const cost = sides.map(
      (r, i) =>
        (bad(r) ? 1000 : 0) + (hides(r) ? 300 : 0) + r.moved + 60 * covered(r, on) + (i === usual ? 0 : i < 2 ? 5 : 10),
    );
    side = fine(usual) ? usual : cost.indexOf(Math.min(...cost));
  }
  before.side = side;
  const r = sides[side]!;
  const to = {
    x: Math.max(r.left, Math.min(at.x, r.right)) - at.x,
    y: Math.max(r.top + 8, Math.min(at.y, r.bottom - 8)) - at.y,
  };
  return { x: r.left - at.x, y: r.top - at.y, to };
}
