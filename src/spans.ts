/** Where rays run through the material of a part, and the hole that a model leaves out. */

/** Where every ray of a grid meets a part, as `grid` gives it. */
export interface Rays {
  start: Int32Array;
  depth: Float32Array;
}
/** A stretch of a ray, from where to where. */
export type Span = [number, number];
/** From where to where a ray is inside a part. A surface that is not closed is as deep as it reaches; with `sure` nothing is said about it. */
export function inside(rays: Rays, c: number, sure = false): Span[] {
  const { start, depth } = rays;
  const [from, to] = [start[c]!, start[c + 1]!];
  if ((to - from) % 2) {
    return sure ? [] : [[depth[from]!, depth[to - 1]!]];
  }
  const out: Span[] = [];
  for (let k = from; k < to; k += 2) {
    out.push([depth[k]!, depth[k + 1]!]);
  }
  return out;
}
/** What is left of a stretch where none of the others is; those come the nearest first. */
export function without([a, z]: Span, others: readonly (readonly [number, number])[]): Span[] {
  const left: Span[] = [];
  let at = a;
  for (const [oa, oz] of others) {
    if (oa > at && at < z) {
      left.push([at, Math.min(z, oa)]);
    }
    at = Math.max(at, oz);
  }
  if (at < z) {
    left.push([at, z]);
  }
  return left;
}

const LEVELS = 256;
/** No wall to tell from; -1 is a wall that is not in the other part. */
const UNKNOWN = -2;
/**
 * The drilled hole for a round part, seen along its axis, where the model of the other one is solid. A hollow part, such as a wall
 * plug or a sleeve, then has the other's material in its bore, but a drill leaves no core. That is so at every height where all of
 * its wall lies in the other's material; a cap on a post has its wall outside, and there the post is really in its way.
 * What lies between two turns of a thread is not in its way either: it winds past, and ribs squeeze past. `thread` is how many cells
 * the turns reach from the axis, so that this is not said of what lies between a head and a flange.
 * `barbed`: what stands out beyond the turns on less than half of a ring is a barb. It bends in, so nothing is in its way.
 * `up` is how much higher the part stands than its rays say. The answer is what the hole takes of each ray.
 */
export function bored(
  mine: Rays,
  theirs: Rays,
  W: number,
  H: number,
  thread: number,
  up = 0,
  barbed = false,
): (c: number) => Span[] {
  const none = () => [];
  const { depth } = mine;
  const [low, high] = [
    depth.reduce((a, z) => Math.min(a, z), Infinity),
    depth.reduce((a, z) => Math.max(a, z), -Infinity),
  ];
  if (!(high > low)) {
    return none;
  }
  const step = (high - low) / LEVELS;
  const ringOf = (c: number) => Math.floor(Math.hypot((c % W) - (W - 1) / 2, Math.floor(c / W) - (H - 1) / 2));
  const rings = Math.ceil(Math.hypot(W, H) / 2) + 1;
  const all = new Uint32Array(rings);
  const wall = new Uint32Array(rings * LEVELS);
  const sunk = new Uint32Array(rings * LEVELS);
  const count = (into: Uint32Array, ring: number, [a, z]: Span) => {
    const end = Math.min(LEVELS, Math.ceil((z - low) / step - 0.5));
    for (let k = Math.max(0, Math.ceil((a - low) / step - 0.5)); k < end; k++) {
      into[ring * LEVELS + k]!++;
    }
  };
  for (let c = 0; c < W * H; c++) {
    const ring = ringOf(c);
    all[ring]!++;
    const others = inside(theirs, c, true);
    for (const [a, z] of inside(mine, c, true)) {
      count(wall, ring, [a, z]);
      for (const [oa, oz] of others) {
        count(sunk, ring, [Math.max(a, oa - up), Math.min(z, oz - up)]);
      }
    }
  }
  // How far out the hole reaches at every height: to the outermost ring of the wall, if all of the wall is in the other part.
  const reach = Array.from({ length: LEVELS }, (_, k) => {
    let most = UNKNOWN;
    for (let r = 0; r < rings; r++) {
      const own = wall[r * LEVELS + k]!;
      // Half a ring is enough: a plug has slits.
      if (own && own >= 0.5 * all[r]!) {
        if (sunk[r * LEVELS + k]! < 0.9 * own) {
          return -1;
        }
        most = r;
      }
    }
    return most;
  });
  // Where windows leave too little of the wall to tell, the hole goes on from below to above: a drill leaves no skin in between.
  for (let k = 0, known = -1; k < LEVELS; k++) {
    if (reach[k] !== UNKNOWN) {
      if (known >= 0) {
        reach.fill(Math.min(reach[known]!, reach[k]!), known + 1, k);
      }
      known = k;
    }
  }
  const known = new Map<number, Span[]>();
  const core = (c: number): Span[] => {
    const ring = ringOf(c);
    let out = known.get(ring);
    if (!out) {
      known.set(ring, (out = []));
      for (let k = 0; k < LEVELS; k++) {
        if (reach[k]! < ring) {
          continue;
        }
        const [a, z] = [low + k * step + up, low + (k + 1) * step + up];
        const last = out.at(-1);
        if (last && a - last[1] < step / 2) {
          last[1] = z;
        } else {
          out.push([a, z]);
        }
      }
    }
    return out;
  };
  if (!thread) {
    return core;
  }
  const isBarb = (ring: number, [a, z]: Span) => {
    const k = Math.min(LEVELS - 1, Math.floor(((a + z) / 2 - low) / step));
    return wall[ring * LEVELS + k]! < 0.5 * all[ring]!;
  };
  return (c) => {
    if (barbed && ringOf(c) > thread && inside(mine, c, true).some((s) => isBarb(ringOf(c), s))) {
      return [[-Infinity, Infinity]];
    }
    const own = ringOf(c) <= thread ? inside(mine, c, true) : [];
    const turns: Span[] = own.length > 1 ? [[own[0]![0] + up, own.at(-1)![1] + up]] : [];
    return [...core(c), ...turns].sort((a, b) => a[0] - b[0]);
  };
}
