import { base, observeColors } from "@bk2k/ui/kit.js";
import "@bk2k/ui/bk-alert.js";
import "@bk2k/ui/bk-button.js";
import "@bk2k/ui/bk-checkbox.js";
import "@bk2k/ui/bk-input-slider.js";
import type { BkPopover } from "@bk2k/ui/bk-popover.js";
import "@bk2k/ui/bk-popover.js";
import "@bk2k/ui/bk-progress.js";
import "@bk2k/ui/bk-segmented.js";
import "@bk2k/ui/bk-segmented-item.js";
import "@bk2k/ui/bk-spinner.js";
import "@bk2k/ui/icons/download.js";
import "@bk2k/ui/icons/info.js";
import "@bk2k/ui/icons/pause-fill.js";
import "@bk2k/ui/icons/play-arrow-fill.js";
import "@bk2k/ui/icons/replay.js";
import "@bk2k/ui/icons/warning.js";
import { html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { Box3, Vector3 } from "three";
import { openPacked, type GuideSource } from "./archive.js";
import { GuideError, languages, say, type Guide, type GuideText, type Wire } from "./format.js";
import { loadParts, openUrl, type LoadedPart } from "./load.js";
import { NoPicture, Stage, type Overlay } from "./stage.js";
import { Planner, productOf, type Planned } from "./planner.js";
import { bodies, shells } from "./shells.js";
import { styles } from "./styles.js";
import { asTextStyles, waysAsText } from "./as-text.js";
import type { Opening } from "./camera-stage.js";
import type { Edges, FilmShape } from "./film-size.js";
import { kindsOf, takeAlong, takeAlongStyles } from "./take-along.js";
import type { Stop, TitleBar } from "./title-bar.js";
import {
  askedAgain,
  addressOf,
  chaptersOf,
  chosen,
  letter,
  namesOf,
  numbered,
  numberOf,
  paged,
  partsIn,
  picksFor,
  picksOf,
  placesOf,
  type Page,
  type Part,
  type Place,
} from "./choices.js";
import {
  chapterList,
  chapterRow,
  contentsStyles,
  goOn,
  type ChapterShown,
  type Progress,
  type Showing,
} from "./contents.js";
import {
  allChoices,
  askingStyles,
  built,
  question,
  takenLine,
  tick,
  waysToGo,
  type Asking,
  type ChoiceShown,
  type WayShown,
} from "./asking.js";
import { TOGETHER } from "./ending.js";
import type { Timeline, Built, Mark, Round, StepPlan } from "./timeline.js";
import { controlsStyles, lineOf, type Piece, viewOf, wordsOf } from "./controls.js";
import { roomFor, roomIn, roomStyles, tellRoom } from "./room.js";
import { hexOf, Over, overStyles, written } from "./over.js";
import { oneStop, seatList, stepList, stepListStyles, stepRows, type StepRow } from "./step-list.js";
import { fill, words } from "./words.js";
import { joined, wiresOf } from "./pins.js";
import { partsOf } from "./variant.js";
import { needed } from "./paper.js";
import { answersOf, cableKey, supplyKey, type Taken, type When } from "./when.js";
import { COLORS } from "./wires.js";
import type { FilmOptions } from "./export.js";
import type { Motion, MotionOptions } from "./motion.js";
import { holdModel } from "./hold.js";

/** The fragments of the page's address that are the player's own. */
const STEP_ADDRESS = /^#(?:step-)?(end|\d+)(?:\.(\d+))?$/;
const CHAPTER_ADDRESS = /^#chapter-(\d+)(?:-(end)|-step-(\d+)(?:\.(\d+))?)?$/;
const ownAddress = (hash: string): boolean => STEP_ADDRESS.test(hash) || CHAPTER_ADDRESS.test(hash);

const ICONS = { pause: "pause-fill", play: "play-arrow-fill", replay: "replay" };
const NONE: ReadonlySet<string> = new Set();
const NOTHING: ReadonlySet<number> = new Set();
/** One line of a parts list; `ids` is empty for what has no model. A cable has its `color` instead of a picture. */
export interface Row {
  name: string;
  ids: string[];
  count: number;
  color?: string;
}
/** One cable in words: what is joined to what, and its colour. */
export interface Joined {
  from: string;
  to: string;
  color: string;
  hex: string;
}
/** Pixels of a part's picture: sharp on a phone at the size it is shown. */
const PORTRAIT = 320;
const long = (mm: number) => (mm < 10 ? Math.round(mm * 10) / 10 : Math.round(mm));
const counted = (r: Row) => (r.count > 1 ? `${r.name} ×\u00a0${r.count}` : r.name);
/** Seconds until a jump's old picture is gone, and until the new one is there. */
const GONE = 0.18;
const THERE = 0.45;
const note = (n: NonNullable<Guide["steps"][number]["notes"]>[number]): { kind: string; text: GuideText } =>
  typeof n === "object" && "text" in n && "kind" in n
    ? (n as { kind: string; text: GuideText })
    : { kind: "tip", text: n as GuideText };

/** A guide that is open: the file's, and what is played of it for the ways picked. */
interface Loaded {
  /** The guide with all its ways, and the parts of all of them. */
  whole: Guide;
  parts: Map<string, LoadedPart>;
  read: GuideSource["read"];
  places: Place[];
  guide: Guide;
  pages: Page[];
  from: number[];
  gone: ReadonlySet<string>;
  timeline: Timeline;
  /** The same guide worked out, for a stage made anew. */
  plan: Planned;
  planner: Planner;
  answers: ReturnType<typeof answersOf>;
  /** The chapters of the whole guide with the parts each one brings, and with which answers; none in most guides. */
  chapters: (Part & { own: Map<string, When> })[];
}

/** The players in the page. A browser has only so many drawings at once: it takes away the oldest, and seldom gives one back. */
const players = new Set<AssemblyGuide>();

/**
 * Plays an assembly guide.
 *
 *   <assembly-guide src="guide.json"></assembly-guide>
 *
 * `src` is a guide.json with its files beside it, or a packed guide; `variant` picks one of its sizes; `source` takes a guide that is loaded already. Page 0 has the parts on the table, the steps count from 1, and the page after the last one is the finished product. `choices` names the ways taken, with commas between.
 * It takes the look of @bk2k/ui from where it stands: accent, theme, corners, type. With `hash` the page stands in the address, with `bare` there is only the picture. Fires `step` with `detail.step` when the page changes, and `choose` with `detail.way` when the reader takes a way.
 */
export class AssemblyGuide extends LitElement {
  static override styles = [
    base,
    overStyles,
    styles,
    roomStyles,
    controlsStyles,
    askingStyles,
    contentsStyles,
    stepListStyles,
    takeAlongStyles,
    asTextStyles,
  ];
  static override properties = {
    src: {},
    variant: {},
    choices: {},
    step: { type: Number, reflect: true },
    hash: { type: Boolean },
    bare: { type: Boolean, reflect: true },
    exports: { converter: (value: string | null) => value ?? false },
    link: {},
    lang: {},
    source: { attribute: false },
    playing: { state: true },
    had: { state: true },
    making: { state: true },
    unmade: { state: true },
    loaded: { state: true },
    error: { state: true },
    asText: { state: true },
    over: { state: true },
    pinned: { state: true },
    under: { state: true },
    told: { state: true },
    switchFirst: { state: true },
    progress: { state: true },
    taking: { state: true },
    code: { state: true },
    asking: { state: true },
    answered: { state: true },
    listing: { state: true },
  };
  declare src: string | null;
  /** One of the guide's variants; null for its first. */
  declare variant: string | null;
  /** The ways taken, by their names, with commas between: "strips,no tray". The reader is asked about the others. */
  declare choices: string | null;
  declare source: GuideSource | null;
  declare step: number;
  declare hash: boolean;
  /** Shows the picture alone, without texts and buttons. */
  declare bare: boolean;
  /** Offers the guide as a sheet to print and as a film, both made in the reader's browser. */
  declare exports: boolean | string;
  /** The address the guide is at; the sheet then has a QR code that opens it. */
  declare link: string | null;
  /** What is being made: the sheet, or how much of the film there is. */
  declare private making: "sheet" | number | null;
  declare private unmade: string | null;
  /** What a screen reader hears of the video: that it has begun, and how it ended. */
  declare private told: string;
  declare private switchFirst: boolean;
  private stop: AbortController | null = null;
  /** What the reader has ticked off in the parts list. */
  declare private had: ReadonlySet<string>;
  /** The row the reader has chosen, by its first part; it stays marked in the picture. */
  declare private pinned: string | null;
  /** The part under the pointer in the picture. */
  declare private under: string | null;
  /** What a row's part looks like alone, by its id, and which are still to be drawn. */
  private portraits = new Map<string, string>();
  private wanted = new Set<string>();
  declare private playing: boolean;
  declare private over: boolean;
  declare private loaded: Loaded | null;
  /** The choice the reader is asked about now. */
  declare private asking: number | null;
  /** The page the question was asked on: the step before it, or the first of its own. */
  private askedAt = 0;
  /** The page the reader came to the question from; null where a link led to it. */
  private askedFrom: number | null = null;
  /** How far the reader has come in a guide with chapters. */
  declare private progress: Progress;
  /** What the export takes: all of it, or one chapter by its index. */
  declare private taking: number | null;
  /** The code for the phone, once it is asked for. */
  declare private code: string | null;
  /** The choices that are made. */
  declare private answered: ReadonlySet<number>;
  /** The panel shows the list of all steps. */
  declare private listing: boolean;
  /** One way of each choice; the usual one where the reader has not said. */
  private picks: string[] = [];
  declare private error: string | null;
  /** This browser has no 3D: the whole guide stands there as text, without pages. */
  declare private asText: boolean;
  private stage: Stage | null = null;
  private time = 0;
  /** The page the picture shows; null before the first. */
  private at: number | null = null;
  /** The picture that a jump leaves, how long ago, and whether the new one is up yet. */
  private left: { picture: HTMLCanvasElement; t: number } | null = null;
  private raf = 0;
  private last = 0;
  private loading: AbortController | null = null;
  private sized = new ResizeObserver(() => {
    // A canvas of another size is empty, and the next frame may be far away: it is drawn before the browser shows it.
    this.keepRoom();
    this.tellWhole();
    this.place();
    this.stage?.resize();
    this.stage?.tick(0);
  });
  /** Whether some of the player is on the screen. */
  private seen = false;
  private sight = new IntersectionObserver((all) => {
    this.seen = all.at(-1)!.isIntersecting;
    this.renew();
  });
  private unwatch = () => {};
  private motion = matchMedia("(prefers-reduced-motion: reduce)");
  /** Draws pictures for paper, which show at once what a film shows one after the other. */
  still = false;
  /** Shows each step finished instead of playing it. */
  calm = this.motion.matches;
  /** For paper: what no answer has been given for lies on the table too, though nobody is asked. */
  everyWay = false;
  private release = () => {};
  private hinted = false;
  /** The page's address as it was told last, to see whether the reader has moved. */
  private shown: string | null = null;
  /** Whether the page has yet to scroll to the player, where its address leads here. */
  private arriving = true;
  /** What had the focus before the page changed. */
  private focused: Element | null = null;

  constructor() {
    super();
    this.progress = { at: null, done: [] };
    this.taking = null;
    this.code = null;
    this.src = null;
    this.variant = null;
    this.choices = null;
    this.asking = null;
    this.answered = new Set();
    this.listing = false;
    this.source = null;
    this.step = 0;
    this.hash = false;
    this.bare = false;
    this.had = NONE;
    this.exports = false;
    this.link = null;
    this.making = null;
    this.unmade = null;
    this.playing = false;
    this.over = false;
    this.loaded = null;
    this.error = null;
    this.asText = false;
    this.pinned = null;
    this.under = null;
    this.told = "";
    this.switchFirst = false;
  }

  /** Pixels of the picture per pixel of the page; the screen's if left out. */
  ratio: number | null = null;
  /** Set for a film alone: everything that moves is in the picture, which is drawn this far beyond the element. */
  beyond: Edges | null = null;
  /** Set for a picture on a card of a question alone: all of its step is in it at every moment. */
  card = false;
  /** For a film: pixels that stay free below the product on the last page. */
  foot = 0;
  private opened: Promise<void> = Promise.resolve();

  /** The one asked for, by `lang` or by the page; else the browser's where the guide has it, so that no English guide stands between German buttons. */
  get language(): string {
    const asked = this.lang || this.closest("[lang]")?.getAttribute("lang");
    if (asked) {
      return asked;
    }
    const own = this.loaded ? languages(this.loaded.guide) : null;
    return navigator.languages.find((l) => !own || own.has(l.split("-")[0]!.toLowerCase())) ?? "en";
  }
  private say = (t: GuideText | undefined): string => say(t, this.language);

  override connectedCallback(): void {
    super.connectedCallback();
    players.add(this);
    addEventListener("hashchange", this.readHash);
    this.addEventListener("keydown", this.key);
    this.motion.addEventListener("change", this.less);
    if (this.hasUpdated) {
      this.opened = this.open();
    }
  }
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stop?.abort();
    removeEventListener("hashchange", this.readHash);
    this.removeEventListener("keydown", this.key);
    this.motion.removeEventListener("change", this.less);
    players.delete(this);
    const frees = this.stage && !this.stage.lost;
    this.close();
    if (frees) {
      // There is room for one drawing more: one player that stands blank before the reader takes it.
      setTimeout(() => [...players].find((p) => p.seen && p.stage?.lost)?.renew());
    }
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!this.isConnected) {
      // It was taken out of the page before this update; it opens when it comes back.
    } else if (changed.has("src") || changed.has("variant") || changed.has("source")) {
      this.opened = this.open();
    } else if (changed.has("choices") && this.error !== null) {
      this.opened = this.open();
    } else if (changed.has("choices") && this.loaded) {
      this.opened = this.repick();
    }
    // Whoever sets the page leaves the question behind; the player's own questions come with their page.
    if (changed.has("step") && this.asking !== null && this.step !== this.askedAt) {
      this.asking = null;
    }
    // Every way to a page or to a question ends the look at the list.
    if (changed.has("step") || changed.has("asking" as never) || changed.has("loaded" as never)) {
      this.listing = false;
    }
    if (changed.has("step")) {
      this.focused = this.shadowRoot?.activeElement ?? null;
      this.step = this.clamp(this.step);
      if (this.loaded && !this.asText) {
        this.enter();
      }
    }
  }
  private clamp(step: number): number {
    const n = Math.trunc(step) || 0;
    return Math.max(0, this.loaded ? Math.min(n, this.count + 1) : n);
  }

  /** Stops whatever goes on, and takes the stage from the page; who does not need it any more disposes of it. */
  private halt(): Stage | null {
    const { stage } = this;
    this.loading?.abort();
    this.loading = null;
    cancelAnimationFrame(this.raf);
    this.stage = null;
    this.at = null;
    this.left?.picture.remove();
    this.left = null;
    return stage;
  }
  private close(): void {
    const stage = this.halt();
    this.sized.disconnect();
    this.sight.disconnect();
    this.seen = false;
    this.unwatch();
    this.release();
    stage?.dispose();
  }

  private async open(): Promise<void> {
    this.close();
    this.stop?.abort();
    this.loaded = null;
    this.error = null;
    this.asText = false;
    this.shown = null;
    this.asking = this.askedFrom = this.taking = null;
    this.portraits.clear();
    this.wanted.clear();
    const { src, source } = this;
    if (!src && !source) {
      return;
    }
    const mine = (this.loading = new AbortController());
    try {
      const {
        guide: whole,
        read,
        parts: known,
      } = source ?? (await openUrl(src!, mine.signal, this.variant ?? undefined));
      const parts = known ?? (await loadParts(whole, read));
      if (mine.signal.aborted) {
        return;
      }
      this.decided(whole, parts);
      await this.build(
        {
          whole,
          read,
          parts,
          planner: new Planner(parts),
          places: placesOf(whole),
          chapters: chaptersOf(whole).map((c) => ({
            ...c,
            own: new Map([...partsIn(whole, c)].filter(([n]) => parts.has(n))),
          })),
        },
        mine.signal,
        () => {
          this.had = this.remembered();
          const known = this.reached();
          if (this.hash) {
            this.readHash();
          }
          if (!known) {
            this.assume();
          }
        },
      );
    } catch (e) {
      if (!mine.signal.aborted) {
        console.error(e);
        this.error = e instanceof GuideError ? e.problems.join("\n") : e instanceof Error ? e.message : String(e);
      }
    }
  }
  /** What is chosen before the reader is asked: what the page says, and what they said the last time. */
  private decided(whole: Guide, parts: Map<string, LoadedPart>): void {
    const all = (whole.choices ?? []).map(namesOf);
    const named = (this.choices ?? "")
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean);
    const told = picksOf(whole, named);
    const kept = this.bare ? [] : this.recall<string[]>(`${this.memory(whole, parts)}:ways`, []);
    const said = all.map((names, i) =>
      names.some((n) => named.includes(n)) ? told[i]! : names.find((n) => kept.includes(n)),
    );
    this.picks = told.map((usual, i) => said[i] ?? usual);
    this.answered = new Set(said.flatMap((n, i) => (n === undefined ? [] : [i])));
  }
  /** Makes the guide for the ways picked, and its drawing, on the stage that is there already or a new one. `turn` goes to the page to show. */
  private async build(
    base: Pick<Loaded, "whole" | "read" | "parts" | "planner" | "places" | "chapters">,
    signal: AbortSignal,
    turn: () => void,
    stage: Stage | null = null,
  ): Promise<void> {
    const { whole } = base;
    const { marks, ...own } = paged(chosen(whole, this.picks, base.places), whole, base.places);
    const { guide } = own;
    const plan = base.planner.plan(guide, marks);
    const { timeline } = plan;
    this.loaded = { ...base, ...own, timeline, plan, answers: answersOf(whole) };
    // A chapter begins with its parts on the table, those of open ways among them.
    marks.forEach((mark, i) => {
      if (mark === "start") {
        timeline.begin(i, this.laidIn(own.pages[i]!.place.chapter!));
      }
    });
    if (this.taking !== null && !this.pagesOf(this.taking).length) {
      this.taking = null;
    }
    // What a chapter builds may look different with other ways.
    for (const id of this.portraits.keys()) {
      if (id.startsWith("chapter:")) {
        this.wanted.add(id);
      }
    }
    turn();
    this.step = this.clamp(this.step);
    await this.updateComplete;
    if (signal.aborted) {
      return;
    }
    if (this.asText) {
      return;
    }
    this.keepRoom();
    if (stage) {
      stage.update(plan, { product: this.laidOut(), anew: true });
      this.stage = stage;
    } else {
      try {
        this.set(plan);
      } catch (e) {
        // Who wants the picture alone is told that there is none.
        if (this.bare || !(e instanceof NoPicture)) {
          throw e;
        }
        this.asking = null;
        this.asText = true;
        return;
      }
    }
    this.nameModel();
    this.resized();
    // A longer title or another font changes the room as well.
    for (const el of this.renderRoot.querySelectorAll(".stage, .room-low, .room-top")) {
      this.sized.observe(el);
    }
    this.sight.observe(this);
    this.enter();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    if (this.arriving) {
      this.arriving = false;
      if (this.hash && ownAddress(location.hash)) {
        this.comeHere();
      }
    }
  }
  /** Scrolls the page to the player, after the browser has put a reloaded page where it was. */
  private comeHere(): void {
    const scroll = () => setTimeout(() => this.scrollIntoView({ block: "start", behavior: "instant" }));
    if (document.readyState === "complete") {
      scroll();
    } else {
      addEventListener("load", scroll, { once: true });
    }
  }
  /** The longest number of a step in this guide, with the count beside it. */
  private get widest(): string {
    const { pages, places, chapters } = this.loaded!;
    const counts = chapters.length ? chapters.map((_, i) => numbered(places, i).length) : [numbered(places).length];
    const longest = Math.max(...pages.map((p) => numberOf(p).length), 1);
    return `${"0".repeat(longest)} / ${Math.max(...counts)}`;
  }
  /** A title that has more lines than the picture has room for is told whole in the panel. */
  private tellWhole(): void {
    const title = this.renderRoot.querySelector("h2");
    const whole = this.renderRoot.querySelector<HTMLElement>(".whole");
    if (title && whole) {
      const cut = title.scrollHeight > title.clientHeight + 1;
      whole.hidden = !cut;
      whole.textContent = cut ? title.textContent : "";
    }
  }
  private keepRoom(): void {
    const host = this.renderRoot.querySelector<HTMLElement>(".stage");
    if (host && !this.bare) {
      tellRoom(host);
    }
  }
  /** Makes the stage, and listens to the reader and the page there. */
  private set(plan: Planned): void {
    const host = this.renderRoot.querySelector<HTMLElement>(".stage")!;
    const stage = new Stage(host, {
      parts: this.loaded!.parts,
      plan,
      accent: this.color("--bk-accent-solid"),
      ink: this.color("--bk-text"),
      calm: this.calm,
      ratio: this.ratio,
      beyond: this.beyond,
      card: this.card,
      foot: this.foot,
      product: this.laidOut(),
      room: () => roomIn(host),
    });
    this.stage = stage;
    stage.drawn = this.write;
    stage.framed = () => {
      if (this.bare) {
        this.dispatchEvent(new Event("framed"));
      }
    };
    this.unwatch = observeColors(this, () => {
      stage.recolor(this.color("--bk-accent-solid"), this.color("--bk-text"));
      this.portraits.clear();
      this.requestUpdate();
    });
    this.release = holdModel(host, host.querySelector("canvas")!, this, stage, this.hint);
  }
  /**
   * A new stage where the browser has taken the drawing away, from the parts that are loaded; the moment stays. It may
   * cost another player its drawing. So the loss itself never leads here, or players would take them from each other
   * without end: only coming into view, going to a page, and another player that leaves do, each for one new stage.
   */
  private renew(): void {
    const old = this.stage;
    if (!old?.lost || !this.seen || !this.isConnected) {
      return;
    }
    this.settle();
    const { unwatch, release } = this;
    const held = this.shadowRoot?.activeElement?.matches(".stage>canvas");
    try {
      this.set(this.loaded!.plan);
    } catch (e) {
      console.error(e); // no drawing to be had now: the old one stays until the next time
      return;
    }
    unwatch();
    release();
    old.dispose();
    this.nameModel();
    this.resized();
    this.draw(true);
    this.unpick();
    if (held) {
      this.renderRoot.querySelector<HTMLElement>(".stage>canvas")!.focus({ preventScroll: true });
    }
  }
  /** The guide for other ways, from the files that are read already. The old picture fades out over it. */
  private async rebuild(turn: () => void): Promise<void> {
    const old = this.stage && !this.calm ? this.parting() : null;
    const { whole, read, parts, planner, places, chapters } = this.loaded!;
    const stage = this.halt();
    if (!stage) {
      this.close();
    }
    const mine = (this.loading = new AbortController());
    try {
      await this.build({ whole, read, parts, planner, places, chapters }, mine.signal, turn, stage);
    } catch (e) {
      if (!mine.signal.aborted) {
        console.error(e);
        this.close();
        this.error = e instanceof Error ? e.message : String(e);
      }
      return;
    } finally {
      // The page was closed meanwhile, or could not be made.
      if (stage !== this.stage) {
        stage?.dispose();
      }
    }
    if (old && this.stage) {
      this.overlay(old);
    }
  }
  /** The page around the player has named other ways. */
  private async repick(): Promise<void> {
    const no = this.loaded!.pages[this.step - 1]?.place.no;
    const end = this.step > this.count;
    const { whole, parts } = this.loaded!;
    try {
      this.decided(whole, parts);
    } catch (e) {
      this.close();
      this.error = e instanceof Error ? e.message : String(e);
      return;
    }
    this.asking = null;
    await this.rebuild(() => {
      if (end) {
        this.step = this.count + 1;
      } else if (no === undefined) {
        this.step = 0;
      } else {
        this.arrive(no);
      }
    });
  }
  /** What lies on the table: the parts of the ways taken and, for the reader to see, of those still open. */
  private laidOut(taken = this.taken()): string[] {
    const { whole, parts, answers } = this.loaded!;
    return productOf(whole, parts.keys()).filter((n) => answers.given(answers.part(n), taken).ways.length > 0);
  }
  private isOpen(choice: number): boolean {
    return !this.answered.has(choice) && !this.asText && (!this.bare || this.everyWay);
  }
  /** The way of each choice, by its place; null where nobody has said. `but` is looked at as if it were open. */
  private taken(but?: number): Taken {
    return (this.loaded!.whole.choices ?? []).map((c, i) =>
      i === but || this.isOpen(i) ? null : namesOf(c).indexOf(this.picks[i]!),
    );
  }
  /** Whether something is there whatever is said to the questions still open. */
  private sure(when: When): boolean {
    const { answers } = this.loaded!;
    return answers.always(answers.given(when, this.taken()));
  }

  /** The reader has changed the setting for less motion while the page is open. */
  private less = (e: MediaQueryListEvent): void => {
    if (this.ratio !== null) {
      return; // a picture for paper or film keeps what it was made with
    }
    this.calm = e.matches;
    this.stage?.still(e.matches);
    if (e.matches && this.playing) {
      this.seek(1);
    }
  };
  /** Says once how to zoom, when the wheel has scrolled the page instead. */
  private hint = (): void => {
    const el = this.renderRoot.querySelector<HTMLElement>(".hint");
    if (this.hinted || !el) {
      return;
    }
    this.hinted = true;
    const w = words(this.language);
    el.textContent = /Mac|iP(hone|ad)/.test(navigator.platform) ? w.zoomHintMac : w.zoomHint;
    el.classList.add("on");
    setTimeout(() => el.classList.remove("on"), 2500);
  };
  private nameModel(): void {
    const canvas = this.renderRoot.querySelector(".stage>canvas:not(.left)");
    if (!canvas || !this.loaded) {
      return;
    }
    const w = words(this.language);
    canvas.setAttribute("aria-label", fill(w.model, this.say(this.loaded.guide.title)));
    canvas.setAttribute("aria-description", w.modelKeys);
  }

  color(token: string): string {
    return hexOf(this, token);
  }

  /** The page of a number, or where its steps would be if the reader has left them out. */
  private pageAt(no: number, nth = 1): number {
    const { pages } = this.loaded!;
    const i = pages.findIndex((p) => p.place.no === no && p.nth === nth);
    const later = pages.findIndex((p) => p.place.no >= no);
    return (i >= 0 ? i : later >= 0 ? later : pages.length) + 1;
  }
  /** Goes to a number, or to the first open question that lies between it and the page there is for it. */
  private arrive(no: number, nth = 1): void {
    const page = this.pageAt(no, nth);
    const { pages } = this.loaded!;
    const between = this.unasked(no - 1, pages[page - 1]?.place.no ?? Infinity);
    const { step, asking } = this;
    this.asking = null;
    this.askedFrom = this.at ?? this.askedFrom;
    this.step = between ? pages.findLastIndex((p) => p.place.no < between.no) + 1 : page;
    if (between) {
      this.asking = between.choice;
      this.askedAt = this.step;
    }
    // From a question to its own page or back the step stays, and only this begins the page.
    if (this.stage && this.step === step && this.asking !== asking) {
      this.enter();
    }
  }
  /** The first question between two numbers that nobody has answered. Where the usual way has no step of its own, only this finds it. */
  private unasked(after: number, before: number): Place | undefined {
    return this.bare
      ? undefined
      : this.loaded!.places.find(
          (p) =>
            p.no > after &&
            p.no < before &&
            p.choice !== null &&
            !this.answered.has(p.choice) &&
            (p.chapter === null || !this.leftOut(p.chapter)),
        );
  }
  private readHash = (): void => {
    if (this.asText) {
      return;
    }
    const m = this.hash ? STEP_ADDRESS.exec(location.hash) : null;
    const c = this.hash ? CHAPTER_ADDRESS.exec(location.hash) : null;
    if (!m && !c) {
      return;
    }
    if (!this.loaded) {
      this.step = Number(m?.[1]) || 0;
      return;
    }
    const { places, chapters } = this.loaded;
    if (c) {
      const own = this.placeAt(c[0].slice(1));
      if (own) {
        this.arrive(own.no, Number(c[4] ?? 1));
      }
      return;
    }
    // An address from before the guide had chapters counts through all of them.
    const nr = Number(m![1]);
    const no = nr && chapters.length ? (numbered(places)[nr - 1]?.no ?? 0) : nr;
    if (no) {
      this.arrive(no, Number(m![2] ?? 1));
    } else {
      this.show(m![1] === "end" ? this.count + 1 : 0);
    }
  };
  /** The place an address of a chapter names: "chapter-2", "chapter-2-step-3", "chapter-2-end". */
  private placeAt(address: string): Place | undefined {
    const m = /^chapter-(\d+)(?:-(end)|-step-(\d+))?/.exec(address);
    return m
      ? this.loaded!.places.find(
          (p) =>
            p.chapter === Number(m[1]) - 1 && (m[3] ? !p.kind && p.nr === Number(m[3]) : p.kind === (m[2] ?? "start")),
        )
      : undefined;
  }
  private inChapters(): boolean {
    return this.loaded!.chapters.length > 0;
  }
  /** What this browser knows of the reader's way through the chapters; false where it knows nothing. */
  private reached(): boolean {
    const known = this.bare ? null : this.recall<Progress | null>(this.placeKey, null);
    const { chapters } = this.loaded!;
    // The author may have changed the guide since: a chapter that is not there any more is neither done nor the place.
    this.progress = known
      ? {
          at: known.at && this.chapterIn(known.at) !== null ? known.at : null,
          done: known.done.filter((i) => i < chapters.length),
        }
      : { at: null, done: [] };
    return known !== null;
  }
  /** Where the place is kept: every size has chapters of its own. */
  private get placeKey(): string {
    const size = this.variant ?? this.loaded!.whole.variants?.[0];
    return `${this.memory()}${size === undefined ? "" : `:${size}`}:at`;
  }
  /** Who opens the guide in the middle for the first time, on the phone for instance, has done the chapters before. */
  private assume(): void {
    const { chapter } = this;
    if (!this.bare && chapter !== null) {
      this.keepProgress({ at: null, done: Array.from({ length: chapter - 1 }, (_, i) => i) });
    }
  }
  private keepProgress(progress: Progress): void {
    this.progress = progress;
    try {
      if (progress.at || progress.done.length) {
        localStorage.setItem(this.placeKey, JSON.stringify(progress));
      } else {
        localStorage.removeItem(this.placeKey);
      }
    } catch {
      /* a page that may not store anything */
    }
  }
  /** Notes the page the reader has come to. The last page of a chapter says that it is done; the contents and the end say nothing. */
  private note(): void {
    const page = this.loaded!.pages[this.step - 1];
    if (!this.inChapters() || this.bare || !page) {
      return;
    }
    const { chapter, kind } = page.place;
    const done = new Set(this.progress.done);
    if (kind === "end") {
      done.add(chapter!);
    }
    this.keepProgress({ at: kind === "end" ? null : addressOf(page), done: [...done] });
  }
  /** The pages of a chapter for the ways taken. */
  private pagesOf(chapter: number): number[] {
    return this.loaded!.pages.flatMap((p, i) => (p.place.chapter === chapter ? [i + 1] : []));
  }
  /** What lies on the table for a chapter: the parts that are new in it with the ways taken, and with those still open. */
  private laidIn(chapter: number): string[] {
    const { chapters, answers } = this.loaded!;
    const table = new Set(this.laidOut());
    const taken = this.taken();
    return [...chapters[chapter]!.own]
      .filter(([n, when]) => table.has(n) && answers.given(when, taken).ways.length)
      .map(([n]) => n);
  }
  /** What is new in a chapter with one way of each choice; where it is not there with those taken, with the nearest that it needs. */
  private newWith(chapter: number): string[] {
    const { whole, chapters, answers } = this.loaded!;
    const own = chapters[chapter]!;
    const picks = this.pagesOf(chapter).length ? this.picks : picksFor(whole, own, this.picks);
    const taken = (whole.choices ?? []).map((c, i) => namesOf(c).indexOf(picks[i]!));
    return [...own.own].filter(([, when]) => answers.given(when, taken).ways.length).map(([n]) => n);
  }
  /** Whether a chapter is not there with what the reader has said; as long as they may still take it, it is only open. */
  private leftOut(chapter: number): boolean {
    const { chapters, places, answers } = this.loaded!;
    if (this.pagesOf(chapter).length) {
      return false;
    }
    return (
      !answers.given(answers.any(chapters[chapter]!.steps), this.taken()).ways.length ||
      !places.some((p) => p.chapter === chapter && p.choice !== null && !this.answered.has(p.choice))
    );
  }
  /** What is built already, for the picture beside the chapters; null before the first step. */
  private built(): Built | null {
    const { timeline, pages } = this.loaded!;
    const { done } = this.progress;
    const here = this.resumed;
    const chapter = pages[here - 1]?.place.chapter;
    if (!this.inChapters() || this.bare || (!here && !done.length)) {
      return null;
    }
    const ready = (p: Page, i: number) =>
      done.includes(p.place.chapter!) || (p.place.chapter === chapter && i + 1 < here);
    const out = new Set(done.filter((i) => this.pagesOf(i).length).flatMap((i) => this.newWith(i)));
    if (chapter != null) {
      const own = new Set(this.newWith(chapter));
      pages.forEach((p, i) => {
        if (p.place.chapter === chapter && !p.place.kind && i + 1 < here && !timeline.steps[i]!.ahead) {
          for (const n of timeline.steps[i]!.visible) {
            if (own.has(n)) {
              out.add(n);
            }
          }
        }
      });
    }
    return { parts: out, steps: new Set(pages.flatMap((p, i) => (ready(p, i) ? [i] : []))) };
  }
  /** The chapter an address names, by its place among all; null where the guide has none of this number. */
  private chapterIn(address: string): number | null {
    const i = Number(/^chapter-(\d+)/.exec(address)?.[1] ?? 0) - 1;
    return this.loaded!.chapters[i] ? i : null;
  }
  /** The page the reader was on: where the step is not there any more, the next one in its chapter, or the chapter's first. 0 where there is no such chapter now. */
  private get resumed(): number {
    const { at } = this.progress;
    const chapter = at ? this.chapterIn(at) : null;
    if (chapter === null) {
      return 0;
    }
    const { pages } = this.loaded!;
    const own = this.pagesOf(chapter);
    const place = this.placeAt(at!);
    const nth = Number(/\.(\d+)$/.exec(at!)?.[1] ?? 1);
    if (!place) {
      return own[0] ?? 0;
    }
    const same = own.filter((p) => pages[p - 1]!.place === place);
    return (
      same.find((p) => pages[p - 1]!.nth === nth) ??
      same[0] ??
      own.find((p) => pages[p - 1]!.place.no >= place.no && !pages[p - 1]!.place.kind) ??
      own[0] ??
      0
    );
  }
  /** Where the contents lead to: the page the reader was on, else the first chapter that is not done, or the question before it. Null when all are done. */
  private get onward(): { page: number; place: Place; choice: number | null } | null {
    const { pages, places, chapters } = this.loaded!;
    const here = this.resumed;
    if (here) {
      return { page: here, place: pages[here - 1]!.place, choice: null };
    }
    const open = chapters.findIndex((_, i) => !this.progress.done.includes(i) && !this.leftOut(i));
    if (open < 0) {
      return null;
    }
    const page = this.pagesOf(open)[0] ?? 0;
    return {
      page,
      place: page
        ? pages[page - 1]!.place
        : places.find((p) => p.chapter === open && p.choice !== null && !this.answered.has(p.choice))!,
      choice: page ? null : this.questionOf(open),
    };
  }
  /** What to ask of a chapter that has no page now. */
  private questionOf(chapter: number): number {
    const all = this.loaded!.places.filter((p) => p.chapter === chapter && p.choice !== null);
    return (all.find((p) => !this.answered.has(p.choice!)) ?? all[0]!).choice!;
  }
  /** Every chapter of the ways taken is done. */
  private get finished(): boolean {
    return (
      this.inChapters() && this.loaded!.chapters.every((_, i) => this.progress.done.includes(i) || this.leftOut(i))
    );
  }

  /** The number the reader sees: "3", or "3.2" for the second step of a way; the same for everyone. "0" before the first step, "end" after the last. */
  get number(): string {
    return this.asking !== null && this.loaded ? String(this.placeOf(this.asking)?.nr ?? 0) : this.numberAt(this.step);
  }
  /** The chapter of the page, from 1 on; null in a guide without chapters, on the first page and at the end. */
  get chapter(): number | null {
    const at =
      this.loaded &&
      (this.asking !== null ? this.placeOf(this.asking) : this.loaded.pages[this.step - 1]?.place)?.chapter;
    return at == null ? null : at + 1;
  }
  private numberAt(step: number): string {
    const own = this.loaded?.pages[step - 1];
    return own
      ? own.place.kind
        ? own.place.kind === "end"
          ? "end"
          : "0"
        : numberOf(own)
      : step && this.loaded
        ? "end"
        : "0";
  }
  private placeOf(choice: number): Place | undefined {
    return this.loaded!.places.find((p) => p.choice === choice);
  }

  /** Begins the page that `step` names. */
  private enter(): void {
    this.renew();
    const place = this.loaded!.pages[this.step - 1]?.place;
    const open =
      place &&
      [place.chapter === null ? null : this.loaded!.chapters[place.chapter]!.choice, place.choice].find(
        (c) => c !== null && !this.answered.has(c),
      );
    if (open != null && !this.bare) {
      this.asking = open;
      this.askedAt = this.step;
      this.askedFrom = this.at ?? this.askedFrom;
    }
    const cut = this.change();
    this.time = 0;
    this.stage?.mark([]);
    this.pinned = this.under = null;
    const whole = this.length;
    this.playing = !this.calm && whole > 0 && this.asking === null;
    if (this.calm) {
      // Of a cut the end shows nothing: without motion the page stands at the line and the knife.
      this.time = (this.card ? null : this.plan(this.step)?.runs.find((r) => r.cut)?.cut?.to) ?? whole;
    }
    this.over = this.calm;
    if (this.asking === null) {
      this.note();
    }
    this.draw(cut);
    this.tellPage();
  }
  private tellPage(): void {
    const { number, chapter } = this;
    const address = this.address();
    const moved = this.shown !== null && this.shown !== address;
    this.shown = address;
    // A fragment that is not the player's stays until the reader moves on.
    const free = location.hash && !ownAddress(location.hash) ? moved : location.hash || address !== "step-0";
    if (this.hash && free && location.hash !== `#${address}`) {
      history.replaceState(history.state, "", `#${address}`);
    }
    this.dispatchEvent(
      new CustomEvent("step", { detail: { step: this.step, number, chapter }, bubbles: true, composed: true }),
    );
  }
  /** The address of the page: "step-3", or "chapter-2-step-3". */
  private address(): string {
    const { pages } = this.loaded!;
    const page = this.asking !== null ? this.placeOf(this.asking) : undefined;
    if (page) {
      return addressOf({ place: page, nth: 1, of: 1 });
    }
    const own = pages[this.step - 1];
    return own ? addressOf(own) : `step-${this.numberAt(this.step)}`;
  }
  /** Asks about a choice, for the first time or again. */
  private ask = (choice: number): void => {
    this.playing = false;
    this.listing = false;
    this.asking = choice;
    this.askedAt = this.askedFrom = this.step;
    this.focused ??= this.shadowRoot?.activeElement ?? null;
    this.tellPage();
  };
  /** Takes a way. From the question the guide goes on with that way's first step, or back to the contents where they led to it and the chapter is left out; from elsewhere the reader stays where they are. */
  private take = async (choice: number, way: string): Promise<void> => {
    const asked = this.asking !== null;
    const was = this.placeOf(choice);
    const here = this.loaded!.pages[this.step - 1]?.place;
    const end = this.step > this.count;
    this.focused = this.shadowRoot?.activeElement ?? null;
    this.picks = this.picks.map((p, i) => (i === choice ? way : p));
    this.answered = new Set([...this.answered, choice]);
    this.asking = null;
    this.keep(
      `${this.memory()}:ways`,
      [...this.answered].map((i) => this.picks[i]!),
    );
    await this.rebuild(() => {
      if (asked && was?.kind && this.askedFrom === 0 && this.leftOut(was.chapter!)) {
        this.step = 0;
        return;
      }
      const no = asked && was ? was.no : end ? null : (here?.no ?? 0);
      if (no === null) {
        this.step = this.count + 1;
      } else if (no) {
        this.arrive(no);
      } else {
        this.step = 0;
      }
    });
    this.dispatchEvent(
      new CustomEvent("choose", { detail: { choice, way, ways: [...this.picks] }, bubbles: true, composed: true }),
    );
  };
  /**
   * Going to another page. Only from one step to the next or the one before does the camera fly, for that shows how the
   * reader turns the product. Everything else is a jump: nothing moves through the picture, the old one fades out and the new one in.
   */
  private change(): boolean {
    const from = this.at;
    this.at = this.step;
    if (from === this.step || !this.stage) {
      return false;
    }
    if (from === null) {
      return true;
    }
    const hidden = this.left !== null && this.left.t < GONE;
    const end = this.count + 1;
    if (
      !hidden &&
      !this.covered &&
      from &&
      this.step &&
      from !== end &&
      this.step !== end &&
      Math.abs(from - this.step) === 1
    ) {
      return false;
    }
    if (this.calm || hidden) {
      return true;
    }
    const old = this.parting();
    this.left?.picture.remove();
    this.overlay(old);
    return true;
  }
  /** Whether a question still lies over the picture, as the reader sees it now. */
  private get covered(): boolean {
    return this.renderRoot.querySelector(".ways") !== null;
  }
  /** What fades out: the picture that is seen now. Behind a question nobody saw one, so there the new picture comes at once. */
  private parting(): { picture: HTMLCanvasElement; t: number } {
    return this.covered ? { picture: document.createElement("canvas"), t: GONE } : { picture: this.copied(), t: 0 };
  }
  private overlay(old: { picture: HTMLCanvasElement; t: number }): void {
    old.picture.className = "left";
    this.renderRoot.querySelector(".stage>canvas")!.after(old.picture);
    this.left = old;
    this.fade();
  }
  private copied(): HTMLCanvasElement {
    const now = this.stage!.picture();
    const old = Object.assign(document.createElement("canvas"), { width: now.width, height: now.height });
    old.getContext("2d")!.drawImage(now, 0, 0);
    return old;
  }
  /** How much is seen of the picture a jump leaves, and of the one it goes to. */
  get fading(): { picture: HTMLCanvasElement | null; old: number; now: number } {
    const l = this.left;
    return l
      ? { picture: l.picture, old: Math.max(0, 1 - l.t / GONE), now: Math.max(0, (l.t - GONE) / (THERE - GONE)) }
      : { picture: null, old: 0, now: 1 };
  }
  private fade(): void {
    const { picture, old, now } = this.fading;
    if (picture) {
      picture.style.opacity = String(old);
    }
    for (const el of this.renderRoot.querySelectorAll<HTMLElement>(".stage>canvas:not(.left),.over")) {
      el.style.opacity = now < 1 ? String(now) : "";
    }
  }
  /** Ends the change of pages at once. */
  settle(): void {
    if (this.left) {
      this.left.picture.remove();
      this.left = null;
      this.fade();
    }
    this.stage?.settle();
  }
  private get length(): number {
    return this.step ? (this.plan(this.step)?.length ?? 0) : 0;
  }
  /** A step's times. The first time it is asked for, the places of its glue are found, for without one a move takes less time. */
  private plan(step: number): StepPlan | undefined {
    return this.loaded?.timeline.steps[step - 1];
  }
  /** Whether a step needs a word about glue beside the picture, because the picture does not show where it goes. */
  private untold(step: number): boolean {
    return this.plan(step)?.runs.some((r) => r.move.end === "glue" && !r.glue) ?? false;
  }

  /** How many steps the guide has, with the ways taken; the page after them is the end. */
  get count(): number {
    return this.loaded?.guide.steps.length ?? 0;
  }
  next(): void {
    if (!this.loaded || this.asking !== null) {
      return;
    }
    const over = this.step > this.count;
    if (this.inChapters() && !this.bare && (!this.step || over)) {
      if (over ? this.finished : !this.onward) {
        this.keepProgress({ at: null, done: [] });
        if (over) {
          this.step = 0;
          return;
        }
      }
      const { page, choice } = this.onward!;
      if (page) {
        this.show(page);
      } else {
        this.ask(choice!);
      }
      return;
    }
    const { pages } = this.loaded;
    const here = pages[this.step - 1]?.place.no ?? 0;
    const there = pages[this.step]?.place.no ?? Infinity;
    const between = over ? undefined : this.unasked(here, there);
    if (between) {
      this.ask(between.choice!);
      return;
    }
    this.step = over ? 0 : this.step + 1;
  }
  /** The chapter that comes after the end of another, asked about or not; null before the guide's end. */
  private get comes(): number | null {
    const { pages } = this.loaded!;
    const there = pages[this.step]?.place;
    return (this.unasked(pages[this.step - 1]!.place.no, there?.no ?? Infinity) ?? there)?.chapter ?? null;
  }
  previous(): void {
    if (this.asking === null) {
      this.step = this.clamp(this.step - 1);
      return;
    }
    const no = this.placeOf(this.asking)?.no ?? 0;
    const before = this.loaded!.pages.findLastIndex((p) => p.place.no < no) + 1;
    this.asking = null;
    if (this.step === before) {
      this.enter();
    } else {
      this.step = before;
    }
  }
  /** Goes to a place of the line: its first page, or its question where it has none. */
  private go(place: Place): void {
    const page = this.loaded!.pages.findIndex((p) => p.place === place) + 1;
    if (!page) {
      this.ask(place.choice!);
      return;
    }
    this.show(page);
  }
  private show = (page: number): void => {
    const asked = this.asking !== null;
    this.asking = null;
    this.listing = false;
    if (this.step !== page) {
      this.step = page;
    } else if (asked) {
      this.enter();
    }
  };
  /** Shows a moment of the page, `share` from 0 to 1, and stops there. */
  seek(share: number): void {
    this.playing = false;
    this.time = Math.min(1, Math.max(0, share)) * this.length;
    this.over = this.time >= this.length;
    this.draw();
  }
  toggle(): void {
    if (this.time >= this.length) {
      this.time = 0;
      this.over = false;
      this.playing = true;
    } else {
      this.playing = !this.playing;
    }
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.run(dt);
    this.portray();
  };
  /** Waits until the guide is there, and throws what is wrong with it. */
  async ready(): Promise<void> {
    await this.updateComplete;
    await this.opened;
    if (this.error !== null) {
      throw new Error(this.error);
    }
  }
  /** The picture as it is now; to be read before anything else runs. */
  picture(): HTMLCanvasElement {
    return this.stage!.picture();
  }
  /** Draws in the size the element has now, without waiting for the browser to say that it changed. */
  resized(): void {
    this.stage?.resize();
  }
  /** How many steps the guide has with the ways taken, those of all chapters. */
  get steps(): number {
    return numbered(this.loaded!.places).length;
  }
  /** How long the page has played. */
  get seconds(): number {
    return this.time;
  }
  /** How far the page has played, from 0 to 1. */
  get share(): number {
    return this.length ? this.time / this.length : 1;
  }

  /** The guide with all its ways, and its files that are read already. */
  private get everything(): GuideSource {
    const { whole, read, parts } = this.loaded!;
    return { guide: whole, read, parts };
  }
  /** One way of each choice: the ones taken, and the usual one where nothing is said yet. */
  get ways(): string[] {
    return [...this.picks];
  }
  /** The place of a chapter among all, from its number; null for the whole guide. */
  private oneOf(chapter: number | undefined): number | null {
    if (chapter === undefined) {
      return null;
    }
    const { length } = this.loaded!.chapters;
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > length) {
      throw new RangeError(length ? `the guide has the chapters 1 to ${length}` : "the guide has no chapters");
    }
    return chapter - 1;
  }
  /** The guide as a page to print, with its pictures inside; or one chapter of it, by its number. */
  async sheet({ chapter }: { chapter?: number } = {}): Promise<string> {
    await this.ready();
    return (await import("./export.js")).sheet(this, this.everything, this.oneOf(chapter));
  }
  /** What the sheet says, each page with its pictures in one; for the Markdown file. */
  async paper(pictures: boolean, { chapter }: { chapter?: number } = {}) {
    await this.ready();
    return (await import("./export.js")).pages(this, this.everything, pictures, this.oneOf(chapter));
  }
  /** Opens the print dialog with the sheet; from there it is printed or saved as a PDF. */
  async print(options?: { chapter?: number }): Promise<void> {
    const page = await this.sheet(options);
    return (await import("./export.js")).print(page);
  }
  /** The guide as a video file, drawn and encoded in this browser. */
  async film({ chapter, ...options }: FilmOptions & { chapter?: number } = {}): Promise<Blob> {
    await this.ready();
    const one = this.oneOf(chapter);
    const steps = options.steps ?? (one === null ? undefined : this.pagesOf(one));
    if (steps && !steps.length) {
      throw new RangeError(`chapter ${chapter} is not there with the ways taken`);
    }
    return (await import("./export.js")).film(this, this.everything, { ...options, ...(steps && { steps }) });
  }

  /** Where every part and the camera are in each picture, for a program that draws the guide by itself. */
  async record({ chapter, ...options }: MotionOptions & { chapter?: number } = {}): Promise<{
    motion: Motion;
    binary: Blob;
  }> {
    await this.ready();
    const one = this.oneOf(chapter);
    const steps = options.steps ?? (one === null ? undefined : this.pagesOf(one));
    return (await import("./motion.js")).motion(this, this.everything, { ...options, ...(steps && { steps }) });
  }
  /** What the picture is worked out from; for `record` alone. */
  get inside() {
    const { guide, timeline, parts } = this.loaded!;
    const groups = Object.fromEntries(Object.keys(guide.groups ?? {}).map((g) => [g, timeline.members(g)]));
    return { guide, timeline, loaded: parts as ReadonlyMap<string, LoadedPart>, stage: this.stage!, groups };
  }
  /** The number a page has for the reader, and its chapter, counted from 1. */
  placed(page: number): { number: string; chapter: number | null } {
    const chapter = this.loaded!.pages[page - 1]?.place.chapter ?? null;
    return { number: this.numberAt(page), chapter: chapter === null ? null : chapter + 1 };
  }

  private make = async (what: "sheet" | "film", shape: FilmShape = "wide"): Promise<void> => {
    if (this.making !== null) {
      return this.stop?.abort();
    }
    const mine = (this.stop = new AbortController());
    const w = words(this.language);
    this.unmade = null;
    this.making = what === "sheet" ? "sheet" : 0;
    this.told = what === "film" ? w.filming : "";
    try {
      const { taking } = this;
      const one = taking === null ? {} : { chapter: taking + 1 };
      const name = [
        this.say(this.loaded!.guide.title),
        ...(taking === null ? [] : [`${taking + 1} ${this.say(this.loaded!.chapters[taking]!.title)}`]),
      ].join(", ");
      if (what === "sheet") {
        this.along$?.hide();
        await this.print(one);
      } else {
        const blob = await this.film({
          ...one,
          shape,
          smaller: true,
          signal: mine.signal,
          progress: (share) => {
            const p = Math.floor(share * 100);
            if (p !== this.making) {
              this.making = p;
            }
          },
        });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${name}.mp4`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        this.told = w.filmReady;
      }
    } catch (e) {
      this.told = mine.signal.aborted ? w.filmStopped : "";
      if (!mine.signal.aborted) {
        console.error(e);
        this.unmade = e instanceof Error ? e.message : String(e);
        // The reader may have closed the menu while it was made.
        this.along$?.show();
      }
    } finally {
      this.making = null;
      this.stop = null;
    }
  };
  /** Goes on by `dt` seconds and no more: whoever films the guide holds the clock. True while the page still moves. */
  advance(dt: number): boolean {
    cancelAnimationFrame(this.raf);
    this.run(dt);
    return this.playing || this.left !== null || (this.stage?.flying ?? false);
  }
  private run(dt: number): void {
    if (this.left) {
      this.left.t += dt;
      if (this.left.t >= THERE) {
        this.left.picture.remove();
        this.left = null;
      }
      this.fade();
    } else if (this.playing && this.length) {
      this.time = Math.min(this.length, this.time + dt);
      if (this.time === this.length) {
        this.playing = false;
        this.over = true;
      }
      this.draw();
    }
    this.stage?.tick(dt);
  }

  /** On the last page: shows a moment of a film's opening, with the parts as they are at `time` of that page. */
  opening(time: number, opening: Opening): void {
    cancelAnimationFrame(this.raf);
    this.playing = false;
    this.time = time;
    this.stage!.show({ step: this.step - 1, time, opening });
    this.stage!.tick(0);
  }

  /** At the end the tick comes when the parts are together, however the reader got to that moment. */
  private get together(): boolean {
    return this.time >= TOGETHER;
  }
  /** What changes with every frame goes past the template. */
  private draw(cut = false): void {
    if (!this.stage) {
      return;
    }
    this.stage.show(
      {
        step: this.step ? this.step - 1 : null,
        time: this.time,
        still: this.still,
        built: this.step ? null : this.built(),
      },
      cut,
    );
    const scrub = this.renderRoot.querySelector<HTMLElement & { value: number }>("bk-input-slider");
    if (scrub) {
      scrub.value = this.length ? this.time / this.length : 0;
    }
    this.renderRoot.querySelector(".all")?.classList.toggle("on", this.step <= this.count || this.together);
  }

  /** The words in the picture follow the camera. */
  private write = (over: Overlay): void => {
    this.wording.write(this.renderRoot.querySelector<HTMLElement>(".stage")!, over, {
      language: this.language,
      still: this.still,
    });
  };
  private wording = new Over();

  /** Every part's and group's room in the finished product, for whoever writes the guide. */
  measure(): { name: string; group: boolean; color: string; from: number[]; to: number[] }[] {
    if (!this.loaded) {
      return [];
    }
    const { guide, timeline, parts } = this.loaded;
    const box = new Map(
      [...parts].map(([n, p]) => [n, new Box3().setFromBufferAttribute(p.geometry.getAttribute("position") as never)]),
    );
    return [...parts.keys(), ...Object.keys(guide.groups ?? {})].map((name) => {
      const own = timeline.members(name);
      const b = own.reduce((all, n) => all.union(box.get(n)!), new Box3());
      return {
        name,
        group: !parts.has(name),
        color: parts.get(own[0]!)!.color,
        from: b.min.toArray(),
        to: b.max.toArray(),
      };
    });
  }
  /** What a printed sheet says about a page, with the moments it shows: where each part comes from, and the end. */
  about(step: number): {
    title: string;
    text: string;
    notes: { warning: boolean; text: string }[];
    parts: Row[];
    supplies: Row[];
    wiring: Joined[];
    shares: number[];
  } {
    const { guide, timeline } = this.loaded!;
    const end = step > this.count;
    const s = guide.steps[step - 1] ?? null;
    const plan = s ? this.plan(step)! : null;
    const w = words(this.language);
    return {
      title: s ? this.say(s.title) : end ? this.say(guide.finish?.title) || w.done : this.say(guide.title),
      text: this.say(s ? s.text : end ? guide.finish?.text : guide.intro),
      notes: [
        ...(s?.notes ?? []).map(note).map((n) => ({ warning: n.kind === "warning", text: this.say(n.text) })),
        ...(step && this.untold(step) ? [{ warning: false, text: w.glueNeeded }] : []),
      ],
      parts:
        plan?.mark === "start"
          ? this.partsOn(step)
          : s
            ? this.rows(timeline.needed(step - 1))
            : end
              ? []
              : [...this.rows(this.pieces()), ...this.cables()],
      supplies: s || end ? [] : this.supplies(),
      wiring: this.wiring(step || null),
      shares: plan?.runs.length
        ? [
            ...plan.runs
              .flatMap((r) =>
                r.wiring
                  ? this.plugged(r)
                  : r.round?.index && !r.move.view
                    ? []
                    : [...(r.glue ? [r.glue.to] : []), ...(r.cut ? [r.cut.to] : []), r.from],
              )
              .map((t) => t / plan.length),
            1,
          ]
        : [1],
    };
  }
  /** The moments of a cable worth a picture on paper: each plug just before it is on; one is enough where both ends are in one picture. */
  private plugged({ from, to, wiring }: StepPlan["runs"][number]): number[] {
    const {
      phases: { first, second },
      near,
    } = wiring!;
    const at = (k: number) => from + (to - from) * k;
    const a = at(first[0] + 0.45 * (first[1] - first[0]));
    const b = at(second[0] + 0.45 * (second[1] - second[0]));
    return second[0] === 1 ? [a] : near && first[1] ? [a, b] : [b];
  }
  /** The moments of a step worth a picture: its beginning, the middle of every stage and every end. */
  moments(step: number): { share: number; what: string }[] {
    const plan = this.plan(step);
    if (step > this.count) {
      return [
        { share: 0, what: "on the table" },
        { share: 1, what: "the end" },
      ];
    }
    if (!plan?.runs.length) {
      return [{ share: 1, what: "" }];
    }
    return [
      { time: 0, what: "before" },
      ...plan.runs.flatMap((r) =>
        r.wiring
          ? this.pictures(r)
          : r.round?.index
            ? this.following(r, r.round)
            : [
                ...(r.glue ? [{ time: r.glue.to, what: `glue for ${r.move.what}` }] : []),
                ...(r.cut ? [{ time: r.cut.to, what: `cut for ${r.move.what}` }] : []),
                ...r.ways[0]!.stretches.map((s) => ({
                  time: r.from + (s.from + s.to) / 2,
                  what: `${r.move.what} on its way`,
                })),
                { time: r.to + 0.1, what: `${r.move.what} in place` },
              ],
      ),
    ].map(({ time, what }) => ({ share: Math.min(1, time / plan.length), what }));
  }

  /** Of the equal parts that follow, the ones the camera goes to and the last. */
  private following(r: StepPlan["runs"][number], { all }: Round): { time: number; what: string }[] {
    return r.move.view || r === all.at(-1)
      ? [
          { time: (r.from + r.to) / 2, what: `${r.move.what} on its way, ${all.indexOf(r) + 1} of ${all.length}` },
          ...(r === all.at(-1) ? [{ time: r.to + 0.1, what: "all in place" }] : []),
        ]
      : [];
  }
  private pictures({ from, to, move, wiring }: StepPlan["runs"][number]): { time: number; what: string }[] {
    const {
      marked,
      phases: { first, run, second },
    } = wiring!;
    const at = ([a, b]: [number, number]) => from + ((to - from) * (a + b)) / 2;
    const { from: a, to: b } = move.wire!;
    const name = (x: typeof a) => (typeof x === "string" ? x : "outside");
    return [
      { time: marked.to - 0.05, what: `${name(a)} and ${name(b)} marked` },
      ...(first[1] ? [{ time: at(first), what: `plug on its way to ${name(a)}` }] : []),
      { time: at(run), what: "cable on its way" },
      ...(second[0] < 1 ? [{ time: at(second), what: `plug on its way to ${name(b)}` }] : []),
      { time: to + 0.1, what: "cable in place" },
    ];
  }

  private key = (e: KeyboardEvent): void => {
    if (
      this.asText ||
      e
        .composedPath()
        .some(
          (x) =>
            x instanceof Element &&
            (["bk-input-slider", "bk-popover", "bk-segmented"].includes(x.localName) || x.matches(".index")),
        ) ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    ) {
      return;
    }
    const ways =
      this.asking === null || this.listing || !this.loaded ? [] : namesOf(this.loaded.whole.choices![this.asking]!);
    const way = ways.find((_, i) => letter(i) === e.key.toUpperCase());
    // The line runs from right to left there, and so do the pages.
    const back = this.matches(":dir(rtl)");
    if (way !== undefined) {
      void this.take(this.asking!, way);
    } else if (e.key === (back ? "ArrowLeft" : "ArrowRight") && this.loaded && this.step <= this.count) {
      this.next();
    } else if (e.key === (back ? "ArrowRight" : "ArrowLeft")) {
      this.previous();
    } else {
      return;
    }
    e.preventDefault();
  };
  /** Draws one of the pictures the page waits for, so that nothing stops moving. */
  private portray(): void {
    const [id] = this.wanted;
    if (!this.stage || this.stage.lost) {
      return;
    }
    // With every picture drawn, the next page's glue is looked for while the reader reads this one.
    if (id === undefined) {
      if (this.over && this.step < this.count) {
        this.plan(this.step + 1);
      }
      return;
    }
    this.wanted.delete(id);
    const chapter = /^chapter:(\d+)$/.exec(id);
    this.portraits.set(id, chapter ? this.chapterShot(Number(chapter[1])) : this.portrait(id, PORTRAIT));
    this.requestUpdate();
  }
  /** A part or group alone, as the address of a picture. */
  portrait(id: string, size: number): string {
    return this.stage!.portrait(this.members(id), size).toDataURL();
  }

  /** Where a step of the whole guide is now; 0 when it is not there with the ways taken. */
  pageOfStep(step: number): number {
    return this.loaded!.from.indexOf(step) + 1;
  }
  /** The first page of a chapter, by its place among all; 0 when it is not there with the ways taken. */
  pageOfChapter(chapter: number): number {
    return this.pagesOf(chapter)[0] ?? 0;
  }
  /** What a chapter's page is: its first or its last one; null for any other. */
  markOf(step: number): Mark {
    return this.plan(step)?.mark ?? null;
  }
  /** What to lay out for a chapter, whatever is said to the questions still open. */
  private partsOn(step: number): Row[] {
    const { timeline, answers, pages, chapters, guide } = this.loaded!;
    const chapter = pages[step - 1]!.place.chapter!;
    const taken = this.within(chapter);
    const left = new Set(
      this.laidIn(chapter).filter((n) => answers.always(answers.given(chapters[chapter]!.own.get(n)!, taken))),
    );
    const cables = wiresOf(guide)
      .put.filter((p) => pages[p.step]!.place.chapter === chapter)
      .map((p) => p.wire)
      .filter((w) => answers.always(answers.given(answers.cable(cableKey(w)), taken)));
    return [
      ...this.rows(
        timeline.pieces().flatMap((x) => {
          const own = timeline.members(x).filter((n) => left.has(n));
          return !own.length ? [] : own.length === timeline.members(x).length ? [x] : own;
        }),
      ),
      ...this.cables(cables),
    ];
  }
  /** The ways taken for whoever is in a chapter: they have said yes to it. */
  private within(chapter: number): Taken {
    const { whole, chapters, answers } = this.loaded!;
    const deciding = answers.deciding(answers.any(chapters[chapter]!.steps));
    return this.taken().map((way, c) =>
      deciding.includes(c) ? namesOf(whole.choices![c]!).indexOf(this.picks[c]!) : way,
    );
  }
  /** How many parts a chapter brings, with the ways taken. */
  newIn(chapter: number): number {
    return this.newWith(chapter).length;
  }
  /** What a chapter builds, as the address of a picture: its new parts, or the product as it stands at its end. */
  chapterShot(chapter: number): string {
    const { timeline, guide } = this.loaded!;
    const own = this.newWith(chapter);
    if (own.length) {
      return this.stage!.portrait(own, PORTRAIT, NOTHING).toDataURL();
    }
    const end = this.pagesOf(chapter).at(-1);
    const there = [...(end ? timeline.steps[end - 1]! : timeline.steps.at(-1)!).visible].filter(
      (n) => guide.parts?.[n]?.kind !== "context",
    );
    return this.stage!.portrait(there, PORTRAIT, new Set(Array.from({ length: end ?? 0 }, (_, i) => i))).toDataURL();
  }
  private rowsNow(step = this.step): Row[] {
    return step ? this.rows(this.loaded!.timeline.needed(step - 1)) : [];
  }
  private has = (r: Row, part: string | null): boolean =>
    part !== null && r.ids.some((id) => this.loaded!.timeline.members(id).includes(part));
  private pin(r: Row | undefined): void {
    this.pinned = r?.ids[0] ?? null;
    this.pick(r?.ids ?? []);
  }
  /** The pointer has left a row: what is chosen is marked again. */
  private unpick = (): void => {
    this.pick(this.rowsNow().find((r) => r.ids[0] === this.pinned)?.ids ?? []);
  };
  private down = { x: 0, y: 0 };
  private press = (e: PointerEvent): void => {
    this.down = { x: e.clientX, y: e.clientY };
    if (this.step > this.count && this.time > TOGETHER && e.target instanceof HTMLCanvasElement) {
      this.playing = false;
    }
  };
  /** A tap on a part in the picture chooses its row; turning the picture is no tap. */
  private tap = (e: MouseEvent): void => {
    if (!(e.target instanceof HTMLCanvasElement) || Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 6) {
      return;
    }
    const part = this.stage?.at(e.clientX, e.clientY) ?? null;
    const r = this.rowsNow().find((r) => this.has(r, part));
    this.pin(r?.ids[0] === this.pinned ? undefined : r);
  };
  private hover = (e: PointerEvent): void => {
    const tip = this.renderRoot.querySelector<HTMLElement>(".tip")!;
    const name =
      e.buttons || e.pointerType === "touch" || !(e.target instanceof HTMLCanvasElement)
        ? null
        : (this.stage?.at(e.clientX, e.clientY) ?? null);
    tip.hidden = !name;
    this.under = name;
    if (!name) {
      return;
    }
    const r = this.renderRoot.querySelector(".stage")!.getBoundingClientRect();
    tip.textContent = this.nameOf(name);
    tip.style.left = `${e.clientX - r.left}px`;
    tip.style.top = `${e.clientY - r.top}px`;
  };
  private leave = (): void => {
    this.renderRoot.querySelector<HTMLElement>(".tip")!.hidden = true;
    this.under = null;
  };
  private pick(names: string[]): void {
    this.stage?.mark(names.flatMap(this.members));
  }
  /** The parts something is made of, also where it is of a way that is not taken. */
  private members = (id: string): string[] => {
    const { timeline, whole, parts } = this.loaded!;
    const own = timeline.members(id);
    return own.length ? own : partsOf(whole, [id]).filter((n) => parts.has(n));
  };
  private nameOf(id: string): string {
    const { guide, whole } = this.loaded!;
    const g = guide.parts?.[id] ? guide : whole;
    const own = g.parts?.[id]?.name ?? (g.groups && Object.hasOwn(g.groups, id) ? g.groups[id]!.name : undefined);
    return own === undefined ? id : this.say(own);
  }

  /** Pieces of one name are one row with their number. */
  private rows(ids: string[]): Row[] {
    const same = new Map<string, string[]>();
    for (const id of ids) {
      const n = this.nameOf(id);
      same.set(n, [...(same.get(n) ?? []), id]);
    }
    // A part and the group it has become by now may have one name: that is one piece, not two.
    const pieces = (own: string[]) => {
      const counted = new Set<string>();
      return own.filter((id) => {
        const members = this.members(id);
        const again = members.some((n) => counted.has(n));
        members.forEach((n) => counted.add(n));
        return !again;
      }).length;
    };
    return [...same].map(([name, own]) => ({ name, ids: own, count: pieces(own) }));
  }
  private cableName(w: Wire): string {
    const own = words(this.language);
    return `${w.name === undefined ? own.wire : this.say(w.name)}, ${own[w.color]}`;
  }
  /** The cables the reader puts on, those of one name and colour counted together. */
  private cables(all = this.put()): Row[] {
    const same = new Map<string, Row>();
    for (const wire of all) {
      const name = this.cableName(wire);
      const r = same.get(name);
      if (r) {
        r.count++;
      } else {
        same.set(name, { name, ids: [], count: 1, color: COLORS[wire.color] });
      }
    }
    return [...same.values()];
  }
  /** The cables the reader puts on whatever they choose. */
  private put(): Wire[] {
    const { guide, answers } = this.loaded!;
    return wiresOf(guide)
      .put.map((p) => p.wire)
      .filter((w) => this.sure(answers.cable(cableKey(w))));
  }
  /** The cables of a step, or of all of them, in words. */
  private wiring(step: number | null): Joined[] {
    const { guide } = this.loaded!;
    const w = words(this.language);
    return (
      step === null
        ? this.put()
        : wiresOf(guide)
            .put.filter((p) => p.step === step - 1)
            .map((p) => p.wire)
    ).map((wire) => ({ ...joined(guide, wire, (n) => this.nameOf(n)), color: w[wire.color], hex: COLORS[wire.color] }));
  }
  private table(all: Joined[], heading = html`<h3>${words(this.language).wiring}</h3>`) {
    const w = words(this.language);
    return all.length
      ? html`${heading}<table class="wiring"><thead><tr><th scope="col">${w.from}</th><th scope="col">${w.to}</th><th scope="col">${w.color}</th></tr></thead><tbody>${all.map((j) => html`<tr><td>${j.from}</td><td>${j.to}</td><td><i style="background:${j.hex}"></i>${j.color}</td></tr>`)}</tbody></table>`
      : nothing;
  }
  /** What the reader needs whatever they choose; the rest is told with its way. */
  private pieces(): string[] {
    const { timeline, answers } = this.loaded!;
    const table = new Set(this.laidOut().filter((n) => this.sure(answers.part(n))));
    return timeline.pieces().filter((x) => timeline.members(x).some((m) => table.has(m)));
  }
  private supplies(): Row[] {
    const { guide, answers } = this.loaded!;
    return (guide.supplies ?? [])
      .filter((s) => this.sure(answers.supply(supplyKey(s))))
      .map((s) => ({ name: this.say(s.name), ids: [], count: s.count ?? 1 }));
  }
  private pic(r: Row) {
    const id = r.ids[0];
    if (id === undefined) {
      return r.color ? html`<span class="pic cable" style="--cable:${r.color}"></span>` : nothing;
    }
    const src = this.portraits.get(id);
    if (!src) {
      this.wanted.add(id);
    }
    return html`<span class="pic">${src ? html`<img src=${src} alt="">` : nothing}</span>`;
  }
  /** "42 × 18 mm", of the largest where a row is several bodies: pictures that each fill their square say nothing of size. */
  private size(r: Row): string {
    const boxes = this.loaded!.timeline.members(r.ids[0]!).flatMap((n) => shells(this.loaded!.parts.get(n)!.geometry));
    const sizes = bodies(boxes).map((own) =>
      own.reduce((all, i) => all.union(boxes[i]!), new Box3()).getSize(new Vector3()),
    );
    const [a, b] = sizes
      .reduce((x, y) => (y.length() > x.length() ? y : x))
      .toArray()
      .sort((x, y) => y - x);
    return `${long(a!)} × ${long(b!)} mm`;
  }
  /** The parts of a step, each alone in a picture; pointing at one or choosing it marks it on the stage. */
  private tiles() {
    return html`<ul class="tiles">${this.rowsNow().map((r) => {
      const chosen = this.pinned === r.ids[0];
      const size = this.size(r);
      return html`<li><button type="button" class="tile ${chosen || this.has(r, this.under) ? "on" : ""}" aria-pressed=${chosen} aria-label=${`${counted(r)}, ${size}`}
      @pointerenter=${(e: PointerEvent) => {
        if (e.pointerType !== "touch") {
          this.pick(r.ids);
        }
      }} @pointerleave=${this.unpick} @focus=${() => this.pick(r.ids)} @blur=${this.unpick} @click=${() => this.pin(chosen ? undefined : r)}>${this.pic(r)}${counted(r)}<small>${size}</small></button></li>`;
    })}</ul>`;
  }
  /** The parts to lay out before beginning, to tick off. */
  private list(rows: Row[], kind: string) {
    const w = words(this.language);
    const spare = (r: Row) =>
      r.ids.length > 0 &&
      r.ids.every((id) => this.loaded!.timeline.members(id).every((n) => this.loaded!.guide.parts?.[n]?.optional));
    return html`<ul class="list">${rows.map((r) => {
      const key = `${kind}:${r.ids[0] ?? r.name}`;
      return html`<li @pointerenter=${() => this.pick(r.ids)} @pointerleave=${() => this.pick([])}><bk-checkbox .checked=${this.had.has(key)} @change=${(e: Event) => this.tick(key, (e.target as HTMLElement & { checked: boolean }).checked)}>${spare(r) ? fill(w.optionalPart, counted(r)) : counted(r)}</bk-checkbox>${this.pic(r)}</li>`;
    })}</ul>`;
  }
  /** The ticks and the ways taken stay in this browser, under the guide's parts: another list begins anew. */
  private memory(guide = this.loaded!.whole, parts: ReadonlyMap<string, unknown> = this.loaded!.parts): string {
    return `assembly-guide:${say(guide.title, "en")}:${[...parts.keys(), ...(guide.supplies ?? []).map((s) => say(s.name, "en"))].join("|")}`;
  }
  private recall<T>(key: string, none: T): T {
    try {
      return (JSON.parse(localStorage.getItem(key) ?? "null") as T | null) ?? none;
    } catch {
      return none;
    }
  }
  private keep(key: string, value: string[]): void {
    try {
      if (value.length) {
        localStorage.setItem(key, JSON.stringify(value));
      } else {
        localStorage.removeItem(key);
      }
    } catch {
      /* a page that may not store anything */
    }
  }
  private remembered(): ReadonlySet<string> {
    return new Set(this.recall<string[]>(this.memory(), []));
  }
  private tick(key: string, on: boolean): void {
    const had = new Set(this.had);
    if (on) {
      had.add(key);
    } else {
      had.delete(key);
    }
    this.had = had;
    this.keep(this.memory(), [...had]);
  }

  /** The choices with their texts, for the question and the lists of them. With a chapter only what its ways need there. */
  asked(chapter: number | null = null): ChoiceShown[] {
    const { whole } = this.loaded!;
    const w = words(this.language);
    const all = (whole.choices ?? []).map(
      (c, index): ChoiceShown => ({
        index,
        title: this.say(c.title),
        text: this.say(c.text),
        yesNo: c.ways.length === 1,
        again: askedAgain(this.loaded!.places, index),
        taken: this.answered.has(index) || this.asText ? this.picks[index]! : null,
        ways: namesOf(c).map((name): WayShown => {
          const way = c.ways.find((x) => x.name === name);
          return {
            name,
            title: way ? this.say(way.title) : w.leaveOut,
            text: this.say(way?.text),
            parts: [],
            supplies: [],
            out: !way,
          };
        }),
      }),
    );
    for (const c of all) {
      c.ways.forEach((way, k) => Object.assign(way, this.needsOf(c.index, k, all, chapter)));
    }
    return all;
  }
  /** What only this way of a choice needs. What hangs on several open choices is told once, with the last of them, and what else it takes. */
  private needsOf(
    choice: number,
    way: number,
    all: ChoiceShown[],
    chapter: number | null,
  ): Pick<WayShown, "parts" | "supplies"> {
    const { whole, answers, parts, chapters } = this.loaded!;
    const w = words(this.language);
    const one = chapter === null ? null : chapters[chapter]!;
    const taken = one ? this.within(chapter!) : this.taken(choice);
    if (one && taken[choice] != null) {
      return { parts: [], supplies: [] };
    }
    /** With what else it is there: null where it is not this way's own. */
    const only = (of: When): string | null => {
      const when = answers.given(of, taken);
      if (
        answers.deciding(when).at(-1) !== choice ||
        !when.ways.some((ways) => ways[when.of.indexOf(choice)] === way)
      ) {
        return null;
      }
      return needed(answers.needs(when, choice, way), all, w).join(", ");
    };
    const told = new Map<string, string[]>();
    const sorted = (own: string | null, id: string) => {
      if (own !== null) {
        told.set(own, [...(told.get(own) ?? []), id]);
      }
    };
    const table = this.laidOut(taken);
    const named = whole.choices![choice]!.ways[way]?.parts ?? [];
    const own = new Map(
      table.flatMap((n) => {
        const when = one ? one.own.get(n) : answers.part(n);
        return when ? [[n, only(when)] as const] : [];
      }),
    );
    const covered = new Set<string>();
    // A group the way names stays one line as long as all of it goes together.
    for (const name of named) {
      const members = partsOf(whole, [name]).filter((n) => own.has(n));
      const together =
        members.length > 0 &&
        (!one || partsOf(whole, [name]).every((n) => own.has(n) || !table.includes(n))) &&
        members.every((n) => own.get(n) !== null && own.get(n) === own.get(members[0]!));
      for (const [id, n] of together ? [[name, members[0]!]] : members.map((n) => [n, n])) {
        if (!members.every((m) => covered.has(m))) {
          sorted(own.get(n!)!, id!);
        }
      }
      for (const n of members) {
        covered.add(n);
      }
    }
    for (const n of parts.keys()) {
      if (own.has(n) && !covered.has(n)) {
        sorted(own.get(n)!, n);
      }
    }
    const supplies = one ? [] : [...new Map((whole.supplies ?? []).map((s) => [supplyKey(s), s])).values()];
    const cables = [
      ...new Map(
        wiresOf(whole)
          .put.filter((p) => !one || one.steps.includes(p.step))
          .map(({ wire }) => [cableKey(wire), wire]),
      ).values(),
    ];
    const also = (own: string) => (own ? ` (${fill(w.onlyWith, own)})` : "");
    const strung = new Map<string, Wire[]>();
    for (const wire of cables) {
      const own = only(answers.cable(cableKey(wire)));
      if (own !== null) {
        strung.set(own, [...(strung.get(own) ?? []), wire]);
      }
    }
    return {
      parts: [...told].flatMap(([own, ids]) =>
        this.rows(ids).map((r) => ({ name: `${counted(r)}${also(own)}`, id: r.ids[0]! })),
      ),
      supplies: [
        ...supplies.flatMap((s) => {
          const own = only(answers.supply(supplyKey(s)));
          return own === null
            ? []
            : [`${counted({ name: this.say(s.name), ids: [], count: s.count ?? 1 })}${also(own)}`];
        }),
        ...[...strung].flatMap(([own, wires]) => this.cables(wires).map((r) => `${counted(r)}${also(own)}`)),
      ],
    };
  }
  /** The chapters as the list shows them. */
  private contents(): ChapterShown[] {
    const { chapters, pages, places } = this.loaded!;
    const { done } = this.progress;
    const here = this.resumed;
    return chapters.map((c, index): ChapterShown => {
      const own = this.pagesOf(index);
      const page = own.includes(here) ? pages[here - 1]! : null;
      const steps = numbered(places, index).filter((p) => pages.some((x) => x.place === p)).length;
      const state = this.leftOut(index)
        ? ("out" as const)
        : done.includes(index)
          ? ("done" as const)
          : page && !page.place.kind
            ? { step: numberOf(page), share: own.indexOf(here) / (own.length - 1) }
            : ("open" as const);
      return {
        index,
        title: this.say(c.title),
        text: this.say(c.text),
        steps: steps || numbered(places, index).length,
        parts: this.newIn(index),
        state,
        ids: this.newWith(index),
      };
    });
  }
  private get showing(): Showing {
    return {
      words: words(this.language),
      shot: (i) => this.pic({ name: "", ids: [`chapter:${i}`], count: 1 }),
      point: (ids) => this.pick(this.step ? [] : ids),
      go: (i) => {
        const first = this.pagesOf(i)[0];
        if (first) {
          this.show(first);
        } else {
          this.ask(this.questionOf(i));
        }
      },
    };
  }
  private get tools(): Asking {
    return {
      words: words(this.language),
      shot: (id) => this.pic({ name: "", ids: [id], count: 1 }),
      take: (c, way) => {
        void this.take(c, way);
      },
    };
  }
  /** The pictures of the ways stay as they are for as long as the question is there. */
  private views: {
    choice: number;
    flat: boolean;
    /** All are seen from the same side, so that their sizes can be compared. */
    alike: boolean;
    all: Map<string, { source: GuideSource; choices: string; step: number; calm: boolean }>;
  } | null = null;
  /** The first step of a way on the model; for what one may leave out, the product without it. All ways are seen from the same side, unless the guide has a view for one. */
  private viewsOf(choice: number): NonNullable<AssemblyGuide["views"]> {
    if (this.views?.choice === choice) {
      return this.views;
    }
    const { whole, read, parts, places } = this.loaded!;
    const place = this.placeOf(choice);
    const names = namesOf(whole.choices![choice]!);
    const no = place?.no ?? Infinity;
    const all = new Map<string, { source: GuideSource; choices: string; step: number; calm: boolean }>();
    const own = names.map((name) => {
      const picks = this.picks.map((p, i) => (i === choice ? name : p));
      const { pages, from } = paged(chosen(whole, picks, places), whole, places);
      // A whole chapter is shown as what it builds: its last step.
      const at = place?.kind
        ? pages.findLastIndex((p) => !p.place.kind && p.place.chapter === place.chapter)
        : pages.findIndex((p) => p.place.no === no);
      const before = pages.findLastIndex((p) => p.place.no < no && !p.place.kind);
      const step = at >= 0 ? at : this.inChapters() ? Math.max(0, before) : before;
      return { name, picks, step, index: from[step], first: at >= 0 };
    });
    const like = own.find((o) => o.first);
    const view = (like && whole.steps[like.index!]?.view) ?? { turn: 32, tilt: 20 };
    for (const { name, picks, step, index, first } of own) {
      const steps = whole.steps.map((s, i) =>
        i === index
          ? {
              ...s,
              view: place?.kind
                ? {
                    turn: view.turn,
                    tilt: view.tilt,
                    on: [...parts.keys()].filter((n) => whole.parts?.[n]?.kind !== "context"),
                  }
                : first && s.view
                  ? s.view
                  : view,
            }
          : s,
      );
      all.set(name, {
        source: { guide: { ...whole, steps }, read, parts },
        choices: picks.join(),
        step: step + 1,
        calm: this.calm || !first || !!place?.kind,
      });
    }
    const alike = own.every(({ index, first }) => {
      const seen = (first && whole.steps[index!]?.view) || view;
      return seen.turn === view.turn && seen.tilt === view.tilt;
    });
    const box = new Box3();
    for (const n of this.loaded!.timeline.steps.at(-1)!.visible) {
      box.union(new Box3().setFromBufferAttribute(parts.get(n)!.geometry.getAttribute("position") as never));
    }
    const size = box.getSize(new Vector3());
    return (this.views = { choice, alike, flat: names.length < 3 && Math.max(size.x, size.y) > 1.3 * size.z, all });
  }

  /** What the player says about a page; the film has it drawn. */
  top(now = this.step): TitleBar {
    const { guide, pages, places, chapters } = this.loaded!;
    const w = words(this.language);
    const end = this.count + 1;
    const asked = this.asking === null ? null : (this.placeOf(this.asking) ?? null);
    const done = this.say(guide.finish?.title) || w.done;
    const here = this.asking !== null ? (asked?.no ?? 0) : (pages[now - 1]?.place.no ?? (now ? Infinity : 0));
    const questions = this.asked().map((c) => c.title);
    const first = chapters.length ? this.say(guide.title) : w.overview;
    const chapter = this.asking !== null ? (asked?.chapter ?? null) : (pages[now - 1]?.place.chapter ?? null);
    const about = chapter === null ? null : chapters[chapter]!;
    const name = about ? this.say(about.title) : "";
    const kind = this.asking !== null ? asked?.kind : pages[now - 1]?.place.kind;
    // A chapter has its own row of lines: its first page, its steps and its last page. The first page of the guide and its end have the chapters.
    const stops: Stop[] = about
      ? this.stopsOf(
          places.filter((p) => p.chapter === chapter),
          now,
          here,
          questions,
        )
      : chapters.length
        ? this.chapterStops()
        : this.stopsOf(places, now, here, questions);
    if (!about) {
      stops.unshift({
        label: first,
        title: first,
        share: 1,
        state: !now && this.asking === null ? "now" : 0 < here ? "done" : "",
        go: () => this.show(0),
      });
      stops.push({
        label: done,
        title: done,
        share: 1,
        state: now === end && this.asking === null ? "now" : "",
        go: () => this.show(end),
      });
    }
    const heading = (step: number) => {
      const own = this.say(guide.steps[step - 1]!.title);
      return pages[step - 1]!.place.kind === "end" ? fill(w.chapterDone, own) : own;
    };
    const title = this.asking !== null ? questions[this.asking]! : now === end ? done : now ? heading(now) : first;
    const number = this.asking !== null && !kind ? this.number : this.asking !== null ? "0" : this.numberAt(now);
    const above = !chapters.length
      ? undefined
      : {
          go: () => this.show(0),
          text: about
            ? kind
              ? fill(w.chapterOf, chapter! + 1, chapters.length)
              : `${fill(w.chapter, chapter! + 1)} · ${name}`
            : fill(w.someChapters, chapters.length),
        };
    return {
      number: number === "0" ? "list" : number === "end" ? "done" : number,
      count: about || !chapters.length ? numbered(places, chapter ?? undefined).length : chapters.length,
      title,
      titles: [first, done, ...guide.steps.map((_, i) => heading(i + 1)), ...questions],
      stops,
      guide: this.say(guide.title),
      words: w,
      ...(above && { above }),
    };
  }
  /** How high the picture was when the list was opened. */
  private kept = 0;
  private turnList = (list: boolean): void => {
    this.kept = this.renderRoot.querySelector<HTMLElement>(".stage")!.offsetHeight;
    this.listing = list;
  };
  /** The list of all steps; `inside` stands under the current one. */
  private allSteps(inside: TemplateResult | null): TemplateResult {
    const { guide, pages, places } = this.loaded!;
    const w = words(this.language);
    const groups = stepRows({
      places,
      pages,
      chapters: this.contents(),
      answered: this.answered,
      step: this.step,
      asked: this.asking === null ? null : (this.placeOf(this.asking) ?? null),
      titles: [w.overview, ...guide.steps.map((s) => this.say(s.title)), this.say(guide.finish?.title) || w.done],
      questions: this.asked().map((c) => c.title),
    });
    // The words in the picture were hidden behind the list on a phone, and nothing is told of what comes back into sight.
    const covered = () => !this.renderRoot.querySelector(".now")?.checkVisibility({ visibilityProperty: true });
    // The row is gone with the list, also where the page stays.
    const leave = (hidden: boolean) =>
      void this.updateComplete.then(() => {
        if (hidden) {
          this.tellHere();
        }
        return this.focusOn(this.asking === null ? ".next" : ".ways");
      });
    return stepList(groups, {
      words: w,
      go: (to: StepRow["to"]) => {
        const hidden = covered();
        if ("page" in to) {
          this.show(to.page);
        } else {
          this.ask(to.choice);
        }
        leave(hidden);
      },
      chapter: (index) => {
        const hidden = covered();
        this.showing.go(index);
        leave(hidden);
      },
      inside,
    });
  }
  /** Says once where the reader is now. Then it goes, so that nobody who reads through the page finds it twice. */
  private tellHere(): void {
    const own = [".now .spoken", ".now h2"].map((s) => this.renderRoot.querySelector(s)?.textContent?.trim() ?? "");
    const said = own.filter(Boolean).join(" ");
    this.told = said;
    setTimeout(() => {
      this.told = this.told === said ? "" : this.told;
    }, 1500);
  }
  /** A line for each page of these places, and one for a choice that has none. */
  private stopsOf(places: Place[], now: number, here: number, questions: string[]): Stop[] {
    const { guide, pages } = this.loaded!;
    const asked = this.asking === null ? null : (this.placeOf(this.asking) ?? null);
    const stops: Stop[] = [];
    const state = (no: number, own: boolean): Stop["state"] => (own ? "now" : no < here ? "done" : "");
    for (const place of places) {
      const open = place.choice !== null && !this.answered.has(place.choice);
      const own = pages.flatMap((p, i) => (p.place === place ? [i + 1] : []));
      // The question before a chapter is there as long as it is open, or asked again.
      if (place.kind === "question" && !open && place !== asked) {
        continue;
      }
      if (place.kind !== "question" && !own.length && place.choice === null) {
        continue;
      }
      if (open || !own.length) {
        const title = questions[place.choice!]!;
        stops.push({
          label: place.nr ? `${place.nr}: ${title}` : title,
          title,
          share: 1,
          state: state(place.no, place === asked),
          out: !open,
          go: () => this.go(place),
        });
        continue;
      }
      for (const page of own) {
        const name = this.say(guide.steps[page - 1]!.title);
        // The first and the last page of a chapter would both be called by its name.
        const title = place.kind === "end" ? fill(words(this.language).chapterDone, name) : name;
        stops.push({
          label: place.kind ? title : `${numberOf(pages[page - 1]!)}: ${title}`,
          title,
          edge: place.kind !== undefined,
          share: 1 / own.length,
          state:
            page < now && place.no <= here && place !== asked
              ? "done"
              : state(place.no, place === asked ? page === own[0] : page === now && !asked),
          go: () => this.show(page),
        });
      }
    }
    return stops;
  }
  /** The line: in a chapter the other chapters and the two ends are there as well. */
  private piecesOf({ stops }: TitleBar): Piece[] {
    const { guide, pages } = this.loaded!;
    const here = (this.asking !== null ? this.placeOf(this.asking) : pages[this.step - 1]?.place)?.chapter ?? null;
    const last = stops.length - 1;
    if (here === null) {
      return stops.map((s, i) => ({ ...s, edge: i === 0 || i === last }));
    }
    const { done } = words(this.language);
    const end = (title: string, page: number, state: Stop["state"]): Piece => ({
      label: title,
      title,
      share: 1,
      state,
      edge: true,
      go: () => this.show(page),
    });
    return [
      end(this.say(guide.title), 0, "done"),
      ...this.chapterStops().flatMap((c, i): Piece[] =>
        i === here
          ? stops.map((s, k) => ({ ...s, ...(k === 0 ? { own: "first" } : k === last ? { own: "last" } : {}) }))
          : [c],
      ),
      end(this.say(guide.finish?.title) || done, this.count + 1, ""),
    ];
  }
  private chapterStops(): Stop[] {
    return this.contents().map((c) => {
      const title = `${c.index + 1} ${c.title}`;
      return {
        label: title,
        title,
        share: 1,
        state: c.state === "done" ? ("done" as const) : ("" as const),
        out: c.state === "out",
        go: () => this.showing.go(c.index),
      };
    });
  }
  protected override updated(changed: PropertyValues<this>): void {
    this.nameModel();
    this.tellWhole();
    if (changed.has("lang")) {
      this.stage?.redraw();
    }
    oneStop(this.renderRoot);
    if (changed.has("listing" as never) && this.listing) {
      void seatList(this.renderRoot);
    }
    if (
      !changed.has("step") &&
      !(changed as Map<PropertyKey, unknown>).has("asking") &&
      !(changed as Map<PropertyKey, unknown>).has("loaded")
    ) {
      return;
    }
    const body = this.renderRoot.querySelector(".body");
    if (body) {
      body.scrollTop = 0;
    }
    // A button that the new page turns off or takes away would leave the reader nowhere, and the keys dead.
    const had = this.focused;
    if (this.asking === null) {
      this.views = null;
    }
    if (this.loaded) {
      this.focused = null;
    }
    if (
      had &&
      (!had.isConnected ||
        had.hasAttribute("disabled") ||
        // A piece of the line is no stop for the tab key.
        had.matches(".piece button") ||
        !had.checkVisibility({ visibilityProperty: true }))
    ) {
      void this.focusOn(this.asking === null ? ".next" : ".ways");
    }
  }

  /** What the reader was on is not seen at every size: the picture lies behind the list on a phone, and a low player has no line over the title. */
  private keepFocus = (e: FocusEvent): void => {
    const had = e.target as HTMLElement;
    if (had.isConnected && !had.checkVisibility({ visibilityProperty: true })) {
      void this.focusOn(this.listing ? '.index [tabindex="0"]' : this.asking === null ? ".next" : ".ways");
    }
  };
  /** The switch comes before the picture where it lies at its top, and before the panel where it stands above that: for the tab key, and for whoever has the page read out. The styles say where it is. */
  private place(): void {
    const frame = this.renderRoot.querySelector(".frame");
    const above = !!frame && !this.bare && getComputedStyle(frame).getPropertyValue("--switch-first").trim() === "1";
    if (above === this.switchFirst) {
      return;
    }
    const on = this.shadowRoot?.activeElement;
    const held = [".view-of", ".along > [slot=trigger]"].find((s) => on?.closest(s));
    this.switchFirst = above;
    if (held) {
      void this.updateComplete.then(() => this.focusOn(held));
    }
  }
  /** A button that has only just come takes the focus once it is drawn. */
  private async focusOn(what: string): Promise<void> {
    const el = this.renderRoot.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>(what);
    await el?.updateComplete;
    el?.focus({ preventScroll: true });
  }

  protected override render() {
    const w = words(this.language);
    if (this.error !== null) {
      return html`<div class="state" role="alert"><bk-alert tone="danger" heading=${w.failed}><span class="problems">${this.error}</span></bk-alert></div>`;
    }
    if (!this.loaded) {
      return html`<div class="state wait" role="status">${this.src || this.source ? html`<bk-spinner></bk-spinner><span>${w.loading}</span>` : nothing}</div>`;
    }
    if (this.asText) {
      return this.wholeText();
    }
    const { guide, pages } = this.loaded;
    const now = this.step;
    const end = now > this.count;
    const step = guide.steps[now - 1] ?? null;
    const moves = step?.moves ?? [];
    const state = this.playing ? "pause" : this.over ? "replay" : "play";
    const choices = this.bare ? [] : this.asked();
    const asked = this.asking === null ? null : choices[this.asking]!;
    const place = pages[now - 1]?.place;
    const mark = place?.kind === "start" || place?.kind === "end" ? place.kind : null;
    const way = choices[(mark === "start" ? this.loaded.chapters[place!.chapter!]!.choice : place?.choice) ?? -1];
    const plays = !asked && (moves.length > 0 || (end && !this.calm));
    const top = this.bare ? null : this.top();
    const told = this.tell(step, this.untold(now));
    const tells = Boolean(this.say(step?.text) || step?.notes?.length || this.untold(now));
    const listing = top !== null && this.listing;
    const tools = this.bare
      ? nothing
      : html`<div class="tools">${viewOf(this.listing, w, this.turnList)}${this.along}</div>`;
    return html`<section class="frame ${listing ? "listing" : ""}" style=${listing ? `--picture:${this.kept}px` : nothing} aria-label=${this.say(guide.title)} @focusout=${this.keepFocus}>
      ${this.switchFirst ? tools : nothing}
      <div class="stage" @pointermove=${this.hover} @pointerleave=${this.leave} @pointerdown=${this.press} @click=${this.tap}><div class="over">${written(step?.marks?.map((m) => this.say(m.text)))}<div class="hint" aria-hidden="true"></div></div><div class="tip" hidden></div><div class="ring"></div>
        ${asked ? waysToGo(asked, (x) => this.pictureOf(asked, x), this.viewsOf(asked.index).flat, this.tools) : nothing}
        ${
          this.bare
            ? nothing
            : html`<div class="kept">${roomFor(top!.titles, this.widest)}</div><div class="bar"><bk-button ?hidden=${!plays} floating size="lg" icon=${ICONS[state]} label=${w[state]} hide-tooltip @click=${this.toggle}></bk-button>
          <div class="scrub">${wordsOf(top!)}${lineOf(this.piecesOf(top!), { moves: plays, asks: asked !== null, name: w.steps }, html`<bk-input-slider .min=${0} .max=${1} .step=${0.001} .value=${0} aria-label=${end ? w.lastTurn : w.position} .valueFormatter=${(v: number) => `${Math.round(v * 100)} %`} @input=${(e: Event) => this.seek(Number((e.target as HTMLElement & { value: number }).value))}></bk-input-slider>`)}</div></div>`
        }</div>
      ${
        this.bare
          ? nothing
          : html`${this.switchFirst ? nothing : tools}<div class="side"><div class="told" role="status">${this.told}</div>${
              listing
                ? this.allSteps(tells && !mark && !asked ? told : null)
                : html`<div class="body"><p class="whole" aria-hidden="true" hidden></p>${
                    asked
                      ? question(asked, this.tools)
                      : end
                        ? this.ended(choices)
                        : !now
                          ? this.first(choices)
                          : mark
                            ? this.chapterPage(mark, way)
                            : html`${way ? takenLine(way, () => this.ask(way.index), this.tools) : nothing}${told}
        ${this.table(this.wiring(now))}${this.rowsNow().length ? html`<h3>${w.parts}</h3>${this.tiles()}` : nothing}`
                  }</div>`
            }
        <div class="foot"><div class="nav">${!now && !asked && this.inChapters() ? nothing : html`<bk-button size="lg" ?disabled=${!now && !asked} @click=${this.previous}>${w.back}</bk-button>`}${asked ? nothing : html`<bk-button class="next" size="lg" block variant="solid" tone="accent" @click=${this.next}>${this.nextWord(mark)}</bk-button>`}</div></div></div>`
      }</section>`;
  }
  /** What a step says, with its notes. */
  private tell(step: Guide["steps"][number] | null, glue: boolean): TemplateResult {
    return html`<p class="text">${this.say(step?.text)}</p>
        ${
          step?.notes?.length || glue
            ? html`<div class="notes">${step?.notes?.map((n) => {
                const own = note(n);
                return html`<bk-alert variant="soft" tone=${own.kind === "warning" ? "warning" : "neutral"} icon=${own.kind === "warning" ? "warning" : "info"}>${this.say(own.text)}</bk-alert>`;
              })}
          ${glue ? html`<bk-alert variant="soft" tone="info">${words(this.language).glueNeeded}</bk-alert>` : nothing}</div>`
            : nothing
        }`;
  }
  /** The guide from its title to its end, for a browser that cannot show the picture. */
  private wholeText(): TemplateResult {
    const { guide, whole, pages } = this.loaded!;
    const w = words(this.language);
    const chapters = this.contents();
    const supplies = this.supplies();
    const parts = html`${this.list([...this.rows(this.pieces()), ...this.cables()], "p")}`;
    const wiring = this.table(this.wiring(null));
    const steps = (chapter: number | null) =>
      html`<ol class="steps">${pages.map((page, i) => {
        const { place } = page;
        if (place.kind || place.chapter !== chapter) {
          return nothing;
        }
        const step = guide.steps[i]!;
        const rows = this.rowsNow(i + 1);
        const choice = whole.choices?.[place.choice ?? -1];
        const way = choice?.ways.find((x) => x.name === this.picks[place.choice!]);
        // The picture would show where the glue goes: without it every step with glue says so.
        const glue = step.moves?.some((m) => m.end === "glue") ?? false;
        return html`<li><h4><span class="nr">${numberOf(page)}</span><span>${this.say(step.title)}</span></h4><div>${way ? html`<p class="what">${choice!.ways.length === 1 ? w.optional : fill(w.onlyWith, this.say(way.title))}</p>` : nothing}${this.tell(step, false)}${glue ? html`<p class="caption">${w.glueNeeded}</p>` : nothing}
          ${this.table(this.wiring(i + 1), html`<p class="caption">${w.wiring}</p>`)}${rows.length ? html`<p class="caption">${w.parts}</p><ul class="needed">${rows.map((r) => html`<li>${counted(r)} <small>${this.size(r)}</small></li>`)}</ul>` : nothing}</div></li>`;
      })}</ol>`;
    return html`<section class="as-text" tabindex="0" aria-label=${this.say(guide.title)}><div>
      <bk-alert variant="soft" tone="info" icon="info">${w.noPicture}</bk-alert>
      <h2>${this.say(guide.title)}</h2>${guide.intro ? html`<p class="text">${this.say(guide.intro)}</p>` : nothing}
      ${waysAsText(this.asked(), this.tools)}
      ${chapters.length ? nothing : html`<h3>${w.all}</h3>${parts}`}${supplies.length ? html`<h3>${w.supplies}</h3>${this.list(supplies, "s")}` : nothing}${
        chapters.length
          ? html`<details class="more"><summary>${w.all}</summary>${parts}${wiring}</details>${chapters.map((c) => {
              const start = pages.findIndex((p) => p.place.chapter === c.index && p.place.kind === "start") + 1;
              const rows = start ? this.partsOn(start) : [];
              return html`<h3 class="part">${c.index + 1} ${c.title}</h3>${
                c.state === "out"
                  ? html`<p class="what">${w.leftOut}</p>`
                  : html`${c.text ? html`<p class="text">${c.text}</p>` : nothing}${rows.length ? html`<p class="caption">${w.chapterParts}</p>${this.list(rows, "p")}` : nothing}${steps(c.index)}`
              }`;
            })}`
          : html`${wiring}<h3 class="part">${w.steps}</h3>${steps(null)}`
      }
      <h3 class="part">${this.say(guide.finish?.title) || w.done}</h3><p class="text">${this.say(guide.finish?.text)}</p></div></section>`;
  }
  /** What the button on says. */
  private nextWord(mark: Mark): string {
    const w = words(this.language);
    const now = this.step;
    const over = now > this.count;
    const chapter = (index: number) => fill(w.chapter, index + 1);
    if (mark === "start") {
      return w.startChapter;
    }
    if (mark === "end") {
      const next = this.comes;
      return next === null ? w.next : chapter(next);
    }
    if (now && !over) {
      return w.next;
    }
    if (!this.inChapters()) {
      return over ? w.again : w.start;
    }
    const to = this.onward;
    if (over ? this.finished : !to) {
      return w.again;
    }
    return to!.page && !to!.place.kind
      ? fill(w.goOnWith, numberOf(this.loaded!.pages[to!.page - 1]!))
      : over || this.progress.at || this.progress.done.length
        ? chapter(to!.place.chapter!)
        : w.start;
  }
  /** The panel of the first page: the chapters where there are any, what is to choose, and what to lay out. */
  private first(choices: ChoiceShown[]) {
    const { guide, pages } = this.loaded!;
    const w = words(this.language);
    const all = this.contents();
    const page = this.resumed;
    const here = pages[page - 1];
    const chapter = here?.place.chapter ?? null;
    const pieces = this.pieces();
    const supplies = this.supplies();
    const list = html`${this.list([...this.rows(pieces), ...this.cables()], "p")}`;
    const also = supplies.length ? html`<h3>${w.supplies}</h3>${this.list(supplies, "s")}` : nothing;
    const asked = choices.length ? allChoices(choices, (ids) => this.pick(ids), this.tools) : nothing;
    if (!all.length) {
      return html`<p class="text">${this.say(guide.intro)}</p>${asked}<h3>${w.all}</h3>${list}${also}${this.table(this.wiring(null))}`;
    }
    return html`${here && !here.place.kind ? goOn(all[chapter!]!, numberOf(here), this.say(guide.steps[page - 1]!.title), () => this.show(page), this.showing) : guide.intro ? html`<p class="text">${this.say(guide.intro)}</p>` : nothing}
      ${chapterList(all, chapter, this.showing)}${asked}${also}<details class="more"><summary>${w.all}</summary>${list}${this.table(this.wiring(null))}</details>${this.phone()}`;
  }
  /** The page of a chapter: what to lay out for it, or what is built and what comes next. */
  private chapterPage(mark: NonNullable<Mark>, way: ChoiceShown | undefined) {
    const { pages, guide } = this.loaded!;
    const w = words(this.language);
    const index = pages[this.step - 1]!.place.chapter!;
    const all = this.contents();
    const own = all[index]!;
    const next = mark === "end" ? this.comes : null;
    const mine = all.filter((c) => c.state !== "out");
    if (mark === "end") {
      return html`${tick(true, fill(w.chaptersDone, mine.filter((c) => c.state === "done").length, mine.length))}<p class="text">${w.rest}</p>${next === null ? nothing : html`<h3>${w.nextOne}</h3><div class="chapters">${chapterRow(all[next]!, false, this.showing)}</div>`}`;
    }
    // What is to choose inside the chapter may be said here, before the parts are laid out.
    const inside = new Set(
      this.loaded!.places.filter((p) => p.chapter === index && !p.kind && p.choice !== null).map((p) => p.choice!),
    );
    const open = this.asked().filter((c) => inside.has(c.index));
    const rows = this.partsOn(this.step);
    return html`${way ? takenLine(way, () => this.ask(way.index), this.tools) : nothing}${own.text ? html`<p class="text">${this.say(guide.steps[this.step - 1]!.text)}</p>` : nothing}<h3>${w.youBuild}</h3><div class="becomes">${this.pic({ name: "", ids: [`chapter:${index}`], count: 1 })}</div>
      ${open.length ? allChoices(open, (ids) => this.pick(ids), this.tools) : nothing}${rows.length ? html`<h3>${w.chapterParts}</h3>${this.list(rows, "p")}` : nothing}`;
  }
  /** The code that takes the reader's place in the guide to a phone. The address is all that goes along. */
  private phone() {
    const url = this.hash || this.link ? new URL(this.link ?? location.href, document.baseURI) : null;
    if (!url || !/^https?:$/.test(url.protocol)) {
      return nothing;
    }
    const w = words(this.language);
    const show = async (e: Event) => {
      if (!(e.currentTarget as HTMLDetailsElement).open) {
        return;
      }
      const to = this.progress.at || this.progress.done.length ? this.onward : null;
      url.hash = !to ? "" : to.page ? addressOf(this.loaded!.pages[to.page - 1]!) : `chapter-${to.place.chapter! + 1}`;
      const { qrSvg } = await import("./qr.js");
      this.code = qrSvg(url.href).svg;
    };
    return html`<details class="more" @toggle=${show}><summary>${w.phone}</summary>${this.code ? html`<div class="phone"><span class="code" .innerHTML=${this.code}></span><p>${w.phoneScan}</p></div>` : nothing}</details>`;
  }
  /** The menu beside the switch: the guide on paper or as a video. */
  private get along() {
    const kinds = kindsOf(this.exports);
    if (!kinds.pdf && !kinds.video) {
      return nothing;
    }
    return takeAlong({
      kinds,
      making: this.making,
      unmade: this.unmade,
      chapters: this.contents().filter((c) => this.pagesOf(c.index).length),
      taking: this.taking,
      words: words(this.language),
      take: (chapter) => {
        this.taking = chapter;
      },
      sheet: () => void this.make("sheet"),
      film: (shape) => void this.filmed(shape),
      stop: () => {
        this.stop?.abort();
        this.along$?.hide();
      },
    });
  }
  private get along$() {
    return this.renderRoot.querySelector<BkPopover>(".along");
  }
  private async filmed(shape: FilmShape): Promise<void> {
    void this.make("film", shape);
    await this.updateComplete;
    // The button that was pressed is gone; the one that stops the video takes its place.
    await this.focusOn(".along .stop");
  }
  private pictureOf(choice: ChoiceShown, way: WayShown) {
    const { source, choices, step, calm } = this.viewsOf(choice.index).all.get(way.name)!;
    return html`<assembly-guide bare inert .card=${true} .lang=${this.language} .calm=${calm} .source=${source} .choices=${choices} .step=${step} @framed=${this.oneScale}></assembly-guide>`;
  }
  // One scale for the pictures of a question, unless one of them would lose more than a third of its own size by it. One that
  // is seen from another side cannot be compared: it may be larger, by no more than that.
  private oneScale(): void {
    const all = [...this.renderRoot.querySelectorAll<AssemblyGuide>(".way assembly-guide")].map((own) => own.stage);
    const scales = all.map((stage) => stage?.scale ?? 0);
    const least = Math.min(...scales);
    if (least > 0) {
      const close = Math.max(...scales) <= 1.5 * least;
      const most = !this.views?.alike ? 1.5 * least : close ? least : Infinity;
      for (const stage of all) {
        stage!.atMost(most);
      }
    }
  }
  /** The panel of the last page. */
  private ended(choices: ChoiceShown[]) {
    const { guide, places } = this.loaded!;
    const w = words(this.language);
    const text = this.say(guide.finish?.text);
    const mine = this.contents().filter((c) => c.state !== "out");
    const done = mine.filter((c) => c.state === "done").length;
    return html`${!this.inChapters() ? tick(this.together, fill(w.allDone, places.length)) : this.finished ? tick(this.together, fill(w.allChaptersDone, mine.length)) : html`<p class="text">${fill(w.chaptersDone, done, mine.length)}</p>`}${text ? html`<p class="text">${text}</p>` : nothing}${choices.length ? built(choices, this.ask, this.tools) : nothing}`;
  }
}

/** A guide from the bytes of a packed one. */
export const packed = (bytes: Uint8Array): GuideSource => openPacked(bytes);
if (!customElements.get("assembly-guide")) {
  customElements.define("assembly-guide", AssemblyGuide);
}
declare global {
  interface HTMLElementTagNameMap {
    "assembly-guide": AssemblyGuide;
  }
}
