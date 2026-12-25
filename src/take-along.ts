/** The button in the title bar that gives the guide along: on paper, or as a video, wide or tall. */
import { css, html, nothing, type TemplateResult } from "lit";
import type { FilmShape } from "./film-size.js";
import type { Words } from "./words.js";

export interface TakeAlong {
  /** What is being made: the sheet, or how many percent of the video are there. */
  making: "sheet" | number | null;
  /** Why the last one failed. */
  unmade: string | null;
  /** The chapters that can be taken alone, each with its index. */
  chapters: { index: number; title: string }[];
  /** The chapter that is taken; null is the whole guide. */
  taking: number | null;
  /** What is offered. */
  kinds: { pdf: boolean; video: boolean };
  words: Words;
  /** The button is its icon alone, and says its name when it is pointed at. */
  small: boolean;
  take: (chapter: number | null) => void;
  sheet: () => void;
  film: (shape: FilmShape) => void;
  stop: () => void;
}

/** What the attribute `exports` offers: everything, or only what it names. */
export function kindsOf(exports: boolean | string | null): TakeAlong["kinds"] {
  const named = typeof exports === "string" ? exports.toLowerCase().split(/[\s,]+/) : [];
  const all = exports === true || (named.length === 1 && ["", "true", "exports"].includes(named[0]!));
  return {
    pdf: all || named.includes("pdf"),
    // A browser that encodes no video, or a page without https, has none to give.
    video: (all || named.includes("video")) && "VideoEncoder" in globalThis,
  };
}

/** Each on a grid of 24: a page with lines, a wide screen and a tall one. */
const PICTURES = {
  sheet: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  wide: "M2 6h20v12H2zM10 9.5v5l4-2.5z",
  tall: "M7 2h10v20H7zM10.5 9.5v5l4-2.5z",
};
const row = (picture: keyof typeof PICTURES, name: string, about: string, go: () => void) =>
  html`<button type="button" class="kind" @click=${go}><svg viewBox="0 0 24 24" aria-hidden="true"><path d=${PICTURES[picture]}></path></svg><span>${name}<small>${about}</small></span></button>`;

export function takeAlong(t: TakeAlong): TemplateResult {
  const w = t.words;
  const films = typeof t.making === "number";
  return html`<bk-popover class="along" label=${w.take} placement="bottom-end">
    <bk-button slot="trigger" icon="download" label=${films ? `${w.filming}, ${t.making} %` : w.take} ?hide-tooltip=${!t.small} ?loading=${t.making === "sheet"}>${films ? html`<span class="percent">${t.making} %</span>` : t.small ? nothing : html`<span class="word">${w.take}</span>`}</bk-button>
    <div class="kinds">${
      films
        ? html`<bk-progress label=${w.filming} value=${t.making as number} show-value></bk-progress><bk-button class="stop" @click=${t.stop}>${w.stop}</bk-button>`
        : html`${
            t.chapters.length
              ? html`<label class="which">${w.which}<select ?disabled=${t.making !== null} @change=${(e: Event) => {
                  const { value } = e.target as HTMLSelectElement;
                  t.take(value ? Number(value) : null);
                }}><option value="" ?selected=${t.taking === null}>${w.wholeGuide}</option>${t.chapters.map((c) => html`<option value=${c.index} ?selected=${t.taking === c.index}>${c.index + 1} ${c.title}</option>`)}</select></label>`
              : nothing
          }${t.kinds.pdf ? row("sheet", w.print, w.printFor, t.sheet) : nothing}${t.kinds.video ? html`${row("wide", w.filmWide, w.filmWideFor, () => t.film("wide"))}${row("tall", w.filmTall, w.filmTallFor, () => t.film("tall"))}` : nothing}`
    }${t.unmade ? html`<bk-alert variant="soft" tone="danger" live>${t.unmade}</bk-alert>` : nothing}</div>
  </bk-popover>`;
}

export const takeAlongStyles = css`
.along { flex: none; }
.kinds { display: grid; gap: var(--bk-space-1); min-width: min(17rem, 100%); }
.kinds .which { margin: var(--bk-space-1) var(--bk-space-2) var(--bk-space-2); }
.kind {
  display: flex;
  align-items: center;
  gap: var(--bk-space-3);
  width: 100%;
  min-height: 52px;
  padding: var(--bk-space-2);
  border: 0;
  border-radius: var(--bk-radius-md);
  background: none;
  color: inherit;
  font: inherit;
  font-weight: var(--bk-weight-medium);
  line-height: var(--bk-line-height-tight);
  text-align: start;
  cursor: pointer;
}
.kind:hover { background: var(--bk-layer-sunken-bg); }
.kind:focus-visible { outline: var(--bk-focus-width) solid var(--bk-focus-color, var(--bk-accent-ring)); outline-offset: -2px; }
.kind svg { flex: none; width: 28px; height: 28px; fill: none; stroke: var(--bk-accent-text); stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
.kind small { display: block; margin-top: 2px; color: var(--bk-text-muted); font-size: var(--bk-text-sm); font-weight: var(--bk-weight-normal, 400); }
.kinds .stop { justify-self: end; margin-top: var(--bk-space-2); }
.percent { font-variant-numeric: tabular-nums; }
@container (max-width: 760px) { .along .word { display: none; } .along bk-button:has(.word) { --bk-button-gap: 0px; } }
`;
