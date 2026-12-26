/** What stands in the picture: at its bottom the play button, which step this is, what it is called and the line; and the switch, above the panel or on a phone at the top. */
import { css, html, nothing, type TemplateResult } from "lit";
import { CLAMPED } from "./room.js";
import type { Stop, TitleBar } from "./title-bar.js";
import { fill, type Words } from "./words.js";
import { LOW, NARROW } from "./sizes.js";

export function wordsOf({ number, count, title, above, guide, words }: TitleBar): TemplateResult {
  const before = number === "list";
  const none = before || number === "done";
  const name = guide === title ? "" : guide;
  // The page is told once: the guide's name is that of the whole player already, and the number is said in words.
  return html`<div class="now" aria-live="polite" aria-atomic="true">
    <span class="spoken">${above && none ? "" : before ? words.before : none ? fill(words.allDone, count) : fill(words.step, number, count)}</span>
    <div class="where">${name ? html`<span class="name" aria-hidden="true">${name}</span>` : nothing}${name && above ? html`<span class="dot" aria-hidden="true">·</span>` : nothing}${above ? html`<button type="button" class="above" title=${words.chapters} @click=${above.go}>${above.text}</button>` : nothing}</div>
    <div class="head">${none ? nothing : html`<span class="number" aria-hidden="true">${number} <i>/ ${count}</i></span>`}<h2>${title}</h2></div>
  </div>`;
}

/** A part of the line: a page, or a chapter the reader is not in. */
export interface Piece extends Stop {
  /** Where the pieces of the reader's own chapter begin and end. */
  own?: "first" | "last";
}
/**
 * All pages of the guide as one line. The page the reader is on takes the larger part of it, and there the slider goes
 * through its motion; it stands before the pieces and is put among them by its order, so that it stays the same element.
 * The slider is the one stop for the tab key, and its arrow keys go through the motion. Everywhere else they turn the page.
 */
export function lineOf(
  pieces: Piece[],
  { moves, asks, name }: { moves: boolean; asks: boolean; name: string },
  slider: TemplateResult,
): TemplateResult {
  const now = pieces.findIndex((p) => p.state === "now");
  return html`<div class="line ${asks ? "asks" : ""}" role="group" aria-label=${name}><div class="playing" style="order:${now}" ?hidden=${!moves}>${slider}</div>${pieces.map(
    (
      p,
      i,
    ) => html`<div class="piece ${p.state === "now" ? "here" : p.state} ${p.edge ? "edge" : ""} ${p.out ? "out" : ""} ${p.own ?? ""}" style="order:${i};--share:${p.share}" title=${p.title} ?hidden=${moves && i === now}>
      <button type="button" tabindex="-1" aria-label=${p.label} aria-current=${i === now ? "step" : nothing} @click=${p.go}></button></div>`,
  )}</div>`;
}

/** What the panel shows: the page's own text, or all steps. */
export const viewOf = (list: boolean, words: Words, turn: (list: boolean) => void): TemplateResult =>
  html`<bk-segmented class="view-of" aria-label=${words.view} .value=${list ? "list" : "guide"} @input=${(e: Event) => e.stopPropagation()} @change=${(
    e: Event,
  ) => {
    e.stopPropagation();
    turn((e.currentTarget as HTMLElement & { value: string }).value === "list");
  }}><bk-segmented-item value="guide">${words.guide}</bk-segmented-item><bk-segmented-item value="list">${words.allSteps}</bk-segmented-item></bk-segmented>`;

export const controlsStyles = css`
.spoken { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.tools {
  grid-area: 1 / 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--bk-space-3);
  padding: var(--bk-space-4) var(--bk-space-8) var(--bk-space-3);
  border-inline-start: var(--bk-border-width) solid var(--bk-line);
}
.tools ~ .side > .body { padding-top: var(--bk-space-3); }
.scrub { flex: 1; min-width: 0; }
.scrub bk-input-slider { display: block; }
/* The ground of the picture comes in behind the words. The model can be taken hold of through them. */
.bar {
  position: absolute;
  display: flex;
  gap: var(--bk-space-4);
  inset-inline: 0;
  bottom: 0;
  z-index: 4;
  align-items: flex-end;
  padding: var(--bk-space-8) var(--bk-space-6) var(--bk-space-4);
  --ground: var(--assembly-guide-stage-bg, var(--bk-layer-sunken-bg));
  /* In steps, so that a shadow on the floor runs out and is not cut. */
  background: linear-gradient(
    transparent,
    color-mix(in srgb, var(--ground) 18%, transparent) 12px,
    color-mix(in srgb, var(--ground) 50%, transparent) 26px,
    color-mix(in srgb, var(--ground) 82%, transparent) 42px,
    var(--ground) 64px
  );
  pointer-events: none;
}
.bar :is(bk-button, bk-input-slider, .above) { pointer-events: auto; }
/* In the middle of a title of one line; a longer one grows upwards, and the button stays. */
.bar > bk-button { flex: none; margin-bottom: 15px; }
.where { display: flex; gap: .4em; height: 1.35em; color: var(--bk-text-muted); font-size: var(--bk-text-sm); line-height: 1.35; }
.where > .dot { flex: none; }
.where > :not(.dot) { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.above { margin: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
.above:hover { color: var(--bk-accent-text); text-decoration: underline; }
.above:focus-visible { outline: var(--bk-focus-width) solid var(--bk-focus-color, var(--bk-accent-ring)); outline-offset: -1px; }
.head { display: flex; gap: var(--bk-space-3); }
.head > * {
  margin: 0;
  font-family: var(--bk-font-heading, var(--bk-font));
  font-size: 24px;
  font-weight: var(--bk-weight-heading, var(--bk-weight-semibold));
  line-height: 1.25;
  letter-spacing: var(--bk-tracking-heading);
  text-transform: var(--bk-transform-heading, none);
}
.head h2 { min-width: 0; color: var(--bk-text-heading); text-wrap: balance; overflow-wrap: anywhere; ${CLAMPED} }
/* A title that is cut in the picture stands whole over the text. */
.whole { margin: 0 0 var(--bk-space-3); color: var(--bk-text-heading); font-weight: var(--bk-weight-semibold); line-height: var(--bk-line-height-tight); overflow-wrap: anywhere; }
/* Also in a page that runs from right to left it is step 2 of 4, and not 4 of 2. */
.number { flex: none; direction: ltr; color: var(--bk-accent-text); font-variant-numeric: tabular-nums lining-nums; }
.number i { font-style: normal; font-weight: 500; opacity: .75; }
.playing { min-width: 0; }
.line { display: flex; align-items: center; height: 28px; margin-top: 2px; }
/* The knob reaches a little over the ends of its track. */
.playing { flex: 0 0 42%; box-sizing: border-box; padding-inline: 4px 9px; }
.piece { position: relative; container-type: inline-size; flex: var(--share, 1) 1 0; min-width: 3px; height: 44px; }
/* The step that the reader is on is as wide without a movement; a question and the first and last pages are not. */
.line:not(.asks) > .piece.here:not(.edge) { flex: 0 0 42%; }
.piece.edge { flex: 0 0 14px; }
.piece.first { margin-inline-start: 7px; }
.piece.last { margin-inline-end: 7px; }
.piece button { position: absolute; inset: 0; margin: 0; padding: 0; border: 0; background: none; cursor: pointer; pointer-events: auto; }
.piece button::before {
  content: "";
  position: absolute;
  inset-inline: 0 3px;
  top: 19px;
  height: 6px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--bk-text) 20%, transparent);
}
.piece.done button::before { background: var(--bk-accent-solid); opacity: .5; }
.piece.here button::before { background: var(--bk-accent-solid); }
.piece.out button::before { background: none; box-shadow: inset 0 0 0 1px var(--bk-line-strong); }
.piece:not(.here) button:hover::before { background: var(--bk-line-hover); opacity: 1; }
.piece button:focus-visible { outline: var(--bk-focus-width) solid var(--bk-focus-color, var(--bk-accent-ring)); outline-offset: -6px; border-radius: var(--bk-radius-sm); }
/* A piece too narrow to be hit for sure only shows. */
@container (max-width: 23.99px) { .piece button { pointer-events: none; } }
@media (forced-colors: active) {
  /* With the mouse on it, the side that is on would lose its colour. */
  .view-of > :state(checked):hover::part(base) { background: Highlight; color: HighlightText; }
  .piece button::before { box-sizing: border-box; border: 1px solid ButtonText; background: Canvas; opacity: 1; }
  .piece:is(.done, .here) button::before { border-color: Highlight; background: Highlight; opacity: 1; }
}
/* The switch has the longer words of some languages in the narrowest panel too. */
@container (max-width: 900px) { .tools { padding-inline: var(--bk-space-5); --bk-segmented-segment-padding-md: var(--bk-space-2); } }
/* On a phone the switch lies on the picture, the words stand right above the text, and the list covers both. */
@container ${NARROW} {
  .frame { --switch-first: 1; }
  .tools { grid-area: 1 / 1; align-self: start; z-index: 6; padding: var(--bk-space-3); border: 0; pointer-events: none; }
  .tools > * { pointer-events: auto; }
  .tools ~ .side > .body { padding-top: var(--bk-space-4); }
  .frame.listing > .side { grid-area: 1 / 1 / 3 / 2; z-index: 5; max-height: none; border: 0; padding-top: calc(2 * var(--bk-space-3) + var(--bk-control-md)); background: var(--bk-surface); }
  /* The picture keeps its size behind the list, and with it the view the reader has turned it to. */
  .frame.listing { grid-template-rows: min(var(--picture), 100cqh) minmax(0, 1fr); }
  .frame.listing > .stage { visibility: hidden; }
  .bar { gap: var(--bk-space-3); padding: var(--bk-space-6) var(--bk-space-3) var(--bk-space-2); }
  .bar > bk-button { margin-bottom: 10px; }
  .where { font-size: 13px; }
  .head { gap: var(--bk-space-2); }
  .head > * { font-size: 17px; }
  .playing, .line:not(.asks) > .piece.here:not(.edge) { flex-basis: 50%; }
}
/* As in the room that is kept: a low player leaves out the line over the title. */
@container ${LOW} {
  .where { display: none; }
  .tools { padding-block: 6px 0; --bk-segmented-height-md: 36px; --bk-control-md: 36px; }
  .frame.listing > .side { padding-top: 44px; }
  .bar { padding-top: var(--bk-space-4); }
  .bar > bk-button { margin-bottom: 2px; }
}
@container (max-height: 440px) {
  .where { display: none; }
  .bar > bk-button { margin-bottom: 6px; }
  .tools { padding-block: var(--bk-space-2); }
}
`;
