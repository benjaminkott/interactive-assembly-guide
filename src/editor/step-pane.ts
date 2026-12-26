/** The step on the right: its words, what is worth a look, the parts that come in, the camera, and what is only shown. */
import { html, nothing } from "lit";
import { live } from "lit/directives/live.js";
import { say, type GuideText } from "../format.js";
import type { GuideEditor } from "./app.js";
import type { Doubt } from "./check.js";
import { guidePage } from "./guide-pane.js";
import { jsonPage } from "./json-pane.js";
import type { Edit } from "./history.js";
import { keptIn, type Kept } from "./kept.js";
import type { V } from "./moves.js";
import { joinedSection } from "./joined-pane.js";
import { remedyFor, type Remedy } from "./remedy.js";
import { traySection } from "./tray-pane.js";
import { partsSection } from "./way-pane.js";
import { leaves } from "./typed.js";
import { addPart, addStep, joinStep, moveStep, removeStep } from "./steps.js";
import { remove, set, type Path } from "./text.js";
import type { Work } from "./work.js";
import { addNote, noteKind, noteText, removeNote, setKind, setNote, setText, setView, type Kind } from "./words.js";

interface Wants {
  long?: boolean;
  rows?: number;
  needed?: boolean;
  hint?: string;
  /** Puts the words into the guide; without any, takes the text away. */
  write?: (value: string) => string;
  /** What else stands in the field. */
  more?: unknown;
}
/**
 * A field for a text of the guide, in the language that is worked on. Another language only shows through while there are
 * no words in this one. The guide has every letter at once, but an emptied text goes only when somebody leaves the field;
 * one that is needed gets its last words back.
 */
export function field(
  app: GuideEditor,
  path: Path,
  label: string,
  now: GuideText | undefined,
  { long = false, rows = 2, needed = false, hint = "", write, more = nothing }: Wants = {},
) {
  const work = app.work!;
  const { language } = work;
  const own = typeof now === "object" ? now[language] : now;
  const key = path.join(".");
  const typed = app.typed.of(key);
  const put = write ?? ((value: string) => setText(work.text, path, value, language));
  const take = (value: string) => {
    if (value.trim()) {
      app.does(put(value), key);
    } else if (!needed) {
      app.does(put(""));
    }
    return null;
  };
  const type = (e: Event) => {
    const { value } = e.target as HTMLInputElement;
    const blank = !value.trim();
    if (!blank && app.does(put(value), key)) {
      app.typed.drop(key);
    } else {
      app.typed.keep(key, value, take, needed && blank ? "Enter a text" : "");
    }
  };
  const leave = (e: Event) => {
    if (leaves(e)) {
      void app.typed.take(key);
      work.history.settle();
    }
  };
  return html`<bk-input-text label=${label} hint=${hint} placeholder=${own === undefined && now ? say(now, language) : nothing} ?multiline=${long} ?autogrow=${long} rows=${long ? rows : nothing} ?data-typed=${!!typed} .value=${live(typed?.value ?? own ?? "")} .error=${typed?.error ?? ""} @input=${type} @focusout=${leave}>${more}</bk-input-text>`;
}

export function keptSection(app: GuideEditor, all: Kept[]) {
  return all.length
    ? html`<section><h3>Other data in ${app.work!.step === null ? "this guide" : "this step"}</h3>
        <bk-text variant="small" muted>The editor keeps this data. To change it, edit guide.json.</bk-text>
        <bk-item-group label="Other data">${all.map((k) => html`<bk-item description=${k.text}>${k.what}<bk-button slot="end" size="sm" variant="ghost" icon="code" label="Show ${k.what} in guide.json" @click=${() => void app.show(k.path)}></bk-button></bk-item>`)}</bk-item-group></section>`
    : nothing;
}

/** Lets parts that are simply there come in with the step. */
function bring(app: GuideEditor, step: number, parts: string[]): void {
  const work = app.work!;
  const before = new Set(
    [...work.written.steps.keys()].flatMap((i) =>
      i < step ? work.members(i).flatMap((m) => (m.what ? work.room.own(m.what) : [])) : [],
    ),
  );
  let { text } = work;
  if (!before.size) {
    // What everything else goes on stays where it is when the parts come together at the end.
    text = parts.reduce(
      (t, id) => (work.written.parts?.[id]?.explode ? t : set(t, ["parts", id, "explode"], [0, 0, 0])),
      text,
    );
  }
  for (const what of [...parts].reverse()) {
    const out = addPart(text, step, what, work.room.comes(what, before) as V, true);
    if ("no" in out) {
      return void app.does(out);
    }
    ({ text } = out);
  }
  app.does({
    text,
    note: `The step now moves ${parts.length > 1 ? "these parts" : "this part"} into place. Add ${parts.length > 1 ? "them" : "it"} to the instruction.`,
  } as Edit);
}
/** What there is to do about a hint is tried out once, when somebody opens it. */
const remedies = new WeakMap<Doubt, Remedy>();
const remedyOf = (work: Work, d: Doubt): Remedy => {
  let own = remedies.get(d);
  if (!own) {
    remedies.set(d, (own = remedyFor(work, d)));
  }
  return own;
};
/** Does what a hint offers, and shows the step as it is then. */
async function solve(app: GuideEditor, { edit, step }: NonNullable<Remedy["act"]>): Promise<void> {
  const work = app.work!;
  const what = app.hint!.parts;
  if (!app.does({ ...edit, note: "The step now plays with this change. “Undo” takes it back." } as Edit)) {
    return;
  }
  if (step !== work.step) {
    await work.go(step);
  }
  const member = work.members().find((m) => m.what && what.includes(m.what));
  if (member) {
    work.pick(member);
  }
  await app.updateComplete;
  await app.picture?.updateComplete;
  app.picture?.replay();
}
/** One quiet line for each hint. Open, it says why and what to do, and the picture shows it. */
function hints(app: GuideEditor) {
  const work = app.work!;
  const all = work.doubtsOf(work.step!);
  const line = (d: Doubt) => {
    const open = app.hint === d;
    const toggle = (e: Event) => {
      const now = (e.target as HTMLElement & { open: boolean }).open;
      if (now === open) {
        return;
      }
      if (!now) {
        app.hint = null;
        return;
      }
      const member = work.members().find((m) => m.what && m.what === d.what);
      if (member) {
        work.pick(member);
      }
      app.hint = d;
    };
    const more = () => {
      const { why, hand, act } = remedyOf(work, d);
      const button = act
        ? html`<bk-button size="sm" @click=${() => void solve(app, act)}>${act.label}</bk-button>`
        : d.kind === "appears"
          ? html`<bk-button size="sm" @click=${() => bring(app, work.step!, d.parts)}>Add a movement</bk-button>`
          : nothing;
      return html`<bk-stack gap="2"><bk-text variant="small">${why}${act ? "" : ` ${hand}`}</bk-text><div>${button}</div></bk-stack>`;
    };
    return html`<bk-disclosure variant="thread" .open=${open} @toggle=${toggle}><bk-icon slot="start" name="info"></bk-icon><span slot="summary">${d.text}</span>${open && !work.looks ? more() : nothing}</bk-disclosure>`;
  };
  return all.length ? html`<div class="hints" role="group" aria-label="Hints">${all.map(line)}</div>` : nothing;
}

function notes(app: GuideEditor) {
  const work = app.work!;
  const step = work.step!;
  const all = work.steps[step]!.notes ?? [];
  const names: Record<Kind, string> = { tip: "Tip", warning: "Warning", plain: "Note" };
  const add = async (kind: Kind) => {
    if (app.does(addNote(work.text, step, kind, kind === "warning" ? "Take care:" : "A tip:"))) {
      await app.updateComplete;
      app.querySelector<HTMLElement>(".notes bk-input-text:last-of-type")?.focus();
    }
  };
  return html`<bk-stack gap="3" class="notes">
    ${all.map((n, i) => {
      const kind = noteKind(n);
      const path = ["steps", step, "notes", i];
      const more = html`<bk-menu slot="label-end" placement="bottom-end"><bk-button slot="trigger" size="sm" variant="ghost" icon="more-horiz" label="Change the ${names[kind].toLowerCase()}"></bk-button>
          ${(["tip", "warning", "plain"] as const).map((k) => html`<bk-menu-item type="radio" name="kind" ?checked=${k === kind} @click=${afterwards(() => app.does(setKind(work.text, step, i, k)))}>${names[k]}</bk-menu-item>`)}
          <bk-menu-divider></bk-menu-divider><bk-menu-item icon="delete" tone="danger" @click=${afterwards(() => app.does(removeNote(work.text, step, i)))}>Delete</bk-menu-item></bk-menu>`;
      const write = (value: string) => setNote(work.text, step, i, value, work.language);
      return field(app, path, names[kind], noteText(n), { long: true, rows: 1, write, more });
    })}
    <bk-cluster gap="2"><bk-button size="sm" variant="ghost" flush="start" icon="lightbulb" @click=${() => void add("tip")}>Add a tip</bk-button><bk-button size="sm" variant="ghost" icon="warning" @click=${() => void add("warning")}>Add a warning</bk-button></bk-cluster></bk-stack>`;
}

function camera(app: GuideEditor) {
  const work = app.work!;
  const own = work.steps[work.step!]!.view;
  const take = () => {
    const seen = app.picture?.seen();
    if (seen) {
      app.does(setView(work.text, app.picture!.cameraOf(), seen));
    }
  };
  return html`<section><h3>View</h3><bk-text variant="small" muted>${own ? "This step has its own view." : "This step keeps the view of the step before."} Turn the picture until the movement is easy to see.</bk-text>
    <bk-cluster gap="2"><bk-button size="sm" icon="photo-camera" @click=${take}>Use the current view</bk-button>${own ? html`<bk-button size="sm" variant="ghost" @click=${() => app.does(remove(work.text, ["steps", work.step!, "view"]))}>Remove the view</bk-button>` : nothing}</bk-cluster></section>`;
}

/** What an item of a menu does, once the menu has closed. Every item that changes the page needs it: one that is disabled or gone by its own click would keep the menu open. */
export const afterwards = (does: () => void) => () => void setTimeout(does);

function menu(app: GuideEditor) {
  const work = app.work!;
  const { text } = work;
  const at = work.step!;
  const last = work.steps.length - 1;
  const add = () => {
    if (app.does(addStep(text, at, "New step"))) {
      void work.go(at + 1);
    }
  };
  const join = () => {
    if (app.does(joinStep(text, at))) {
      void work.go(at - 1);
    }
  };
  return html`<bk-menu slot="actions" placement="bottom-end"><bk-button slot="trigger" variant="ghost" icon="more-vert" label="More for this step"></bk-button>
    <bk-menu-item icon="arrow-up" ?disabled=${at === 0} @click=${afterwards(() => app.does(moveStep(text, at, at - 1)))}>Move earlier</bk-menu-item>
    <bk-menu-item icon="arrow-down" ?disabled=${at === last} @click=${afterwards(() => app.does(moveStep(text, at, at + 1)))}>Move later</bk-menu-item>
    <bk-menu-divider></bk-menu-divider>
    <bk-menu-item icon="unfold-less" ?disabled=${at === 0} description="Its movements follow those of that step" @click=${afterwards(join)}>Join with the step before</bk-menu-item>
    <bk-menu-item icon="add" @click=${afterwards(add)}>Add a step after this one</bk-menu-item>
    <bk-menu-divider></bk-menu-divider>
    <bk-menu-item icon="delete" tone="danger" ?disabled=${last === 0} @click=${afterwards(() => app.does(removeStep(text, at)))}>Delete this step</bk-menu-item></bk-menu>`;
}

export function stepPane(app: GuideEditor) {
  const work = app.work!;
  const { step } = work;
  const own = step === null ? null : work.steps[step]!;
  const tabs = html`<bk-segmented slot="toolbar" size="sm" block aria-label="Show" .value=${app.tab} @change=${(
    e: Event,
  ) => {
    app.tab = (e.target as HTMLElement & { value: "step" | "json" }).value;
  }}><bk-segmented-item value="step">${own ? "Step" : "Guide"}</bk-segmented-item><bk-segmented-item value="json">guide.json</bk-segmented-item></bk-segmented>`;
  const loose = work.loose.length;
  const page = () => {
    if (!own) {
      return guidePage(app);
    }
    const path = ["steps", step!];
    return html`<bk-stack gap="6">
      <bk-stack gap="4">${field(app, [...path, "title"], "Title", own.title, { needed: true })}
      ${field(app, [...path, "text"], "Instruction", own.text, { long: true, hint: own.text ? "" : "Tell the reader what to do, in one to three short sentences." })}${hints(app)}</bk-stack>
      ${traySection(app)}${partsSection(app)}${joinedSection(app)}
      ${notes(app)}${camera(app)}${keptSection(app, keptIn(work.written, step!, work.language))}</bk-stack>`;
  };
  // One button for both, so that the keyboard stays on it from the first page to the last step.
  const [label, on] = !own
    ? ["Go to step 1", () => void work.go(0)]
    : [step! < work.steps.length - 1 ? "Next step" : "Finish this step", () => void app.onward()];
  const ready = html`<div slot="footer" class="onward"><bk-button block size="lg" variant="solid" tone="accent" @click=${on}>${label}</bk-button></div>`;
  return html`<bk-panel side="end" heading=${own ? `Step ${step! + 1} of ${work.steps.length}` : "The whole guide"} description=${!own && loose ? `${loose} ${loose > 1 ? "parts are" : "part is"} in no step` : ""} data-min="lg" data-keep-size data-size=${innerWidth > 1200 ? "xl" : "lg"}>
    ${own ? menu(app) : nothing}${tabs}${app.tab === "json" ? jsonPage(app) : page()}${ready}</bk-panel>`;
}
