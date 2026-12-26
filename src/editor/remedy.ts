/** What to do about a hint: one change that solves it, tried out before it is offered, or a sentence that says how. */
import type { Doubt } from "./check.js";
import { makeSheet } from "./cutting.js";
import type { Edit } from "./history.js";
import { times, unit, wayOf, type Member, type V } from "./moves.js";
import { listed } from "./shown.js";
import { movePart, movePlace, type Outcome } from "./steps.js";
import { setWay, sideOf, SIDES } from "./ways.js";
import type { Work } from "./work.js";

export interface Remedy {
  /** Why it is so. */
  why: string;
  /** What to do by hand; empty where `act` does it. */
  hand: string;
  act: { label: string; edit: Edit /** The step in which one sees the result. */; step: number } | null;
}
const text = (out: Outcome | { text: string }): string | null => ("no" in out ? null : out.text);

export function remedyFor(work: Work, d: Doubt): Remedy {
  const by = listed([...new Set(d.by.map((n) => work.name(n)))], 3);
  const verb = new Set(d.by.map((n) => work.name(n))).size > 1 ? ["are", "come"] : ["is", "comes"];
  const moves = work.members(d.step);
  const member = moves.find((m) => m.what && d.parts.some((p) => m.what === p));
  const name = member?.what ? work.name(member.what) : "";
  if (d.kind === "blocked") {
    const act = member ? (otherSide(work, d, member) ?? earlier(work, d, member)) : null;
    return {
      why: `${by} ${verb[0]} in the way.`,
      hand: `Change its movement in the picture. Or move ${name} to an earlier step.`,
      act,
    };
  }
  if (d.kind === "floats") {
    const later = d.later!;
    return {
      why: `${by} ${verb[1]} only in step ${later + 1}.`,
      hand: `Move ${d.parts.length > 1 ? "these parts" : "this part"} to step ${later + 1}. Or bring ${by} earlier.`,
      act: member && d.parts.every((p) => work.room.own(member.what!).includes(p)) ? holdFirst(work, d, member) : null,
    };
  }
  if (d.kind === "jumps") {
    return { why: "It stays in place from the step before.", hand: "Remove the part from this step.", act: null };
  }
  if (d.kind === "apart") {
    const next = makeSheet(work, d).find((t) => solves(work, t, [d.step]));
    return {
      why: `The reader sees ${listed([...new Set([...d.by, ...d.parts].map((n) => work.name(n)))], 3)} as separate parts from the first page on.`,
      hand: "Name them together under groups in guide.json.",
      act: next ? { label: "Make them one sheet", edit: { text: next }, step: d.step } : null,
    };
  }
  return { why: "The reader does not see where to put it.", hand: "", act: null };
}

/** The part comes from another side: the opposite one first. */
function otherSide(work: Work, d: Doubt, member: Member): Remedy["act"] {
  const way = wayOf(member.track);
  if (!("stages" in way) || way.stages.length > 1 || way.stages[0]!.turns) {
    return null;
  }
  const [stage] = way.stages;
  const far = Math.hypot(...stage!.by);
  const back = unit(stage!.by);
  const now = sideOf(times(back, -1));
  const order = [sideOf(back).key, "above", "front", "right", "left", "back", "below"];
  for (const key of new Set(order)) {
    const side = SIDES.find((s) => s.key === key)!;
    if (side.key === now.key) {
      continue;
    }
    const by = times(side.d as V, -far);
    const next = setWay(work.text, d.step, member.move, member.nth, [{ by }], true, work.room);
    if (solves(work, next, [d.step])) {
      return { label: `Move ${work.name(member.what!)} in from ${side.from}`, edit: { text: next }, step: d.step };
    }
  }
  return null;
}

/** The part goes in before what is in its way. */
function earlier(work: Work, d: Doubt, member: Member): Remedy["act"] {
  const of = (step: number) =>
    work.members(step).findIndex((m) => m.what && d.by.some((n) => work.room.own(m.what!).includes(n)));
  const at = work.steps.findIndex((_, i) => i <= d.step && of(i) >= 0);
  if (at < 0) {
    return null;
  }
  const { move } = work.members(at)[of(at)]!;
  const label = `Put ${work.name(member.what!)} in before ${work.name(d.by[0]!)}`;
  let next: string | null;
  if (at === d.step) {
    next = move < member.move ? text(movePlace(work.text, d.step, member.move, move)) : null;
  } else {
    const out = text(movePart(work.text, d.step, member.move, null, at));
    next = out && text(movePlace(out, at, work.steps[at]!.moves!.length, move));
  }
  return next && solves(work, next, [at, d.step]) ? { label, edit: { text: next }, step: at } : null;
}

/** The part goes to the step that brings what holds it, and comes after that. */
function holdFirst(work: Work, d: Doubt, member: Member): Remedy["act"] {
  const later = d.later!;
  const holds = work.members(later).findLast((m) => m.what && d.by.some((n) => work.room.own(m.what!).includes(n)));
  const out = holds && text(movePart(work.text, d.step, member.move, null, later));
  // It comes first in that step, so what holds it is one place further on.
  const next = out && text(movePlace(out, later, 0, holds.move + 1));
  return next && solves(work, next, [d.step, later])
    ? { label: `Move ${work.name(member.what!)} to step ${later + 1}`, edit: { text: next }, step: later }
    : null;
}

/** Whether these steps are without a hint after a change. */
const solves = (work: Work, next: string, steps: number[]): boolean =>
  steps.every((step) => work.tried(next, step)?.length === 0);
