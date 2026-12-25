/** The chapters of a guide as the reader sees them: the list on the first page, where to go on, and what comes next. */
import { css, html, nothing, svg, type TemplateResult } from "lit";
import { fill, size, type Words } from "./words.js";
import { NARROW } from "./sizes.js";

/** One chapter in the list. */
export interface ChapterShown {
  index: number;
  title: string;
  text: string;
  steps: number;
  /** How many parts are new in it. */
  parts: number;
  /** done, or the step the reader has come to; "out" where it does not go with what the reader has said. */
  state: "done" | "out" | "open" | { step: string; share: number };
  /** Its parts, for the small picture and to point at them. */
  ids: string[];
}
/** What a browser keeps of a guide with chapters: the page the reader has come to, by its address, and the chapters that are done. */
export interface Progress {
  at: string | null;
  done: number[];
}

export interface Showing {
  words: Words;
  /** What a chapter builds, in a small picture. */
  shot: (chapter: number) => unknown;
  go: (chapter: number) => void;
  point: (ids: string[]) => void;
}

/** A chapter that is done. */
export const TICK = html`<svg class="mark-done" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8"></circle><path d="M4.6 8.4l2.3 2.3 4.5-5"></path></svg>`;
/** A ring that fills as the chapter goes on. */
const ring = (share: number) =>
  html`<svg class="mark-ring" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7"></circle>${share ? svg`<circle class="part" cx="8" cy="8" r="7" pathLength="100" stroke-dasharray="${100 * share} 100"></circle>` : nothing}</svg>`;

export function chapterRow(c: ChapterShown, now: boolean, { words: w, shot, go, point }: Showing): TemplateResult {
  const { state } = c;
  const line =
    state === "done"
      ? w.done
      : state === "out"
        ? w.leftOut
        : state === "open"
          ? size(c, w)
          : fill(w.step, state.step, c.steps);
  return html`<button type="button" class="chapter ${state === "out" ? "out" : ""}" aria-current=${now ? "true" : nothing} @pointerenter=${() => point(c.ids)} @pointerleave=${() => point([])} @click=${() => go(c.index)}>
    ${shot(c.index)}<span><b>${c.index + 1} ${c.title}</b><small>${line}</small></span>${state === "done" ? TICK : state === "out" ? nothing : ring(state === "open" ? 0 : state.share)}</button>`;
}

/** Where the reader stopped the last time. */
export function goOn(
  c: ChapterShown,
  step: string,
  title: string,
  go: () => void,
  { words: w, shot }: Showing,
): TemplateResult {
  return html`<button type="button" class="chapter resume" @click=${go}>${shot(c.index)}<span><small>${w.goOn}</small><b>${c.index + 1} ${c.title}</b><small>${fill(w.step, step, c.steps)}: ${title}</small></span></button>`;
}

export const chapterList = (all: ChapterShown[], now: number | null, showing: Showing): TemplateResult =>
  html`<h3>${showing.words.chapters}</h3><div class="chapters">${all.map((c) => chapterRow(c, c.index === now, showing))}</div>`;

export const contentsStyles = css`
.chapters { display: grid; gap: var(--bk-space-1); margin-inline: calc(-1 * var(--bk-space-2)); }
.chapter {
  display: flex;
  align-items: center;
  gap: var(--bk-space-3);
  width: 100%;
  padding: var(--bk-space-2);
  border: 0;
  border-radius: var(--bk-radius-md);
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.chapter:hover { background: var(--bk-layer-sunken-bg); }
.chapter[aria-current] { box-shadow: inset 0 0 0 2px var(--bk-accent-solid); }
.chapter:focus-visible { outline: var(--bk-focus-width) solid var(--bk-focus-color, var(--bk-accent-ring)); outline-offset: 2px; }
.chapter > span { flex: 1; min-width: 0; line-height: var(--bk-line-height-tight); }
.chapter > .pic { flex: none; width: 60px; }
.chapter b { display: block; font-weight: var(--bk-weight-semibold); overflow-wrap: anywhere; }
.chapter small { display: block; margin-top: 2px; color: var(--bk-text-muted); font-size: var(--bk-text-sm); }
.chapter.out { color: var(--bk-text-muted); }
.chapter.out .pic { opacity: .45; }
.chapter.out b { font-weight: var(--bk-weight-medium); }
.resume { margin-bottom: var(--bk-space-2); margin-inline: calc(-1 * var(--bk-space-2)); width: calc(100% + 2 * var(--bk-space-2)); }
.resume > .pic { width: 92px; }
.chapter svg { flex: none; width: 22px; height: 22px; }
.mark-done circle { fill: var(--bk-accent-solid); }
.mark-done path { fill: none; stroke: var(--bk-on-accent); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.mark-ring circle { fill: none; stroke: var(--bk-line); stroke-width: 1.6; }
.mark-ring .part { stroke: var(--bk-accent-solid); stroke-width: 2; rotate: -90deg; transform-origin: 50% 50%; }
.more { margin-top: var(--bk-space-5); }
.more summary { cursor: pointer; font-size: var(--bk-text-md); font-weight: var(--bk-weight-medium); color: var(--bk-text); padding-block: var(--bk-space-1); }
.more summary:focus-visible { outline: var(--bk-focus-width) solid var(--bk-focus-color, var(--bk-accent-ring)); outline-offset: 2px; }
.phone { display: flex; align-items: center; gap: var(--bk-space-4); margin-top: var(--bk-space-2); }
.phone .code { flex: none; padding: 8px; border-radius: var(--bk-radius-md); background: #fff; }
.phone .code svg { display: block; width: 116px; height: 116px; }
.phone p { margin: 0; font-size: var(--bk-text-md); }
.which { display: block; margin-bottom: var(--bk-space-3); font-size: var(--bk-text-md); }
.which select { display: block; width: 100%; margin-top: var(--bk-space-1); padding: var(--bk-space-2); border: var(--bk-border-width) solid var(--bk-line); border-radius: var(--bk-radius-md); background: var(--bk-surface); color: inherit; font: inherit; }
@container ${NARROW} { .resume > .pic { width: 76px; } }
@media (forced-colors: active) { .chapter[aria-current] { outline: 2px solid Highlight; } }
`;
