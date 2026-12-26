/** What belongs to the guide as a whole: its title, its first and last page, and what the parts are called. */
import { html, nothing } from "lit";
import { live } from "lit/directives/live.js";
import type { GuideEditor } from "./app.js";
import { apart } from "./build.js";
import { keptAll } from "./kept.js";
import { listed } from "./shown.js";
import { field, keptSection } from "./step-pane.js";
import { picture } from "./steps-pane.js";
import { leaves } from "./typed.js";
import { rename } from "./words.js";

/** The parts by the names the reader knows them by, with how many there are. */
function names(app: GuideEditor): { id: string; name: string; count: number }[] {
  const work = app.work!;
  const out = new Map<string, { id: string; name: string; count: number }>();
  const ids = [...work.parts.keys(), ...Object.keys(work.written.groups ?? {})];
  for (const id of ids) {
    const name = work.name(id);
    const own = out.get(name);
    if (own) {
      own.count++;
    } else {
      out.set(name, { id, name, count: 1 });
    }
  }
  return [...out.values()];
}

export function guidePage(app: GuideEditor) {
  const work = app.work!;
  const { written } = work;
  const loose = work.loose;
  const name = (own: { id: string; name: string; count: number }) => {
    const key = `name ${own.id}`;
    const typed = app.typed.of(key);
    const take = (typed: string) => {
      const value = typed.trim();
      if (value && value !== own.name) {
        app.does(rename(work.text, own.id, value, work.language, work.parts.keys()));
      }
      return null;
    };
    const type = (e: Event) => {
      const { value } = e.target as HTMLInputElement;
      if (value === own.name) {
        app.typed.drop(key);
      } else {
        app.typed.keep(key, value, take);
      }
    };
    const leave = (e: Event) => {
      if (leaves(e)) {
        void app.typed.take(key);
      }
    };
    return html`<div class="name-row">${picture(app, own.id)}<bk-input-text size="sm" aria-label="Name of ${own.name}" ?data-typed=${!!typed} .value=${live(typed?.value ?? own.name)} @input=${type} @change=${() => void app.typed.take(key)} @focusout=${leave}></bk-input-text><bk-text variant="small" muted>${own.count > 1 ? `× ${own.count}` : ""}</bk-text></div>`;
  };
  return html`<bk-stack gap="6">
    <bk-text>This is the guide that your readers follow to build the product. Go through its steps: look at each one, correct it, and go to the next.</bk-text>
    ${app.notes.length ? html`<bk-alert variant="soft" tone="info" heading="Draft">The editor found this order from the shapes of the parts.<ul>${app.notes.map((n) => html`<li>${n}</li>`)}</ul></bk-alert>` : nothing}
    ${
      loose.length
        ? html`<bk-alert variant="soft" tone="warning">${listed(
            loose.map((id) => work.name(id)),
            6,
          )} ${loose.length > 1 ? "are" : "is"} in no step. Go to the correct step. Its parts are under “Parts not used yet”.</bk-alert>`
        : nothing
    }
    <bk-stack gap="4">${field(app, ["title"], "Title", written.title, { needed: true })}
    ${field(app, ["intro"], "Text on the first page", written.intro, { long: true, hint: written.intro ? "" : "The reader sees it beside the parts." })}
    ${field(app, ["finish", "text"], "Text on the last page", written.finish?.text, { long: true, hint: written.finish?.text ? "" : "Example: how to use the product." })}</bk-stack>
    <section><h3>Part names</h3><bk-text variant="small" muted>Parts with the same name share one line in the parts list.</bk-text>
    <bk-stack gap="2">${names(app).map(name)}</bk-stack></section>
    <section><h3>Build it by hand</h3><bk-text variant="small" muted>Take all parts apart, and put them together yourself, step by step. “Undo” brings your steps back.</bk-text>
    <div><bk-button size="sm" @click=${() => {
      if (app.does(apart(work.text))) {
        void work.go(0);
      }
    }}>Start with no steps</bk-button></div></section>
    ${keptSection(app, keptAll(written, work.language))}</bk-stack>`;
}
