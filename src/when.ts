/** With which answers something of a guide is there: a step, a part, a tool, a cable. */
import { chapterOf, type Guide, type Track } from "./format.js";
import { GuideError, Problem } from "./problem.js";
import { rowOf, wiresOf } from "./pins.js";
import { partsOf, placeOf, resolve, waysOf, type Resolved } from "./variant.js";

/** The choices that decide about something, by their index, and every set of their ways it is there with. */
export interface When {
  of: number[];
  ways: number[][];
}
/** One of these ways has to be taken, as [choice, way]. */
export type Need = [number, number][];
/** For each choice the way that is taken, by its place; null while it is open. */
export type Taken = (number | null)[];

/** More sets of answers than this for one thing are not gone through. */
const MOST = 1024;
type Choices = ReadonlySet<number>;
const NONE: Choices = new Set();
const both = (all: Choices[]): Choices => new Set(all.flatMap((s) => [...s]));
/** Of several things one has to be there. Where nobody can choose one of them away, there is nothing to decide. */
const either = (all: Choices[]): Choices => (all.some((s) => !s.size) ? NONE : both(all));

export const supplyKey = (s: NonNullable<Guide["supplies"]>[number]): string => JSON.stringify([s.name, s.count ?? 1]);
export const cableKey = (w: ReturnType<typeof wiresOf>["put"][number]["wire"]): string =>
  JSON.stringify([w.from, w.to, w.color, w.name]);

/** What a step shows and moves, by the names the guide uses. */
export const inStep = (step: Guide["steps"][number]): string[] => [
  ...(step.show ?? []),
  ...(step.moves ?? []).flatMap((m) =>
    [m, ...(m.with ?? []), ...(m.again ?? [])].flatMap((t) => (typeof t === "string" ? t : (t.what ?? []))),
  ),
];

interface There {
  gone: ReadonlySet<string> | null;
  steps: Set<number>;
  supplies: Set<string>;
  cables: Set<string> /** for each part the first step that shows or moves it */;
  first: Map<string, number>;
}

/** Looks things up in one guide. Only the ways that can matter for a thing are tried, however many choices the guide has. */
class Answers {
  readonly counts: number[];
  private names: string[][];
  private of = new Map<string, number>();
  /** The parts that some way of a choice brings. */
  private brought: Set<string>[];
  private known = new Map<string, There>();
  private found = new Map<string, When>();

  constructor(private guide: Guide) {
    const choices = guide.choices ?? [];
    this.names = choices.map((c) => waysOf(c).map((way) => way.name));
    this.counts = this.names.map((all) => all.length);
    this.names.forEach((all, c) => all.forEach((name) => this.of.set(name, c)));
    this.brought = choices.map(
      (c) =>
        new Set(
          partsOf(
            guide,
            c.ways.flatMap((way) => way.parts ?? []),
          ),
        ),
    );
  }

  step(i: number): When {
    return this.look(
      `steps.${i}`,
      () => {
        const step = this.guide.steps[i]!;
        const clauses = [this.bound(step), this.bound(this.chapterAt(i) ?? {})];
        if (step.moves?.length) {
          clauses.push(
            either(
              step.moves.map((m) =>
                both([
                  this.bound(m),
                  either(
                    [m, ...(m.with ?? []), ...(m.again ?? [])].map((t) =>
                      typeof t === "string" ? this.thing(t) : this.track(t),
                    ),
                  ),
                ]),
              ),
            ),
          );
        }
        if (step.show?.length) {
          clauses.push(either(step.show.map((n) => this.thing(n))));
        }
        return both(clauses);
      },
      (t) => t.steps.has(i),
    );
  }
  /** When one of several steps is there, such as those of a chapter. Where too many choices decide about that, it counts as always there. */
  any(steps: number[]): When {
    const key = `steps.${steps[0]} to ${steps.at(-1)}`;
    const known = this.found.get(key);
    if (known) {
      return known;
    }
    const all = steps.map((i) => this.step(i));
    const of = [...either(all.map((w) => (this.always(w) ? NONE : new Set(w.of))))].sort((a, b) => a - b);
    const has = all.map((w) => ({
      at: w.of.map((c) => of.indexOf(c)),
      own: new Set(w.ways.map((ways) => ways.join())),
    }));
    const when: When =
      !of.length || this.many(of)
        ? { of: [], ways: [[]] }
        : {
            of,
            ways: this.sets(of).filter((ways) => has.some(({ at, own }) => own.has(at.map((i) => ways[i]).join()))),
          };
    this.found.set(key, when);
    return when;
  }
  /** When a part is new in these steps, those of a chapter: no step before them shows or moves it. */
  brings(steps: number[], name: string): When {
    const key = `${name} in steps.${steps[0]} to ${steps.at(-1)}`;
    const known = this.found.get(key);
    if (known) {
      return known;
    }
    // Every step that has the part, up to one that is always there, may be the first.
    const named = (all: (string | undefined)[]) =>
      all.some((n) => n !== undefined && partsOf(this.guide, [n]).includes(name));
    const of = new Set(this.single(name));
    let first = -1;
    for (const [i, step] of this.guide.steps.entries()) {
      const moves = (step.moves ?? []).filter((m) =>
        named([m, ...(m.with ?? []), ...(m.again ?? [])].map((t) => (typeof t === "string" ? t : t.what))),
      );
      const shown = named(step.show ?? []);
      if (!moves.length && !shown) {
        continue;
      }
      if (first < 0) {
        first = i;
      }
      const own = new Set([...this.step(i).of, ...(shown ? [] : moves.flatMap((m) => [...this.bound(m)]))]);
      for (const c of own) {
        of.add(c);
      }
      if (!own.size) {
        break;
      }
    }
    if (this.many([...of])) {
      const when = { of: [], ways: steps.includes(first) ? [[]] : [] };
      this.found.set(key, when);
      return when;
    }
    return this.look(
      key,
      () => of,
      (t) => steps.includes(t.first.get(name) ?? -1),
    );
  }
  private chapterAt(step: number) {
    const at = this.guide.steps.slice(0, step + 1).findLast((s) => s.chapter !== undefined);
    return at ? chapterOf(at) : null;
  }
  part(name: string): When {
    return this.look(
      `part ${name}`,
      () => this.single(name),
      (t) => t.gone !== null && !t.gone.has(name),
    );
  }
  supply(key: string): When {
    return this.look(
      `supply ${key}`,
      () => both((this.guide.supplies ?? []).filter((s) => supplyKey(s) === key).map((s) => this.bound(s))),
      (t) => t.supplies.has(key),
    );
  }
  cable(key: string): When {
    return this.look(
      `cable ${key}`,
      () =>
        both(
          wiresOf(this.guide)
            .put.filter((p) => cableKey(p.wire) === key)
            .flatMap(({ step, move, wire }) => {
              const s = this.guide.steps[step]!;
              return [
                this.bound(s),
                this.bound(this.chapterAt(step) ?? {}),
                this.bound(s.moves![move]!),
                this.track({ wire }),
                ...(s.show?.length ? [either(s.show.map((n) => this.thing(n)))] : []),
              ];
            }),
        ),
      (t) => t.cables.has(key),
    );
  }

  private bound(b: { for?: string[] | undefined; not?: string[] | undefined }): Choices {
    return new Set([...(b.for ?? []), ...(b.not ?? [])].flatMap((name) => this.of.get(name) ?? []));
  }
  /** A part goes with its own binding and with the ways that bring it; and a way goes when all its parts are gone. */
  private single(name: string): Choices {
    const own = (n: string) => this.bound(this.guide.parts?.[n] ?? {});
    const out = new Set([...own(name), ...this.brought.flatMap((parts, c) => (parts.has(name) ? [c] : []))]);
    for (const c of out) {
      for (const n of this.brought[c]!) {
        for (const more of own(n)) {
          out.add(more);
        }
      }
    }
    return out;
  }
  private thing(name: string): Choices {
    return either(partsOf(this.guide, [name]).map((n) => this.single(n)));
  }
  private track(t: Pick<Track, "what" | "wire">): Choices {
    if (!t.wire) {
      return this.thing(t.what!);
    }
    return both(
      [t.wire.from, t.wire.to].map((ref) => {
        const part = typeof ref === "string" ? rowOf(this.guide, ref)?.part : undefined;
        return part === undefined ? NONE : this.single(part);
      }),
    );
  }

  private many(of: number[]): boolean {
    return of.reduce((n, c) => n * this.counts[c]!, 1) > MOST;
  }
  /** Every set of ways of these choices. */
  private sets(of: number[]): number[][] {
    let all: number[][] = [[]];
    for (const c of of) {
      all = all.flatMap((ways) => Array.from({ length: this.counts[c]! }, (_, k) => [...ways, k]));
    }
    return all;
  }
  private look(key: string, deciding: () => Choices, there: (t: There) => boolean): When {
    let when = this.found.get(key);
    if (!when) {
      const of = [...deciding()].sort((a, b) => a - b);
      if (this.many(of)) {
        const many = `${of.length} choices decide about it, and that is too many; say with for who it is for, or show something that everyone has`;
        throw new GuideError([
          key.startsWith("steps.")
            ? new Problem(placeOf(this.guide, ["steps", Number(key.slice(6))]), many, "variant")
            : `${key}: ${many}`,
        ]);
      }
      this.found.set(key, (when = { of, ways: this.sets(of).filter((ways) => there(this.with(of, ways))) }));
    }
    return when;
  }
  private with(of: number[], ways: number[]): There {
    const picks = this.names.map((names, c) => names[ways[of.indexOf(c)] ?? 0]!);
    const key = picks.join();
    let t = this.known.get(key);
    // Answers that leave no step at all have nothing; whoever takes them is told so.
    if (!t) {
      let own: Resolved | null = null;
      try {
        own = resolve(this.guide, undefined, new Set(picks));
      } catch (e) {
        if (!(e instanceof GuideError)) {
          throw e;
        }
      }
      this.known.set(
        key,
        (t = !own
          ? { gone: null, steps: new Set(), supplies: new Set(), cables: new Set(), first: new Map() }
          : {
              gone: own.gone,
              steps: new Set(own.from),
              supplies: new Set((own.guide.supplies ?? []).map(supplyKey)),
              cables: new Set(wiresOf(own.guide).put.map((p) => cableKey(p.wire))),
              first: this.firsts(own),
            }),
      );
    }
    return t;
  }

  /** Only chapters ask in which step a part comes first. */
  private firsts({ guide, from }: Resolved): Map<string, number> {
    const out = new Map<string, number>();
    if (!guide.steps[0]?.chapter) {
      return out;
    }
    guide.steps.forEach((step, i) => {
      for (const n of partsOf(guide, inStep(step))) {
        if (!out.has(n)) {
          out.set(n, from[i]!);
        }
      }
    });
    return out;
  }

  /** The same once some answers are given: only the open choices are left in it. */
  given(when: When, taken: Taken): When {
    const open = when.of.map((c) => taken[c] == null);
    const left = when.ways
      .filter((ways) => ways.every((k, i) => open[i] || k === taken[when.of[i]!]))
      .map((ways) => ways.filter((_, i) => open[i]));
    return {
      of: when.of.filter((_, i) => open[i]),
      ways: [...new Map(left.map((ways) => [ways.join(), ways])).values()],
    };
  }
  /** Whether it is there whatever is answered. */
  always(when: When): boolean {
    return when.ways.length === when.of.reduce((n, c) => n * this.counts[c]!, 1);
  }
  /** The choices where another way makes it come or go; the last of them is the one it belongs to. */
  deciding({ of, ways }: When): number[] {
    const all = new Set(ways.map((w) => w.join()));
    return of.filter((c, i) =>
      ways.some((w) =>
        Array.from({ length: this.counts[c]! }, (_, k) => w.with(i, k).join()).some((other) => !all.has(other)),
      ),
    );
  }
  /** The same, where it goes without saying that something else is there: a step in its chapter. */
  decidingWithin(when: When, around: When): number[] {
    const of = [...new Set([...when.of, ...around.of])].sort((a, b) => a - b);
    if (this.many(of)) {
      return this.deciding(when);
    }
    const all = this.sets(of);
    const has = (w: When) => {
      const own = new Set(w.ways.map((x) => x.join()));
      const at = w.of.map((c) => of.indexOf(c));
      return (ways: number[]) => own.has(at.map((i) => ways[i]).join());
    };
    const there = has(when);
    const about = has(around);
    return of.filter((c, i) =>
      all.some(
        (ways) =>
          about(ways) &&
          there(ways) &&
          Array.from({ length: this.counts[c]! }, (_, k) => ways.with(i, k)).some(
            (other) => about(other) && !there(other),
          ),
      ),
    );
  }
  /** What has to be taken for it to be there, besides one way of a choice where that is given: all of these, and of each any one. */
  needs(when: When, choice = -1, way = 0): Need[] {
    const { of, ways } = this.given(
      when,
      this.counts.map((_, c) => (c === choice ? way : null)),
    );
    const out: Need[] = [];
    const fits = of.map((_, i) => new Set(ways.map((w) => w[i]!)));
    of.forEach((c, i) => {
      if (fits[i]!.size < this.counts[c]!) {
        out.push([...fits[i]!].sort((a, b) => a - b).map((k) => [c, k]));
      }
    });
    // Where that says too little, one of several choices is enough: then the ways that are enough alone are named.
    const room = fits.reduce((n, own) => n * own.size, 1);
    if (ways.length < room) {
      const enough: Need = of.flatMap((c, i) =>
        [...fits[i]!]
          .filter((k) => ways.filter((w) => w[i] === k).length === room / fits[i]!.size)
          .map((k): [number, number] => [c, k]),
      );
      if (enough.length) {
        out.push(enough);
      }
    }
    return out;
  }
}

const all = new WeakMap<Guide, Answers>();
/** The answers of a guide with its choices; found once for each guide. */
export function answersOf(guide: Guide): Answers {
  let own = all.get(guide);
  if (!own) {
    all.set(guide, (own = new Answers(guide)));
  }
  return own;
}
