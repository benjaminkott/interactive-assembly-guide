/** The picture of the editor: it shows how a step begins and ends, plays it, and lets the movements of its parts be changed. */
import { base, observeColors } from "@bk2k/ui/kit.js";
import { css, html, LitElement, nothing, render, type PropertyValues } from "lit";
import { Mesh, MeshBasicMaterial, Vector3 } from "three";
import type { Outcome } from "./steps.js";
import { say } from "../format.js";
import { holdModel } from "../hold.js";
import type { LoadedPart } from "../load.js";
import { hexOf, Over, overStyles, written } from "../over.js";
import { Stage as Picture } from "../stage.js";
import { moreOf } from "./again.js";
import type { Doubt } from "./check.js";
import type { Member } from "./moves.js";
import { beginsAs, endsAs } from "./floor.js";
import { endOf, thingName } from "./joined.js";
import { Hand, type Held } from "./hand.js";
import { Handles, nameOfNode, type Px } from "./handles.js";
import { isHome } from "./room.js";
import { Thumbs, type Kind } from "./thumbs.js";
import type { Work } from "./work.js";

/** What is seen: the step as it plays, a part in its place, or, for a hint, where its way begins. */
type Mode = "play" | "in" | "out";
const PORTRAIT = 160;
/** A word over the picture; `far` is about the part that moves, `why` about what a hint names beside it. */
interface Word {
  at: Px;
  text: string;
  far?: boolean;
  why?: boolean;
  /** Joined parts with their name: `text` is that, and this is how many there are. */
  count?: number;
}

export class GuidePicture extends LitElement {
  static override styles = [
    base,
    overStyles,
    css`
:host{display:grid;grid-template-rows:minmax(0,1fr) auto;position:relative;height:100%;min-width:0;font-family:var(--bk-font);color:var(--bk-text)}
.stage{position:relative;min-height:0;overflow:hidden;background:var(--bk-layer-sunken-bg)}
canvas{position:absolute;inset:0;touch-action:none;outline:0;cursor:grab}canvas:active{cursor:grabbing}.grab canvas{cursor:pointer}
canvas:focus-visible{outline:var(--bk-focus-width) solid var(--bk-focus-color,var(--bk-accent-ring));outline-offset:calc(-1 * var(--bk-focus-width))}
.over{position:absolute;inset:0;pointer-events:none}
.own{position:absolute;inset:0;pointer-events:none}.own svg{position:absolute;inset:0;width:100%;height:100%;overflow:hidden}
.own path{fill:none;stroke-linecap:round;stroke-linejoin:round}
.own .rim{stroke:var(--bk-surface);stroke-width:7px;opacity:.85}.own .way{stroke:var(--bk-info-solid);stroke-width:3.5px}.own .pole{stroke:var(--bk-info-solid);stroke-width:1.5px;stroke-dasharray:2 5}
.own .ringrim{stroke:var(--bk-surface);stroke-width:5px;opacity:.7}.own .ring{stroke:var(--bk-accent-solid);stroke-width:2px}
.own button,.own .node,.own .turns{position:absolute;translate:-50% -50%;box-sizing:border-box;font:inherit;font-size:var(--bk-text-sm);font-weight:var(--bk-weight-semibold);white-space:nowrap}
.own button{pointer-events:auto;touch-action:none}.own button:focus-visible{outline:var(--bk-focus-width) solid var(--bk-focus-color,var(--bk-accent-ring));outline-offset:2px}
.node,.plus,.grip{display:grid;place-items:center;min-width:30px;height:30px;padding:0 var(--bk-space-2);border:2px solid var(--bk-info-solid);border-radius:99px;background:var(--bk-surface);color:var(--bk-info-text,var(--bk-info-solid));cursor:move;box-shadow:0 1px 4px #0003}
.node.start,.node.end{padding-inline:var(--bk-space-3)}.node.end{background:var(--bk-info-solid);color:var(--bk-on-info)}.node[aria-pressed=true]{box-shadow:0 0 0 4px color-mix(in srgb,var(--bk-info-solid) 40%,transparent)}
.plus{min-width:26px;width:26px;height:26px;padding:0;border-color:transparent;cursor:copy}.plus:hover,.plus:focus-visible{border-color:var(--bk-info-solid)}
.grip{width:32px;height:32px;padding:0;border-color:var(--bk-accent-solid);color:var(--bk-accent-text,var(--bk-accent-solid));cursor:grab}.grip.lift{width:28px;min-width:28px;height:28px;border-color:var(--bk-info-solid);color:var(--bk-info-text,var(--bk-info-solid));cursor:ns-resize}
.turns{display:inline-flex;align-items:center;gap:var(--bk-space-1);padding:2px var(--bk-space-2);border-radius:99px;background:var(--bk-surface);color:var(--bk-accent-text,var(--bk-accent-solid));box-shadow:0 1px 4px #0003}
.acts{position:absolute;z-index:3;bottom:var(--bk-space-3);inset-inline:0;margin-inline:auto;width:max-content;max-width:calc(100% - 2 * var(--bk-space-2));box-sizing:border-box;display:flex;justify-content:center;align-items:center;gap:var(--bk-space-2);padding:var(--bk-space-1) var(--bk-space-2) var(--bk-space-1) var(--bk-space-3);font-size:var(--bk-text-sm)}.acts b{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:var(--bk-weight-semibold)}.acts bk-button{flex:none}@media (max-width:1200px){.acts{flex-wrap:wrap}}
.word{position:absolute;translate:-50% -50%;white-space:nowrap;padding:1px var(--bk-space-2);border-radius:var(--bk-radius-sm);font-size:var(--bk-text-sm);font-weight:var(--bk-weight-medium);background:color-mix(in srgb,var(--bk-surface) 88%,transparent)}
.word.why{font-size:var(--bk-text-md);font-weight:var(--bk-weight-semibold);color:var(--bk-on-info);background:var(--bk-info-solid);padding:var(--bk-space-1) var(--bk-space-3)}
.word.thing{display:inline-flex;align-items:center;gap:var(--bk-space-2);padding:var(--bk-space-1) var(--bk-space-3);border:var(--bk-border-width) solid var(--bk-line);background:var(--bk-surface)}.word.thing b{font-weight:var(--bk-weight-semibold)}.word.thing i{font-style:normal;font-weight:var(--bk-weight-normal);color:var(--bk-text-muted)}
.state{position:absolute;z-index:2;inset-inline:0;top:var(--bk-space-3);margin-inline:auto;width:max-content;max-width:calc(100% - 2 * var(--bk-space-4));box-sizing:border-box;display:flex;align-items:center;gap:var(--bk-space-2);padding:var(--bk-space-1) var(--bk-space-4);border:2px solid var(--bk-line);border-radius:99px;background:var(--bk-surface);font-size:var(--bk-text-md);font-weight:var(--bk-weight-medium);pointer-events:none}.state.loose{border-color:var(--bk-accent-solid)}.state.joined{border-color:var(--bk-success-solid)}.state bk-icon{color:var(--bk-success-solid)}
.word.far{font-size:var(--bk-text-md);font-weight:var(--bk-weight-semibold);color:var(--bk-on-accent);background:var(--bk-accent-solid);padding:var(--bk-space-1) var(--bk-space-3);font-variant-numeric:tabular-nums}
.bar{display:grid;grid-template-columns:minmax(0,1fr) minmax(130px,.8fr) minmax(0,1fr);align-items:center;gap:var(--bk-space-3);padding:var(--bk-space-3);border-top:var(--bk-border-width) solid var(--bk-line);background:var(--bk-surface)}.bar[hidden]{display:none}
.when{display:flex;align-items:center;gap:var(--bk-space-3);min-width:0;padding:var(--bk-space-1);border:2px solid var(--bk-line);border-radius:var(--bk-radius-md);background:none;color:inherit;font:inherit;text-align:start;cursor:pointer}
.when:hover{border-color:var(--bk-text-muted)}.when[aria-pressed=true]{border-color:var(--bk-text)}.when:focus-visible{outline:var(--bk-focus-width) solid var(--bk-focus-color,var(--bk-accent-ring));outline-offset:2px}
.when img,.when .none{flex:none;width:104px;aspect-ratio:4/3;border-radius:var(--bk-radius-sm);background:light-dark(#eeeeef,#8d919a)}.when .none{background:var(--bk-layer-sunken-bg)}
.when span{display:grid;min-width:0;font-size:var(--bk-text-sm);color:var(--bk-text-muted)}.when b{font-size:var(--bk-text-md);font-weight:var(--bk-weight-semibold);color:var(--bk-text)}
.mid{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:0 var(--bk-space-3);font-size:var(--bk-text-sm);color:var(--bk-text-muted)}.mid span{grid-column:1/-1;text-align:center}
@media (max-width:1200px){.when{gap:var(--bk-space-2)}.when img,.when .none{width:64px}.bar{gap:var(--bk-space-2);padding:var(--bk-space-2)}}
@media (max-width:1000px){.when img,.when .none{display:none}.when{padding-inline:var(--bk-space-2)}}
.hint{position:absolute;z-index:3;inset-inline:0;top:var(--bk-space-3);margin-inline:auto;width:max-content;max-width:calc(100% - 2 * var(--bk-space-4));display:flex;align-items:center;gap:var(--bk-space-2);padding:var(--bk-space-1) var(--bk-space-2) var(--bk-space-1) var(--bk-space-4);font-size:var(--bk-text-md)}
.under{margin:0;padding:var(--bk-space-1);border:var(--bk-border-width) solid var(--bk-line);border-radius:var(--bk-radius-md);background:var(--bk-layer-overlay-bg);box-shadow:var(--bk-layer-overlay-shadow);color:inherit;max-height:50vh;overflow:auto}
`,
  ];
  static override properties = {
    work: { attribute: false },
    follow: { type: Boolean },
    about: { attribute: false },
    mode: { state: true },
    playing: { state: true },
    other: { state: true },
    under: { state: true },
    when: { state: true },
  };
  declare work: Work | null;
  /** Whether equal parts do the same. */
  declare follow: boolean;
  /** The hint that the picture explains. */
  declare about: Doubt | null;
  declare mode: Mode;
  declare playing: boolean;
  /** A part that was pointed at and comes in another step. */
  declare other: { name: string; step: number } | null;
  /** What lies under the pointer, one behind the other. */
  declare under: string[];
  /** Whether the step is seen just as it begins, or as it ends. */
  declare when: "start" | "end" | null;

  private picture: Picture | null = null;
  private drawn: Map<string, LoadedPart> | null = null;
  private time = 0;
  private raf = 0;
  /** For how long nothing has moved, in seconds. */
  private rest = 0;
  private last = 0;
  private handles = new Handles({
    work: () => this.work!,
    stage: () => this.picture,
    host: () => this.host,
    at: () => this.at ?? 0,
    time: () => this.time,
    equal: () => this.follow,
    told: (type, text) => void this.dispatchEvent(new CustomEvent(type, { detail: text })),
  });
  private hand = new Hand({
    work: () => this.work!,
    stage: () => this.picture,
    host: () => this.host,
    at: () => this.at ?? 0,
  });
  /** Which tile the part in the hand comes from. */
  holds: string | null = null;
  /** A tile is pressed; the part comes into the hand when the pointer goes on. */
  private reaching: (Px & { id: number; held: () => Held; key: string }) | null = null;
  /** The pointer over the picture, looked at once for each drawing. */
  private over: Px | null = null;
  private wording = new Over();
  private sized = new ResizeObserver(() => {
    // A canvas of another size is empty, and the next frame may be far away: it is drawn before the browser shows it.
    // The bar below gets higher or lower with what a change makes of the step: the view stays as the hand has turned it.
    this.picture?.resize(true);
    this.picture?.tick(0);
  });
  private motion = matchMedia("(prefers-reduced-motion: reduce)");
  private ends: (() => void)[] = [];
  private portraits = new Map<string, string>();
  private wanted = new Set<string>();
  private thumbs = new Thumbs(() => {
    this.requestUpdate();
    this.dispatchEvent(new Event("portraits"));
  });

  constructor() {
    super();
    this.work = null;
    this.follow = true;
    this.about = null;
    this.mode = "in";
    this.playing = false;
    this.other = null;
    this.under = [];
    this.when = null;
  }

  // ── Coming and going ─────────────────────────────────────────────────────────────────────────────────────────────

  override connectedCallback(): void {
    super.connectedCallback();
    addEventListener("pointermove", this.along);
    addEventListener("pointerup", this.release);
    addEventListener("pointercancel", this.release);
    if (this.hasUpdated && this.work) {
      this.begin();
    }
  }
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    removeEventListener("pointermove", this.along);
    removeEventListener("pointerup", this.release);
    removeEventListener("pointercancel", this.release);
    this.close();
  }
  protected override updated(changed: PropertyValues<this>): void {
    if (changed.has("work")) {
      this.close();
      this.portraits.clear();
      this.thumbs.clear();
      if (this.work) {
        this.begin();
      }
    }
    if (changed.has("about") && this.picture) {
      this.explain();
    }
    this.picture?.redraw();
  }
  private listen(work: Work): void {
    const on = (type: string, does: () => void) => {
      work.addEventListener(type, does);
      this.ends.push(() => work.removeEventListener(type, does));
    };
    on("change", this.changed);
    on("go", this.arrive);
    on("pick", () => {
      this.letGo();
      this.handles.drop();
      this.show("in");
    });
    on("node", this.opened);
  }
  private begin(): void {
    const work = this.work!;
    const host = this.host;
    this.drawn = work.parts;
    const picture = new Picture(host, {
      parts: work.parts,
      plan: work.plan,
      accent: hexOf(this, "--bk-accent-solid"),
      ink: hexOf(this, "--bk-text"),
      calm: this.motion.matches,
    });
    this.picture = picture;
    picture.drawn = (over) => {
      // While a movement is changed, its line takes the place of the arrows that show it.
      const own = !this.playing && (work.node !== null || this.about !== null || this.hand.held !== null);
      this.wording.write(host, own ? { ...over, arrows: [], doing: null, end: null, round: null } : over, {
        language: work.language,
      });
      this.overlay();
    };
    const canvas = host.querySelector("canvas")!;
    canvas.setAttribute("aria-label", `3D model of ${say(work.written.title, work.language)}`);
    canvas.setAttribute("aria-description", "The arrow keys turn the view. Plus and minus zoom. 0 resets the view.");
    const still = () => picture.still(this.motion.matches);
    this.motion.addEventListener("change", still);
    this.ends.push(
      holdModel(host, canvas, this, picture, () => {}),
      observeColors(this, () => {
        picture.recolor(hexOf(this, "--bk-accent-solid"), hexOf(this, "--bk-text"));
        this.tint();
        this.portraits.clear();
        this.thumbs.clear();
        this.thumbs.changed(work);
        this.requestUpdate();
        this.dispatchEvent(new Event("portraits"));
      }),
      () => this.motion.removeEventListener("change", still),
    );
    this.listen(work);
    picture.resize();
    this.sized.observe(host);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    this.thumbs.changed(work);
    this.tint();
    this.arrive();
  }
  private tint(): void {
    this.handles.recolor(hexOf(this, "--bk-text"));
    this.hand.recolor(hexOf(this, "--bk-info-solid"), hexOf(this, "--bk-accent-solid"));
  }
  private close(): void {
    cancelAnimationFrame(this.raf);
    this.sized.disconnect();
    for (const end of this.ends.splice(0)) {
      end();
    }
    this.reasonsIn([]);
    this.handles.forget();
    this.letGo();
    this.picture?.dispose();
    this.picture = null;
  }
  private get host(): HTMLElement {
    return this.renderRoot.querySelector<HTMLElement>(".stage")!;
  }

  // ── What is seen ─────────────────────────────────────────────────────────────────────────────────────────────────

  private get at(): number | null {
    return this.work!.seenAs(this.work!.step);
  }
  private get length(): number {
    return this.at === null ? 0 : this.work!.plan.timeline.steps[this.at]!.length;
  }
  private frame = (now: number): void => {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.playing) {
      this.time = Math.min(this.length, this.time + dt);
      this.picture!.show({ step: this.at, time: this.time });
      if (this.time >= this.length) {
        this.playing = false;
        this.mode = "in";
        this.mark();
      }
      this.slide();
    }
    this.hover();
    // Small pictures wait until the large one is there. They are drawn on its canvas, so it is drawn after them.
    this.rest = this.handles.held || this.hand.held || this.playing || this.picture!.flying ? 0 : this.rest + dt;
    if (this.rest > 0.5) {
      this.portray();
      this.thumbs.next(this.work!, this.picture!);
    }
    this.picture!.tick(dt);
    this.raf = requestAnimationFrame(this.frame);
  };
  private slide(): void {
    const own = this.renderRoot.querySelector<HTMLElement & { value: number }>("bk-input-slider");
    if (own) {
      own.value = this.length ? this.time / this.length : 0;
    }
    // A step in which nothing moves is only seen as it ends.
    this.when = this.playing ? null : this.time >= this.length ? "end" : this.time <= 0 ? "start" : null;
  }
  /** Another step: it plays once, so that one sees what it says. */
  private arrive = (): void => {
    this.letGo();
    this.handles.drop();
    this.other = null;
    this.unmark();
    const calm = this.motion.matches;
    this.mode = this.length && !calm ? "play" : "in";
    this.playing = this.mode === "play";
    this.time = calm ? this.length : 0;
    this.picture!.show({ step: this.at, time: this.time });
    this.mark();
    this.slide();
    this.requestUpdate();
  };
  /** The guide was changed. */
  private changed = (): void => {
    const work = this.work!;
    this.letGo();
    // Its movement may be another one now, or belong to another part.
    this.handles.drop();
    this.rest = 0;
    if (work.parts !== this.drawn) {
      this.close();
      this.portraits.clear();
      this.begin();
      return;
    }
    this.thumbs.changed(work);
    this.picture!.update(work.plan, { step: this.at });
    if (this.playing) {
      this.time = Math.min(this.time, this.length);
      return;
    }
    if (this.when && this.mode !== "out" && work.node === null) {
      // Who looks at the start or the end of the step still does.
      this.time = this.when === "end" ? this.length : 0;
      this.picture!.hold(this.at, this.time, true);
      if (this.mode === "in") {
        this.mark();
      }
      this.slide();
      this.requestUpdate();
      return;
    }
    this.show("in");
  };
  /** Shows the picked part in its place, or where its way begins. What is cut off has its place there. */
  show(mode: "in" | "out"): void {
    const member = this.work!.member;
    const run = member && this.work!.runOf(member);
    this.playing = false;
    this.mode = mode;
    this.time = !run ? this.length : mode === "out" || run.cut ? run.from : run.to + (run.move.end ? 0.38 : 0.01);
    this.picture!.hold(this.at, this.time, true);
    this.mark();
    this.slide();
    this.requestUpdate();
  }
  /** Shows what a hint is about: a part where its way begins and what is in that way, or a part and what would hold it. */
  private explain(): void {
    if (!this.about) {
      if (this.mode !== "play") {
        this.show("in");
      }
      return;
    }
    this.other = null;
    this.show(this.about.kind === "blocked" || this.about.kind === "apart" ? "out" : "in");
    if (this.mode === "in") {
      // All parts of the step are in place then.
      this.time = this.length;
      this.slide();
    }
    // Seen as the step shows it, and from further away where not everything is in the picture.
    this.picture!.hold(this.at, this.time);
    this.fit();
  }
  private mark(): void {
    const work = this.work!;
    const { member } = work;
    const about = this.playing ? null : this.about;
    this.picture!.mark(about ? about.parts : member?.what && !this.playing ? [member.what] : []);
    this.reasonsIn(about?.by ?? []);
    this.handles.ghosts(!this.playing && this.mode === "in" && !about && work.node !== null);
  }
  /** Nothing is marked while the step plays. */
  private unmark(): void {
    this.reasonsIn([]);
    this.handles.ghosts(false);
    this.picture!.mark([]);
  }
  /** A start or a stop is chosen, or the movement is closed. */
  private opened = (): void => {
    if (this.work!.node === null) {
      this.handles.drop();
    }
    if (this.mode !== "in" || this.playing) {
      this.show("in");
    } else {
      this.mark();
    }
    this.requestUpdate();
  };
  /** The parts that say why there is a hint. */
  private reasonsIn(why: string[]): void {
    const { picture } = this;
    const key = why.join("\n");
    if (!picture || picture.layer.name === key) {
      return;
    }
    for (const old of picture.layer.children.filter((x) => x.userData.why) as Mesh[]) {
      picture.layer.remove(old);
      (old.material as MeshBasicMaterial).dispose();
    }
    const stands = why.length ? picture.state(this.at, this.time) : null;
    for (const name of why) {
      // Seen through everything that stands before it.
      const color = hexOf(this, "--bk-info-solid");
      const material = new MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthTest: false });
      const mesh = new Mesh(this.work!.parts.get(name)!.geometry, material);
      const pose = stands!.get(name)!;
      if (pose.shown) {
        mesh.applyMatrix4(pose.matrix);
      }
      mesh.userData.why = true;
      picture.layer.add(mesh);
    }
    picture.layer.name = key;
    picture.redraw();
  }
  play = (): void => {
    this.letGo();
    this.unmark();
    if (this.playing) {
      this.playing = false;
      return;
    }
    if (this.time >= this.length || this.mode !== "play") {
      this.time = 0;
    }
    this.mode = "play";
    this.playing = this.length > 0;
  };
  /** Plays the step from where the picked part comes in: after a change one sees what has become of it. */
  replay(): void {
    const member = this.work!.member;
    const run = member && this.work!.runOf(member);
    this.playing = false;
    this.mode = "in";
    this.play();
    this.time = Math.max(0, (run?.cut?.from ?? run?.from ?? 0) - 0.4);
  }
  private seek = (e: Event): void => {
    this.stand((e.target as HTMLElement & { value: number }).value * this.length);
  };
  /** Stands still at a moment of the step. */
  private stand(time: number): void {
    this.letGo();
    this.unmark();
    this.playing = false;
    this.mode = "play";
    this.time = time;
    this.picture!.hold(this.at, time, true);
    this.slide();
  }
  /** The picture of a step, by its place in the file. */
  thumb(step: number, kind: Kind): string | null {
    return this.thumbs.of(this.work!.history.ids[step]!, kind);
  }
  /** The view the picture is seen from now. */
  seen() {
    return this.picture?.seen() ?? null;
  }
  /** Which camera of the guide shows this moment: the one of the step, or the one of a move in it. */
  cameraOf(): (string | number)[] {
    const { work, at } = this;
    const step = work!.step!;
    if (at !== null) {
      const cue = work!.plan.timeline.steps[at]!.cues.findLast((c) => this.time >= c.from);
      const own = work!.shown.guide.steps[at]!.moves ?? [];
      const move = own.findIndex((m) => m.view && m.view === cue?.view);
      if (move >= 0 && own.length === work!.steps[step]!.moves?.length) {
        return ["steps", step, "moves", move, "view"];
      }
    }
    return ["steps", step, "view"];
  }
  home(): void {
    this.picture?.home();
  }

  // ── Small pictures ───────────────────────────────────────────────────────────────────────────────────────────────

  /** The picture of a part or a group, or of several parts with a line for each; it is drawn when nothing else is to do, and `portraits` tells when one is there. */
  portrait(id: string): string | null {
    // By its parts: a group that has got another one has another picture.
    const key = id.includes("\n") ? id : this.work!.room.own(id).join("\n");
    const own = this.portraits.get(key);
    if (!own) {
      this.wanted.add(key);
    }
    return own ?? null;
  }
  private portray(): void {
    const [id] = this.wanted;
    if (id === undefined) {
      return;
    }
    this.wanted.delete(id);
    const names = id.split("\n").filter((n) => this.work!.parts.has(n));
    if (names.length && !this.portraits.has(id)) {
      this.portraits.set(id, this.picture!.portrait(names, PORTRAIT).toDataURL());
      // The small one was drawn on the large one's canvas, so that is drawn once more in a frame of its own.
      this.picture!.redraw();
    }
    if (!this.wanted.size || this.portraits.size % 6 === 0) {
      this.dispatchEvent(new Event("portraits"));
    }
  }

  // ── A part and its movement ──────────────────────────────────────────────────────────────────────────────────────

  private memberAt(part: string | null): Member | null {
    const { work } = this;
    const all = work!.members().filter((m) => m.what && part && work!.room.own(m.what).includes(part));
    return all.find((m) => m.move === work!.picked?.move) ?? all.at(-1) ?? null;
  }
  // ── A part in the hand ───────────────────────────────────────────────────────────────────────────────────────────

  /** A tile is pressed: with the next movement of the pointer its part comes along, else it is taken as with the keys. */
  reachFor(held: () => Held, { clientX: x, clientY: y, pointerId: id, currentTarget }: PointerEvent): void {
    const key = (currentTarget as HTMLElement).dataset.tile!;
    this.reaching = { x, y, id, held, key };
  }
  /** Takes a part, or a thing that is built. The step is seen as it ends, for that is where the part goes. */
  take(held: Held, key: string, pointer = false): void {
    const work = this.work!;
    if (this.at === null) {
      return;
    }
    work.open(null);
    this.other = null;
    this.playing = false;
    this.mode = "in";
    this.time = this.length;
    this.picture!.hold(this.at, this.time, true);
    this.unmark();
    this.slide();
    this.holds = key;
    this.hand.take(held, pointer);
    // Every blue place is in the picture.
    for (let i = 0; i < 10 && this.hand.outside(); i++) {
      this.picture!.nudge(0, 0, 1 / 1.12);
      this.picture!.tick(0);
    }
    this.told();
    if (!pointer) {
      void this.updateComplete.then(() =>
        this.renderRoot.querySelector<HTMLElement>(".acts bk-button")?.focus({ preventScroll: true }),
      );
    }
  }
  /** The page shows what the hand has. */
  private told(): void {
    this.requestUpdate();
    this.dispatchEvent(new Event("hand"));
  }
  private letGo(): boolean {
    this.reaching = null;
    if (!this.hand.drop()) {
      return false;
    }
    this.holds = null;
    this.told();
    return true;
  }
  /** Lets go of the part where it is, and what comes of it goes to the page. */
  private give(out: Outcome | null): void {
    const key = this.holds;
    this.letGo();
    if (out) {
      this.dispatchEvent(new CustomEvent("built", { detail: { out, key } }));
    } else {
      this.mark();
    }
  }
  /** What the hand can do, below the part. */
  private giving() {
    const { hand } = this;
    const { name, places, taken } = hand.held!;
    const many = places.length > 1;
    const next = () => {
      hand.next();
      this.requestUpdate();
    };
    return html`<bk-surface class="acts" layer="overlay" radius="md" role="group" aria-label="${name} in the hand"><b>${name}</b>
      ${places.length ? html`<bk-button size="sm" variant="solid" tone="accent" icon="check" ?disabled=${hand.pick === null} @click=${() => this.give(hand.put())}>Put it here</bk-button>` : nothing}
      ${many ? html`<bk-button size="sm" icon="arrow-forward" @click=${next}>Other place${hand.pick === null ? "" : ` (${hand.pick + 1} of ${places.length})`}</bk-button>` : nothing}
      ${taken.from ? nothing : html`<bk-button size="sm" @click=${() => this.give(hand.lie())}>Lay it on the floor</bk-button>`}
      <bk-button size="sm" variant="ghost" @click=${() => this.give(null)}>Cancel</bk-button></bk-surface>`;
  }

  /** Where the right button was pressed. */
  private right: Px | null = null;
  private tapped: (Px & { part: string }) | null = null;
  /** Before the drawing's own listener: a grey copy is taken hold of, everything else turns the picture. */
  private press = (e: PointerEvent): void => {
    this.other = null;
    this.right = e.button === 2 ? { x: e.clientX, y: e.clientY } : null;
    if (e.button || !(e.target instanceof HTMLCanvasElement) || !this.work || this.work.step === null) {
      return;
    }
    const { clientX: x, clientY: y } = e;
    if (this.hand.held) {
      this.tapped = { x, y, part: "" };
      return;
    }
    const part = this.picture!.at(x, y);
    const node = this.mode === "in" && this.work.node !== null && !part ? this.handles.ghostAt(x, y) : null;
    if (node === null) {
      this.tapped = part ? { x, y, part } : null;
      return;
    }
    this.work.open(node);
    this.handles.take(e, node, "move");
    this.focusNode();
  };
  /** Only takes note of where the pointer is: the next drawing goes by it. */
  private along = (e: PointerEvent): void => {
    const { reaching: r, hand } = this;
    if (r && e.pointerId === r.id && Math.hypot(e.clientX - r.x, e.clientY - r.y) > 5) {
      this.take(r.held(), r.key, true);
    }
    if (hand.held && (hand.pointer || !e.buttons)) {
      const was = hand.pick;
      if (hand.pointer || e.composedPath()[0] instanceof HTMLCanvasElement) {
        hand.move({ x: e.clientX, y: e.clientY });
      }
      if (was !== hand.pick) {
        this.requestUpdate();
      }
      return;
    }
    if (!this.handles.held) {
      this.over =
        !e.buttons && e.composedPath()[0] instanceof HTMLCanvasElement ? { x: e.clientX, y: e.clientY } : null;
    } else if (this.handles.drag(e)) {
      this.handles.ghosts(true);
    }
  };
  /** The pointer says whether there is a part to choose. */
  private hover(): void {
    const { over, picture } = this;
    if (over && this.work!.step !== null) {
      this.host.classList.toggle("grab", this.memberAt(picture!.at(over.x, over.y)) !== null);
    }
    this.over = null;
  }
  private release = (e: PointerEvent): void => {
    const { tapped, work, hand, reaching } = this;
    this.tapped = null;
    this.reaching = null;
    if (hand.held?.taken && hand.pointer) {
      const { left, right, top, bottom } = this.host.getBoundingClientRect();
      const inside = e.clientX > left && e.clientX < right && e.clientY > top && e.clientY < bottom;
      this.give(inside && e.type !== "pointercancel" ? hand.put() : null);
      return;
    }
    if (reaching) {
      if (e.type !== "pointercancel") {
        this.take(reaching.held(), reaching.key);
      }
      return;
    }
    if (hand.held) {
      const at = { x: e.clientX, y: e.clientY };
      const near = tapped && Math.hypot(at.x - tapped.x, at.y - tapped.y) < 5 ? hand.near(at) : null;
      if (near !== null) {
        hand.pick = near;
        this.give(hand.put());
      }
      return;
    }
    if (this.handles.release(e)) {
      this.mark();
      this.requestUpdate();
      return;
    }
    if (!tapped || e.type === "pointercancel" || Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) >= 5) {
      return;
    }
    const member = this.memberAt(tapped.part);
    if (member) {
      work!.pick(member);
      return;
    }
    const step = work!.comesIn(tapped.part);
    this.other = step === null || step === work!.step ? null : { name: work!.name(tapped.part), step };
  };
  addStop(after: number): void {
    this.handles.add(after);
  }
  /** The node a hand begins with: the start, or the end of a movement that leads away. */
  private get first(): number {
    const { route } = this.handles;
    return route && this.handles.fixed(route) === 0 ? route.nodes.length - 1 : 0;
  }
  /** Opens the movement of the picked part, with its start chosen. */
  change = async (node = this.first): Promise<void> => {
    this.work!.open(node);
    for (let i = 0; i < 8 && this.handles.outside(); i++) {
      this.picture!.nudge(0, 0, 1 / 1.15);
      this.picture!.tick(0);
    }
    await this.updateComplete;
    this.focusNode();
  };
  /** The keys go to the chosen start or stop. */
  private focusNode(): void {
    this.picture?.redraw();
    this.picture?.tick(0);
    this.renderRoot.querySelector<HTMLElement>(`.own [data-node="${this.work!.node}"]`)?.focus({ preventScroll: true });
  }
  /** Steps back until everything is seen, from where one looks now. */
  fit(): void {
    for (let i = 0; i < 6 && this.picture!.overflow() > 0; i++) {
      this.picture!.nudge(0, 0, 1 / (1.05 + this.picture!.overflow() / 2));
      this.picture!.tick(0);
    }
  }
  /** Lets go of what the hand is doing, as if it had not begun; else closes the movement. */
  escape(): boolean {
    if (this.letGo()) {
      this.mark();
      return true;
    }
    if (this.handles.drop()) {
      this.mark();
      return true;
    }
    if (this.mode === "out") {
      this.show("in");
      return true;
    }
    if (this.work?.node !== null && this.work) {
      this.work.open(null);
      return true;
    }
    return false;
  }

  /** What the editor draws over the picture: the movement of a part with its handles, and words. */
  private overlay(): void {
    const layer = this.renderRoot.querySelector<HTMLElement>(".own");
    if (!layer || !this.work || !this.picture) {
      return;
    }
    const { work } = this;
    const open = work.node !== null && this.mode === "in" && !this.playing && !this.about;
    const line = open || (this.mode === "out" && this.about?.kind === "blocked");
    const own = this.at !== null && line ? this.handles.draw(open) : { lines: [], buttons: [] };
    const words: Word[] = this.hand.held ? this.aim() : [...this.reasons(), ...(open ? [] : this.things())];
    const inside = (p: Px): Px => ({
      x: Math.max(40, Math.min(layer.clientWidth - 40, p.x)),
      y: Math.max(16, Math.min(layer.clientHeight - 16, p.y)),
    });
    render(
      html`<svg aria-hidden="true">${own.lines}</svg>${own.buttons}${words.map(({ at, text, far, why, count }) => {
        const p = inside(at);
        if (count) {
          return html`<span class="word thing" style="left:${p.x.toFixed(1)}px;top:${p.y.toFixed(1)}px"><bk-icon name="layers"></bk-icon><b>${text}</b><i>${count} parts</i></span>`;
        }
        return html`<span class="word ${far ? "far" : why ? "why" : ""}" style="left:${p.x.toFixed(1)}px;top:${p.y.toFixed(1)}px">${text}</span>`;
      })}`,
      layer,
    );
  }
  /** The word at the place where the part goes. */
  private aim(): Word[] {
    const at = this.hand.spot();
    const { left, top } = this.host.getBoundingClientRect();
    const text = this.hand.pointer ? "Let go: it goes in here" : "Goes here";
    return at ? [{ at: { x: at.x - left, y: at.y - top - 40 }, text, why: true }] : [];
  }
  /** Whether the part lies where this step has laid it, by itself or with what it is joined to, and not in its place. */
  private lying(what: string): boolean {
    const work = this.work!;
    const { groups = {}, steps } = work.written;
    const part = work.room.own(what)[0]!;
    if (isHome(work.plan.timeline.matrices(this.at!, Infinity).get(part)!)) {
      return false;
    }
    return Object.keys(steps[work.step!]!.set ?? {}).some((id) => groups[id] && work.room.own(id).includes(part));
  }
  /** After a part has come in: the step is seen as it ends, and all of it, if some of it is not. */
  gather(): void {
    this.playing = false;
    this.mode = "in";
    this.time = this.length;
    this.picture!.hold(this.at, this.time, true);
    this.mark();
    this.slide();
    this.requestUpdate();
    if (this.picture!.overflow() > 0) {
      this.picture!.gather();
    }
  }
  /** What can be done with the picked part, below it. */
  private doing() {
    const work = this.work!;
    if (this.hand.held) {
      return this.giving();
    }
    const { route, member } = this.handles;
    if (!route || !member?.what || this.playing || this.mode !== "in" || this.about) {
      return nothing;
    }
    const name = work.name(member.what);
    const i = work.node;
    if (i === null) {
      const more = moreOf(work, work.step!, member).length;
      return html`<bk-surface class="acts" layer="overlay" radius="md"><b>${name}</b>${more ? html`<bk-button size="sm" @click=${() => this.dispatchEvent(new Event("more"))}>Same for ${more} more</bk-button>` : nothing}<bk-button size="sm" icon="edit" @click=${() => void this.change()}>Change its movement</bk-button>${!more && this.lying(member.what) ? html`<bk-button size="sm" @click=${() => this.dispatchEvent(new Event("roll"))}>Lay on another side</bk-button>` : nothing}<bk-button size="sm" @click=${() => this.dispatchEvent(new Event("out"))}>Take it out</bk-button></bk-surface>`;
    }
    const h = this.handles;
    const [turns, tips] = [h.canTurn(i, false), h.canTurn(i, true)];
    return html`<bk-surface class="acts" layer="overlay" radius="md" role="group" aria-label="Change the movement of ${name}"><b>${nameOfNode(route, i)} of ${name}</b>
      ${turns ? html`<bk-button size="sm" @click=${() => h.turn(i, false)}>Turn 90°</bk-button>` : nothing}
      ${tips ? html`<bk-button size="sm" @click=${() => h.turn(i, true)}>${i ? "Turn over 90°" : "Lay on another side"}</bk-button>` : nothing}
      ${i === this.first && h.above(route, i) ? html`<bk-button size="sm" @click=${() => h.lay(i)}>Put on the floor</bk-button>` : nothing}
      ${i && h.canRemove(i) ? html`<bk-button size="sm" icon="delete" @click=${() => h.remove(i)}>Remove</bk-button>` : nothing}
      <bk-button size="sm" variant="ghost" icon="play-arrow-fill" label="Play the movement" @click=${() => this.replay()}></bk-button>
      <bk-button size="sm" variant="ghost" @click=${() => work.open(null)}>Done</bk-button></bk-surface>`;
  }

  /** What is joined when the step ends has its name over it, and what is not joined says so. */
  private things(): Word[] {
    const { work, picture, at } = this;
    if (this.when !== "end" || at === null || this.about) {
      return [];
    }
    const { things, state } = endOf(work!, at);
    const host = this.host.getBoundingClientRect();
    const poses = work!.plan.timeline.matrices(at, Infinity);
    const over = (parts: string[]): Px => {
      const all = parts.map((n) => work!.room.boxAt(n, poses.get(n)!));
      const box = all.reduce((a, b) => a.union(b), all[0]!.clone());
      const p = picture!.project(box.getCenter(new Vector3()).setZ(box.max.z));
      return { x: p.x - host.left, y: p.y - host.top - 20 };
    };
    return [
      ...things.flatMap((t) =>
        t.group ? [{ at: over(t.parts), text: thingName(work!, t)!, count: t.parts.length }] : [],
      ),
      ...state.loose.map((n) => ({ at: over([n]), text: "Not joined yet", far: true })),
    ];
  }
  /** One line over the picture says where the step stands. */
  private standing(at: number) {
    const work = this.work!;
    const { state } = endOf(work, at);
    const held = this.hand.held;
    if (held) {
      const text = held.places.length ? "Bring it to a blue place" : "Lay it on the floor";
      return html`<div class="state" role="status">${text}</div>`;
    }
    if (!work.plan.timeline.steps[at]!.visible.size) {
      return html`<div class="state" role="status">Nothing is here yet. Take a part.</div>`;
    }
    const done = state.kind !== "loose" && work.checked.has(work.history.ids[work.step!]!);
    return html`<div class="state ${done ? "joined" : state.kind}" role="status">${done || state.kind === "joined" ? html`<bk-icon name="check-circle"></bk-icon>` : nothing}${done ? "Step finished" : state.text}</div>`;
  }

  /** The names that a hint needs in the picture. */
  private reasons(): Word[] {
    const { about, work, picture } = this;
    if (!about || this.mode === "play" || this.at === null) {
      return [];
    }
    const host = this.host.getBoundingClientRect();
    const spot = (v: Vector3): Px => {
      const p = picture!.project(v);
      return { x: p.x - host.left, y: p.y - host.top };
    };
    const names = (parts: string[], text: (name: string) => string, own: Partial<Word>): Word[] => {
      const seen = new Map(parts.toReversed().map((n) => [work!.name(n), n]));
      return [...seen].slice(0, 3).map(([name, n]) => {
        const at = new Vector3(...work!.room.middle(n));
        return { at: spot(at), text: text(name), ...own };
      });
    };
    if (about.kind === "blocked") {
      // Beside the place, so that one sees it.
      const { x, y } = spot(new Vector3(...about.at!));
      const state = picture!.state(this.at, this.time);
      return [
        { at: { x, y: y + 48 }, text: `${work!.name(about.by[0]!)} is in the way`, why: true },
        ...about.parts.slice(0, 1).map((n) => {
          const { box } = state.get(work!.room.own(n)[0]!)!;
          return { at: spot(box.getCenter(new Vector3())), text: work!.name(n), far: true };
        }),
      ];
    }
    if (about.kind === "apart") {
      // A frame has the middle of its piece: its own name stands at the edge that is nearest.
      const box = work!.room.box(about.what!);
      const c = box.getCenter(new Vector3()).setZ(box.max.z);
      const edges = [box.min, box.max].flatMap((v) => [
        c.clone().setX(v.x * 0.94 + c.x * 0.06),
        c.clone().setY(v.y * 0.94 + c.y * 0.06),
      ]);
      const near = edges.map(spot).reduce((a, b) => (b.y > a.y ? b : a));
      return [
        ...names(about.by, (name) => name, { why: true }),
        { at: near, text: work!.name(about.what!), far: true },
      ];
    }
    return [
      ...names(about.parts, (name) => name, { far: true }),
      ...names(about.by, (name) => `${name}: step ${about.later! + 1}`, {
        why: true,
      }),
    ];
  }

  // ── What lies under the pointer ──────────────────────────────────────────────────────────────────────────────────

  private list = async (e: MouseEvent): Promise<void> => {
    // The handles of a movement lie over the part they belong to.
    if (!(e.target instanceof Element && (e.target.matches("canvas") || e.target.closest(".own"))) || !this.work) {
      return;
    }
    e.preventDefault();
    const { clientX: x, clientY: y } = e;
    // The same button moves the model: only one that is let go where it was pressed asks for the list.
    if (e.buttons) {
      const up = await new Promise<PointerEvent>((r) => addEventListener("pointerup", r, { once: true }));
      if (Math.hypot(up.clientX - x, up.clientY - y) > 5) {
        return;
      }
    } else if (e.button === 2 && this.right && Math.hypot(this.right.x - x, this.right.y - y) > 5) {
      return;
    }
    this.under = this.picture!.partsAt(x, y);
    await this.updateComplete;
    const menu = this.renderRoot.querySelector<HTMLElement>(".under");
    if (menu && this.under.length) {
      menu.showPopover();
      menu.style.left = `${Math.min(x, innerWidth - menu.offsetWidth - 8)}px`;
      menu.style.top = `${Math.min(y, innerHeight - menu.offsetHeight - 8)}px`;
      menu.querySelector<HTMLElement>("bk-menu-item")?.focus();
    }
  };
  private choose(part: string): void {
    this.renderRoot.querySelector<HTMLElement>(".under")?.hidePopover();
    const member = this.memberAt(part);
    if (member) {
      this.work!.pick(member);
    } else {
      this.leave(this.work!.comesIn(part));
    }
  }
  private leave(step: number | null): void {
    this.other = null;
    if (step !== null) {
      this.dispatchEvent(new CustomEvent("leave", { detail: step }));
    }
  }

  /** Under the picture: how the step begins, what happens, and how it ends. */
  private moments(at: number) {
    const work = this.work!;
    const { timeline } = work.plan;
    const count = timeline.steps[at]!.runs.length;
    const whole = this.motion.matches;
    const card = (end: boolean, name: string, text: string) => {
      const src = this.thumb(work.step!, end ? "end" : "start");
      return html`<button class="when" type="button" aria-pressed=${this.when === (end ? "end" : "start")} @click=${() => this.stand(end ? this.length : 0)}>${src ? html`<img alt="" src=${src}>` : html`<i class="none"></i>`}<span><b>${name}</b>${text}</span></button>`;
    };
    return html`<div class="bar" ?hidden=${!count}>
      ${card(false, "Start", beginsAs(work, at))}
      <div class="mid"><bk-button icon=${this.playing ? "pause-fill" : "play-arrow-fill"} label=${this.playing ? "Pause" : "Play the step"} @click=${this.play}></bk-button>
        <bk-input-slider .min=${0} .max=${1} .step=${0.001} .value=${whole ? 1 : 0} aria-label="Position in this step" .valueFormatter=${(v: number) => `${Math.round(v * 100)} %`} @input=${this.seek}></bk-input-slider><span>${count} ${count === 1 ? "movement" : "movements"}</span></div>
      ${card(true, "End", endsAs(work, at))}</div>`;
  }

  protected override render() {
    const { work } = this;
    const at = work ? work.seenAs(work.step) : null;
    const step = at === null ? null : work!.shown.guide.steps[at]!;
    const language = work?.language ?? "en";
    const about = (part: string) => {
      const comes = this.memberAt(part) ? work!.step : work!.comesIn(part);
      return comes === null ? "in no step" : comes === work!.step ? "in this step" : `in step ${comes + 1}`;
    };
    return html`<div class="stage" @pointerdown=${{ handleEvent: this.press, capture: true }} @contextmenu=${this.list}>
      <div class="over">${written(step?.marks?.map((m) => say(m.text, language)))}</div><div class="own"></div>
      ${
        this.other
          ? html`<bk-surface class="hint" layer="overlay" radius="md" role="status">${this.other.name} is in step ${this.other.step + 1}.<bk-button size="sm" variant="ghost" @click=${() => this.leave(this.other!.step)}>Go to step ${this.other.step + 1}</bk-button></bk-surface>`
          : at !== null && this.when === "end" && !this.about
            ? this.standing(at)
            : nothing
      }
      ${at === null ? nothing : this.doing()}
      </div>
      ${at === null ? nothing : this.moments(at)}
      <div class="under" popover>${this.under.length ? html`<bk-menu-list label="Parts at this place">${this.under.map((n) => html`<bk-menu-item value=${n} description=${about(n)} @click=${() => this.choose(n)}>${work!.name(n)}</bk-menu-item>`)}</bk-menu-list>` : nothing}</div>`;
  }
}
customElements.define("guide-picture", GuidePicture);
declare global {
  interface HTMLElementTagNameMap {
    "guide-picture": GuidePicture;
  }
}
