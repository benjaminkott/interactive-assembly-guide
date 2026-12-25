/** All steps of the guide by their names, as rows of a list: what is done, where the reader is, and what is still to come. */
import { numberOf, type Page, type Place } from "./choices.js";
import type { ChapterShown } from "./contents.js";

/** One line of the list: a page, or the question that stands for the steps of a choice. */
export interface StepRow {
  /** The number the reader sees; empty for the first page and the end, "?" for a question about a whole chapter. */
  nr: string;
  title: string;
  state: "done" | "now" | "";
  /** A question that is open, or that the reader has answered so that no step is left. */
  question?: "open" | "out";
  /** Where a click leads. */
  to: { page: number } | { choice: number };
}
/** The rows of a chapter, or rows that belong to none. */
export interface StepGroup {
  chapter: ChapterShown | null;
  /** The reader is on the first or the last page of the chapter, which have no row. */
  now: boolean;
  rows: StepRow[];
}
/** Where the reader is, and what the guide has for the ways taken. */
export interface Listed {
  places: Place[];
  pages: Page[];
  chapters: ChapterShown[];
  answered: ReadonlySet<number>;
  /** 0 is the overview, `pages.length + 1` the end. */
  step: number;
  /** The place of the choice that is asked about now. */
  asked: Place | null;
  /** What the pages are called, the overview first and the end last. */
  titles: string[];
  questions: string[];
}

export function stepRows({ places, pages, chapters, answered, step, asked, titles, questions }: Listed): StepGroup[] {
  const end = pages.length + 1;
  const here = asked ?? pages[step - 1]?.place ?? null;
  const at = here ? here.no : step ? Infinity : 0;
  // A chapter that is done stays so when the reader looks at it again; without chapters all before the page counts as done.
  const past = (p: Place) =>
    p.chapter === null || p.chapter === here?.chapter
      ? p.no < at || (p.chapter !== null && chapters[p.chapter]!.state === "done")
      : chapters[p.chapter]!.state === "done";
  const edge = (page: number): StepRow => ({
    nr: "",
    title: titles[page]!,
    state: !asked && step === page ? "now" : page < step || (asked && !page) ? "done" : "",
    to: { page },
  });
  const ask = (p: Place, question: "open" | "out"): StepRow => ({
    nr: p.nr ? String(p.nr) : "?",
    title: questions[p.choice!]!,
    state: p === asked ? "now" : question === "open" && past(p) ? "done" : "",
    question,
    to: { choice: p.choice! },
  });
  const rows = (own: Place[]): StepRow[] =>
    own.flatMap((p): StepRow[] => {
      const open = p.choice !== null && !answered.has(p.choice);
      const mine = pages.flatMap((x, i) => (x.place === p ? [i + 1] : []));
      if (p.choice !== null && (open || p === asked || (!mine.length && !p.kind))) {
        return [ask(p, open || p === asked ? "open" : "out")];
      }
      if (p.kind) {
        return [];
      }
      return mine.map((page) => ({
        nr: numberOf(pages[page - 1]!),
        title: titles[page]!,
        state: !asked && page === step ? "now" : past(p) || (p === here && page < step) ? "done" : "",
        to: { page },
      }));
    });
  const inside = (c: ChapterShown): StepRow[] => {
    const own = places.filter((p) => p.chapter === c.index);
    // As long as nobody knows whether the chapter is built, its question stands for all of it.
    const whole = own.find((p) => p.kind === "question" && (p === asked || !answered.has(p.choice!)));
    if (whole) {
      return [ask(whole, "open")];
    }
    if (c.state === "out") {
      const why = own.find((p) => p.choice !== null);
      return why ? [ask(why, why === asked ? "open" : "out")] : [];
    }
    return rows(own);
  };
  const middle: StepGroup[] = chapters.length
    ? chapters.map((chapter) => ({
        chapter,
        now: !asked && here?.chapter === chapter.index && !!here.kind,
        rows: inside(chapter),
      }))
    : [{ chapter: null, now: false, rows: rows(places) }];
  return [{ chapter: null, now: false, rows: [edge(0)] }, ...middle, { chapter: null, now: false, rows: [edge(end)] }];
}
