/** The steps on the left: in which order they come, which ones somebody has looked at, and which ones need a look. */
import { html, nothing } from "lit";
import { live } from "lit/directives/live.js";
import { chapterOf, say } from "../format.js";
import type { GuideEditor } from "./app.js";
import { endOf } from "./joined.js";
import { listed } from "./shown.js";
import { addStep, moveStep } from "./steps.js";

export const picture = (app: GuideEditor, id: string | null | undefined) => {
  const src = id ? app.picture?.portrait(id) : null;
  return src ? html`<img slot="start" alt="" src=${src}>` : html`<span slot="start" class="blank"></span>`;
};
/** What a step has built when it ends. */
const ended = (app: GuideEditor, i: number) => {
  const src = app.picture?.thumb(i, "built");
  return src ? html`<img class="end" alt="" src=${src}>` : html`<span class="end blank"></span>`;
};

/** For which size, and with which answers, the guide is looked at. */
function sight(app: GuideEditor) {
  const work = app.work!;
  const { variants } = work.written;
  const { choices } = work.shown;
  if (!variants && !choices.length) {
    return nothing;
  }
  const { variant, picks } = work.shown.sight;
  return html`<bk-stack slot="toolbar" gap="2" class="sight">
    ${variants ? html`<bk-select size="sm" label="Size" .value=${live(variant ?? "")} @change=${(e: Event) => void work.see({ variant: (e.target as HTMLSelectElement).value, picks })}>${variants.map((v) => html`<option value=${v}>${v}</option>`)}</bk-select>` : nothing}
    ${choices.map((c) => {
      const names = c.ways.map((w) => w.name);
      const now = names.find((n) => picks.includes(n)) ?? names[0]!;
      const pick = (e: Event) =>
        void work.see({
          variant,
          picks: [...picks.filter((p) => !names.includes(p)), (e.target as HTMLSelectElement).value],
        });
      return html`<bk-select size="sm" label=${say(c.title, work.language)} .value=${live(now)} @change=${pick}>${c.ways.map((w) => html`<option value=${w.name}>${say(w.title, work.language)}</option>`)}</bk-select>`;
    })}</bk-stack>`;
}

export function stepsPane(app: GuideEditor) {
  const work = app.work!;
  const { steps, language } = work;
  const { ids } = work.history;
  const done = ids.filter((id) => work.checked.has(id)).length;
  const move = (e: CustomEvent<{ from: number; to: number }>) => {
    e.preventDefault();
    // The first row is the guide as a whole and stays where it is.
    const [from, to] = [e.detail.from - 1, Math.max(0, e.detail.to - 1)];
    if (from >= 0 && from !== to) {
      app.does(moveStep(work.text, from, to));
    }
  };
  const go = (e: CustomEvent<{ item: HTMLElement & { value: string } }>) => {
    e.preventDefault();
    const { value } = e.detail.item;
    void work.go(value === "guide" ? null : ids.indexOf(Number(value)));
  };
  const row = (i: number) => {
    const step = steps[i]!;
    const id = ids[i]!;
    const doubts = work.doubtsOf(i);
    const chapter = step.chapter === undefined ? null : chapterOf(step as Parameters<typeof chapterOf>[0]);
    const at = work.seenAs(i);
    const state = at === null ? null : endOf(work, at).state;
    const under = [
      chapter && `Chapter “${say(chapter.title, language)}”`,
      at === null && (step.for ? `Only for ${listed(step.for)}` : "Not part of this choice"),
      state?.kind === "loose" && state.text,
    ].filter(Boolean);
    return html`<bk-item value=${id} description=${under.join(" · ")}><span slot="start" class="lead"><span class="no">${i + 1}</span>${ended(app, i)}</span>${say(step.title, language)}
      ${work.checked.has(id) && state?.kind !== "loose" ? html`<bk-icon slot="end" name="check-circle" tone="success" label="Finished"></bk-icon>` : doubts.length ? html`<bk-icon slot="end" name="info" label="This step has a hint"></bk-icon>` : nothing}
      <bk-button slot="handle" data-sortable-handle size="sm" variant="ghost" icon="drag-indicator" label="Move step ${i + 1}"></bk-button></bk-item>`;
  };
  const add = () => {
    const at = work.step ?? steps.length - 1;
    if (app.does(addStep(work.text, at, "New step"))) {
      void work.go(at + 1);
    }
  };
  return html`<bk-panel class="list" heading="Steps" description="${steps.length} ${steps.length === 1 ? "step" : "steps"}${innerWidth > 1200 ? `, ${work.parts.size} parts` : ""}" data-min="md" data-keep-size data-size=${innerWidth > 1200 ? "lg" : "md"}>
    <bk-button slot="actions" variant="ghost" icon="add" label=${work.step === null ? "Add a step at the end" : `Add a step after step ${work.step + 1}`} @click=${add}></bk-button>
    ${sight(app)}
    <bk-item-group class="steps" label="Steps" selection="single" editing hide-check handle="bk-button" .values=${[work.step === null ? "guide" : String(ids[work.step])]} @select=${go} @reorder=${move}>
      <bk-item value="guide"><span slot="start" class="lead"><span class="no"></span><span class="end blank"><bk-icon name="book-2"></bk-icon></span></span>The whole guide</bk-item>
      ${steps.map((_, i) => row(i))}
    </bk-item-group>
    <bk-progress slot="footer" size="sm" .value=${done} .max=${steps.length} label="${done} of ${steps.length} steps finished"></bk-progress>
  </bk-panel>`;
}
