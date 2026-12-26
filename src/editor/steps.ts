/** What can be done to the steps: another order, two made one, one made two, a new one, and parts that go to another step. */
import type { GuideText, WrittenGuide } from "../format.js";
import { say } from "../format.js";
import { alike, both, boundsAt, joinBounds, reachOf, reachOfPart, within, type Bound } from "./bounds.js";
import type { Edit } from "./history.js";
import { membersOf, partsIn, wayOnly, type Member, type V, type WrittenMove, type WrittenStep } from "./moves.js";
import { settleShows } from "./shows.js";
import { append, drop, find, guideOf, insert, move, pieceOf, remove, set, type Piece } from "./text.js";

/** A change of the steps; `note` is what the person should hear about it. */
export interface Done extends Edit {
  text: string;
  from: (number | null)[];
  note?: string;
}
/** Or why it is not done. */
export type Outcome = Done | { no: string };

const same = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const settled = (before: WrittenGuide, text: string, from: (number | null)[], note?: string): Done => ({
  text: settleShows(before, text, from),
  from,
  ...(note && { note }),
});

/** Where a step stands after another one went from `from` to `to`. */
export function reorder(n: number, from: number, to: number): number[] {
  const all = same(n);
  all.splice(to, 0, ...all.splice(from, 1));
  return all;
}
export function moveStep(text: string, from: number, to: number): Outcome {
  const guide = guideOf(text);
  if (from === to) {
    return { text, from: same(guide.steps.length) };
  }
  if (guide.steps[from]?.chapter !== undefined || (to === 0 && guide.steps[0]!.chapter !== undefined)) {
    // The first step begins the chapter, whichever it is.
    return moveChapterStart(text, guide, from, to);
  }
  return settled(guide, move(text, ["steps"], from, to), reorder(guide.steps.length, from, to));
}
function moveChapterStart(text: string, guide: WrittenGuide, from: number, to: number): Outcome {
  const order = reorder(guide.steps.length, from, to);
  const begins = (i: number) => guide.steps[i]?.chapter !== undefined;
  let next = text;
  if (begins(from)) {
    const heir = from + 1;
    if (heir >= guide.steps.length || begins(heir)) {
      return { no: "This is the only step of its chapter. Add another step to the chapter first." };
    }
    next = handOver(next, from, heir);
  }
  if (to === 0) {
    next = handOver(next, 0, from);
  }
  return settled(guide, move(next, ["steps"], from, to), order);
}
/** Gives the beginning of a chapter to another step. */
function handOver(text: string, from: number, to: number): string {
  const { chapter } = guideOf(text).steps[from]!;
  return chapter === undefined
    ? text
    : set(remove(text, ["steps", from, "chapter"]), ["steps", to, "chapter"], chapter);
}

/** A new step after `after`, with nothing in it yet; at the very beginning for -1. */
export function addStep(text: string, after: number, title: string): Done {
  const guide = guideOf(text);
  const show = guide.steps[after]?.show;
  const from: (number | null)[] = same(guide.steps.length);
  from.splice(after + 1, 0, null);
  let next = insert(text, ["steps"], after + 1, [{ value: { title, ...(show && { show }) } }]);
  if (after < 0) {
    next = handOver(next, 1, 0);
  }
  return { text: next, from };
}

/** The step goes, and with it the parts it brings: they are in no step then. */
export function removeStep(text: string, at: number): Outcome {
  const guide = guideOf(text);
  if (guide.steps.length < 2) {
    return { no: "A guide needs at least one step." };
  }
  const follows = guide.steps[at + 1];
  const next = follows && follows.chapter === undefined ? handOver(text, at, at + 1) : text;
  return settled(
    guide,
    remove(next, ["steps", at]),
    same(guide.steps.length).filter((i) => i !== at),
  );
}

const langs = (t: GuideText | undefined): string[] => (t && typeof t === "object" ? Object.keys(t) : []);
/** Two texts as one, in every language they have. */
export function joinTexts(a: GuideText | undefined, b: GuideText | undefined): GuideText | undefined {
  const all = [...new Set([...langs(a), ...langs(b)])];
  const both = (language: string) => [say(a, language), say(b, language)].filter(Boolean).join(" ");
  return all.length ? Object.fromEntries(all.map((l) => [l, both(l)])) : both("en") || undefined;
}
const bounds = (step: WrittenStep) => JSON.stringify([step.for ?? null, step.not ?? null]);

/** Makes a step a part of the one before it: what it brings comes after what that one brings. */
export function joinStep(text: string, at: number): Outcome {
  const guide = guideOf(text);
  const [before, own] = [guide.steps[at - 1], guide.steps[at]];
  if (!before || !own) {
    return { no: "There is no step before this one." };
  }
  if (bounds(before) !== bounds(own)) {
    return { no: "The two steps are for different sizes or choices." };
  }
  const moved = new Set((before.moves ?? []).flatMap((m, i) => membersOf(m, 0, i)).map((m) => m.what));
  if (Object.keys(own.set ?? {}).some((n) => moved.has(n) || Object.hasOwn(before.set ?? {}, n))) {
    return { no: "The step before leaves a part in a different place than this step needs." };
  }
  const alone = own.chapter !== undefined && (guide.steps[at + 1]?.chapter !== undefined || !guide.steps[at + 1]);
  if (alone) {
    return { no: "This is the only step of its chapter. Delete the chapter in guide.json first." };
  }
  const lost: string[] = [];
  let next = own.chapter === undefined ? text : handOver(text, at, at + 1);
  const into = (key: string) => ["steps", at - 1, key];
  for (const [key, value] of Object.entries(own)) {
    if (["title", "text", "chapter", "for", "not", "show", "view"].includes(key)) {
      continue;
    }
    const there = (before as Record<string, unknown>)[key];
    const list = find(next, ["steps", at, key])?.items;
    if (there === undefined) {
      next = set(next, into(key), value);
    } else if (list && Array.isArray(there)) {
      const known = new Set(there.map((x) => JSON.stringify(x)));
      const fresh = list.flatMap((_, i): Piece[] =>
        key !== "moves" && known.has(JSON.stringify((value as unknown[])[i]))
          ? []
          : [pieceOf(next, ["steps", at, key, i])],
      );
      next = append(next, into(key), fresh);
    } else if (key === "set") {
      next = set(next, into(key), { ...(there as object), ...(value as object) });
    } else if (JSON.stringify(there) !== JSON.stringify(value)) {
      lost.push(key === "id" ? `the name “${value}” in its web address` : `“${key}”`);
    }
  }
  const words = joinTexts(before.text, own.text);
  if (words !== undefined) {
    next = set(next, into("text"), words);
  }
  if (own.view) {
    const first = before.moves?.length ?? 0;
    if (own.moves?.length) {
      next = own.moves[0]!.view ? next : set(next, [...into("moves"), first, "view"], own.view);
    } else {
      lost.push("its view");
    }
  }
  // Where the first one does not say what is seen, it shows all there was, and that has what the second one shows.
  if (before.show && own.show) {
    next = set(next, into("show"), [...new Set([...before.show, ...own.show])]);
  }
  const from = same(guide.steps.length).filter((i) => i !== at);
  const note = lost.length ? `The joined step does not keep: ${lost.join(", ")}.` : undefined;
  return settled(guide, remove(next, ["steps", at]), from, note);
}

/** Makes a step of its own out of what comes from move `m` on. The words stay with the first one. */
export function splitStep(text: string, at: number, m: number, title: string): Outcome {
  const guide = guideOf(text);
  const own = guide.steps[at]!;
  const moves = own.moves ?? [];
  if (m < 1 || m >= moves.length) {
    return { no: "Both steps need at least one movement." };
  }
  const later = new Set(moves.slice(m).flatMap((x, i) => membersOf(x, 0, i).map((y) => y.what)));
  const earlier = new Set(moves.slice(0, m).flatMap((x, i) => membersOf(x, 0, i).map((y) => y.what)));
  const goes = (name: string) => later.has(name) && !earlier.has(name);
  const marks = own.marks?.filter((x) => goes(x.on)) ?? [];
  const value: Record<string, unknown> = {
    title,
    ...(own.for && { for: own.for }),
    ...(own.not && { not: own.not }),
    ...(own.show && { show: own.show }),
    ...(own.through && { through: own.through }),
    ...(marks.length && { marks }),
    moves: [],
  };
  let next = insert(text, ["steps"], at + 1, [{ value }]);
  const pieces = moves.slice(m).map((_, i) => pieceOf(text, ["steps", at, "moves", m + i]));
  next = append(next, ["steps", at + 1, "moves"], pieces);
  for (let i = moves.length - 1; i >= m; i--) {
    next = remove(next, ["steps", at, "moves", i]);
  }
  for (let i = (own.marks?.length ?? 0) - 1; i >= 0; i--) {
    if (goes(own.marks![i]!.on)) {
      next = drop(next, ["steps", at, "marks", i]);
    }
  }
  if (own.show) {
    // What only comes in the second step is not seen in the first one.
    const list = own.show.filter((name) => !goes(name));
    next = list.length ? set(next, ["steps", at, "show"], list) : remove(next, ["steps", at, "show"]);
  }
  const from: (number | null)[] = same(guide.steps.length);
  from.splice(at + 1, 0, null);
  return settled(guide, next, from);
}

// ── Parts ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Takes one part out of its move, or the whole move for `nth` null. Gives what the other step gets. */
function takeOut(text: string, step: number, m: number, nth: number | null): { text: string; moves: Piece[] } {
  const own = guideOf(text).steps[step]!.moves![m]!;
  const path = ["steps", step, "moves", m];
  const all = membersOf(own, step, m);
  if (nth === null || all.length === 1) {
    const piece = pieceOf(text, path);
    return { text: drop(text, path), moves: [piece] };
  }
  const { what, wire, from, legs, path: way, bend, with: beside, again, cut, ...rest } = own;
  const { end, glue } = rest;
  const it = all[nth]!;
  // Drops and lines of glue are for all of the move, so they stay with it.
  const { at, line, ...plain } = glue ?? {};
  const taken = {
    ...(own.for && { for: own.for }),
    ...(own.not && { not: own.not }),
    ...trackOf(it),
    // Only the first one is cut off, so the cut goes where it goes.
    ...(nth === 0 && cut !== undefined && { cut }),
    ...(end !== undefined && { end }),
    ...(glue && Object.keys(plain).length > 0 && { glue: plain }),
  };
  let next: string;
  if (nth > 0) {
    next = drop(text, it.path);
  } else {
    const heir = all[1]!;
    const [w, a] = beside?.length ? [beside.slice(1), again] : [undefined, again!.slice(1)];
    // Those that went the first one's way by their names alone go on doing so.
    const others = heir.alone
      ? a
      : a?.map((t) => (typeof t === "string" ? trackOf(all.find((x) => x.alone && x.what === t)!) : t));
    next = set(text, path, {
      ...(own.for && { for: own.for }),
      ...(own.not && { not: own.not }),
      ...trackOf(heir),
      ...(w?.length && { with: w }),
      ...(others?.length && { again: others }),
      ...without(rest, "for", "not"),
    });
  }
  return { text: next, moves: [{ value: taken }] };
}
const without = (own: object, ...keys: string[]) =>
  Object.fromEntries(Object.entries(own).filter(([k]) => !keys.includes(k)));
/** A part with its own way, as `with` has it. What else is said about it, such as a camera, stays. */
const trackOf = (it: Member): Record<string, unknown> =>
  it.alone
    ? { what: it.what, ...wayOnly(it.track) }
    : it.nth
      ? { ...it.track }
      : { what: it.what, ...wayOnly(it.track) };

/** Gives a part, or all of its move, to another step: last there when that comes earlier, first when it comes later. */
export function movePart(text: string, step: number, m: number, nth: number | null, to: number): Outcome {
  const guide = guideOf(text);
  const own = guide.steps[step]!.moves![m]!;
  if (nth === 0 && own.wire && membersOf(own, step, m).length > 1) {
    return { no: "The first wire of a movement cannot go to another step alone. Move its wires together." };
  }
  const bound = boundIn(guide, step, m, nth, to);
  if ("no" in bound) {
    return bound;
  }
  const out = takeOut(text, step, m, nth);
  const path = ["steps", to, "moves"];
  const at = to < step ? (guide.steps[to]!.moves?.length ?? 0) : 0;
  let next = find(out.text, path)
    ? insert(out.text, path, at, out.moves)
    : append(set(out.text, path, []), path, out.moves);
  for (const key of ["for", "not"] as const) {
    const names = bound[key];
    if (names) {
      next = set(next, [...path, at, key], names);
    } else if (own[key]) {
      next = remove(next, [...path, at, key]);
    }
  }
  const done = settled(guide, next, same(guide.steps.length));
  const early = seenElsewhere(guide, guideOf(done.text), step, m, nth);
  return early === null
    ? done
    : {
        no: `Step ${early + 1} lists what is seen in it for all its sizes and choices, so the part would be seen where it does not come.`,
      };
}
/** The parts that go, and where each of them is there at all. What has no name, such as a cable, is there everywhere. */
function goingParts(guide: WrittenGuide, step: number, m: number, nth: number | null) {
  const all = membersOf(guide.steps[step]!.moves![m]!, step, m).filter((_, i) => nth === null || i === nth);
  const names = partsIn(
    guide,
    all.flatMap((x) => x.what ?? []),
  );
  return names.map((name) => ({ name, there: reachOfPart(guide, name) }));
}
/** What a movement has to be bound to in another step, so that it is there for the same sizes and choices as before. */
function boundIn(guide: WrittenGuide, step: number, m: number, nth: number | null, to: number): Bound | { no: string } {
  const own = guide.steps[step]!.moves![m]!;
  const [before, after] = [boundsAt(guide, step), boundsAt(guide, to)];
  const goal = reachOf(guide, [...before, own]);
  const around = reachOf(guide, after);
  const parts = goingParts(guide, step, m, nth).map((p) => p.there);
  const there = parts.length ? parts : [reachOf(guide, [])];
  if (!there.every((p) => within(both(goal, p), around))) {
    return { no: `Step ${to + 1} is not there for every size and choice that has this part now.` };
  }
  const says = (b: Bound) => there.every((p) => alike(both(reachOf(guide, [...after, b]), p), both(goal, p)));
  if (says(own)) {
    return { for: own.for, not: own.not };
  }
  const more = before.filter((b) => !within(around, reachOf(guide, [b])));
  const joined = joinBounds(guide, [...more, own]);
  return says(joined)
    ? joined
    : { no: "The sizes and choices this part is for cannot be written at its movement in the other step." };
}
/** A list of what is seen has no sizes. The first step whose list has a part now for a size or choice it did not come in; null for none. */
function seenElsewhere(
  before: WrittenGuide,
  after: WrittenGuide,
  step: number,
  m: number,
  nth: number | null,
): number | null {
  const lists = (g: WrittenGuide) => g.steps.map((s) => new Set(partsIn(g, s.show ?? [])));
  const [was, now] = [lists(before), lists(after)];
  const around = before.steps.map((_, i) => reachOf(before, boundsAt(before, i)));
  const goal = both(around[step]!, reachOf(before, [before.steps[step]!.moves![m]!]));
  const parts = goingParts(before, step, m, nth);
  const wrong = now.findIndex((list, i) =>
    parts.some(({ name, there }) => {
      const seen = both(around[i]!, there);
      return (
        list.has(name) &&
        !was[i]!.has(name) &&
        !within(seen, goal) &&
        !around.some((r, k) => was[k]!.has(name) && within(seen, r))
      );
    }),
  );
  return wrong < 0 ? null : wrong;
}
/** Takes a part out of its step; it is in no step then. */
export function removePart(text: string, step: number, m: number, nth: number | null): Outcome {
  const guide = guideOf(text);
  return settled(guide, takeOut(text, step, m, nth).text, same(guide.steps.length));
}
/** Lets something come in with a step, after what it has, or before all of it. */
export function addPart(text: string, step: number, what: string, from: V, first = false): Outcome {
  const guide = guideOf(text);
  const path = ["steps", step, "moves"];
  const value: Partial<WrittenMove> = { what, from };
  const next = find(text, path)
    ? insert(text, path, first ? 0 : (guide.steps[step]!.moves?.length ?? 0), [{ value }])
    : set(text, path, [value]);
  return settled(guide, next, same(guide.steps.length));
}
/** Another order of what comes in one step. */
export function movePlace(text: string, step: number, from: number, to: number): Done {
  const guide = guideOf(text);
  return { text: move(text, ["steps", step, "moves"], from, to), from: same(guide.steps.length) };
}
