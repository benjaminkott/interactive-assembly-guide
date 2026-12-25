/** The guide as it is told on paper: every number once, and under a choice the steps of all its ways. */
import type { AssemblyGuide } from "./assembly-guide.js";
import type { ChoiceShown } from "./asking.js";
import { chaptersOf, letter, picksFor, picksOf, plan, placesOf, type Drawn, type Place } from "./choices.js";
import type { Guide } from "./format.js";
import { answersOf, type Need } from "./when.js";
import { fill, words, type Words } from "./words.js";

type About = ReturnType<AssemblyGuide["about"]>;
/** One page with its pictures, in whatever form the paper takes them. */
export interface PaperPage<T> extends About {
  /** A name for its files: "overview", "step-3", "step-3-b-2", "chapter-2", "chapter-2-step-3", "end". */
  id: string;
  /** What else has to be taken for it to be there: "Screws", or "Screws or Strips". */
  only: string[];
  pictures: T;
}
export interface PaperStep<T> extends PaperPage<T> {
  /** As in the player: "3", or "3.2" for the second step of a way. */
  number: string;
}
export interface PaperWay<T> {
  letter: string;
  title: string;
  text: string;
  steps: PaperStep<T>[];
}
/** What stands under one number, which counts in the chapter: steps, or a question with the steps of each way. */
export type PaperPlace<T> = { no: number } & (
  | { steps: PaperStep<T>[]; optional: boolean }
  | { title: string; text: string; ways: PaperWay<T>[] /** there is room for the ways side by side */; beside: boolean }
);
/** A chapter with what to lay out for it, on its own first page, and its steps. */
export interface PaperChapter<T> extends PaperPage<T> {
  /** Which one it is, from 1 on; the same for everyone. */
  no: number;
  /** The reader may leave it out. What else it needs is in `only`. */
  optional: boolean;
  /** What it builds, as the address of a picture. */
  builds: string;
  /** How many parts are new in it, one way of each choice taken. */
  brings: number;
  /** What is to choose inside it and brings something of its own, with what each way needs in this chapter. */
  choices: ChoiceShown[];
  places: PaperPlace<T>[];
}
/** In a guide with chapters every place is in one of them, and `places` is empty; `count` says how many chapters the whole guide has. */
export interface Paper<T> {
  whole: PaperPage<T>;
  choices: ChoiceShown[];
  places: PaperPlace<T>[];
  chapters: PaperChapter<T>[];
  count: number;
  end: PaperPage<T>;
}

/** What else a step needs, in words: "Screws", "Screws or Strips", "Without: With the tray". */
export const needed = (needs: Need[], choices: { ways: { title: string; out: boolean }[] }[], w: Words): string[] =>
  needs.map((need) =>
    need
      .map(([c, k]) => {
        const { ways } = choices[c]!;
        return ways[k]!.out ? fill(w.without, ways[0]!.title) : ways[k]!.title;
      })
      .join(` ${w.or} `),
  );

/** Two ways stand side by side as long as each is short; more or longer ones follow each other. */
const sideBySide = (ways: number[]) => ways.length === 2 && ways.every((steps) => steps <= 3);

/** Reads the guide page by page, or one chapter of it, by its place among all; `draw` takes the pictures of the page that is shown, `beside` where another way stands next to it. */
export async function paper<T>(
  twin: AssemblyGuide,
  guide: Guide,
  draw: (step: number, about: About, beside: boolean) => Promise<T>,
  alone: number | null = null,
): Promise<Paper<T>> {
  const page = async (step: number, id: string, beside = false, only: string[] = []): Promise<PaperPage<T>> => {
    twin.step = step;
    await twin.updateComplete;
    const about = twin.about(step);
    return { ...about, id, only, pictures: await draw(step, about, beside) };
  };
  // Nothing is chosen on the first page: what any way needs lies on the table.
  const whole = await page(0, "overview");
  const choices = twin.asked();
  const all: { drawn: Drawn; step: PaperStep<T> }[] = [];
  const parted = chaptersOf(guide);
  const wanted = (chapter: number | null) => alone === null || chapter === alone;
  const runs = plan(guide);
  const every = runs.flatMap((run) => run.steps);
  const counts = (place: Place) =>
    choices[place.choice!]!.ways.map((_, way) => every.filter((d) => d.place.no === place.no && d.way === way).length);
  const optional = (place: Place) => choices[place.choice!]!.yesNo && !counts(place)[1];
  let end: PaperPage<T> | null = null;
  const used = new Set<string>();
  const w = words(twin.language);
  const first = new Map<number, Omit<PaperChapter<T>, "places">>();
  /** The first pages of the chapters. As on the first page of all, what the ways inside a chapter need lies there too: only what it hangs on itself is answered. */
  const begin = async () => {
    for (const [i, part] of parted.entries()) {
      if (!wanted(i)) {
        continue;
      }
      const { steps, choice } = part;
      const answers = guide.choices?.length ? answersOf(guide) : null;
      const usual = picksOf(guide);
      const picks = picksFor(guide, part, usual);
      const needs = answers && choice !== null ? answers.needs(answers.any(steps)) : [];
      const said = picks.some((name, c) => name !== usual[c])
        ? answers!
            .deciding(answers!.any(steps))
            .map((c) => picks[c]!)
            .join()
        : null;
      if ((twin.choices ?? null) !== said) {
        twin.choices = said;
        await twin.updateComplete;
        await twin.ready();
      }
      const at = twin.pageOfChapter(i);
      if (!at) {
        continue;
      }
      const optional = needs.length === 1 && needs[0]!.length === 1 && choices[choice!]!.yesNo && !needs[0]![0]![1];
      first.set(i, {
        ...(await page(at, `chapter-${i + 1}`, false, optional ? [] : needed(needs, choices, w))),
        no: i + 1,
        optional,
        builds: twin.chapterShot(i),
        brings: twin.newIn(i),
        choices: twin.asked(i).filter((c) => c.ways.some((way) => way.parts.length || way.supplies.length)),
      });
    }
  };
  await begin();
  for (const { picks, steps } of runs) {
    if (picks.length) {
      twin.choices = picks.join();
      await twin.updateComplete;
      await twin.ready();
    }
    for (const drawn of steps.filter((d) => wanted(d.place.chapter))) {
      const { place, way, number } = drawn;
      const choice = place.choice === null ? null : choices[place.choice]!;
      const nth = number.split(".")[1];
      const plain = [
        ...(place.chapter === null ? [] : ["chapter", place.chapter + 1]),
        "step",
        place.nr,
        ...(choice && !optional(place) ? [letter(way).toLowerCase()] : []),
        ...(nth ? [nth] : []),
      ].join("-");
      // Two steps with one number and one way: what else is taken tells them apart.
      let id = plain;
      for (let k = 2; used.has(id); k++) {
        id = `${plain}-or-${k}`;
      }
      used.add(id);
      const only = needed(drawn.needs, choices, w);
      all.push({
        drawn,
        step: {
          ...(await page(
            twin.pageOfStep(drawn.step),
            id,
            choice !== null && !optional(place) && sideBySide(counts(place)),
            only,
          )),
          number,
        },
      });
    }
    end ??= await page(twin.count + 1, "end");
  }

  const told = (place: Place): PaperPlace<T> => {
    const own = all.filter(({ drawn }) => drawn.place.no === place.no).sort((a, b) => a.drawn.step - b.drawn.step);
    const choice = place.choice === null ? null : choices[place.choice]!;
    const steps = (way: number) => own.filter(({ drawn }) => drawn.way === way).map(({ step }) => step);
    if (!choice) {
      return { no: place.nr, optional: false, steps: steps(-1) };
    }
    if (optional(place)) {
      return { no: place.nr, optional: true, steps: steps(0) };
    }
    return {
      no: place.nr,
      title: choice.title,
      text: choice.text,
      beside: sideBySide(counts(place)),
      ways: choice.ways.map((way, i) => ({ letter: letter(i), title: way.title, text: way.text, steps: steps(i) })),
    };
  };
  const places = placesOf(guide).filter((p) => !p.kind);
  const within = (chapter: number | null) => places.filter((p) => p.chapter === chapter).map(told);
  const chapters = [...first].sort(([a], [b]) => a - b).map(([i, own]) => ({ ...own, places: within(i) }));
  return { whole, choices, places: within(null), chapters, count: parted.length, end: end! };
}
