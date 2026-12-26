/** The text itself: the lines of guide.json for what is looked at, to read or to change by hand. */
import { html, nothing } from "lit";
import { live } from "lit/directives/live.js";
import type { GuideEditor } from "./app.js";
import { find, linesOf, type Path } from "./text.js";
import { leaves } from "./typed.js";
import { OUTDATED, type Work } from "./work.js";

const pathOf = (step: number | null): Path => (step === null ? [] : ["steps", step]);
/** What is typed belongs to its step, wherever that goes. */
export const jsonKey = (work: Work, step = work.step): string =>
  `guide.json ${step === null ? "" : work.history.ids[step]}`;

/** The lines of a step as the field shows them, and the whole text with other lines in their place. */
function linesIn(text: string, step: number | null) {
  const own = find(text, pathOf(step))!;
  // Without the space in front of its first line a step would stand crooked.
  const pad = /[^\n]*$/.exec(text.slice(0, own.start))![0].match(/^[ \t]*/)![0];
  // A field knows only one kind of line end. The file keeps its own.
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const out = (t: string) => t.replaceAll("\r\n", "\n").replaceAll(`\n${pad}`, "\n");
  return {
    shown: out(text.slice(own.start, own.end)),
    place: (at: number) => out(text.slice(own.start, at)).length,
    with: (value: string) => text.slice(0, own.start) + value.replaceAll("\n", `${eol}${pad}`) + text.slice(own.end),
  };
}

/** Where text waits that the guide could not take, in words: at one place, or at the first there is. */
export function refused(app: GuideEditor, key?: string): string {
  const work = app.work!;
  const at = [...work.steps.keys()].find((step) => {
    const own = jsonKey(work, step);
    return key === undefined ? app.typed.of(own)?.error : own === key;
  });
  return at === undefined ? "the whole guide" : `step ${at + 1}`;
}

export function jsonPage(app: GuideEditor) {
  const work = app.work!;
  const { text, step } = work;
  const { shown, place } = linesIn(text, step);
  const [from, to] = linesOf(text, pathOf(step))!;
  const spot = app.spot && find(text, app.spot);
  const key = jsonKey(work);
  const typed = app.typed.of(key);
  const take = async (value: string) => {
    let was: string | null = null;
    for (;;) {
      const at = step === null ? null : [...work.steps.keys()].find((i) => jsonKey(work, i) === key);
      if (at === undefined) {
        return null; // The step is gone, and its text with it.
      }
      const lines = linesIn(work.text, at);
      if (value === lines.shown) {
        return null;
      }
      was ??= lines.shown;
      if (lines.shown !== was) {
        return OUTDATED; // These very lines are others now: somebody has to look at them first.
      }
      const no = await work.retype(lines.with(value));
      if (no !== OUTDATED) {
        return no;
      }
    }
  };
  const type = (e: Event) => {
    const { value } = e.target as HTMLInputElement;
    if (value === linesIn(work.text, step).shown) {
      app.typed.drop(key);
    } else {
      app.typed.keep(key, value, take, app.typed.of(key)?.error);
    }
  };
  const leave = (e: Event) => {
    if (leaves(e)) {
      void app.typed.take(key);
    }
  };
  return html`<bk-stack gap="3">
    <bk-text variant="small" muted>${step === null ? "The whole file." : `Lines ${from} to ${to} of guide.json.`} The editor applies your change when you leave the field.</bk-text>
    <bk-input-text class="json" data-own-keys mono multiline autogrow rows="12" max-rows="34" aria-label="guide.json" data-from=${spot ? place(spot.start) : nothing} data-to=${spot ? place(spot.end) : nothing} .value=${live(typed?.value ?? shown)} error=${typed?.error ?? ""} @input=${type} @focusout=${leave}></bk-input-text>
    ${
      typed?.error
        ? html`<div><bk-button size="sm" icon="undo" @click=${() => app.typed.drop(key)}>Discard this change</bk-button></div>`
        : nothing
    }</bk-stack>`;
}
