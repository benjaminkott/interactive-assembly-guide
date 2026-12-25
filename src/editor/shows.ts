/**
 * A step may say what is seen in it. When steps change places, or parts change steps, those lists have to follow: a part
 * is seen from the step on that brings it, and never before.
 */
import type { WrittenGuide } from "../format.js";
import { movedIn, partsIn } from "./moves.js";
import { append, remove, set, valueOf } from "./text.js";

interface Seen {
  /** The parts every step shows, and those it moves. */
  shown: Set<string>[];
  moved: Set<string>[];
  /** Where each part is seen first, and whether it moves there. */
  first: Map<string, { step: number; moves: boolean }>;
}
export function seenIn(guide: WrittenGuide): Seen {
  const out: Seen = { shown: [], moved: [], first: new Map() };
  const seen = new Set<string>();
  guide.steps.forEach((step, i) => {
    const moved = movedIn(guide, step);
    const shown = step.show ? new Set(partsIn(guide, step.show)) : new Set([...seen, ...moved]);
    for (const n of shown) {
      seen.add(n);
      if (!out.first.has(n)) {
        out.first.set(n, { step: i, moves: moved.has(n) });
      }
    }
    out.shown.push(shown);
    out.moved.push(moved);
  });
  return out;
}

/** Brings the lists of a changed guide in line. `from` says which step each one was before. */
export function settleShows(before: WrittenGuide, text: string, from: (number | null)[]): string {
  const after = valueOf(text) as WrittenGuide;
  const was = seenIn(before);
  const { moved } = seenIn(after);
  const comes = new Map<string, number>();
  for (const [name, { moves }] of was.first) {
    const by = moved.findIndex((own) => own.has(name));
    // What no move brings is there from the first step on that names it.
    const named = moves ? -1 : after.steps.findIndex((s) => s.show && partsIn(after, s.show).includes(name));
    const all = [by, named].filter((i) => i >= 0);
    comes.set(name, all.length ? Math.min(...all) : Infinity);
  }
  after.steps.forEach((step, i) => {
    if (!step.show) {
      return;
    }
    const old = from[i] ?? null;
    const shown = new Set(partsIn(after, step.show));
    const early = (name: string) =>
      (comes.get(name) ?? 0) > i && !moved[i]!.has(name) && (old === null || was.first.get(name)!.step <= old);
    const list = step.show.flatMap((name) => {
      const own = partsIn(after, [name]);
      return own.some(early) ? own.filter((n) => !early(n)) : [name];
    });
    const more = [...comes].flatMap(([name, at]) => {
      const first = was.first.get(name)!.step;
      const near =
        old !== null && at <= i && first > old && [...was.shown[first]!].some((n) => n !== name && shown.has(n));
      return near && !shown.has(name) && !moved[i]!.has(name) ? [name] : [];
    });
    const brings = (step.moves ?? [])
      .flatMap((m) => [m, ...(m.with ?? []), ...(m.again ?? [])])
      .flatMap((t) => (typeof t === "string" ? t : (t.what ?? [])))
      .filter((name) => partsIn(after, [name]).some((n) => !shown.has(n)));
    text = writeList(text, ["steps", i, "show"], step.show, [...new Set([...list, ...more, ...brings])]);
  });
  return text;
}

/** Writes a list of names with as little change as it can. */
export function writeList(text: string, path: (string | number)[], old: string[], names: string[]): string {
  if (old.join("\n") === names.join("\n")) {
    return text;
  }
  if (!names.length) {
    return remove(text, path);
  }
  const kept = old.filter((n) => names.includes(n));
  const more = names.filter((n) => !old.includes(n));
  if (!kept.length) {
    return set(text, path, names);
  }
  for (let i = old.length - 1; i >= 0; i--) {
    if (!names.includes(old[i]!)) {
      text = remove(text, [...path, i]);
    }
  }
  return append(
    text,
    path,
    more.map((value) => ({ value })),
  );
}
