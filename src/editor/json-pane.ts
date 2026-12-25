/** The text itself: the lines of guide.json for what is looked at, to read or to change by hand. */
import { html, nothing } from "lit";
import { live } from "lit/directives/live.js";
import type { GuideEditor } from "./app.js";
import { find, linesOf, type Path } from "./text.js";

export function jsonPage(app: GuideEditor) {
  const work = app.work!;
  const { text, step } = work;
  const path: Path = step === null ? [] : ["steps", step];
  const own = find(text, path)!;
  // Without the space in front of its first line a step would stand crooked.
  const pad = /[^\n]*$/.exec(text.slice(0, own.start))![0].match(/^[ \t]*/)![0];
  const out = (t: string) => t.replaceAll(`\n${pad}`, "\n");
  const back = (t: string) => t.replaceAll("\n", `\n${pad}`);
  const piece = text.slice(own.start, own.end);
  const [from, to] = linesOf(text, path)!;
  const spot = app.spot && find(text, app.spot);
  const place = (at: number) => out(text.slice(own.start, at)).length;
  const type = async (e: Event) => {
    const { value } = e.target as HTMLInputElement;
    const next = text.slice(0, own.start) + back(value) + text.slice(own.end);
    if (next === text) {
      app.json = null;
      return;
    }
    const error = await work.retype(next);
    app.json = error === null ? null : { text: value, error };
  };
  return html`<bk-stack gap="3">
    <bk-text variant="small" muted>${step === null ? "The whole file." : `Lines ${from} to ${to} of guide.json.`} The editor applies your change when you leave the field.</bk-text>
    <bk-input-text class="json" data-own-keys mono multiline autogrow rows="12" max-rows="34" aria-label="guide.json" data-from=${spot ? place(spot.start) : nothing} data-to=${spot ? place(spot.end) : nothing} .value=${live(app.json?.text ?? out(piece))} error=${app.json?.error ?? ""} @change=${type}></bk-input-text>
    ${
      app.json
        ? html`<div><bk-button size="sm" icon="undo" @click=${() => {
            app.json = null;
          }}>Discard this change</bk-button></div>`
        : nothing
    }</bk-stack>`;
}
