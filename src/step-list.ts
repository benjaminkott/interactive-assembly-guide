/** All steps of the guide by their names, as rows of a list: what is done, where the reader is, and what is still to come. */
import { css, html, nothing, type TemplateResult } from "lit";
import { numberOf, type Page, type Place } from "./choices.js";
import { TICK, type ChapterShown } from "./contents.js";
import { TICK_ICON } from "./title-bar.js";
import { size, type Words } from "./words.js";
import { NARROW } from "./sizes.js";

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

export interface Listing {
  words: Words;
  go: (to: StepRow["to"]) => void;
  chapter: (index: number) => void;
  /** What stands under the row of the current step. */
  inside: TemplateResult | null;
}

const ticked = html`<svg class="ticked" viewBox="0 0 16 16" aria-hidden="true"><path d=${TICK_ICON}></path></svg>`;

const line = (r: StepRow, { words: w, go, inside }: Listing): TemplateResult => {
  const now = r.state === "now";
  const about = r.question === "open" ? w.yours : r.question === "out" ? w.leftOut : "";
  return html`<li class="${now ? "is-now" : r.state === "done" ? "is-done" : ""} ${r.question ? `asks ${r.question}` : ""}">
    <button type="button" tabindex="-1" class="row" aria-current=${now ? "step" : nothing} @click=${() => go(r.to)}><span class="nr">${r.nr}</span><span class="called">${r.title}${about ? html`<small>${about}</small>` : nothing}</span>${r.state === "done" ? html`${ticked}<span class="spoken">${w.done}</span>` : nothing}</button>${now && inside ? html`<div class="inside">${inside}</div>` : nothing}</li>`;
};
const heading = (c: ChapterShown, now: boolean, { words: w, chapter }: Listing): TemplateResult =>
  html`<button type="button" tabindex="-1" class="group" aria-current=${now ? "step" : nothing} @click=${() => chapter(c.index)}><span class="nr">${c.index + 1}</span><b>${c.title}</b><small>${c.state === "out" ? w.leftOut : size({ steps: c.steps, parts: 0 }, w)}</small>${c.state === "done" ? html`${TICK}<span class="spoken">${w.done}</span>` : html`<span class="gap"></span>`}</button>`;

export const stepList = (groups: StepGroup[], listing: Listing): TemplateResult =>
  html`<nav class="index" aria-label=${listing.words.allSteps} @keydown=${move} @focusin=${landed}>${groups.map(
    ({ chapter, now, rows }) =>
      html`<section class=${chapter?.state === "out" ? "left-out" : ""}>${chapter ? heading(chapter, now, listing) : nothing}<ol>${rows.map((r) => line(r, listing))}</ol></section>`,
  )}</nav>`;

const stopsIn = (index: Element) => [...index.querySelectorAll<HTMLElement>(".row, .group")];
/** The list is one stop for the tab key: the row the reader was on last, and before that the current step. */
export function oneStop(root: DocumentFragment | HTMLElement, to?: HTMLElement): void {
  const index = root.querySelector(".index");
  if (!index) {
    return;
  }
  const all = stopsIn(index);
  const stop = to ?? all.find((r) => r.tabIndex === 0) ?? all.find((r) => r.ariaCurrent) ?? all[0];
  for (const r of all) {
    r.tabIndex = r === stop ? 0 : -1;
  }
}
/** Up, down, Home and End go through the rows. The page stays, whatever the key. */
function move(e: KeyboardEvent): void {
  if (e.ctrlKey || e.metaKey || e.altKey) {
    return;
  }
  const all = stopsIn(e.currentTarget as Element);
  const at = all.indexOf((e.target as Element).closest<HTMLElement>(".row, .group")!);
  const to = { ArrowUp: Math.max(0, at - 1), ArrowDown: at + 1, Home: 0, End: all.length - 1 }[e.key];
  if (to !== undefined) {
    e.preventDefault();
    all[Math.min(to, all.length - 1)]?.focus();
  }
}
const landed = (e: FocusEvent) => {
  const row = (e.target as Element).closest<HTMLElement>(".row, .group");
  if (row) {
    oneStop((e.currentTarget as HTMLElement).parentElement!, row);
  }
};

/** Puts the current step near the top of the list: a little of what is done above it, and what comes below. */
export async function seatList(root: DocumentFragment | HTMLElement): Promise<void> {
  const index = root.querySelector<HTMLElement>(".index");
  if (!index) {
    return;
  }
  const notes = index.querySelectorAll<HTMLElement & { updateComplete: Promise<unknown> }>(".inside bk-alert");
  await Promise.all([...notes].map((n) => n.updateComplete));
  const row = index.querySelector("[aria-current]");
  if (row) {
    const above = row.getBoundingClientRect().top - index.getBoundingClientRect().top;
    index.scrollTop += above - Math.min(104, index.clientHeight * 0.3);
  }
}

export const stepListStyles = css`
.index {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 0 var(--bk-space-5) var(--bk-space-5);
  border-top: var(--bk-border-width) solid var(--bk-line);
  font-size: var(--bk-text-md);
  line-height: var(--bk-line-height-tight);
}
.index > section:first-child { margin-top: var(--bk-space-2); }
.index ol { list-style: none; margin: 0; padding: 0; }
.index li { border-radius: var(--bk-radius-md); }
.index section:has(.group) { margin-top: var(--bk-space-2); }
.row, .group {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: var(--bk-space-3);
  width: 100%;
  margin: 0;
  padding: 10px var(--bk-space-3);
  border: 0;
  border-radius: var(--bk-radius-md);
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
/* A row that the arrow keys reach is not left under its chapter's name. */
section:has(.group) .row { scroll-margin-top: 56px; }
.row:hover { background: var(--bk-layer-sunken-bg); }
.row:focus-visible, .group:focus-visible { outline: var(--bk-focus-width) solid var(--bk-focus-color, var(--bk-accent-ring)); outline-offset: -2px; }
.nr {
  flex: none;
  box-sizing: border-box;
  min-width: 28px;
  color: var(--bk-text-muted);
  font-variant-numeric: tabular-nums lining-nums;
  text-align: center;
}
.called { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.called small { display: block; margin-top: 2px; color: var(--bk-text-muted); font-size: var(--bk-text-sm); font-weight: var(--bk-weight-normal); }
.is-done .called, .asks.out .called, .left-out b { color: var(--bk-text-muted); }
.ticked { flex: none; width: 18px; height: 18px; fill: none; stroke: var(--bk-accent-solid); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.index .is-now { background: var(--bk-layer-sunken-bg); }
.is-now .called { font-weight: var(--bk-weight-semibold); }
.asks .nr { margin-block: -4px; padding-block: 4px; border-radius: 9em; outline: 1.5px dashed var(--bk-line-strong); outline-offset: -1px; }
.is-now .nr:not(:empty), .group[aria-current] .nr {
  margin-block: -4px;
  padding-block: 4px;
  border-radius: 9em;
  outline: 0;
  background: var(--bk-accent-solid);
  color: var(--bk-on-accent);
  font-weight: 700;
}
.inside { padding: 0 var(--bk-space-4) var(--bk-space-4) calc(28px + 2 * var(--bk-space-3)); line-height: var(--bk-line-height-body); }
.inside .notes { margin-top: var(--bk-space-3); }
/* The chapter's name stays in sight while its steps scroll. */
.group {
  position: sticky;
  top: 0;
  z-index: 1;
  align-items: center;
  margin-bottom: var(--bk-space-1);
  border-bottom: var(--bk-border-width) solid var(--bk-line);
  border-radius: 0;
  background: var(--bk-surface);
}
.group b { flex: 1; min-width: 0; font-weight: var(--bk-weight-semibold); overflow-wrap: anywhere; }
.group:hover b { color: var(--bk-accent-text); text-decoration: underline; }
.group .nr { color: var(--bk-text); font-weight: var(--bk-weight-semibold); }
.group small { color: var(--bk-text-muted); font-size: var(--bk-text-sm); }
.group svg, .group .gap { flex: none; width: 18px; height: 18px; }
@media (forced-colors: active) {
  .index .is-now { outline: 2px solid Highlight; outline-offset: -2px; }
  .is-now .nr:not(:empty), .group[aria-current] .nr { forced-color-adjust: none; background: Highlight; color: HighlightText; }
  .is-now .row:focus-visible { outline-offset: -6px; }
  .ticked { stroke: CanvasText; }
}
/* For a finger. */
@container ${NARROW} {
  .index { padding-inline: var(--bk-space-2); }
  .row, .group { min-height: 44px; padding-block: var(--bk-space-3); }
}
`;
