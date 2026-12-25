/** What a reader chooses: the guide for the ways picked, and the numbers its steps have for everyone. */
import { chapterOf, type Chapter, type Choice, type Guide } from "./format.js";
import { GuideError, Problem } from "./problem.js";
import { partsOf, placeOf, resolve, waysInFile, waysOf } from "./variant.js";
import { answersOf, inStep, type Need, type When } from "./when.js";
import type { Mark } from "./timeline.js";
import { fill, type Words } from "./words.js";

/**
 * One place in the guide: a step for everyone, or a choice with the steps of all its ways. A chapter has places without
 * steps too: its first page, its last one and, where the reader may leave the whole chapter out, the question before it.
 */
export interface Place {
  /** Which place it is, from 1 on. Without chapters that is the number the reader sees. */
  no: number;
  /** The number the reader sees: which one it is in its chapter. 0 for a place without steps. */
  nr: number;
  /** The chapter it is in, by its place among all; null in a guide without chapters. */
  chapter: number | null;
  /** What a place without steps is. */
  kind?: "question" | "start" | "end";
  /** Which choice it is, by its index; null for a step everyone has. */
  choice: number | null;
  /** Its steps in the whole guide. */
  steps: number[];
}
/** A chapter of the whole guide, with its steps there and, where it goes with a way, the choice that decides about it. */
export interface Part extends Chapter {
  steps: number[];
  choice: number | null;
}

/** One step the reader sees, with the place it is at: the second of three steps of a way. */
export interface Page {
  place: Place;
  nth: number;
  of: number;
}

/** What a guide is for the ways picked. */
export interface Chosen {
  guide: Guide;
  pages: Page[];
  from: number[];
  gone: Set<string>;
}

/** The number everyone sees: "3", or "3.2" for the second step of a way. */
export const numberOf = ({ place, nth, of }: Page): string => (of > 1 ? `${place.nr}.${nth}` : `${place.nr}`);

/** The address of a page: "step-3.2", and with chapters "chapter-2-step-3.2", "chapter-2" for its first page and "chapter-2-end". */
export const addressOf = (page: Page): string => {
  const { chapter, kind } = page.place;
  const own = kind ? (kind === "end" ? ["end"] : []) : [`step-${numberOf(page)}`];
  return [...(chapter === null ? [] : [`chapter-${chapter + 1}`]), ...own].join("-");
};

/** The names of a choice's ways, "no" among them. */
export const namesOf = (choice: Choice): string[] => waysOf(choice).map((way) => way.name);

/** One way of each choice: those that are named, and the first where none is. A name this size has decided about is no mistake. */
export function picksOf(guide: Guide, named: Iterable<string> = []): string[] {
  const choices = guide.choices ?? [];
  const all = choices.flatMap(namesOf);
  const asked = [...named];
  const known = new Set([...all, ...waysInFile(guide)]);
  const strange = asked.filter((name) => !known.has(name));
  if (strange.length) {
    throw new GuideError(
      strange.map(
        (name) =>
          `the guide has no way "${name}"${all.length ? `: it has ${all.join(", ")}` : ", it has nothing to choose"}`,
      ),
    );
  }
  return choices.map((choice) => namesOf(choice).find((name) => asked.includes(name)) ?? choice.ways[0]!.name);
}

/** Every set of answers, one way of each choice; the first `most` of them. */
export function everyPick(guide: Guide, most = Infinity): string[][] {
  let all: string[][] = [[]];
  for (const choice of guide.choices ?? []) {
    all = all.flatMap((picks) => namesOf(choice).map((name) => [...picks, name])).slice(0, most);
  }
  return all;
}

/** The chapters of a guide in their order; none where it has none. Their numbers are the same for everyone. */
export function chaptersOf(guide: Guide): Part[] {
  const out: Part[] = [];
  const answers = guide.choices?.length ? answersOf(guide) : null;
  guide.steps.forEach((step, i) => {
    const own = chapterOf(step);
    if (own) {
      out.push({ ...own, steps: [], choice: null });
    }
    out.at(-1)?.steps.push(i);
  });
  if (answers) {
    for (const c of out) {
      c.choice = answers.deciding(answers.any(c.steps)).at(-1) ?? null;
    }
  }
  return out;
}

/**
 * The places of a guide. A step that is not there with every way belongs to the choice, and such steps in a row are one
 * place: the numbers after it are the same for everyone, whatever was picked. Where several choices decide about a step,
 * it belongs to the last of them. A step that no answers lead to has no place. Every chapter counts from 1.
 */
export function placesOf(guide: Guide): Place[] {
  const chapters = chaptersOf(guide);
  const answers = guide.choices?.length ? answersOf(guide) : null;
  const out: Place[] = [];
  const add = (place: Omit<Place, "no">) => out.push({ no: out.length + 1, ...place });
  const steps = (all: number[], chapter: number | null) => {
    let nr = 0;
    const around = chapter === null || !answers ? null : answers.any(all);
    for (const step of all) {
      const when = answers?.step(step);
      if (when && !when.ways.length) {
        continue;
      }
      // What a whole chapter hangs on is asked before it, and its steps are steps like any others.
      const choice = when
        ? ((around ? answers!.decidingWithin(when, around) : answers!.deciding(when)).at(-1) ?? null)
        : null;
      const last = out.at(-1);
      if (choice !== null && last?.choice === choice && !last.kind) {
        last.steps.push(step);
      } else {
        add({ nr: ++nr, chapter, choice, steps: [step] });
      }
    }
  };
  if (!chapters.length) {
    steps(
      guide.steps.map((_, i) => i),
      null,
    );
  }
  chapters.forEach((c, chapter) => {
    if (c.choice !== null) {
      add({ nr: 0, chapter, kind: "question", choice: c.choice, steps: [] });
    }
    add({ nr: 0, chapter, kind: "start", choice: null, steps: [] });
    steps(c.steps, chapter);
    add({ nr: 0, chapter, kind: "end", choice: null, steps: [] });
  });
  return out;
}
/** Whether the reader comes to a choice again after the first page: steps of one of its ways, or the question before a chapter. */
export const askedAgain = (places: Place[], choice: number): boolean => places.some((place) => place.choice === choice);
/** The places that have a number. */
export const numbered = (places: Place[], chapter?: number): Place[] =>
  places.filter((p) => !p.kind && (chapter === undefined || p.chapter === chapter));

/** What the steps of a chapter bring that no earlier one had, each part with the answers it is new there with: its parts, without what is not the product's. */
export function partsIn(guide: Guide, chapter: Part): Map<string, When> {
  const answers = answersOf(guide);
  const all = partsOf(
    guide,
    chapter.steps.flatMap((i) => inStep(guide.steps[i]!)),
  ).filter((n) => guide.parts?.[n]?.kind !== "context");
  return new Map(all.map((n) => [n, answers.brings(chapter.steps, n)] as const).filter(([, when]) => when.ways.length));
}
/** The answers nearest to these with which a chapter is there. */
export function picksFor(guide: Guide, chapter: Part, picks: string[]): string[] {
  const answers = answersOf(guide);
  const when = answers.any(chapter.steps);
  const names = (guide.choices ?? []).map(namesOf);
  const others = (own: string[]) => own.filter((name, i) => name !== picks[i]).length;
  const all = when.ways.map((ways) => picks.map((name, c) => names[c]![ways[when.of.indexOf(c)] ?? -1] ?? name));
  return all.length ? all.reduce((a, b) => (others(b) < others(a) ? b : a)) : picks;
}

/** What is wrong with the choices of a guide although each binding is right: steps that nobody ever sees. */
export function lostSteps(guide: Guide): Problem[] {
  const own = new Set(placesOf(guide).flatMap((place) => place.steps));
  return guide.steps.flatMap((_, step) =>
    own.has(step)
      ? []
      : [
          new Problem(
            placeOf(guide, ["steps", step]),
            "there are no answers with which this step is there; what it is for and the parts it moves or shows exclude each other",
            "variant",
          ),
        ],
  );
}

/** The guide for the ways picked, and which place every step of it is at. */
export function chosen(guide: Guide, picks: string[], places = placesOf(guide)): Chosen {
  if (!guide.choices?.length) {
    return {
      guide,
      pages: numbered(places).map((place) => ({ place, nth: 1, of: 1 })),
      from: guide.steps.map((_, i) => i),
      gone: new Set(),
    };
  }
  const own = resolve(guide, undefined, new Set(picks));
  const at = own.from.map((step) => places.find((place) => place.steps.includes(step))!);
  return {
    ...own,
    pages: at.map((place, i) => ({
      place,
      nth: at.slice(0, i + 1).filter((p) => p === place).length,
      of: at.filter((p) => p === place).length,
    })),
  };
}

/** The guide with the pages of its chapters among the steps, so that every page has its place in one row. They come from no step: `from` is -1. */
export function paged(own: Chosen, whole: Guide, places: Place[]): Chosen & { marks: Mark[] } {
  const chapters = chaptersOf(whole);
  if (!chapters.length) {
    return { ...own, marks: own.pages.map(() => null) };
  }
  const steps: Guide["steps"] = [];
  const pages: Page[] = [];
  const from: number[] = [];
  const marks: Mark[] = [];
  own.pages.forEach((page, i) => {
    const { chapter } = page.place;
    const about = chapters[chapter!]!;
    const extra = (mark: "start" | "end") => {
      steps.push({ title: about.title, ...(mark === "start" && about.text !== undefined && { text: about.text }) });
      from.push(-1);
      marks.push(mark);
      pages.push({ place: places.find((p) => p.chapter === chapter && p.kind === mark)!, nth: 1, of: 1 });
    };
    if (own.pages[i - 1]?.place.chapter !== chapter) {
      extra("start");
    }
    steps.push(own.guide.steps[i]!);
    pages.push(page);
    from.push(own.from[i]!);
    marks.push(null);
    if (own.pages[i + 1]?.place.chapter !== chapter) {
      extra("end");
    }
  });
  return { ...own, guide: { ...own.guide, steps }, pages, from, marks };
}

/** A step to draw: on which page of the guide for these answers it is, and which way of its choice it is told under. */
export interface Drawn {
  place: Place;
  way: number;
  step: number;
  page: number;
  number: string /** what else has to be taken for it to be there */;
  needs: Need[];
}

/** Every step under every way that has it, by the answers it is drawn with. The usual answers come first, and as few others as can be. */
export function plan(guide: Guide): { picks: string[]; steps: Drawn[] }[] {
  const choices = guide.choices ?? [];
  const names = choices.map(namesOf);
  const places = placesOf(guide);
  const answers = answersOf(guide);
  const usual = picksOf(guide);
  const others = (picks: string[]) => picks.filter((name, i) => name !== usual[i]).length;
  const runs = new Map([
    [usual.join(), { picks: usual, drawn: [] as { place: Place; way: number; step: number; needs: Need[] }[] }],
  ]);

  for (const place of places) {
    for (const step of place.steps) {
      const when = answers.step(step);
      const { choice } = place;
      for (const way of choice === null ? [-1] : names[choice]!.keys()) {
        const there = when.ways
          .filter((ways) => choice === null || ways[when.of.indexOf(choice)] === way)
          .map((ways) => usual.map((name, c) => names[c]![ways[when.of.indexOf(c)] ?? names[c]!.indexOf(name)]!));
        if (!there.length) {
          continue;
        }
        const picks = there.reduce((a, b) => (others(b) < others(a) ? b : a));
        const key = picks.join();
        if (!runs.has(key)) {
          runs.set(key, { picks, drawn: [] });
        }
        runs.get(key)!.drawn.push({ place, way, step, needs: choice === null ? [] : answers.needs(when, choice, way) });
      }
    }
  }
  return [...runs.values()]
    .sort((a, b) => others(a.picks) - others(b.picks))
    .map(({ picks, drawn }) => {
      const { pages, from } = chosen(guide, picks, places);
      return {
        picks,
        steps: drawn.map((d) => {
          const i = from.indexOf(d.step);
          return { ...d, page: i + 1, number: numberOf(pages[i]!) };
        }),
      };
    });
}

/** Sets of answers worth a look: the usual ones, each way once, those that every step can be seen with, and more of them up to `most`. */
export function someAnswers(guide: Guide, most: number): string[][] {
  const usual = picksOf(guide);
  const once = (guide.choices ?? []).flatMap((choice, c) =>
    namesOf(choice).map((name) => usual.map((own, i) => (i === c ? name : own))),
  );
  return [
    ...new Map(
      [usual, ...once, ...plan(guide).map((run) => run.picks), ...everyPick(guide, most)].map((picks) => [
        picks.join(),
        picks,
      ]),
    ).values(),
  ];
}

/** Ways have letters, so that one can talk about them; the keys are the same. */
export const letter = (i: number): string => String.fromCharCode(65 + i);
/** What to do at a question: "Do A or B, then go on with step 4." */
export const pickOne = (ways: { letter: string }[], next: number | null, w: Words, bold = (s: string) => s): string => {
  const all = ways.map((way) => bold(way.letter));
  const either = `${all.slice(0, -1).join(", ")} ${w.or} ${all.at(-1)}`;
  return next === null ? fill(w.doOne, either) : fill(w.doOneThen, either, next);
};
