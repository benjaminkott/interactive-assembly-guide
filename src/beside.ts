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

/** The first places are the four sides of the part itself; the others are far from it. */
const GAP = 10;
const NEAR = 4;
const shared = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** The places to choose from, best first: round the part itself, round everything that moves, the corners. */
function places(word: Size, rects: Rect[], view: Size): Rect[] {
  const all = rects.reduce((a, b) => ({
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom),
  }));
  const { width: w, height: h } = word;
  const at = (x: number, y: number): Rect => {
    const left = Math.max(GAP, Math.min(x, view.width - w - GAP));
    const top = Math.max(GAP, Math.min(y, view.height - h - GAP));
    return { left, top, right: left + w, bottom: top + h };
  };
  const round = (r: Rect) => {
    const x = (r.left + r.right - w) / 2;
    const y = (r.top + r.bottom - h) / 2;
    return [at(x, r.top - h - GAP), at(r.right + GAP, y), at(r.left - w - GAP, y), at(x, r.bottom + GAP)];
  };
  return [...round(rects[0]!), ...round(all), at(Infinity, 0), at(0, 0), at(Infinity, Infinity), at(0, Infinity)];
}

/**
 * The word's place now. `moments` hold what moves, the part itself first: how it is now, then how it will be and was. The
 * side that covers least over all of them is taken, so the word goes with its part and does not change sides on the way.
 * Of the sides that cover nothing moving, one beside `still`, the parts at rest, goes before one on them. So does a corner.
 */
export function beside(word: Size, moments: Rect[][], fixed: Rect[], view: Size, still: Rect[] = []): Rect {
  const options = moments.map((m) => places(word, m, view));
  const area = word.width * word.height;
  const costs = options[0]!.map((_, i) =>
    moments.reduce((sum, m, k) => {
      const at = options[k]![i]!;
      const onOthers = Math.max(0, ...still.map((r) => shared(at, r)));
      return sum + 10 * [...m, ...fixed].reduce((s, r) => s + shared(at, r), 0) + onOthers + (i < NEAR ? 0 : area);
    }, 0),
  );
  const least = Math.min(...costs);
  return options[0]![costs.findIndex((c) => c <= least + area * 0.05 * moments.length)]!;
}
