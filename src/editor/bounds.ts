/** For which sizes and choices something of a guide is there, worked out so that it can be the same in another place. */
import { chapterOf, type WrittenGuide } from "../format.js";
import { matches, partsOf, settle, waysOf } from "../variant.js";

export interface Bound {
  for?: string[] | undefined;
  not?: string[] | undefined;
}
/** The sizes that have something, and of each choice the ways it is there with. All of them have to fit, so two of these together are one again. */
export interface Reach {
  sizes: Set<string>;
  ways: Set<string>[];
}

const namesOf = (guide: WrittenGuide): string[][] => (guide.choices ?? []).map((c) => waysOf(c).map((w) => w.name));
/** The names of a list that are sizes, and those that are ways of each choice. */
function sorted(guide: WrittenGuide, list: string[] | undefined): { sizes: string[]; ways: string[][] } {
  const ways = namesOf(guide).map((own) => (list ?? []).filter((n) => own.includes(n)));
  return { sizes: (list ?? []).filter((n) => !ways.some((own) => own.includes(n))), ways };
}
const fits = (patterns: string[], size: string) => patterns.some((p) => matches(p, size));

/** Where something is there that all of these bind. */
export function reachOf(guide: WrittenGuide, bounds: Bound[]): Reach {
  const all = bounds.map((b) => ({ on: sorted(guide, b.for), off: sorted(guide, b.not) }));
  return {
    sizes: new Set(
      (guide.variants ?? [""]).filter((v) =>
        all.every(({ on, off }) => (!on.sizes.length || fits(on.sizes, v)) && !fits(off.sizes, v)),
      ),
    ),
    ways: namesOf(guide).map(
      (own, c) =>
        new Set(
          own.filter((n) =>
            all.every(({ on, off }) => (!on.ways[c]!.length || on.ways[c]!.includes(n)) && !off.ways[c]!.includes(n)),
          ),
        ),
    ),
  };
}
const common = (a: Set<string>, b: Set<string>) => new Set([...a].filter((x) => b.has(x)));
export const both = (a: Reach, b: Reach): Reach => ({
  sizes: common(a.sizes, b.sizes),
  ways: a.ways.map((own, c) => common(own, b.ways[c]!)),
});
const nowhere = (r: Reach) => !r.sizes.size || r.ways.some((own) => !own.size);
/** Whether something is only there where the other is. */
export const within = (a: Reach, b: Reach): boolean =>
  nowhere(a) ||
  ([...a.sizes].every((v) => b.sizes.has(v)) && a.ways.every((own, c) => [...own].every((n) => b.ways[c]!.has(n))));
export const alike = (a: Reach, b: Reach): boolean => within(a, b) && within(b, a);

/** What binds everything in a step: its chapter and the step itself. */
export function boundsAt(guide: WrittenGuide, step: number): Bound[] {
  const begins = guide.steps.slice(0, step + 1).findLast((s) => s.chapter !== undefined);
  return [begins ? (chapterOf(begins) ?? {}) : {}, guide.steps[step]!];
}

/** Where the guide has a part at all, whatever the steps say. */
export function reachOfPart(guide: WrittenGuide, name: string): Reach {
  const own = reachOf(guide, [guide.parts?.[name] ?? {}]);
  const sizes = guide.variants
    ? guide.variants.filter((v) => !settle(guide, v).gone.has(name))
    : settle(guide).gone.has(name)
      ? []
      : [""];
  // Ways of several choices that bring it: any one of them is enough, which is no limit of a single choice.
  const bring = (guide.choices ?? []).map((c) =>
    waysOf(c).flatMap((w) => (partsOf(guide, w.parts ?? []).includes(name) ? [w.name] : [])),
  );
  const one = bring.filter((b) => b.length).length === 1;
  return {
    sizes: new Set(sizes),
    ways: own.ways.map((all, c) => (one && bring[c]!.length ? common(all, new Set(bring[c])) : all)),
  };
}

/** Several bounds as one. A pattern stays as it is written where that says it; what cannot be said is for the caller to find out. */
export function joinBounds(guide: WrittenGuide, bounds: Bound[]): Bound {
  const some = bounds.filter((b) => b.for || b.not);
  if (some.length < 2) {
    return { for: some[0]?.for, not: some[0]?.not };
  }
  const reach = reachOf(
    guide,
    some.map((b) => ({ for: b.for })),
  );
  const on = some.map((b) => sorted(guide, b.for));
  const least = (lists: string[][], left: Set<string>, has: (list: string[]) => number): string[] => {
    const named = lists.filter((l) => l.length);
    return named.find((l) => has(l) === left.size) ?? (named.length ? [...left] : []);
  };
  const names = [
    ...least(
      on.map((o) => o.sizes),
      reach.sizes,
      (l) => (guide.variants ?? []).filter((v) => fits(l, v)).length,
    ),
    ...reach.ways.flatMap((left, c) =>
      least(
        on.map((o) => o.ways[c]!),
        left,
        (l) => new Set(l).size,
      ),
    ),
  ];
  const not = [...new Set(some.flatMap((b) => b.not ?? []))];
  return { for: names.length ? names : undefined, not: not.length ? not : undefined };
}
