/** What is turned over on the table is taken up for it: how high, so that nothing of it goes through the table. */
import { type Matrix4, Vector3 } from "three";
import { angle, axisOf, type Stretch, type Timeline } from "./timeline.js";

/** From how many degrees on something is turned over, and not only tipped. */
const OVER = 120;
/** How far its axis may stand off the level, as the sine. */
const LEVEL = 0.3;
/** How much higher than it has to be, so that it does not scrape along. */
const AIR = 1.15;
/** How much of the model's radius it goes through the table before that counts. */
const LEAST = 0.02;
const LOOKS = 16;

/** Lifts what is turned over by itself, with nothing else in the picture. `points` gives the corners of a finished part, three numbers each. */
export function lift(timeline: Timeline, size: number, points: (name: string) => ArrayLike<number>): void {
  const lowest = (names: string[], stands: Map<string, Matrix4>) => {
    let low = Infinity;
    for (const name of names) {
      const { elements: e } = stands.get(name)!;
      const [x, y, z, w] = [e[2]!, e[6]!, e[10]!, e[14]!];
      const all = points(name);
      for (let i = 0; i < all.length; i += 3) {
        low = Math.min(low, x * all[i]! + y * all[i + 1]! + z * all[i + 2]! + w);
      }
    }
    return low;
  };
  timeline.steps.forEach((step, index) => {
    for (const run of step.runs) {
      const way = run.ways[0];
      const s: Stretch | undefined = way?.stretches[0];
      if (!way || run.ways.length > 1 || way.stretches.length > 1 || !s || s.bends || Math.abs(angle(s)) < OVER) {
        continue;
      }
      const names = timeline.members(way.what);
      const own = new Set(names);
      const carrier = timeline.carrier(index, run.from, way.what);
      const axis = axisOf(s).clone().transformDirection(carrier);
      if (Math.abs(axis.z) > LEVEL || [...step.visible].some((n) => !own.has(n))) {
        continue;
      }
      const at = (k: number) => lowest(names, timeline.matrices(index, run.from + timeline.reached(s, k), own));
      const [first, last] = [at(0), at(1)];
      let high = 0;
      for (let i = 1; i < LOOKS; i++) {
        const k = i / LOOKS;
        high = Math.max(high, (first + (last - first) * k - at(k)) / Math.sin(Math.PI * k));
      }
      if (high > LEAST * size) {
        s.lift = new Vector3(0, 0, high * AIR).transformDirection(carrier.clone().invert()).multiplyScalar(high * AIR);
      }
    }
  });
}
