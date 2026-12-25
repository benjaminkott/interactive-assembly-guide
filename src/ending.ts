/** When what happens at the end, in seconds: the parts leave the table, the product is lit, what shows it in use comes, and it turns once. */
import type { View } from "./format.js";

/** How the parts on the table are seen: from the front, from well above. */
export const TABLE: View = { turn: 0, tilt: 52 };
/** Where the finished product is seen from, when the guide does not say. */
export const FINISHED: View = { turn: 30, tilt: 18 };

/** How the product stands on the page with the chapters. */
export const CONTENTS: View = { turn: 30, tilt: 22 };

/** The parts lie there for a moment, then each flies for `each`; the last one leaves `spread` after the first. */
export const GATHER = { from: 0.7, each: 1.3, spread: 1.5 };
export const TOGETHER = GATHER.from + GATHER.each + GATHER.spread;
/** The camera leaves the table while the first parts are on their way. */
export const LOOK_UP = GATHER.from + 0.4;
/** The product lights up and dies down again. */
export const LIT = 0.7;
/** What is added comes after the light, and is there after this long. */
export const ADDED = { from: TOGETHER + LIT, each: 0.7 };
const ROUND = 16;

export const turnsFrom = (adds: boolean): number => (adds ? ADDED.from + ADDED.each + 0.3 : TOGETHER + LIT);
export const endLength = (adds: boolean): number => turnsFrom(adds) + ROUND;

/** How far round the product has gone, in radians. It begins and ends slowly and never stands still between. */
export function turnedBy(time: number, adds: boolean): number {
  const share = Math.min(1, Math.max(0, (time - turnsFrom(adds)) / ROUND));
  return 2 * Math.PI * (0.65 * share + 0.35 * share * share * (3 - 2 * share));
}
