/** What is joined when a step ends: each thing with its name, which can be changed here. */
import { html, nothing, type LitElement } from "lit";
import { ref } from "lit/directives/ref.js";
import type { GuideEditor } from "./app.js";
import { endOf, madeOf, nameThing, thingName, type Thing } from "./joined.js";
import { picture } from "./steps-pane.js";

export function joinedSection(app: GuideEditor) {
  const work = app.work!;
  const at = work.seenAs(work.step);
  const things = at === null ? [] : endOf(work, at).things.filter((t) => t.parts.length > 1);
  return things.length
    ? html`<section><h3>Joined at the end</h3>
      <bk-text variant="small" muted>Joined parts stay together. Give them a name, and the reader knows them as one thing.</bk-text>
      <bk-item-group class="joined" label="Joined at the end">${things.map((t) => row(app, t))}</bk-item-group></section>`
    : nothing;
}

function row(app: GuideEditor, t: Thing) {
  const work = app.work!;
  const key = t.parts[0]!;
  const name = thingName(work, t);
  const count = `${t.parts.length} parts`;
  if (app.naming === key) {
    return html`<bk-item>${field(app, t, name)}</bk-item>`;
  }
  const can = t.group !== null || t.open;
  return html`<bk-item description=${name ? `${count}: ${madeOf(work, t)}` : madeOf(work, t)}>${picture(app, t.group ?? t.parts.join("\n"))}${name ?? count}
    ${can ? html`<bk-button slot="end" size="sm" variant="ghost" icon="edit" label=${name ? `Change the name ${name}` : `Name these ${count}`} @click=${() => (app.naming = key)}></bk-button>` : nothing}</bk-item>`;
}
/** The field takes the keys once it is drawn. */
const begin = async (el?: Element) => {
  await (el as LitElement | undefined)?.updateComplete;
  (el as LitElement | undefined)?.focus();
};
function field(app: GuideEditor, t: Thing, name: string | null) {
  const work = app.work!;
  let left = false;
  const keep = (e: Event) => {
    if (left) {
      return;
    }
    left = true;
    const value = (e.target as HTMLInputElement).value.trim();
    app.naming = null;
    if (value && value !== name) {
      app.does(nameThing(work.text, t, value, work.language));
    }
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      keep(e);
    } else if (e.key === "Escape") {
      left = true;
      app.naming = null;
      e.stopPropagation();
    }
  };
  return html`<bk-input-text size="sm" label="Name of these ${t.parts.length} parts" .value=${name ?? ""} ${ref(begin)} @keydown=${key} @change=${keep}></bk-input-text>`;
}
