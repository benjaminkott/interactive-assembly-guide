/** The bar across the top of the player: which step this is, what it is called, and a way to every other one. */
import { css, html, nothing, type TemplateResult } from "lit";
import { fill, type Words } from "./words.js";

/** One line of the bar: a page, or the place of a choice that has no page yet. */
export interface Stop {
  /** What its button is called: "3: Close the lid". */
  label: string;
  title: string;
  state: "done" | "now" | "";
  /** How wide it is against the others: the steps of a way share the room of one. */
  share: number;
  /** The reader has left this out. */
  out?: boolean;
  /** A page that is no step: the first or the last one, of the guide or of a chapter. */
  edge?: boolean;
  go: () => void;
}
/** What the bar says. */
export interface TitleBar {
  /** The step's number; "list" before the first one, "done" after the last. */
  number: string;
  /** How many numbers there are. */
  count: number;
  title: string;
  /** What stands above the title in a guide with chapters, and leads to their list. */
  above?: { text: string; go: () => void };
  /** The headings of all pages. */
  titles: string[];
  stops: Stop[];
  guide: string;
  words: Words;
}

/** A tick, on a grid of 16: it stands where the last page has no number. */
export const TICK_ICON = "M3 8.5l3.4 3.4L13 4.8";

const icon = (path: string) => html`<svg viewBox="0 0 16 16"><path d=${path}></path></svg>`;

const line = ({
  label,
  title,
  state,
  share,
  out,
  go,
}: Stop): TemplateResult => html`<button class="dot ${state === "done" ? "done" : ""} ${out ? "out" : ""}" style=${share === 1 ? nothing : `flex-grow:${share}`}
  tabindex=${state === "now" ? 0 : -1} aria-current=${state === "now" ? "step" : nothing} aria-label=${label} title=${title} @click=${go}></button>`;

export function titleBar(
  { number, count, title, titles, above, stops, guide, words }: TitleBar,
  more: unknown = nothing,
): TemplateResult {
  const none = number === "list" || number === "done";
  // Every title is laid out, unseen, so that the bar is as high on each page and the picture below it keeps its size.
  return html`<header class="top ${number === "list" ? "first" : ""}" style="--digits:${String(count).length}">
    <div class="heading">
      <div class="now" aria-live="polite" aria-atomic="true">
        <span class="pill ${number === "list" ? "list" : ""}" aria-hidden="true">${none ? icon(TICK_ICON) : html`<b>${number}</b><i>/</i><span>${count}</span>`}</span>
        <span class="spoken">${above && none ? "" : number === "list" ? words.before : number === "done" ? fill(words.allDone, count) : fill(words.step, number, count)}</span>
        <div class="heads">${above ? html`<button type="button" class="above" title=${words.chapters} @click=${above.go}>${above.text}</button>` : nothing}<div class="titles"><h2>${title}</h2>${titles.map((t) => html`<span class="room" aria-hidden="true">${t}</span>`)}</div></div>
      </div>
      <div class="name">${guide === title ? nothing : guide}</div>
      ${more}
    </div>
    <div class="dots" role="group" aria-label=${words.steps}>${stops.map(line)}</div>
  </header>`;
}

/** On a phone the guide's name stands in what the title leaves of its line: it is cut short, and gone where only a few letters would be left. */
function giveRoom(root: DocumentFragment | HTMLElement): void {
  const name = root.querySelector<HTMLElement>(".name");
  const title = root.querySelector("h2");
  const line = name?.parentElement;
  if (!name || !title || !line) {
    return;
  }
  name.style.maxWidth = name.style.visibility = "";
  if (getComputedStyle(name).position !== "absolute") {
    return;
  }
  const words = document.createRange();
  words.selectNodeContents(title);
  const text = words.getBoundingClientRect();
  const box = name.getBoundingClientRect();
  const rtl = getComputedStyle(name).direction === "rtl";
  const room = (rtl ? text.left - box.left : box.right - text.right) - 16;
  name.style.maxWidth = `${Math.max(0, room)}px`;
  if (room < Math.min(80, name.scrollWidth)) {
    name.style.visibility = "hidden";
  }
}

/** Brings the bar of the page into sight where there are too many to stand side by side, and takes the focus along. */
export function followPage(root: DocumentFragment | HTMLElement): void {
  const strip = root.querySelector<HTMLElement>(".dots");
  const now = strip?.querySelector<HTMLElement>("[aria-current]");
  giveRoom(root);
  if (!strip || !now) {
    return;
  }
  strip.scrollLeft = now.offsetLeft - (strip.clientWidth - now.offsetWidth) / 2;
  if (strip.querySelector(":focus")) {
    now.focus({ preventScroll: true });
  }
}

export const titleBarStyles = css`
.top {
  /* What a finger or a pointer can hit is higher than the bar that is seen, and reaches a little over the picture. */
  --line: 4px;
  --hit: var(--bk-target-floor);
  --over: 4px;
  grid-column: 1 / -1;
  position: relative;
  z-index: 3;
  min-width: 0;
}
@media (pointer: coarse) { .top { --hit: 44px; --over: 12px; } }
.heading {
  display: flex;
  align-items: center;
  gap: var(--bk-space-6);
  padding: var(--bk-space-4) var(--bk-space-6) calc(var(--bk-space-4) + var(--line));
}
.now { flex: 1; min-width: 0; display: flex; align-items: center; gap: var(--bk-space-4); }
.pill {
  flex: none;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .28em;
  height: 1.75em;
  min-width: calc(var(--digits) * 2ch + 2.7em);
  padding: 0 .78em;
  border-radius: 9em;
  background: var(--bk-accent-solid);
  color: var(--bk-on-accent);
  font-size: 19px;
  font-weight: 500;
  font-variant-numeric: tabular-nums lining-nums;
  line-height: 1;
  white-space: nowrap;
}
.pill b { font-weight: 700; }
.pill i { font-style: normal; opacity: .7; }
/* The first page has no number: its title begins at the edge. The room stays taken, so that titles break as on the other pages. */
.pill.list { order: 1; visibility: hidden; }
.pill svg { width: 1.05em; height: 1.05em; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; }
.spoken { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.heads { flex: 1; min-width: 0; }
.above {
  display: block;
  max-width: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--bk-text-muted);
  font: inherit;
  font-size: var(--bk-text-sm);
  line-height: 1.35;
  cursor: pointer;
}
.above:hover { color: var(--bk-accent-text); text-decoration: underline; }
.above:focus-visible { outline: var(--bk-focus-width) solid var(--bk-focus-color, var(--bk-accent-ring)); outline-offset: 1px; }
.titles { flex: 1; min-width: 0; display: grid; align-items: center; }
.titles > * {
  grid-area: 1 / 1;
  margin: 0;
  font-family: var(--bk-font-heading, var(--bk-font));
  font-size: var(--bk-type-h2);
  font-weight: var(--bk-weight-heading, var(--bk-weight-semibold));
  line-height: 1.2;
  letter-spacing: var(--bk-tracking-heading);
  text-transform: var(--bk-transform-heading, none);
  text-wrap: balance;
  overflow-wrap: anywhere;
}
.titles h2 { color: var(--bk-text-heading); }
.titles .room { visibility: hidden; }
.name {
  flex: 0 1 auto;
  max-width: 35%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--bk-text-muted);
  font-size: var(--bk-text-md);
}
.dots {
  position: absolute;
  inset-inline: 0;
  bottom: calc(-1 * var(--over));
  height: var(--hit);
  display: flex;
  overflow-x: auto;
  scrollbar-width: none;
}
.dot {
  position: relative;
  flex: 1 0 var(--bk-target-floor);
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}
/* The first page and the end are no steps: their bars are short. */
.dot:first-child, .dot:last-child { flex-grow: 0; }
.dot::before {
  content: "";
  position: absolute;
  inset-inline: 0 3px;
  bottom: var(--over);
  height: var(--line);
  background: var(--bk-track);
  transition: background var(--bk-duration);
}
.dot:last-child::before { inset-inline-end: 0; }
.dot.done::before { background: var(--bk-accent-ring); opacity: .45; }
.dot[aria-current]::before { background: var(--bk-accent-solid); }
.dot.out::before { background: none; box-shadow: inset 0 0 0 1px var(--bk-line); }
.dot:hover::before { background: var(--bk-line-hover); opacity: 1; }
.dot[aria-current]:hover::before { background: var(--bk-accent-solid); }
.dot:focus-visible {
  outline: var(--bk-focus-width) solid var(--bk-focus-color, var(--bk-accent-ring));
  outline-offset: calc(-1 * var(--bk-focus-width));
  border-radius: var(--bk-radius-xs);
}
@container (max-width: 760px) {
  .heading { padding: var(--bk-space-3) var(--bk-space-4) calc(var(--bk-space-3) + var(--line)); }
  .now { gap: var(--bk-space-3); }
  .pill { font-size: 16px; }
  .titles > * { font-size: 19px; }
  /* A phone has room for the guide's name on the overview alone. */
  .name { display: none; }
  .first .name { display: block; position: absolute; inset-inline-end: var(--bk-space-4); }
}
/* A phone held sideways: the picture and the buttons need the height. */
@container (max-height: 440px) {
  .heading { padding-block: var(--bk-space-2) calc(var(--bk-space-2) + var(--line)); }
  .pill { font-size: 16px; }
  .titles > * { font-size: 19px; }
}
/* Forced colours paint over every background: the bars get an edge, and the system's highlight says which are done. */
@media (forced-colors: active) {
  .pill { border: 1px solid CanvasText; }
  .dot::before { box-sizing: border-box; height: 6px; border: 1px solid ButtonText; background: Canvas; opacity: 1; }
  .dot.done::before { background: Highlight; opacity: 1; }
  .dot[aria-current]::before, .dot[aria-current]:hover::before { height: 10px; border-color: Highlight; background: Highlight; }
}
`;
