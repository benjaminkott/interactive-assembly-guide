/** The guide somebody works on: its text, its parts, and what the picture shows of it. It knows no page around it. */
import { GuideError, parseGuide, unknownNames, type Guide } from "../format.js";
import { loadParts, type LoadedPart } from "../load.js";
import { Planner, type Planned } from "../planner.js";
import { doubtsAt, looseParts, type Doubt } from "./check.js";
import { missing, type Folder } from "./folder.js";
import type { First } from "./first.js";
import { History, type Edit } from "./history.js";
import { inStep, type Member } from "./moves.js";
import { canChange, fixedNode, routeOf } from "./route.js";
import { Room } from "./room.js";
import { languageOf, membersIn, nameIn, shownOf, sightFor, type Shown, type Sight } from "./shown.js";
import { valueOf } from "./text.js";

/** What the parts are made from; while that stays the same they need not be read again. */
const filesOf = ({ guide, sight }: Shown): string => {
  const parts = Object.entries(guide.parts ?? {}).map(([id, p]) => [id, p.file, p.object, p.box]);
  return JSON.stringify([sight.variant, guide.model, guide.up, guide.leave, parts]);
};
/** Everything that is worked out for one text. */
interface Read {
  shown: Shown;
  plan: Planned;
  parts: Map<string, LoadedPart>;
  planner: Planner;
}
export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export class Work extends EventTarget {
  readonly history: History;
  private now: Read;
  /** What the shapes say of the parts. */
  room: Room;
  /** The step in the file that is looked at; null is the first page. */
  step: number | null = null;
  /** The part of the step that is worked on. */
  picked: { move: number; nth: number } | null = null;
  /** The start or the stop of its movement that is worked on; null while the movement is not open. */
  node: number | null = null;
  /** The steps somebody has looked at and found right, by their numbers. */
  readonly checked = new Set<number>();
  private doubts = new Map<number, Doubt[]>();
  loose: string[] = [];
  /** Files made from others, which are saved with the guide. */
  extra: First["extra"];

  private constructor(
    readonly folder: Folder,
    text: string,
    file: string | null,
    now: Read,
    extra: First["extra"],
  ) {
    super();
    this.history = new History(text, file);
    this.now = now;
    this.extra = extra;
    this.room = new Room(now.parts, membersIn(now.shown.written));
    this.look();
  }
  /** Opens the guide of a folder, or a first one that was drafted for it. */
  static async open(folder: Folder, text: string, first?: First): Promise<Work> {
    const extra = first?.extra ?? [];
    const now = await read(text, { picks: [] }, reader(folder, extra));
    return new Work(folder, text, first ? null : text, now, extra);
  }

  // ── What there is ────────────────────────────────────────────────────────────────────────────────────────────────

  get text(): string {
    return this.history.text;
  }
  get shown(): Shown {
    return this.now.shown;
  }
  get plan(): Planned {
    return this.now.plan;
  }
  get parts(): Map<string, LoadedPart> {
    return this.now.parts;
  }
  get written(): Shown["written"] {
    return this.now.shown.written;
  }
  get steps(): Shown["written"]["steps"] {
    return this.written.steps;
  }
  get language(): string {
    return languageOf([this.written.title, ...this.steps.map((s) => s.title)]) ?? "en";
  }
  name(id: string): string {
    return nameIn(this.shown.guide, id, this.language);
  }
  /** The files of the guide, for a player beside the editor. */
  get read(): (file: string) => Promise<Uint8Array> {
    return reader(this.folder, this.extra);
  }
  /** Which step of the picture a step of the file is; null where it is not there. */
  seenAs(step: number | null): number | null {
    const at = step === null ? -1 : this.shown.from.indexOf(step);
    return at < 0 ? null : at;
  }
  /** What comes in the step that is looked at. */
  members(step = this.step): Member[] {
    return step === null ? [] : inStep(this.steps[step]!, step);
  }
  get member(): Member | null {
    const { picked } = this;
    return (picked && this.members().find((m) => m.move === picked.move && m.nth === picked.nth)) || null;
  }
  /** The run of the picture that brings a part. */
  runOf(member: Member) {
    const at = this.seenAs(member.path[1] as number);
    const step = at === null ? null : this.plan.timeline.steps[at]!;
    // A move may be only for some sizes, so it is found by what it moves.
    return step?.runs.find((r) => r.ways.some((w) => w.what === member.what) && this.fits(r.nth, member, at!)) ?? null;
  }
  private fits(nth: number, member: Member, at: number): boolean {
    const all = this.steps[member.path[1] as number]!.moves!;
    const own = this.shown.guide.steps[at]!.moves!;
    return all.length !== own.length || nth === member.move;
  }
  /** The parts of the finished product that are in a step, or in the first one that has them. */
  comesIn(part: string): number | null {
    const { timeline } = this.plan;
    const at = timeline.steps.findIndex(
      (s) =>
        (s.base !== undefined && timeline.members(s.base).includes(part)) ||
        s.runs.some((r) => r.ways.some((w) => timeline.members(w.what).includes(part))),
    );
    const seen = at < 0 ? timeline.steps.findIndex((s) => !s.ahead && s.visible.has(part)) : at;
    return this.shown.from[seen] ?? null;
  }
  doubtsOf(step: number): Doubt[] {
    return this.doubts.get(this.history.ids[step]!) ?? [];
  }

  /** How the guide would play with another text; throws where it would not. */
  planOf(text: string): Planned {
    return this.planned(shownOf(valueOf(text), this.shown.sight));
  }
  /** What there would be to say about a step with another text; null where that text cannot be shown. */
  tried(text: string, step: number): Doubt[] | null {
    try {
      const shown = shownOf(valueOf(text), this.shown.sight);
      const at = shown.from.indexOf(step);
      return at < 0 ? [] : doubtsOf(shown, this.planned(shown), this.room, at);
    } catch {
      return null;
    }
  }

  // ── Going about ──────────────────────────────────────────────────────────────────────────────────────────────────

  /** Goes to a step. One that is not there for this size, or with these answers, is shown with others. */
  async go(step: number | null): Promise<void> {
    this.step = step === null ? null : Math.max(0, Math.min(step, this.steps.length - 1));
    this.picked = this.members().length ? { move: 0, nth: 0 } : null;
    this.node = null;
    this.history.settle();
    if (this.step !== null && this.seenAs(this.step) === null) {
      const sight = sightFor(this.shown, this.step);
      if (sight) {
        await this.see(sight);
      }
    }
    this.tell("go");
  }
  /** Shows the guide for another size, or for other answers. */
  async see(sight: Sight): Promise<void> {
    this.now = await this.work(this.text, sight);
    this.look();
    this.tell("change");
  }
  pick(member: Member): void {
    if (this.picked?.move !== member.move || this.picked.nth !== member.nth) {
      this.node = null;
    }
    this.picked = { move: member.move, nth: member.nth };
    this.history.settle();
    this.tell("pick");
  }
  /** Opens the movement of the picked part at its start or a stop, or closes it. */
  open(node: number | null): void {
    if (node !== this.node) {
      this.node = node;
      this.history.settle();
      this.tell("node");
    }
  }

  // ── Changes ──────────────────────────────────────────────────────────────────────────────────────────────────────

  /** Takes a change of the text, if the guide still plays with it; else says why not and leaves everything as it is. */
  change(edit: Edit, key: string | null = null): string | null {
    if (edit.text === this.text) {
      return null;
    }
    let shown: Shown;
    try {
      shown = shownOf(valueOf(edit.text), this.shown.sight);
      if (filesOf(shown) !== filesOf(this.shown)) {
        return "The editor cannot change the model files of the parts.";
      }
      this.now = { ...this.now, shown, plan: this.planned(shown) };
    } catch (e) {
      return messageOf(e);
    }
    this.history.change(edit, this.step, key);
    this.after(edit.from);
    return null;
  }
  /** The same for a text somebody has typed, which may name other files. */
  async retype(text: string, key: string | null = null): Promise<string | null> {
    try {
      const next = await this.work(text, this.shown.sight);
      const was = new History(this.text);
      was.take(text, null);
      const from = was.ids.map((id) => (id <= this.steps.length ? id - 1 : null));
      this.now = next;
      this.history.change({ text, from }, this.step, key);
      this.after();
      return null;
    } catch (e) {
      return messageOf(e);
    }
  }
  async undo(): Promise<void> {
    if (this.history.canUndo) {
      await this.again(this.history.undo());
    }
  }
  async redo(): Promise<void> {
    if (this.history.canRedo) {
      await this.again(this.history.redo());
    }
  }
  private async again(step: number | null): Promise<void> {
    this.now = await this.work(this.text, this.shown.sight);
    this.step = step === null ? null : Math.min(step, this.steps.length - 1);
    this.after();
    // Whatever was changed is seen as it is in the end, and not taken off.
    this.tell("pick");
  }
  /** Another program has written the file. */
  async take(text: string): Promise<void> {
    const next = await this.work(text, this.shown.sight);
    const id = this.step === null ? null : this.history.ids[this.step];
    this.history.take(text, this.step);
    this.now = next;
    const at = id === null ? -1 : this.history.ids.indexOf(id!);
    this.step = this.step === null ? null : at < 0 ? Math.min(this.step, this.steps.length - 1) : at;
    this.after();
  }
  /** The file holds this text now. */
  wrote(text: string): void {
    this.history.wrote(text);
    this.extra = [];
    this.tell("saved");
  }

  private async work(text: string, sight: Sight): Promise<Read> {
    const shown = shownOf(valueOf(text), sight);
    if (filesOf(shown) === filesOf(this.shown)) {
      return { ...this.now, shown, plan: this.planned(shown) };
    }
    return read(text, sight, this.read);
  }
  private planned(shown: Shown): Planned {
    const wrong = unknownNames(shown.guide, this.parts.keys());
    if (wrong.length) {
      throw new GuideError(wrong);
    }
    return this.now.planner.plan(shown.guide);
  }
  private after(from?: Edit["from"]): void {
    if (from && this.step !== null) {
      const at = from.indexOf(this.step);
      this.step = at < 0 ? Math.min(this.step, this.steps.length - 1) : at;
    }
    if (!this.member) {
      this.picked = this.members().length ? { move: 0, nth: 0 } : null;
      this.node = null;
    }
    if (this.node !== null) {
      // A stop may be gone, or the movement is now one that the editor only shows.
      const own = this.member && routeOf(this.member.track);
      const least = own && canChange(own) && fixedNode(this.member!, own) === 0 ? 1 : 0;
      this.node = own && canChange(own) ? Math.max(least, Math.min(this.node, own.nodes.length - 2 + least)) : null;
    }
    this.look();
    this.tell("change");
  }
  private tell(type: "change" | "go" | "pick" | "node" | "saved" | "doubts"): void {
    this.dispatchEvent(new Event(type));
  }

  // ── What is worth a look ─────────────────────────────────────────────────────────────────────────────────────────

  private looking = 0;
  /** The steps are being looked through: what is said about them may be old. */
  looks = false;
  /** A hand holds a part: looking at the shapes waits, so that nothing holds the hand up. */
  held = false;
  private looked: Map<string, LoadedPart> | null = null;
  /** Looks through all steps, a few at a time, so that nobody waits for it. */
  private look(): void {
    const mine = ++this.looking;
    this.looks = true;
    const members = membersIn(this.written);
    if (this.looked !== this.parts) {
      this.looked = this.parts;
      this.room = new Room(this.parts, members);
    } else {
      this.room.regroup(members);
    }
    const { shown, plan } = this;
    this.loose = looseParts(shown, plan.timeline, this.parts.keys());
    let i = 0;
    const next = () => {
      if (mine !== this.looking) {
        return;
      }
      if (this.held) {
        setTimeout(next, 250);
        return;
      }
      const end = performance.now() + 8;
      while (i < shown.from.length && performance.now() < end) {
        this.doubts.set(this.history.ids[shown.from[i]!]!, doubtsOf(shown, plan, this.room, i));
        i++;
      }
      if (i < shown.from.length) {
        setTimeout(next);
      } else {
        this.looks = false;
        this.tell("doubts");
      }
    };
    setTimeout(next, 250);
  }
}

const doubtsOf = (shown: Shown, { timeline, cuts }: Planned, room: Room, i: number): Doubt[] =>
  doubtsAt(shown, timeline, room, i, cuts);
const reader =
  (folder: Folder, extra: First["extra"]) =>
  async (file: string): Promise<Uint8Array> => {
    const own = extra.find((x) => x.name === file);
    try {
      return own?.data ?? (await folder.read(file));
    } catch (e) {
      throw e instanceof GuideError ? e : new GuideError([e instanceof Error ? e.message : missing(file).message]);
    }
  };
async function read(text: string, sight: Sight, files: (file: string) => Promise<Uint8Array>): Promise<Read> {
  let data: unknown;
  try {
    data = valueOf(text);
  } catch (e) {
    throw new GuideError([`guide.json is not written right: ${messageOf(e)}`]);
  }
  const shown = shownOf(data, sight);
  const whole: Guide = parseGuide(data, shown.sight.variant);
  const parts = await loadParts(whole, files);
  const planner = new Planner(parts);
  return { shown, parts, planner, plan: planner.plan(shown.guide) };
}
