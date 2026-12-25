/** What stands at the bottom of the picture in a wide player: the play button, which step this is and what it is called. */
import { css, html, nothing, type TemplateResult } from "lit";
import type { TitleBar } from "./title-bar.js";
import { fill } from "./words.js";

export function wordsOf({ number, count, title, above, guide, words }: TitleBar): TemplateResult {
  const before = number === "list";
  const none = before || number === "done";
  const name = guide === title ? "" : guide;
  // The page is told once: the guide's name is that of the whole player already, and the number is said in words.
  return html`<div class="now" aria-live="polite" aria-atomic="true">
    <span class="spoken">${above && none ? "" : before ? words.before : none ? fill(words.allDone, count) : fill(words.step, number, count)}</span>
    <div class="where">${name ? html`<span class="name" aria-hidden="true">${name}</span>` : nothing}${name && above ? html`<span aria-hidden="true">·</span>` : nothing}${above ? html`<button type="button" class="above" title=${words.chapters} @click=${above.go}>${above.text}</button>` : nothing}</div>
    <div class="head">${none ? nothing : html`<span class="number" aria-hidden="true">${number} <i>/ ${count}</i></span>`}<h2>${title}</h2></div>
  </div>`;
}

/** Whether the player is wide: the same line as in the container queries of the styles. */
export const NARROW = 760;

export const controlsStyles = css`
.wide { grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) min(400px, 38cqw); }
.wide > .stage { grid-area: 1 / 1 / 3 / 2; }
.wide > .side { grid-area: 1 / 2 / 3 / 3; }
.wide > .tools { grid-area: 1 / 2; display: flex; justify-content: flex-end; padding: var(--bk-space-4) var(--bk-space-8) var(--bk-space-3); border-inline-start: var(--bk-border-width) solid var(--bk-line); }
.wide > .tools + .side { grid-area: 2 / 2; }
.wide > .tools + .side > .body { padding-top: var(--bk-space-3); }
.scrub { flex: 1; min-width: 0; }
.scrub bk-input-slider { display: block; }
/* The ground of the picture comes in behind the words. The model can be taken hold of through them. */
.wide .bar {
  inset-inline: 0;
  bottom: 0;
  z-index: 4;
  align-items: flex-end;
  padding: var(--bk-space-8) var(--bk-space-6) var(--bk-space-4);
  background: linear-gradient(transparent, var(--assembly-guide-stage-bg, var(--bk-layer-sunken-bg)) 28px);
  pointer-events: none;
}
.wide .bar :is(bk-button, bk-input-slider, .above) { pointer-events: auto; }
/* In the middle of a title of one line; a longer one grows upwards, and the button stays. */
.wide .bar > bk-button { margin-bottom: 15px; }
.wide .now { display: block; }
.wide .where { display: flex; gap: .4em; height: 1.35em; color: var(--bk-text-muted); font-size: var(--bk-text-sm); line-height: 1.35; }
.wide .where > * { flex: 0 1 auto; min-width: 0; }
.wide .where .name { max-width: none; font-size: inherit; }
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
.head h2 { min-width: 0; color: var(--bk-text-heading); text-wrap: balance; overflow-wrap: anywhere; }
.number { flex: none; color: var(--bk-accent-text); font-variant-numeric: tabular-nums lining-nums; }
.number i { font-style: normal; font-weight: 500; opacity: .75; }
.wide .scrub bk-input-slider { height: 28px; margin-top: 2px; }
/* A page without a movement keeps the slider's place, so that its title stands where the others do. */
.scrub .away { visibility: hidden; }
/* As in the room that is kept: a low player leaves out the line over the title. */
@container (max-height: 440px) {
  .wide .where { display: none; }
  .wide .bar > bk-button { margin-bottom: 6px; }
  .wide > .tools { padding-block: var(--bk-space-2); }
}
`;
