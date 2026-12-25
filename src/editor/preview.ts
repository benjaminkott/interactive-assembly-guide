/** The guide as its reader sees it, in the player itself. It is loaded when somebody asks for it. */
import { html } from "lit";
import { parseGuide } from "../format.js";
import type { GuideEditor } from "./app.js";
import { valueOf } from "./text.js";

let player: Promise<unknown> | null = null;

export function preview(app: GuideEditor) {
  const work = app.work!;
  player ??= import("../assembly-guide.js");
  const source = () => ({
    guide: parseGuide(valueOf(work.text), work.shown.sight.variant),
    read: work.read,
    parts: work.parts,
  });
  const begin = async (e: Event) => {
    const own = (e.currentTarget as HTMLElement).querySelector("assembly-guide")!;
    await player;
    own.source = source();
    await own.ready();
    own.step = work.step === null ? 0 : own.pageOfStep(work.step);
  };
  return html`<bk-dialog class="preview" open size="full" heading="Preview" @open=${begin} @close=${() => {
    app.seen = false;
  }}><assembly-guide .choices=${work.shown.sight.picks.join(",")}></assembly-guide></bk-dialog>`;
}
