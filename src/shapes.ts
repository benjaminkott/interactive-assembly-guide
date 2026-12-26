/** What a part is, from its shape and its name: its axis, its twins, whether it is a screw. */
import type { Body } from "./bodies.js";

export type V = [number, number, number];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  times = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k],
  plus = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  minus = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: V, b: V): V => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  unit = (a: V): V => times(a, 1 / (Math.hypot(...a) || 1));
/** Two directions square to one and to each other. */
export const across = (d: V): [V, V] => {
  const u = unit(cross(Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], d));
  return [u, cross(d, u)];
};

export type Kind = "part" | "pin" | "washer" | "screw" | "nut";
export interface Shape {
  body: Body;
  low: V;
  high: V;
  centre: V;
  volume: number;
  area: number;
  /** its length, width and height along its own axes, the longest first */ size: V;
  /** the axis it is round about, towards the end with the head */ axis: V | null /** it has a head, so it can only go in the other end first */;
  headed: boolean /** how much of what lies round it may be in its way along that axis: its thread, not its head */;
  play: number;
  /** how deep its thread or its ribs are: along its axis they cut or squeeze into what holds it */ notch: number /** and how far they reach from the axis */;
  crest: number;
  /** it has barbs that stand out in pairs, as a wall plug has: they bend in on the way */ barbed: boolean;
  /** which hand it is, where it and its mirror image differ */ hand: number;
  kind: Kind /** what says that it is no plain part */;
  by: "name" | "shape" | null;
  /** directions its flat sides look, where these are not those of the product */ slants: V[];
}

/** The axes of a symmetric matrix, the largest value first. */
function axesOf(m: number[][]): { value: number; axis: V }[] {
  const a = m.map((r) => [...r]);
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let round = 0; round < 40; round++) {
    const [p, q] = (
      [
        [0, 1],
        [0, 2],
        [1, 2],
      ] as const
    ).reduce((x, y) => (Math.abs(a[y[0]]![y[1]]!) > Math.abs(a[x[0]]![x[1]]!) ? y : x));
    if (Math.abs(a[p]![q]!) < 1e-12 * (a[0]![0]! + a[1]![1]! + a[2]![2]!)) {
      break;
    }
    const angle = 0.5 * Math.atan2(2 * a[p]![q]!, a[q]![q]! - a[p]![p]!);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let k = 0; k < 3; k++) {
      const x = a[k]![p]!;
      const y = a[k]![q]!;
      a[k]![p] = c * x - s * y;
      a[k]![q] = s * x + c * y;
    }
    for (let k = 0; k < 3; k++) {
      const x = a[p]![k]!;
      const y = a[q]![k]!;
      a[p]![k] = c * x - s * y;
      a[q]![k] = s * x + c * y;
    }
    for (let k = 0; k < 3; k++) {
      const x = v[k]![p]!;
      const y = v[k]![q]!;
      v[k]![p] = c * x - s * y;
      v[k]![q] = s * x + c * y;
    }
  }
  return [0, 1, 2]
    .map((i) => ({ value: a[i]![i]!, axis: unit([v[0]![i]!, v[1]![i]!, v[2]![i]!]) }))
    .sort((x, y) => y.value - x.value);
}

const SLICES = 16;
const SECTORS = 12;
/** Whether a round body has barbs at this height, as a wall plug has: on fewer than half of its sides, and always one across from another. */
function barbs(w: Float64Array): boolean {
  const body = median([...w]);
  const out = [...w].map((r) => r > 1.25 * body);
  return (
    out.includes(true) &&
    w.every((r) => r >= 0.8 * body && r < 2 * body) &&
    out.filter(Boolean).length < SECTORS / 2 &&
    out.every((is, q) => is === out[(q + SECTORS / 2) % SECTORS])
  );
}
/** The part cut across an axis: how wide it is at every height, and whether it has a hole there. Null where it is not round. */
function turned(
  p: Float32Array,
  c: V,
  axis: V,
  from: number,
  to: number,
): { wide: number[]; hole: number[]; barbed: boolean } | null {
  // Without any height there is nothing to cut.
  if (!(to > from)) {
    return null;
  }
  const [u, v] = across(axis);
  const wide = Array.from({ length: SLICES }, () => new Float64Array(SECTORS));
  const near = Array.from({ length: SLICES }, () => new Float64Array(SECTORS).fill(Infinity));
  // How far it reaches anywhere in a slice, not only where that is cut.
  const reach = Array.from({ length: SLICES }, () => new Float64Array(SECTORS));
  const sectorOf = (x: number, y: number) => Math.floor((Math.atan2(y, x) / (2 * Math.PI) + 1) * SECTORS) % SECTORS;
  const step = (to - from) / SLICES;
  for (let i = 0; i < p.length; i += 9) {
    for (let e = 0; e < 3; e++) {
      const a: V = [p[i + 3 * e]! - c[0], p[i + 3 * e + 1]! - c[1], p[i + 3 * e + 2]! - c[2]];
      const n = (e + 1) % 3;
      const b: V = [p[i + 3 * n]! - c[0], p[i + 3 * n + 1]! - c[1], p[i + 3 * n + 2]! - c[2]];
      const ha = dot(a, axis);
      const hb = dot(b, axis);
      const own = reach[Math.min(SLICES - 1, Math.max(0, Math.floor((ha - from) / step)))]!;
      const at = sectorOf(dot(a, u), dot(a, v));
      own[at] = Math.max(own[at]!, Math.hypot(dot(a, u), dot(a, v)));
      if (ha === hb) {
        continue;
      }
      for (
        let k = Math.max(0, Math.ceil((Math.min(ha, hb) - from) / step - 0.5));
        k < SLICES && from + (k + 0.5) * step <= Math.max(ha, hb);
        k++
      ) {
        const s = (from + (k + 0.5) * step - ha) / (hb - ha);
        const q = plus(a, times(minus(b, a), s));
        const x = dot(q, u);
        const y = dot(q, v);
        const r = Math.hypot(x, y);
        const sector = sectorOf(x, y);
        wide[k]![sector] = Math.max(wide[k]![sector]!, r);
        reach[k]![sector] = Math.max(reach[k]![sector]!, r);
        near[k]![sector] = Math.min(near[k]![sector]!, r);
      }
    }
  }
  // A hexagon's flats are at 0.87 of its corners; a cylinder drawn with eight sides leaves some sectors empty.
  // A thread that is really there is cut at its crest on one side and at its root on the other: a little further up or down the
  // crest has come round.
  const crest = (k: number, q: number) => Math.max(...[k - 1, k, k + 1].map((i) => reach[i]?.[q] ?? 0));
  const round = (w: Float64Array, k: number, most: number) =>
    w.every((r, q) => !r || r >= 0.8 * most || (r > 0.5 * most && crest(k, q) >= 0.8 * most));
  let barbed = 0;
  for (const [k, w] of wide.entries()) {
    if (barbs(w) && ++barbed <= SLICES / 4) {
      const body = median([...w]);
      wide[k] = w.map((x) => Math.min(x, body));
      continue;
    }
    const most = Math.max(...w);
    const hit = [...w].filter((r) => r > 0);
    if (
      !(most > 0) ||
      hit.length < 5 ||
      !round(w, k, most) ||
      [0, 1, 2, 3].some((q) => !w.slice(3 * q, 3 * q + 3).some((r) => r > 0))
    ) {
      return null;
    }
  }
  return {
    barbed: barbed > 0,
    wide: wide.map((w) => Math.max(...w)),
    // The wall of a hole is there on every side, the root of a thread is not.
    hole: near.map((inner, k) => {
      const r = Math.min(...inner);
      const most = Math.max(...wide[k]!);
      return r > 0.2 * most && inner.every((x, q) => x === Infinity || x < 0.82 * wide[k]![q]!) ? r : 0;
    }),
  };
}

const STEPS = 400;
/**
 * How deep the thread or the ribs of a round part are, and how far they reach from its axis; 0 without any. Its outline is followed from end to end on five sides, and three
 * grooves make a thread: a neck or a groove for a ring is none. What stands out further than the crests, a head or a rim, does not
 * squeeze in, so the depth stays below that.
 */
function notched(p: Float32Array, c: V, axis: V): [number, number] {
  const [u, v] = across(axis);
  const far = p.length / 3;
  const [h, x, y] = [new Float64Array(far), new Float64Array(far), new Float64Array(far)];
  let [from, to] = [Infinity, -Infinity];
  for (let i = 0; i < far; i++) {
    const q: V = [p[3 * i]! - c[0], p[3 * i + 1]! - c[1], p[3 * i + 2]! - c[2]];
    h[i] = dot(q, axis);
    x[i] = dot(q, u);
    y[i] = dot(q, v);
    from = Math.min(from, h[i]!);
    to = Math.max(to, h[i]!);
  }
  const step = (to - from) / STEPS;
  const sides = [0.3, 1.5, 2.8, 4, 5.3].map((angle): [number, number] => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const line = new Float64Array(STEPS);
    for (let i = 0; i < far; i += 3) {
      // Where the triangle meets the half plane on this side: a stretch from one height and radius to another.
      const cut: [number, number][] = [];
      for (let e = 0; e < 3; e++) {
        const [a, b] = [i + e, i + ((e + 1) % 3)];
        const [da, db] = [y[a]! * cos - x[a]! * sin, y[b]! * cos - x[b]! * sin];
        if (da < 0 !== db < 0) {
          const t = da / (da - db);
          const r = (x[a]! + (x[b]! - x[a]!) * t) * cos + (y[a]! + (y[b]! - y[a]!) * t) * sin;
          cut.push([h[a]! + (h[b]! - h[a]!) * t, r]);
        }
      }
      if (cut.length < 2) {
        continue;
      }
      const [[ha, ra], [hb, rb]] = cut.sort((a, b) => a[0] - b[0]) as [[number, number], [number, number]];
      for (let k = Math.max(0, Math.ceil((ha - from) / step - 0.5)); k < STEPS && from + (k + 0.5) * step <= hb; k++) {
        const t = hb > ha ? (from + (k + 0.5) * step - ha) / (hb - ha) : 0;
        line[k] = Math.max(line[k]!, ra + (rb - ra) * t);
      }
    }
    const most = Math.max(...line);
    // Up and down in turn; what is less than a real step is the drawing. Beside a wide head the shank says how much that is.
    const real = Math.min(0.06 * most, 0.12 * median([...line]));
    const turns: number[] = [];
    let [low, high, rising] = [line[0]!, line[0]!, true];
    for (const r of line) {
      [low, high] = [Math.min(low, r), Math.max(high, r)];
      if (rising ? r < high - real : r > low + real) {
        turns.push(rising ? high : low);
        rising = !rising;
        low = high = r;
      }
    }
    if (rising) {
      turns.push(high);
    }
    const crests = turns.filter((_, i) => i % 2 === 0);
    const grooves = crests.slice(1).map((r, i) => Math.min(r, crests[i]!) - turns[2 * i + 1]!);
    if (grooves.length < 3) {
      return [0, 0];
    }
    const beyond = most - median(crests);
    return [Math.min(median(grooves), beyond > 0.1 * most ? 0.7 * beyond : Infinity), median(crests)];
  });
  return [median(sides.map((s) => s[0])), median(sides.map((s) => s[1]))];
}
const median = (all: number[]): number => [...all].sort((a, b) => a - b)[all.length >> 1]!;

const SCREW =
  /\b(screws?|bolts?|schrauben?|vis|boulons?|tornillos?|parafusos?|viti?|(din|iso|en) ?(912|933|931|7991|7985|965|84|4762|4014|4017|7045|7046|7380|10642))\b|\bm\d+([.,]\d+)? ?x ?\d+/;
const NUT = /\b(nuts?|muttern?|[eé]crous?|tuercas?|porcas?|dado|(din|iso) ?(934|985|4032|4035|7040))\b/;
const WASHER = /\b(washers?|(unterleg)?scheiben?|rondelles?|arandelas?|arruelas?)\b/;
const PIN = /\b(dowels?|pins?|pegs?|d[uü]bel|stifte?|bolzen|chevilles?|tacos?|cavilhas?|rivets?)\b/;

export function shapesOf(bodies: Body[]): Shape[] {
  const all = bodies.map((b) => measure(b));
  const whole = [0, 1, 2].map((k) => Math.max(...all.map((s) => s.high[k]!)) - Math.min(...all.map((s) => s.low[k]!)));
  const long = Math.max(...whole);
  const sum = all.reduce((s, x) => s + x.volume, 0);
  for (const s of all) {
    const p = s.body.points;
    const words = ` ${s.body.label ?? ""} ${s.body.id}`.toLowerCase().replace(/[-_,./]+/g, " ");
    let round: ReturnType<typeof turned> = null;
    let length = 0;
    for (const { axis } of s.own) {
      let from = Infinity;
      let to = -Infinity;
      for (let i = 0; i < p.length; i += 3) {
        const h =
          (p[i]! - s.centre[0]) * axis[0] + (p[i + 1]! - s.centre[1]) * axis[1] + (p[i + 2]! - s.centre[2]) * axis[2];
        from = Math.min(from, h);
        to = Math.max(to, h);
      }
      round = turned(p, s.centre, axis, from, to);
      if (round) {
        s.axis = axis;
        length = to - from;
        break;
      }
    }
    const small = s.size[0] < 0.4 * long && s.volume < 0.05 * sum;
    const flat = s.own[2]!.axis;
    const called = NUT.test(words) ? ("nut" as const) : WASHER.test(words) ? ("washer" as const) : null;
    // Nuts and washers are flat, whatever their outline; a head or a wing on them is no matter.
    if (called && small && s.size[0] < 2 * s.size[1]) {
      s.kind = called;
      s.by = "name";
      s.axis ??= flat;
      s.play = 0.12 * s.size[1];
      continue;
    }
    if (!round || !s.axis) {
      continue;
    }
    const { wide, hole } = round;
    const most = Math.max(...wide);
    const middle = [...wide].sort((a, b) => a - b)[SLICES >> 1]!;
    const through = hole.filter((r) => r > 0).length > 0.8 * SLICES;
    // A head: wider at one end alone, and shorter than the rest.
    const lead = wide.slice(0, 2).reduce((a, b) => Math.max(a, b));
    const tail = wide.slice(-2).reduce((a, b) => Math.max(a, b));
    const thin = Math.min(...wide.slice(3, -3));
    const thick = wide.flatMap((r, i) => (r > (most + thin) / 2 ? [i] : []));
    const headed =
      Math.max(lead, tail) > 1.25 * thin &&
      Math.min(lead, tail) < 1.12 * middle &&
      thick.length < 0.6 * SLICES &&
      thick.at(-1)! - thick[0]! === thick.length - 1;
    if (lead > tail) {
      s.axis = times(s.axis, -1);
    }
    s.headed = headed;
    s.barbed = round.barbed;
    [s.notch, s.crest] = notched(p, s.centre, s.axis);
    s.play = headed ? Math.min(0.45 * (most - thin), 0.25 * thin) : 0.2 * most;
    if (PIN.test(words) && small) {
      s.kind = "pin";
      s.by = "name";
    } else if (SCREW.test(words) && !through && length > 0.8 * most) {
      s.kind = "screw";
      s.by = "name";
      // A thread says it as well, so the head of a thumb screw may be wide.
    } else if (small && !through && headed && length > (s.notch ? 1.2 : 2) * most && length < 40 * most) {
      s.kind = "screw";
      s.by = "shape";
    } else if (
      small &&
      !through &&
      !headed &&
      length > 3 * most &&
      length < 24 * most &&
      wide.slice(1, -1).every((r) => r > 0.85 * most)
    ) {
      s.kind = "pin";
      s.by = "shape";
    }
  }
  return all;
}

function measure(body: Body): Shape & { own: { value: number; axis: V }[] } {
  const p = body.points;
  const low: V = [Infinity, Infinity, Infinity];
  const high: V = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    const k = i % 3;
    if (p[i]! < low[k]!) {
      low[k] = p[i]!;
    }
    if (p[i]! > high[k]!) {
      high[k] = p[i]!;
    }
  }
  const o: V = [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2];
  const centre: V = [0, 0, 0];
  const second = [0, 1, 2].map(() => [0, 0, 0]);
  const flats = new Map<string, { n: V; area: number }>();
  let volume = 0;
  let area = 0;
  for (let i = 0; i < p.length; i += 9) {
    const a: V = [p[i]! - o[0], p[i + 1]! - o[1], p[i + 2]! - o[2]];
    const b: V = [p[i + 3]! - o[0], p[i + 4]! - o[1], p[i + 5]! - o[2]];
    const c: V = [p[i + 6]! - o[0], p[i + 7]! - o[1], p[i + 8]! - o[2]];
    const n = cross(minus(b, a), minus(c, a));
    const own = Math.hypot(...n) / 2;
    if (!own) {
      continue;
    }
    volume += dot(a, cross(b, c)) / 6;
    area += own;
    const sum = plus(plus(a, b), c);
    for (let r = 0; r < 3; r++) {
      centre[r]! += (own * sum[r]!) / 3;
      for (let s = 0; s < 3; s++) {
        second[r]![s]! += (own / 12) * (a[r]! * a[s]! + b[r]! * b[s]! + c[r]! * c[s]! + sum[r]! * sum[s]!);
      }
    }
    let d = times(n, 0.5 / own);
    if (d[0] < -1e-6 || (Math.abs(d[0]) <= 1e-6 && (d[1] < -1e-6 || (Math.abs(d[1]) <= 1e-6 && d[2] < 0)))) {
      d = times(d, -1);
    }
    const key = d.map((x) => Math.round(x * 100)).join();
    const f = flats.get(key);
    if (f) {
      f.area += own;
    } else {
      flats.set(key, { n: d, area: own });
    }
  }
  const m = times(centre, 1 / (area || 1));
  const spread = second.map((row, r) => row.map((x, s) => x / (area || 1) - m[r]! * m[s]!));
  const own = axesOf(spread);
  const at = plus(m, o);
  const size = own
    .map(({ axis }) => {
      let a = Infinity;
      let b = -Infinity;
      for (let i = 0; i < p.length; i += 3) {
        const h = p[i]! * axis[0] + p[i + 1]! * axis[1] + p[i + 2]! * axis[2];
        a = Math.min(a, h);
        b = Math.max(b, h);
      }
      return b - a;
    })
    .sort((a, b) => b - a) as V;
  const slants = [...flats.values()]
    .filter((f) => f.area > 0.08 * area && Math.max(...f.n.map(Math.abs)) < 0.9998)
    .sort((a, b) => b.area - a.area)
    .slice(0, 3)
    .map((f) => f.n);
  // Leaning to one side along all three axes: a mirror image leans the other way.
  const lean: V = [0, 0, 0];
  for (let i = 0; i < p.length; i += 9) {
    const q: V = [0, 1, 2].map((k) => (p[i + k]! + p[i + 3 + k]! + p[i + 6 + k]!) / 3 - at[k]!) as V;
    const w =
      Math.hypot(
        ...cross(
          [p[i + 3]! - p[i]!, p[i + 4]! - p[i + 1]!, p[i + 5]! - p[i + 2]!],
          [p[i + 6]! - p[i]!, p[i + 7]! - p[i + 1]!, p[i + 8]! - p[i + 2]!],
        ),
      ) / 2;
    own.forEach(({ axis }, k) => {
      lean[k]! += w * dot(q, axis) ** 3;
    });
  }
  const leans = lean.map((x, k) => x / (area || 1) / (size[k]! || 1) ** 3);
  const hand = leans.some((x) => Math.abs(x) < 1e-4)
    ? 0
    : Math.sign(leans[0]! * leans[1]! * leans[2]! * dot(own[0]!.axis, cross(own[1]!.axis, own[2]!.axis)));
  return {
    body,
    low,
    high,
    hand,
    centre: at,
    volume: Math.abs(volume),
    area,
    size,
    axis: null,
    headed: false,
    play: 0,
    notch: 0,
    crest: 0,
    barbed: false,
    kind: "part",
    by: null,
    slants,
    own,
  };
}

/** One shape twice, not a left and a right one. */
export const same = (a: Shape, b: Shape): boolean => twins(a, b) && a.hand * b.hand >= 0;
/** One shape twice, or its mirror image. */
export const twins = (a: Shape, b: Shape): boolean => {
  const near = (x: number, y: number) => Math.abs(x - y) <= 0.006 * Math.max(x, y) + 1e-3;
  return (
    a.kind === b.kind &&
    near(a.volume, b.volume) &&
    near(a.area, b.area) &&
    a.size.every((x, i) => Math.abs(x - b.size[i]!) < 0.01 * a.size[0] + 0.02)
  );
};
