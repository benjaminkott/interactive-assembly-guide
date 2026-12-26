/** The guide as text to read from top to bottom, for a browser that cannot show the picture. */
import { css, html, nothing, type TemplateResult } from "lit";
import type { Asking, ChoiceShown } from "./asking.js";

/** Every choice with what its ways are about and what they need. The steps below are those of the ways pressed. */
export const waysAsText = (choices: ChoiceShown[], { words: w, take }: Asking): TemplateResult | typeof nothing =>
  choices.length
    ? html`<h3>${w.yours}</h3><div class="picks">${choices.map(
        (c) =>
          html`<fieldset><legend>${c.title}</legend>${c.text ? html`<p class="what">${c.text}</p>` : nothing}<div class="pair">${c.ways.map(
            (way) => {
              const needs = [...way.parts.map((p) => p.name), ...way.supplies].join(", ");
              return html`<button type="button" class="small" aria-pressed=${c.taken === way.name} @click=${() => take(c.index, way.name)}><span>${way.title}${way.text ? html`<small>${way.text}</small>` : nothing}${needs ? html`<small>${needs}</small>` : nothing}</span></button>`;
            },
          )}</div></fieldset>`,
      )}</div>`
    : nothing;

export const asTextStyles = css`
.as-text { box-sizing: border-box; height: 100%; overflow: auto; padding: var(--bk-space-6) var(--bk-space-5); }
.as-text:focus-visible { outline: var(--bk-focus-width) solid var(--bk-focus-color, var(--bk-accent-ring)); outline-offset: calc(-1 * var(--bk-focus-width)); }
.as-text > div { max-width: 68ch; margin-inline: auto; overflow-wrap: anywhere; }
.as-text h2 { margin: var(--bk-space-6) 0 var(--bk-space-2); font-size: var(--bk-text-2xl, 1.6em); line-height: var(--bk-line-height-tight); }
.as-text .part { margin: var(--bk-space-8) 0 var(--bk-space-2); color: var(--bk-text); font-size: 1.25em; font-weight: var(--bk-weight-semibold); line-height: var(--bk-line-height-tight); }
.as-text .pic { display: none; }
.as-text .what { margin: 0 0 var(--bk-space-2); }
.as-text .pair { grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)); }
.as-text .small { grid-template-columns: minmax(0, 1fr); align-items: start; padding: var(--bk-space-3); }
.as-text .small small { display: block; margin-top: var(--bk-space-1); color: var(--bk-text-muted); font-size: var(--bk-text-sm); font-weight: var(--bk-weight-normal, 400); }
.steps, .needed { margin: 0; padding: 0; list-style: none; }
.steps > li { padding-block: var(--bk-space-5); border-top: var(--bk-border-width) solid var(--bk-line); }
.as-text .part + .steps > li:first-of-type { border-top: 0; padding-top: var(--bk-space-2); }
.as-text .list + .steps { margin-top: var(--bk-space-5); }
.steps h4 { display: flex; gap: var(--bk-space-3); margin: 0 0 var(--bk-space-1); font-size: inherit; font-weight: var(--bk-weight-semibold); }
.steps li > div { padding-inline-start: calc(28px + var(--bk-space-3)); }
.caption { margin: var(--bk-space-4) 0 var(--bk-space-1); color: var(--bk-text-muted); font-size: var(--bk-text-sm); font-weight: var(--bk-weight-medium); }
.needed { font-size: var(--bk-text-md); }
.needed small { color: var(--bk-text-muted); font-size: var(--bk-text-sm); }
`;
