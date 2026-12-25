/** Where the names of pins stand in the picture: beside their pins, off the plugs, the cables and each other, with a line to the pin. */
import type { Rect, Size } from "./beside.js";
import type { Px } from "./arrow.js";

export interface Tagged {
  key: string;
  at: Px;
  size: Size;
}
const EDGE = 8;
const FAR = [30, 46, 66, 92];
const shared = (a: Rect, b: Rect, air = 0): number =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left) + air) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) + air);
/** Whether a line between two points comes near a box. */
const crosses = (a: Px, b: Px, r: Rect): boolean =>
  [0.25, 0.5, 0.75].some((k) => {
    const x = a.x + (b.x - a.x) * k;
    const y = a.y + (b.y - a.y) * k;
    return x > r.left && x < r.right && y > r.top && y < r.bottom;
  });

/**
 * The middle of each name. `ways` are the cables, `taken` what else is written. `before` remembers where each stood, and
 * it stays there while that is about as good: a name must not jump about while the picture moves.
 */
export function placeNames(
  all: Tagged[],
  ways: Px[][],
  taken: Rect[],
  view: Size,
  before: Map<string, number>,
  scale = 1,
): Map<string, Px> {
  const out = new Map<string, Px>();
  const put: { rect: Rect; from: Px; to: Px }[] = [];
  const on = (p: Px, s: Size): Rect => ({
    left: p.x - s.width / 2,
    top: p.y - s.height / 2,
    right: p.x + s.width / 2,
    bottom: p.y + s.height / 2,
  });
  for (const { key, at, size } of all) {
    const options = FAR.flatMap((far, f) =>
      Array.from({ length: 16 }, (_, i) => {
        const a = (Math.PI * i) / 8;
        const reach = far * scale;
        return {
          at: {
            x: at.x + Math.cos(a) * (reach + (size.width / 2) * Math.abs(Math.cos(a))),
            y: at.y + Math.sin(a) * (reach + (size.height / 2) * Math.abs(Math.sin(a))),
          },
          cost: 14 * f + (Math.sin(a) > 0.2 ? 6 : 0),
        };
      }),
    );
    const costs = options.map(({ at: p, cost }) => {
      const r = on(p, size);
      let sum =
        cost +
        0.4 * Math.max(0, EDGE - r.left, EDGE - r.top, r.right - view.width + EDGE, r.bottom - view.height + EDGE) ** 2;
      for (const o of put) {
        sum += 2 * shared(r, o.rect, 6);
        if (crosses(o.from, o.to, r) || crosses(at, p, o.rect)) {
          sum += 160;
        }
      }
      for (const t of taken) {
        sum += shared(r, t);
      }
      for (const o of all) {
        if (
          o.key !== key &&
          o.at.x > r.left - 6 &&
          o.at.x < r.right + 6 &&
          o.at.y > r.top - 6 &&
          o.at.y < r.bottom + 6
        ) {
          sum += 220;
        }
      }
      for (const w of ways) {
        for (const q of w) {
          if (q.x > r.left - 4 && q.x < r.right + 4 && q.y > r.top - 4 && q.y < r.bottom + 4) {
            sum += 26;
          }
        }
      }
      return sum;
    });
    let best = costs.indexOf(Math.min(...costs));
    const was = before.get(key);
    if (was !== undefined && costs[was]! < costs[best]! + 40) {
      best = was;
    }
    before.set(key, best);
    const p = options[best]!.at;
    out.set(key, p);
    put.push({ rect: on(p, size), from: at, to: p });
  }
  return out;
}
