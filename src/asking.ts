/** What the reader chooses, as the player shows it: the question, the line on a step of a way, all choices at a glance. */
import { css, html, nothing, type TemplateResult } from "lit";
import { letter } from "./choices.js";
import type { Words } from "./words.js";
import { fill } from "./words.js";
import { LOW, NARROW, SIDEWAYS } from "./sizes.js";

/** One of the ways to go on, with its texts in the reader's language. */
export interface WayShown {
  name: string;
  title: string;
  text: string;
  /** The parts only this way needs, each name once with the part that shows it. */
  parts: { name: string; id: string }[];
  /** What is needed besides, only for this way: tools, and cables. */
  supplies: string[];
  /** The player's own second way of a yes-or-no question. */
  out: boolean;
}
export interface ChoiceShown {
  index: number;
  title: string;
  text: string;
  yesNo: boolean;
  /** The reader comes to it again after the first page. */
  again: boolean;
  ways: WayShown[] /** the way taken, once the reader has said so */;
  taken: string | null;
}

export interface Asking {
  words: Words;
  /** A part alone in a small picture. */
  shot: (id: string) => unknown;
  take: (choice: number, way: string) => void;
}

const round = (i: number) => html`<span class="letter" aria-hidden="true">${letter(i)}</span>`;
const first = (way: WayShown, { shot }: Asking) =>
  way.parts[0] ? shot(way.parts[0].id) : html`<span class="pic none"></span>`;

/** The question in the picture's place: each way as its first step on the model. `flat` lays the pictures above each other, for a product that is wide. */
export function waysToGo(
  choice: ChoiceShown,
  picture: (way: WayShown) => unknown,
  flat: boolean,
  asking: Asking,
): TemplateResult {
  const { words: w, take, shot } = asking;
  const replay = (e: Event) => {
    const own = (e.currentTarget as HTMLElement).querySelector("assembly-guide") as
      | (HTMLElement & { calm: boolean; share: number; toggle(): void })
      | null;
    if (own && !own.calm && own.share === 1) {
      own.toggle();
    }
  };
  return html`<div class="ways ${choice.ways.length > 2 ? "many" : flat ? "flat" : ""}" role="group" tabindex="-1" aria-label=${w.ways} @step=${(e: Event) => e.stopPropagation()}>${choice.ways.map(
    (way, i) => html`
    <button type="button" class="way" aria-label=${choice.taken === way.name ? `${way.title}, ${w.chosen}` : way.title} aria-pressed=${choice.taken === way.name} aria-keyshortcuts=${letter(i)} @pointerenter=${replay} @focus=${replay} @click=${() => take(choice.index, way.name)}>
      <span class="view" aria-hidden="true">${picture(way)}</span>
      <span class="label">${round(i)}<span>${way.title}${choice.taken === way.name ? html`<small>${w.chosen}</small>` : nothing}</span>
        ${way.parts.length ? html`<span class="things" aria-hidden="true">${way.parts.slice(0, 3).map(({ id }) => shot(id))}</span>` : nothing}</span>
    </button>`,
  )}</div>`;
}

/** The question in the panel: what each way is about and what it needs. */
export function question(choice: ChoiceShown, { words: w }: Asking): TemplateResult {
  const also = (way: WayShown) =>
    way.supplies.length ? html`<p class="what">${w.supplies}: ${way.supplies.join(", ")}</p>` : nothing;
  return html`<p class="text">${choice.text || (choice.yesNo ? w.upToYou : w.pickOne)}</p>
    <ul class="needs">${choice.ways.map((way, i) =>
      way.out && !way.parts.length && !way.supplies.length
        ? nothing
        : html`<li>${round(i)}<div><p><b>${way.title}</b></p>
      ${way.text ? html`<p>${way.text}</p>` : nothing}${way.parts.length ? html`<p class="what">${way.parts.map((p) => p.name).join(", ")}</p>` : nothing}${also(way)}</div></li>`,
    )}</ul>`;
}

/** On a step of a way: which one it is, and how to take another. */
export function takenLine(choice: ChoiceShown, ask: () => void, { words: w, take }: Asking): TemplateResult {
  const i = choice.ways.findIndex((way) => way.name === choice.taken);
  const out = choice.ways.find((way) => way.out);
  return html`<p class="chosen">${choice.yesNo ? html`<span>${w.optional}</span>` : html`${round(i)}<span>${choice.ways[i]?.title}</span>`}
    <button type="button" class="change" aria-label=${`${choice.yesNo ? w.leaveOut : w.change}: ${choice.title}`} @click=${() => (choice.yesNo && out ? take(choice.index, out.name) : ask())}>${choice.yesNo ? w.leaveOut : w.change}</button></p>`;
}

/** On the first page: every choice, open or made. */
export function allChoices(choices: ChoiceShown[], point: (ids: string[]) => void, asking: Asking): TemplateResult {
  const { words: w, take } = asking;
  // The guide asks again only where a step hangs on the choice: the line may not promise it for the others.
  const open = choices.filter((c) => c.taken === null);
  const together = open.length > 0 && open.every((c) => c.again);
  const later = html`<p class="later">${w.askLater}</p>`;
  return html`<h3>${w.yours}</h3><div class="picks">${choices.map(
    (c) =>
      html`<fieldset><legend>${c.title}</legend><div class="pair">${c.ways.map(
        (way) => html`
      <button type="button" class="small" aria-pressed=${c.taken === way.name} @pointerenter=${() => point(way.parts.map((p) => p.id))} @pointerleave=${() => point([])} @click=${() => take(c.index, way.name)}>${first(way, asking)}<span>${way.title}</span></button>`,
      )}</div>${!together && c.taken === null && c.again ? later : nothing}</fieldset>`,
  )}</div>
    ${together ? later : nothing}`;
}

/** At the end: what was built. */
export function built(choices: ChoiceShown[], ask: (choice: number) => void, asking: Asking): TemplateResult {
  const { words: w } = asking;
  return html`<h3>${w.builtWith}</h3><ul class="built">${choices.map((c) => {
    const way = c.ways.find((x) => x.name === c.taken) ?? c.ways[0]!;
    return html`<li>${first(way, asking)}<span>${way.out ? fill(w.without, c.ways[0]!.title) : way.title}</span>
      <button type="button" class="change" aria-label=${`${w.change}: ${c.title}`} @click=${() => ask(c.index)}>${w.change}</button></li>`;
  })}</ul>`;
}

/** An open ring, and the tick in it once the product is `together`. */
export const tick = (together: boolean, text: string): TemplateResult =>
  html`<div class="all ${together ? "on" : ""}"><svg class="tick" viewBox="0 0 52 52" aria-hidden="true"><circle class="ring" cx="26" cy="26" r="22.5"></circle><circle class="full" cx="26" cy="26" r="24"></circle><path d="M15 27l8 8 15-17"></path></svg><p>${text}</p></div>`;

export const askingStyles = css`
.letter {
  flex: none;
  display: inline-grid;
  place-items: center;
  box-sizing: border-box;
  width: 1.9em;
  height: 1.9em;
  border-radius: 50%;
  background: var(--bk-accent-solid);
  color: var(--bk-on-accent);
  font-size: var(--bk-text-sm);
  font-weight: 700;
  line-height: 1;
}
.ways {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(200px, 40%), 1fr));
  grid-auto-rows: minmax(0, 1fr);
  gap: var(--bk-space-4);
  padding: max(var(--bk-space-6), var(--room-above, 0px)) var(--bk-space-6) max(var(--bk-space-6), var(--room-below, 0px));
  background: var(--assembly-guide-stage-bg, var(--bk-layer-sunken-bg));
  outline: 0;
}
/* The question itself has the focus when it comes, so that a second press of the key does not take the first way. */
.ways:focus-visible::before {
  content: "";
  position: absolute;
  inset: max(4px, var(--room-above, 0px) - 6px) 4px max(4px, var(--room-below, 0px) - 6px);
  border-radius: var(--bk-radius-lg, 12px);
  outline: var(--bk-focus-width) solid var(--bk-focus-color, var(--bk-accent-ring));
  pointer-events: none;
}
.ways.flat { grid-template-columns: minmax(0, 1fr); }
/* Three or more: two in a row, so that each picture is wider than high; a last one alone has the row. */
.ways.many { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.many .way:last-child:nth-child(odd) { grid-column: 1 / -1; }
.many .things { display: none; }
.way {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: var(--bk-radius-lg, 12px);
  background: var(--bk-surface);
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
  overflow: hidden;
  box-shadow: 0 0 0 1px var(--bk-line);
  transition: box-shadow var(--bk-duration);
}
.way:hover { box-shadow: 0 0 0 2px var(--bk-line-hover); }
.way[aria-pressed="true"] { box-shadow: 0 0 0 3px var(--bk-accent-solid); }
.way:focus-visible, .small:focus-visible { outline: var(--bk-focus-width) solid var(--bk-focus-color, var(--bk-accent-ring)); outline-offset: 4px; }
.view { flex: 1; min-height: 0; position: relative; }
.view assembly-guide { position: absolute; inset: 0; min-height: 0; pointer-events: none; background: none; --assembly-guide-stage-bg: transparent; }
.label {
  display: flex;
  align-items: center;
  gap: var(--bk-space-3);
  padding: var(--bk-space-3) var(--bk-space-4);
  font-weight: var(--bk-weight-semibold);
  line-height: var(--bk-line-height-tight);
  overflow-wrap: anywhere;
}
.label > span:nth-child(2) { flex: 1; min-width: 0; }
.label small { display: block; margin-top: 2px; color: var(--bk-text-muted); font-size: var(--bk-text-sm); font-weight: var(--bk-weight-normal, 400); }
.things { flex: none; display: flex; gap: var(--bk-space-2); }
.things .pic { width: 52px; }
.needs, .built { list-style: none; margin: 0; padding: 0; }
.needs { display: grid; gap: var(--bk-space-5); margin-top: var(--bk-space-6); }
.needs li { display: grid; grid-template-columns: auto 1fr; gap: var(--bk-space-3); }
.needs p { margin: 0; }
.what { color: var(--bk-text-muted); font-size: var(--bk-text-md); line-height: var(--bk-line-height-tight); }
.chosen { display: flex; align-items: center; gap: var(--bk-space-2); margin: 0 0 var(--bk-space-3); font-size: var(--bk-text-md); line-height: var(--bk-line-height-tight); }
.change {
  flex: none;
  min-height: var(--bk-target-floor, 24px);
  padding: var(--bk-space-1);
  border: 0;
  background: none;
  color: var(--bk-accent-text);
  font: inherit;
  font-size: var(--bk-text-md);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.change:focus-visible { outline: var(--bk-focus-width) solid var(--bk-focus-color, var(--bk-accent-ring)); border-radius: var(--bk-radius-xs); }
.pic.none { display: grid; place-items: center; background: none; box-shadow: inset 0 0 0 1.5px var(--bk-line); }
.pic.none::before { content: ""; width: 34%; height: 2px; background: var(--bk-text-muted); }
.picks { display: grid; gap: var(--bk-space-5); }
.picks fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
.picks legend { padding: 0; margin-bottom: var(--bk-space-2); font-size: var(--bk-text-md); font-weight: var(--bk-weight-medium); }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: var(--bk-space-2); }
.small {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  align-items: center;
  gap: var(--bk-space-2);
  padding: var(--bk-space-2);
  border: 0;
  border-radius: var(--bk-radius-md);
  background: none;
  color: inherit;
  font: inherit;
  font-size: var(--bk-text-md);
  line-height: var(--bk-line-height-tight);
  text-align: start;
  overflow-wrap: anywhere;
  hyphens: auto;
  cursor: pointer;
  box-shadow: 0 0 0 1px var(--bk-line);
}
.small:hover { box-shadow: 0 0 0 2px var(--bk-line-hover); }
.small[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--bk-accent-solid); font-weight: var(--bk-weight-semibold); }
.later { margin: var(--bk-space-3) 0 0; color: var(--bk-text-muted); font-size: var(--bk-text-sm); line-height: var(--bk-line-height-tight); }
.built li {
  display: grid;
  grid-template-columns: 44px 1fr auto;
  align-items: center;
  gap: var(--bk-space-3);
  padding: var(--bk-space-2) 0;
  border-bottom: var(--bk-border-width) solid var(--bk-line);
  font-size: var(--bk-text-md);
  line-height: var(--bk-line-height-tight);
}
.all { display: flex; align-items: center; gap: var(--bk-space-4); margin-bottom: var(--bk-space-4); font-weight: var(--bk-weight-semibold); }
.all p { margin: 0; }
.tick { flex: none; width: 56px; height: 56px; }
.tick .ring { fill: none; stroke: var(--bk-line-hover); stroke-width: 3; }
.tick .full { fill: var(--bk-accent-solid); }
.all:not(.on) :is(.full, path) { visibility: hidden; }
.tick path { fill: none; stroke: var(--bk-on-accent); stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; }
@media (prefers-reduced-motion: no-preference) {
  .on .full { transform-origin: 50% 50%; animation: pop .5s cubic-bezier(.3, 1.6, .5, 1) backwards; }
  .on path { stroke-dasharray: 40; animation: write .35s .3s ease-out backwards; }
}
@keyframes pop { from { scale: 0; } }
@keyframes write { from { stroke-dashoffset: 40; } }
@container ${NARROW} {
  /* The cards need the height more than the text, which says the same once more and can be scrolled. */
  .frame:not(.listing):has(.ways) > .side { max-height: 36cqh; }
  .ways { gap: var(--bk-space-2); padding: max(var(--bk-space-3), var(--room-above, 0px)) var(--bk-space-3) max(var(--bk-space-3), var(--room-below, 0px)); }
  .label { gap: var(--bk-space-2); padding: var(--bk-space-2) var(--bk-space-3); font-size: var(--bk-text-md); }
  .things .pic { width: 36px; }
  .ways:not(.flat) .things { display: none; }
  .needs { gap: var(--bk-space-3); margin-top: var(--bk-space-3); }
  .tick { width: 40px; height: 40px; }
}
@media (forced-colors: active) { .way, .small { border: 1px solid ButtonText; } .way[aria-pressed="true"], .small[aria-pressed="true"] { border: 3px solid Highlight; } }
/* Where the height is short, two ways stand side by side: above each other their pictures would be stripes. */
@container ${LOW} { .ways:not(.many) { grid-template-columns: repeat(2, minmax(0, 1fr)); } .ways .things { display: none; } }
@container ${SIDEWAYS} { .ways:not(.many) { grid-template-columns: repeat(2, minmax(0, 1fr)); } .ways .things { display: none; } }
`;
