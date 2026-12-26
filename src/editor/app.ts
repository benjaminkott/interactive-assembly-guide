/** The visual editor: `<guide-editor>` opens a folder and shows its guide in three panes, the steps, the picture and the step. */
import "./kit.js";
import { bringMore, bringTwin, moreOf, type Twin } from "./again.js";
import { rolled, takeOut } from "./build.js";
import type { Outcome } from "./steps.js";
import { confirmDialog } from "@bk2k/ui/confirm.js";
import { onShortcut, registerShortcuts } from "@bk2k/ui/shortcuts.js";
import { toast } from "@bk2k/ui/bk-toast-group.js";
import { html, LitElement, nothing } from "lit";
import { recall, remember } from "./checked.js";
import { firstOf } from "./draft.js";
import { ExampleFolder, GUIDE, type Folder } from "./folder.js";
import type { Doubt } from "./check.js";
import type { Edit } from "./history.js";
import { endOf } from "./joined.js";
import { Keeper } from "./keeper.js";
import type { GuidePicture } from "./picture.js";
import { preview } from "./preview.js";
import { jsonKey, refused } from "./json-pane.js";
import { Typed } from "./typed.js";
import { stepPane } from "./step-pane.js";
import { stepsPane } from "./steps-pane.js";
import type { Path } from "./text.js";
import { header, narrow, unread, welcome, waiting } from "./welcome.js";
import { messageOf, Work } from "./work.js";
import "./picture.js";

registerShortcuts([
  { id: "undo", keys: "Mod+Z", label: "Undo", fields: true },
  { id: "redo", keys: "Mod+Shift+Z", label: "Redo", fields: true },
  { id: "redo-too", keys: "Mod+Y", label: "Redo", fields: true, hidden: true },
  { id: "save", keys: "Mod+S", label: "Save", global: true },
  { id: "escape", keys: "Escape", label: "Deselect the part", hidden: true },
]);
/** Below this the three panes have no room. */
const ROOM = "(min-width: 720px)";
/** Below this the steps and the step share one place beside the picture. */
const THREE = "(min-width: 960px)";
/** How often the file is looked at, in milliseconds. */
const LOOK = 2000;

export class GuideEditor extends LitElement {
  static override properties = {
    work: { state: true },
    waits: { state: true },
    problem: { state: true },
    tab: { state: true },
    follow: { state: true },
    seen: { state: true },
    notes: { state: true },
    adding: { state: true },
    list: { state: true },
    hint: { state: true },
    naming: { state: true },
  };
  declare work: Work | null;
  /** What is being done, while somebody waits for it. */
  declare waits: string | null;
  /** Why a folder could not be opened. */
  declare problem: string | null;
  declare tab: "step" | "json";
  /** Whether the equal parts of a move go the same way as the one that is worked on. */
  declare follow: boolean;
  /** The reader's view is open. */
  declare seen: boolean;
  /** What the draft has to say about itself. */
  declare notes: string[];
  /** The list of parts to add is open. */
  declare adding: boolean;
  /** Where there is room for one of them: the steps are seen, and not the step. */
  declare list: boolean;
  /** The hint that is open, and that the picture explains. */
  declare hint: Doubt | null;
  /** The joined parts that get a name now, by their first part. */
  declare naming: string | null;
  keeper: Keeper | null = null;
  /** What is typed into the fields and not in the guide yet. */
  readonly typed = new Typed(() => this.requestUpdate());
  /** The place in guide.json that was seen last. */
  private left = "";
  /** The lines to be marked in guide.json. */
  spot: Path | null = null;
  private wide = matchMedia(ROOM);
  readonly three = matchMedia(THREE);
  private ends: (() => void)[] = [];

  constructor() {
    super();
    this.work = null;
    this.waits = null;
    this.problem = null;
    this.tab = "step";
    this.follow = true;
    this.seen = false;
    this.notes = [];
    this.adding = false;
    this.list = false;
    this.hint = null;
    this.naming = null;
  }
  /** The page's own styles hold in here. */
  protected override createRenderRoot(): HTMLElement {
    return this;
  }
  override connectedCallback(): void {
    super.connectedCallback();
    const redraw = () => this.requestUpdate();
    const look = () => void this.look();
    const leave = (e: BeforeUnloadEvent) => {
      if (this.unsaved) {
        e.preventDefault();
      }
    };
    const every = setInterval(look, LOOK);
    this.wide.addEventListener("change", redraw);
    this.three.addEventListener("change", redraw);
    addEventListener("focus", look);
    addEventListener("beforeunload", leave);
    this.ends = [
      onShortcut("undo", () => (this.typing() ? false : void this.work?.undo())),
      onShortcut("redo", () => (this.typing() ? false : void this.work?.redo())),
      onShortcut("redo-too", () => (this.typing() ? false : void this.work?.redo())),
      onShortcut("save", () => void this.save()),
      onShortcut("escape", () => this.picture?.escape() ?? false),
      () => clearInterval(every),
      () => this.wide.removeEventListener("change", redraw),
      () => this.three.removeEventListener("change", redraw),
      () => removeEventListener("focus", look),
      () => removeEventListener("beforeunload", leave),
    ];
    const example = new URLSearchParams(location.search).get("example");
    if (example && /^[\w-]+$/.test(example)) {
      this.waits = "Reading the example";
      void this.example(example);
    }
  }
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    for (const end of this.ends.splice(0)) {
      end();
    }
  }
  /** The keys for undo are the field's own in guide.json, and wherever something is typed that the guide does not have yet. */
  private typing(): boolean {
    return !!document.activeElement?.matches(".json, [data-typed]");
  }
  /** Whether the three panes have room. */
  get roomy(): boolean {
    return this.wide.matches;
  }
  get picture(): GuidePicture | null {
    return this.querySelector("guide-picture");
  }

  // ── Opening ──────────────────────────────────────────────────────────────────────────────────────────────────────

  example(name: string): Promise<void> {
    return this.open(new ExampleFolder(name, new URL(`examples/${name}/`, document.baseURI)));
  }
  async open(folder: Folder): Promise<void> {
    if (!(await this.leave())) {
      return;
    }
    this.problem = null;
    this.waits = "Reading the folder";
    try {
      let text = await folder.guide();
      let notes: string[] = [];
      let first: Awaited<ReturnType<typeof firstOf>> | undefined;
      if (text === null) {
        this.waits = "Finding an assembly order for your parts";
        first = await firstOf(folder);
        ({ text, notes } = first);
      }
      const work = await Work.open(folder, text, first);
      this.notes = notes;
      this.begin(work);
    } catch (e) {
      if (this.work) {
        // The guide that is open stays, and with it the page.
        toast(messageOf(e), { tone: "danger", heading: `The editor cannot open “${folder.name}”`, duration: 0 });
      } else {
        this.problem = messageOf(e);
      }
    } finally {
      this.waits = null;
    }
  }
  private begin(work: Work): void {
    recall(work);
    this.work = work;
    this.keeper = new Keeper(work);
    this.tab = "step";
    this.typed.clear();
    this.spot = this.hint = null;
    for (const type of ["change", "go", "pick", "node", "saved", "doubts"]) {
      work.addEventListener(type, () => this.requestUpdate());
    }
    // A hint is about the guide as it was, and about its own step.
    for (const type of ["change", "go", "pick"]) {
      work.addEventListener(type, () => (this.hint = null));
    }
    work.addEventListener("go", () => {
      this.naming = null;
      this.list = false;
      void this.settle();
      // Another step begins at its top.
      void this.updateComplete.then(() => this.querySelector("bk-panel > bk-stack")?.scrollIntoView());
    });
    work.addEventListener("change", () => remember(work));
    work.addEventListener("refused", (e) => {
      if (this.work === work) {
        toast((e as CustomEvent<string>).detail, { tone: "warning", heading: "The editor cannot do this" });
        this.requestUpdate();
      }
    });
  }
  /** Another step is looked at: the guide takes over what is typed. What it cannot take is said, and waits. */
  private async settle(): Promise<void> {
    const { left } = this;
    await this.typed.takeAll(false);
    if (left !== jsonKey(this.work!) && this.typed.of(left)?.error) {
      toast(
        `The editor cannot read what you typed in guide.json for ${refused(this, left)}. It waits there until you correct or discard it.`,
        { tone: "warning" },
      );
    }
  }
  private get unsaved(): boolean {
    return !!this.work && (this.work.history.dirty || this.typed.waits || this.work.extra.length > 0);
  }
  /** Asks before changes are lost that are in no file. */
  async leave(): Promise<boolean> {
    return (
      !this.unsaved ||
      (await confirmDialog({
        heading: "Leave without saving?",
        message: `Your changes to “${this.work!.folder.name}” are not saved.`,
        confirmLabel: "Leave without saving",
        danger: true,
      }))
    );
  }
  async close(): Promise<void> {
    if (await this.leave()) {
      this.work = this.keeper = null;
    }
  }

  // ── The file ─────────────────────────────────────────────────────────────────────────────────────────────────────

  private async look(): Promise<void> {
    const { keeper } = this;
    if (!keeper || document.visibilityState !== "visible") {
      return;
    }
    const before = [keeper.conflict, keeper.broken];
    const found = await keeper.look().catch(() => "same" as const);
    if (found === "taken") {
      toast(`Another program changed ${GUIDE}. You see the new version.`, { tone: "info" });
    }
    if (before[0] !== keeper.conflict || before[1] !== keeper.broken) {
      this.requestUpdate();
    }
  }
  async save(): Promise<void> {
    const { keeper, work } = this;
    if (!keeper || !work) {
      return;
    }
    if (!(await this.typed.takeAll())) {
      toast(
        `The editor cannot read what you typed in guide.json for ${refused(this)}. Correct or discard it, then save again.`,
        {
          tone: "danger",
          heading: "Not saved",
        },
      );
      return;
    }
    if (!work.history.dirty && !work.extra.length && !keeper.broken) {
      return;
    }
    const also = work.extra.length > 0;
    try {
      const how = await keeper.save();
      remember(work);
      if (how === "saved") {
        toast(`Saved in ${work.folder.name}/${GUIDE}`, { tone: "success" });
      } else if (how === "download") {
        toast(
          `${also ? "The files are" : `${GUIDE} is`} in your downloads. Put ${also ? "them" : "it"} into the folder “${work.folder.name}”.`,
          {
            tone: "success",
            duration: 0,
          },
        );
      }
    } catch (e) {
      toast(messageOf(e), { tone: "danger", heading: "Not saved" });
    }
    this.requestUpdate();
  }
  async takeTheirs(): Promise<void> {
    const found = await this.keeper!.takeTheirs();
    if (found === "taken") {
      toast("You see the version of the file. “Undo” restores yours.", { tone: "info" });
    } else if (found === "broken") {
      toast(this.keeper!.broken!, { tone: "danger", heading: "The editor cannot show the file" });
    }
    this.requestUpdate();
  }
  keepMine(): void {
    this.keeper!.keepMine();
    this.requestUpdate();
  }

  // ── Changes ──────────────────────────────────────────────────────────────────────────────────────────────────────

  /** Takes a change over, and says why when it cannot be. */
  does(outcome: Edit | { no: string } | string, key: string | null = null): boolean {
    const edit = typeof outcome === "string" ? { text: outcome } : outcome;
    const no = "no" in edit ? edit.no : this.work!.change(edit, key);
    if (no) {
      toast(no, { tone: "warning", heading: "The editor cannot do this" });
    } else if ("note" in edit && edit.note) {
      toast(String(edit.note), { tone: "info", duration: 9000 });
    }
    return !no;
  }
  /** The hand has let go of a part: the step has it now, and the next one can be taken. */
  private built = (e: CustomEvent<{ out: Outcome; key: string }>): void => {
    const work = this.work!;
    const { out, key } = e.detail;
    if (this.does(out)) {
      const last = work.members().at(-1);
      if (last) {
        work.pick(last);
      }
      this.picture?.gather();
    }
    void this.updateComplete.then(() => {
      const all = [...this.querySelectorAll<HTMLElement>(".tile")];
      (all.find((t) => t.dataset.tile === key) ?? all[0])?.focus({ preventScroll: true });
    });
  };
  /** What was done with the picked part is done with all equal parts that have a place now. */
  private more = (): void => {
    const work = this.work!;
    const { member, step } = work;
    if (member && this.does(bringMore(work, step!, member, moreOf(work, step!, member)))) {
      this.picture?.gather();
    }
  };
  /** The step is done once more with the equal parts that are left. */
  twin(twin: Twin): void {
    if (this.does(bringTwin(this.work!, this.work!.step!, twin))) {
      this.picture?.gather();
    }
  }
  /** Lays what was built on its next side. */
  private roll = (): void => {
    const work = this.work!;
    const what = work.member?.what;
    const out = what && rolled(work, work.step!, work.room.own(what)[0]!);
    if (out && this.does(out)) {
      this.picture?.gather();
    }
  };
  /** Takes the picked part out of its step again. */
  private out = (): void => {
    const work = this.work!;
    const { member } = work;
    if (member) {
      this.does(takeOut(work.text, work.step!, member.move, member.nth));
    }
  };
  /** Shows where something stands in the text. */
  async show(path: Path): Promise<void> {
    this.tab = "json";
    // Its places are not known in a text that is only typed.
    this.spot = this.typed.of(jsonKey(this.work!)) ? null : path;
    this.requestUpdate();
  }
  /** On to the next step. That finishes this one, as long as nothing in it waits to be joined. */
  async onward(): Promise<void> {
    const work = this.work!;
    const { step, steps, checked } = work;
    const { ids } = work.history;
    const at = work.seenAs(step);
    if (at === null || endOf(work, at).state.kind !== "loose") {
      checked.add(ids[step!]!);
      remember(work);
    }
    if (step! < steps.length - 1) {
      return work.go(step! + 1);
    }
    const open = ids.filter((id) => !checked.has(id)).length;
    toast(open ? `${open} ${open === 1 ? "step is" : "steps are"} not finished yet.` : "All steps are finished.", {
      tone: open ? "info" : "success",
    });
    await work.go(null);
  }

  // ── What is seen ─────────────────────────────────────────────────────────────────────────────────────────────────

  protected override updated(): void {
    const { work } = this;
    document.title = work ? `${work.history.dirty ? "• " : ""}${work.folder.name} · Guide editor` : "Guide editor";
    this.left = work ? jsonKey(work) : "";
    if (this.tab === "json" && this.spot) {
      this.mark();
    }
  }
  /** Marks the place somebody asked for in the text of guide.json. */
  private async mark(): Promise<void> {
    const field = this.querySelector<
      HTMLElement & { updateComplete: Promise<unknown>; setSelectionRange(a: number, b: number): void }
    >(".json");
    const from = field?.dataset.from;
    if (from !== undefined) {
      this.spot = null;
      await field!.updateComplete;
      field!.focus();
      field!.setSelectionRange(Number(from), Number(field!.dataset.to));
    }
  }
  private panes(work: Work) {
    const picture = html`<guide-picture .work=${work} .follow=${this.follow} .about=${this.hint} @portraits=${() => this.requestUpdate()} @hand=${() => this.requestUpdate()} @built=${this.built} @out=${this.out} @roll=${this.roll} @more=${this.more} @leave=${(e: CustomEvent<number>) => void work.go(e.detail)} @noted=${(e: CustomEvent<string>) => toast(e.detail, { tone: "info" })} @refused=${(e: CustomEvent<string>) => toast(e.detail, { tone: "warning", heading: "The editor cannot do this" })}></guide-picture>`;
    if (this.three.matches) {
      return html`<bk-split>${stepsPane(this)}${picture}${stepPane(this)}</bk-split>`;
    }
    // Beside the picture is room for one of them.
    return html`<bk-split>${picture}${this.list ? stepsPane(this) : stepPane(this)}</bk-split>`;
  }
  protected override render() {
    const { work } = this;
    const view = this.waits
      ? waiting(this.waits)
      : !work
        ? welcome(this)
        : !this.roomy
          ? narrow(this)
          : this.panes(work);
    return html`<bk-shell-app breakpoint="none">${unread(this)}${header(this)}${view}</bk-shell-app><bk-toast-group position="bottom-start"></bk-toast-group>${this.seen && work ? preview(this) : nothing}`;
  }
}
customElements.define("guide-editor", GuideEditor);
declare global {
  interface HTMLElementTagNameMap {
    "guide-editor": GuideEditor;
  }
}
