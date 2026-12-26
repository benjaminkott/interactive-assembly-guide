/** What stands where when a step begins and when it ends, and whether one step goes on where the last one stopped. */
import type { Guide } from "../format.js";
import type { Stand, StepPlan, Timeline } from "../timeline.js";
import type { Work } from "./work.js";

/** Whether two places are the same, for the eye. */
export const alike = (a: Stand, b: Stand): boolean =>
  a.bent?.a === b.bent?.a && a.elements.every((x, i) => Math.abs(x - b.elements[i]!) < 1e-2);

/** What a step cuts off and nobody needs any more: it is gone when the step ends. */
export const wasteOf = (plan: StepPlan, timeline: Timeline): Set<string> =>
  new Set(plan.runs.flatMap((r) => (r.waste ? r.ways.flatMap((w) => timeline.members(w.what)) : [])));

export interface Follows {
  /** Parts that the step brings, and the last one did not have. */
  fresh: string[];
  /** Parts of the last step that are not seen here. */
  gone: string[];
  /** Parts that lie somewhere else than the last step left them. */
  moved: string[];
}
const known = new WeakMap<Timeline, Map<number, Follows | null>>();
/** How the beginning of a step differs from the end of the one before; null for the first step. A timeline never changes, so it is worked out once. */
export function follows(timeline: Timeline, i: number): Follows | null {
  const own = known.get(timeline) ?? new Map<number, Follows | null>();
  known.set(timeline, own);
  if (!own.has(i)) {
    own.set(i, differs(timeline, i));
  }
  return own.get(i)!;
}
function differs(timeline: Timeline, i: number): Follows | null {
  const before = i > 0 ? timeline.steps[i - 1] : undefined;
  const own = timeline.steps[i];
  if (!before || !own) {
    return null;
  }
  const [was, now] = [timeline.matrices(i - 1, Infinity), timeline.matrices(i, 0)];
  const waste = wasteOf(before, timeline);
  const left = new Set(before.ahead ? [] : [...before.visible].filter((n) => !waste.has(n)));
  return {
    fresh: [...own.visible].filter((n) => !left.has(n)),
    gone: [...left].filter((n) => !own.visible.has(n)),
    moved: [...own.visible].filter((n) => left.has(n) && !alike(was.get(n)!, now.get(n)!)),
  };
}
/** The last step's end is this step's beginning, but for what is new. */
export const goesOn = (f: Follows | null): boolean => f !== null && !f.gone.length && !f.moved.length;

/** What a picture of a step shows, as a short text: as long as it stays the same, the picture does too. */
export function lookOf({ guide, timeline }: { guide: Guide; timeline: Timeline }, i: number, kind: string): string {
  const { visible, cues, runs } = timeline.steps[i]!;
  // The beginning and the end share a frame, so each depends on both.
  const both = [timeline.matrices(i, 0), timeline.matrices(i, Infinity)];
  const { turn, tilt } = cues[0]!.view;
  let h = 5381;
  const add = (x: number) => {
    h = ((h * 33) ^ (Math.round(x * 100) | 0)) >>> 0;
  };
  for (const n of visible) {
    for (const c of n) {
      add(c.charCodeAt(0));
    }
    for (const poses of both) {
      const m = poses.get(n)!;
      m.elements.forEach(add);
      add(m.bent ? 1 : 0);
    }
  }
  const wires = runs.filter((r) => r.wiring).length;
  const colors = [...visible].map((n) => guide.parts?.[n]?.color ?? "").join();
  return `${kind} ${turn} ${tilt} ${wires} ${h.toString(36)} ${guide.steps[i]?.through ?? ""} ${colors}`;
}

/** The words below “Start”: a person sees whether it is what the step before has left. */
export function beginsAs(work: Work, at: number): string {
  const { timeline } = work.plan;
  const f = follows(timeline, at);
  if (!f) {
    return "The parts are ready";
  }
  const no = (work.shown.from[at - 1] ?? 0) + 1;
  if (f.gone.length) {
    return `Without some parts of step ${no}`;
  }
  return f.moved.length ? "Some parts have a new position" : `Step ${no} ended here`;
}
/** The words below “End”. */
export function endsAs(work: Work, at: number): string {
  const next = at + 1 < work.shown.from.length ? follows(work.plan.timeline, at + 1) : undefined;
  if (next === undefined) {
    return "The guide ends here";
  }
  return goesOn(next) ? "The next step starts here" : "The next step starts differently";
}
