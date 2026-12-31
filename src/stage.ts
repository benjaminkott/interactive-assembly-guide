/**
 * The drawing: parts, their ways, light, shadow and camera. Knows nothing of texts or buttons.
 *
 * The player draws with it, and so can an editor: `stage.js` of this package has all that is needed for that.
 *
 * @internal There is no promise about it: anything here may change with every version. Who only wants to show a guide
 * takes the player.
 */
import {
  BackSide,
  type Box3,
  DirectionalLight,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  type Matrix4,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  type Raycaster,
  Scene,
  ShadowMaterial,
  type Sphere,
  Vector3,
  WebGLRenderer,
} from "three";
import { Moments, type Moment } from "./moments.js";
import { Portraits } from "./portraits.js";
import { NO_ROOM, type Room } from "./room.js";
import { ArrowStage } from "./arrow-stage.js";
import { CameraStage, type Opening } from "./camera-stage.js";
import type { Edges } from "./film-size.js";
import { CutStage } from "./cut-stage.js";
import { GlueStage } from "./glue-stage.js";
import { type Drawn, DrawnParts } from "./drawn-parts.js";
import { OutlineStage } from "./outline-stage.js";
import type { LoadedPart } from "./load.js";
import {
  angle,
  axisOf,
  ease,
  Stand,
  Timeline,
  TURN,
  type Built,
  type Cue,
  type Run,
  type Stretch,
} from "./timeline.js";
import type { Guide, View } from "./format.js";
import type { Rect } from "./beside.js";
import { Sight } from "./arrow.js";
import { facing, SUN } from "./layout.js";
import { shells } from "./shells.js";
import { ADDED, CONTENTS, LIT, LOOK_UP, TABLE, TOGETHER } from "./ending.js";
import { shareAt, Table } from "./table.js";
import type { Glue } from "./glue.js";
import { Planner, productOf, radius, type Planned } from "./planner.js";
import { WireStage, type Told } from "./wire-stage.js";

export { loadParts } from "./load.js";
export { Planner, type LoadedPart, type Planned };

/** Whether a thing is only a small one on that side of the product, such as a label stuck on it: it does not go beyond the product there and hides little of it. */
const small = (thing: Box3, whole: Box3, axis: "x" | "y"): boolean => {
  const across = (["x", "y", "z"] as const).filter((a) => a !== axis);
  const wide = (b: Box3) => across.reduce((area, a) => area * (b.max[a] - b.min[a]), 1);
  return (
    across.every((a) => thing.min[a] >= whole.min[a] - 1e-3 && thing.max[a] <= whole.max[a] + 1e-3) &&
    wide(thing) < 0.25 * wide(whole)
  );
};
export interface Frame {
  step: number | null;
  time: number /** a picture for paper: equal parts have their arrows all at once */;
  still?: boolean /** on the first page: what is built already. The product stands there then, and the rest of it is see-through */;
  built?: Built | null;
  /** at the end of the guide, for the opening of a film: the camera goes by this, and nothing lights up */
  opening?: Opening;
}
interface Spot {
  x: number;
  y: number;
}
/** What the page writes over the picture, in shares of it. `rooms` is what a word may not cover: what moves, the named part first, now and at other moments of its way. */
export interface Overlay {
  /** what the word for the glue stands beside: the bottle, now and at every stop, and what it leaves free */ glue: {
    kind: Glue["kind"];
    count: number;
    rooms: Rect[][];
    tips: Spot[];
  } | null;
  /** what the word for a cut stands beside: the knife, now and along its way */
  cut: { rooms: Rect[][]; tips: Spot[] } | null;
  end: {
    run: Run;
    rooms: Rect[][];
    tips: Spot[];
  } | null /** `round` is the turn as it is seen: 1 clockwise, -1 the other way, 0 from its side. */;
  doing: {
    stretch: Stretch;
    round: number;
    rooms: Rect[][] /** along the arrows */;
    tips: Spot[];
  } | null /** of several equal parts, which one is going in */;
  round: { now: number; of: number } | null /** the ways still to go, each from its beginning to its tip */;
  arrows: Spot[][];
  marks: (Spot | null)[] /** the parts at rest */;
  still: Rect[] /** cables and their pins */;
  wires: Told;
}
/** A part at a moment of a step. */
export interface PartState {
  /** Where it stands, from its place in the finished product. */
  matrix: Matrix4;
  /** The room it takes there, in the shape it has then. */
  box: Box3;
  /** Whether the step shows it, and whether it is see-through there. */
  shown: boolean;
  through: boolean;
}
/** What one picture shows, for a program that draws it by itself. */
export interface Seen {
  parts: ReadonlyMap<string, Drawn>;
  camera: PerspectiveCamera;
  /** How far off the camera's middle is. */
  far: number;
}
/** What a stage is made from. */
export interface StageOptions {
  parts: Map<string, LoadedPart>;
  plan: Planned;
  accent: string;
  ink: string;
  /** The reader asks for less motion. */
  calm: boolean;
  /** Pixels of the canvas for one of the page; without it those of the screen, two at most. */
  ratio?: number | null;
  /** The parts of the first page; those of the product where it is not said. */
  product?: Iterable<string>;
  /** What the page takes at the edges of the picture for its words and buttons: the camera and the arrows stay clear of it. */
  room?: () => Room;
  /** For a film: how many pixels of the page the picture is drawn beyond each edge of the host. Everything that moves is framed inside the host. */
  beyond?: Edges | null;
  /** For a card of a question: all of the step stays in the picture. */
  card?: boolean;
  /** For a film: how many pixels of the page stay free at the lower edge of the host on the last page, for words that are drawn there. */
  foot?: number;
}
/** How a stage takes another guide. */
export interface Change {
  /** As in the options. */
  product?: Iterable<string>;
  /** The step shown from now on, where its number has changed. */
  step?: number | null;
  /** Another guide for the reader and no change to this one: nothing is shown until the next `show`, and the camera begins anew. */
  anew?: boolean;
}

/** Seconds for a picture from which on turning the model feels slow, and the share of the pixels it then has each way. */
const SLOW = 0.03;
const COARSE = 0.6;
/** The browser gives no 3D drawing: it has none, or it is switched off. */
export class NoPicture extends Error {}
const renderer = (): WebGLRenderer => {
  try {
    return new WebGLRenderer({ antialias: true, alpha: true });
  } catch (e) {
    throw new NoPicture(e instanceof Error ? e.message : String(e), { cause: e });
  }
};
export class Stage {
  private renderer = renderer();
  private scene = new Scene();
  private camera = new PerspectiveCamera(20, 1, 1, 10000);
  private framing: CameraStage;
  private arrows!: ArrowStage;
  private sun = new DirectionalLight("#fff6e8", 3.4);
  private ground = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: 0.16 }));
  private parts: DrawnParts;
  private glowing: MeshBasicMaterial;
  /** The lines round what a step brings, where the guide asks for it, and round what is marked; how much of the first is there after a change of the step. */
  private outline: OutlineStage | null = null;
  private outlined = 1;
  private edges = new LineBasicMaterial({ transparent: true, opacity: 0.3 });
  /** Where a cue is seen from, where the drawing has found that out itself: close to the glue, or to the ends of cables. */
  private looks = new Map<Cue, View>();
  private viewOf = (cue: Cue): View => this.looks.get(cue) ?? cue.view;
  /** The side each part is put on from, as a place there. */
  private sides!: Map<string, Vector3>;
  private stale = true;
  /** Only the reader's view has changed: shadows stay as they are. */
  private moved = false;
  /** Pictures in a row that took long while the reader turned; from a few on they are drawn with fewer pixels until the hand rests. */
  private slow = 0;
  private rested = 0;
  private sharp = 1;
  private glue!: GlueStage;
  private cuts!: CutStage;
  private wires!: WireStage;
  private portraits!: Portraits;
  private moments: Moments | null = null;
  /** What the page around the picture puts into it, handles for instance. It is in no picture, sheet or film; who puts something there also disposes of it, and calls `redraw` after a change. */
  readonly layer = new Group();
  private marked: string[] = [];
  /** The same as single parts, for the line round them. */
  private ringed: ReadonlySet<string> = NONE;
  private frame: Frame | null = null;
  private now = new Map<string, Stand>();
  /** Called after every drawing, when the camera has moved too. */
  drawn: (over: Overlay) => void = () => {};
  /** Set by who wants to know what is drawn, not to see it: it is called in place of the drawing, as often as that changes. */
  watch: ((seen: Seen) => void) | null = null;
  /** Called when `scale` has changed. */
  framed: () => void = () => {};
  /** The model's radius; every size of the drawing goes by it. */
  private size: number;

  /** The guide that is shown, worked out: its steps with their times. */
  timeline!: Timeline;
  private guide!: Guide;
  private loaded: ReadonlyMap<string, LoadedPart>;
  private accent: string;
  private calm: boolean;
  private room: () => Room;
  private beyond: Edges | null;

  constructor(
    private host: HTMLElement,
    options: StageOptions,
  ) {
    const { parts, plan, accent, ink, calm, ratio } = options;
    this.loaded = parts;
    this.accent = accent;
    this.calm = calm;
    this.room = options.room ?? (() => NO_ROOM);
    this.beyond = options.beyond ?? null;
    this.sharp = ratio ?? Math.min(devicePixelRatio, 2);
    this.renderer.setPixelRatio(this.sharp);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // `tick` says when
    this.renderer.domElement.addEventListener("webglcontextrestored", this.restored);
    host.prepend(this.renderer.domElement);
    this.glowing = outline(accent);
    this.edges.color.set(ink);
    this.parts = new DrawnParts(this.scene, this.edges, this.glowing);
    for (const [name, p] of parts) {
      this.parts.draw(name, p);
    }
    this.size = radius([...this.parts.values()].map((p) => p.box));
    this.framing = new CameraStage(
      this.camera,
      this.renderer.domElement,
      host,
      plan.timeline,
      this.parts,
      this.size,
      calm,
      {
        room: this.room,
        foot: (step) => (step === this.timeline.end?.step && !this.frame?.opening ? (options.foot ?? 0) : 0),
        frame: () => this.frame,
        visible: (step) => this.visible(step),
        poses: (step, time) => this.poses(step, time),
        cables: () => this.wires.strung,
        viewOf: (cue) => this.viewOf(cue),
        light: (floor, around) => this.light(floor, around),
        moved: () => {
          this.moved = true;
        },
        released: () => {
          this.arrows.forget();
          this.stale = true;
        },
        framed: () => this.framed(),
      },
      this.beyond !== null,
      options.card,
    );
    this.take(plan, options.product);
    const s = this.sun.shadow;
    this.sun.castShadow = true;
    s.mapSize.set(2048, 2048);
    s.radius = 6;
    s.bias = -0.0006;
    s.normalBias = this.size * 0.004;
    const rim = new DirectionalLight("#dfe9ff", 1.1);
    rim.position.set(-2, 2.6, 1.6);
    const sky = new HemisphereLight("#ffffff", "#cfc7ba", 2.9);
    // Up is z here: by itself the light would come from the back.
    sky.position.set(0, 0, 1);
    this.ground.scale.setScalar(this.size * 60);
    this.ground.receiveShadow = true;
    this.scene.add(sky, this.sun, this.sun.target, rim, this.ground, this.layer);
  }

  /** Makes everything that goes by the guide. The parts, the light and the camera do not. */
  private take({ guide, timeline, glues, cuts }: Planned, product?: Iterable<string>): void {
    const { parts, size, scene, host, camera } = this;
    this.guide = guide;
    this.timeline = timeline;
    this.product = [...(product ?? productOf(guide, parts.keys()))];
    this.sides = new Map(
      [...timeline.apart()].map(([n, m]) => {
        const said = guide.parts?.[n]?.explode;
        return [n, said ? new Vector3(...said) : new Vector3().setFromMatrixPosition(m)];
      }),
    );
    this.glue = new GlueStage(timeline, parts, glues, size, scene, host, camera, this.looks);
    this.cuts = new CutStage(timeline, parts, cuts, size, host, camera, this.looks, this.accent);
    this.wires = new WireStage(timeline, parts, size);
    this.wires.recolor(this.accent, this.edges.color);
    const one = guide.outline === "new";
    this.arrows = new ArrowStage(timeline, parts, size, scene, camera, host, this.framing, this.wires, this.room, one);
    this.portraits = new Portraits(this.renderer, parts, this.wires, timeline, this.edges);
    scene.add(this.wires.group, this.glue.group, this.cuts.group);
  }

  /**
   * Shows another guide for the parts that are loaded, or this one after a change. The moment stays, and the camera
   * stays where it is, whatever the reader has turned: `home` goes to the view the step has now.
   */
  update(plan: Planned, { product, step = this.frame?.step ?? null, anew = false }: Change = {}): void {
    const old = this.frame;
    this.whole();
    this.parts.reset((n) => plan.guide.parts?.[n]?.color ?? this.loaded.get(n)!.color);
    for (const own of [this.glue, this.cuts, this.wires]) {
      this.scene.remove(own.group);
      own.dispose();
    }
    this.looks.clear();
    this.tables.clear();
    this.framing.update(plan.timeline);
    this.take(plan, product);
    this.frame = null;
    this.now = new Map();
    this.stale = true;
    if (anew) {
      this.marked = [];
      this.framing.forget();
    } else if (old) {
      const at = step === null ? null : Math.min(step, plan.timeline.steps.length - 1);
      const time = at === null ? 0 : Math.min(old.time, plan.timeline.steps[at]!.length);
      this.show({ ...old, step: at, time }, true, true);
    }
  }

  private poses(
    step: number | null,
    time: number,
    tableOf = (step: number | null) => this.tableOf(step),
  ): Map<string, Stand> {
    if (this.onTable(step)) {
      return tableOf(step).places;
    }
    if (step === null) {
      return this.timeline.matrices(this.timeline.end!.step, Infinity);
    }
    const end = this.timeline.end;
    const home = this.timeline.matrices(step, time);
    if (end?.step !== step || time >= TOGETHER) {
      return home;
    }
    end.pieces.forEach((piece, i) => {
      for (const n of piece) {
        const share = shareAt(time, i, end.pieces.length);
        home.set(
          n,
          tableOf(null).between(
            n,
            share,
            home.get(n)!,
            this.above(n, i),
            share > 0 && share < 1 ? this.timeline.shaped(n, share) : null,
          ),
        );
      }
    });
    return home;
  }
  /** A place over a part's own, on the side it is put on from. The first one has nothing it could run into. */
  private above(name: string, i: number): Vector3 {
    const v = this.sides.get(name)!.clone().multiplyScalar(0.84);
    v.z = Math.max(v.z, 0) + (i ? 0.35 * this.size : 0);
    return v;
  }
  private visible = (step: number | null): Iterable<string> =>
    step !== null ? this.timeline.steps[step]!.visible : this.frame?.built ? this.standing : this.product;
  /** The product as it stands in the end, with the ways that are taken. */
  private get standing(): string[] {
    const last = this.timeline.steps.at(-1)?.visible;
    return this.product.filter((n) => last?.has(n));
  }
  /** The parts of the first page; whoever makes the stage leaves out what is not the product's. */
  private product: string[] = [];
  /** Whether the parts lie on the table: on the first page until something is built, and where a chapter begins. */
  private onTable(step: number | null): boolean {
    return step === null
      ? !this.frame?.built
      : this.timeline.steps[step]!.mark === "start" && this.timeline.steps[step]!.like === null;
  }
  private tables = new Map<number | null, Table>();
  /** The parts of a page on the table, laid out when they are first asked for. */
  private tableAt(step: number | null): Table {
    let own = this.tables.get(step);
    if (!own) {
      this.tables.set(step, (own = this.lay(step)));
    }
    return own;
  }
  /** The same, and the drawn parts lie there from now on. */
  private tableOf(step: number | null): Table {
    const own = this.tableAt(step);
    if (this.parts.laid && this.parts.laid !== own) {
      for (const [n, p] of this.parts) {
        this.parts.spread(n, p, 0);
      }
    }
    return (this.parts.laid = own);
  }
  private lay(step: number | null): Table {
    const { end } = this.timeline;
    const left = new Set(step === null ? [...this.product, ...(end?.pieces.flat() ?? [])] : this.visible(step));
    const pieces: string[][] = [];
    const downs = new Map<string[], Vector3>();
    for (const name of this.timeline.pieces()) {
      const own = this.timeline.members(name).filter((n) => left.has(n));
      if (own.length) {
        pieces.push(own);
        const down = this.timeline.down(name, own);
        if (down) {
          downs.set(own, new Vector3(...down));
        }
      }
      for (const n of own) {
        left.delete(n);
      }
    }
    // In the order of the steps; what a step only shows is there before what it moves.
    const order = [
      ...new Set(
        this.timeline.steps.flatMap((s) => {
          const moved = new Set(s.runs.flatMap((r) => r.ways.flatMap((w) => this.timeline.members(w.what))));
          return s.ahead ? [] : [...[...s.visible].filter((n) => !moved.has(n)), ...moved];
        }),
      ),
    ];
    const turnOf = (piece: string[]) => Math.min(...piece.map((n) => order.indexOf(n)));
    pieces.sort((a, b) => turnOf(a) - turnOf(b));
    const stands = this.timeline.matrices(end?.step ?? 0, Infinity);
    const all = this.parts.bounds(pieces.flat(), stands);
    const middle = all
      .getCenter(new Vector3())
      .setZ(pieces.length ? this.parts.lowest(pieces.flat(), stands) : all.min.z);
    const { clientWidth: w, clientHeight } = this.host;
    const { top, bottom } = this.room();
    const h = clientHeight - top - bottom;
    const loose = pieces.map((own) => ({
      down: downs.get(own),
      parts: own.map((name) => {
        const p = this.parts.get(name)!;
        const bent = this.timeline.shaped(name, 0);
        const points = p.shapes[1]!.points;
        return {
          name,
          bent,
          points: bent ? this.parts.shapeOf(p, bent) : points,
          index: p.glow.geometry.index?.array,
          color: p.mesh.material.color.getHexString(),
          shells: shells(p.glow.geometry),
        };
      }),
    }));
    const made = new Table(loose, MathUtils.clamp(h ? w / h : 1.6, 0.8, 2.2), middle);
    for (const n of this.parts.keys()) {
      if (!made.places.has(n)) {
        made.places.set(n, new Stand());
      }
    }
    return made;
  }
  private coming = new Map<string, number>();
  /** What the last step had and this one has not: it fades out where it stood. */
  private going = new Map<string, { t: number; at: Stand }>();
  private whole(): void {
    this.outlined = 1;
    for (const n of [...this.coming.keys(), ...this.going.keys()]) {
      this.parts.get(n)!.there = 1;
    }
    this.coming.clear();
    this.going.clear();
  }
  /** Pixels for a unit of the model where the camera looks, as this picture would frame it alone; `framed` tells when that has changed. */
  get scale(): number {
    return this.framing.scale;
  }
  /** How far the drawn parts reach over the edge of the free picture, the slider's room left out, in shares of it; 0 is all inside. */
  overflow(): number {
    return this.framing.overflow();
  }
  /** Ends every fading and flight: the picture is the one that stays. */
  settle(): void {
    this.whole();
    if (this.framing.flying) {
      this.framing.land();
      this.tick(0);
    }
    if (this.frame) {
      this.show(this.frame);
    }
  }

  /** Stands still at a moment of a step: no flight and no fading goes on from there. With `stay` the camera is left where it is, also where the step has another view. */
  hold(step: number | null, time: number, stay = false): void {
    if (stay) {
      this.framing.stop();
    }
    this.show({ step, time }, true, stay);
    if (this.framing.flying) {
      this.framing.land();
      this.framing.advance(0);
    }
  }
  /** Marks parts and groups, and no others, until it is called again. */
  mark(names: Iterable<string>): void {
    const own = [...names];
    if (own.length || this.marked.length) {
      this.marked = own;
      if (this.frame) {
        this.show(this.frame);
      }
    }
  }
  /** Every part at a moment of a step, worked out without showing it; at its end where no time is given. `null` is the first page. */
  state(step: number | null, time = Infinity): Map<string, PartState> {
    let table: Table | null = null;
    const poses = this.poses(step, time, (s) => (table = this.tableAt(s)));
    const shown = new Set(this.visible(step));
    const through = new Set(this.through(step));
    return new Map(
      [...this.parts.keys()].map((n) => [
        n,
        {
          matrix: poses.get(n)!.clone(),
          box: this.parts.bounds([n], poses, table),
          shown: shown.has(n),
          through: through.has(n),
        },
      ]),
    );
  }
  /** Where a place in the model is in the window, in pixels as a pointer event has them. */
  project(point: Vector3): Spot {
    return this.framing.project(point);
  }
  /** The view the picture is seen from now, to be written into the guide; null while nothing is shown. */
  seen(): View | null {
    return this.framing.seen();
  }
  /** What a point of the window looks along; to find what the pointer is on in the `layer`. */
  ray(x: number, y: number): Raycaster {
    return this.framing.ray(x, y);
  }
  /** Whether the reader's pointer, finger and wheel turn the picture; `nudge` and `home` always do. */
  turning(on: boolean): void {
    this.framing.turning(on);
  }
  /** Whether the browser has taken the drawing away. It may give it back, and then the next tick draws. */
  get lost(): boolean {
    return this.renderer.getContext().isContextLost();
  }
  private restored = (): void => this.redraw();
  /** The next tick draws, though nothing the stage knows of has changed. */
  redraw(): void {
    this.stale = true;
  }

  /** Sets a moment; the next tick draws it. `cut` goes there at once, `stay` leaves the camera where it is. */
  show(frame: Frame, cut = false, stay = false): void {
    const old = this.frame;
    const end = this.timeline.end?.step === frame.step ? this.timeline.end : null;
    this.frame = frame;
    if (!this.onTable(frame.step) && !end) {
      for (const [n, p] of this.parts) {
        this.parts.spread(n, p, 0);
      }
    }
    const layings = this.glue.of(frame.step);
    this.cuts.of(frame.step);
    if (frame.step !== null && this.wires.any) {
      this.wires.frame(frame.step, this.looks);
      this.scene.updateMatrixWorld(true);
    }
    const was = this.now;
    const had = old && old.step !== frame.step && !cut && !this.calm ? new Set(this.visible(old.step)) : null;
    const plan = frame.step === null ? null : this.timeline.steps[frame.step]!;
    const poses = this.poses(frame.step, frame.time);
    const seen = new Set(this.visible(frame.step));
    const through = new Set(this.through(frame.step));
    this.now = poses;
    if (cut || old?.step !== frame.step) {
      this.whole();
      this.outlined = had && this.brought(frame.step).size ? 0 : 1;
    }
    // From one step to the next nothing jumps through the picture: what is new, or somewhere else, appears where it is.
    if (had) {
      for (const n of had) {
        if (!seen.has(n)) {
          this.going.set(n, { t: 0, at: was.get(n)! });
        }
      }
    }
    if (had) {
      for (const n of seen) {
        if (!had.has(n) || !same(was.get(n)!, poses.get(n)!)) {
          this.coming.set(n, 0);
          this.parts.get(n)!.there = 0;
        }
      }
    }
    const brought = this.brought(frame.step);
    const active = plan && Timeline.active(plan, frame.time);
    const hot = new Set(active?.ways.flatMap((w) => this.timeline.members(w.what)) ?? []);
    const marked = (this.ringed = new Set(this.marked.flatMap((n) => this.timeline.members(n))));
    const flash =
      active?.move.end === "click" && frame.time >= active.to ? Math.max(0, 1 - (frame.time - active.to) / 0.35) : 0;
    // Once all is together the product lights up, and then what shows it in use comes.
    const lit =
      end && !this.calm && !frame.opening && frame.time >= TOGETHER - 0.1 && frame.time < TOGETHER + LIT
        ? 1 - Math.max(0, frame.time - TOGETHER) / LIT
        : plan?.mark === "end" && !this.calm
          ? Math.max(0, 1 - frame.time / LIT)
          : 0;
    for (const [n, p] of this.parts) {
      const added = end?.added.has(n) ?? false;
      const around = end?.around.has(n) ?? false;
      const on = hot.has(n) || marked.has(n) || (lit > 0 && !added && !around && (!plan?.near || plan.near.has(n)));
      const gone = this.going.get(n);
      const at = gone?.at ?? poses.get(n)!;
      if (gone) {
        p.there = 1 - gone.t;
      }
      p.mesh.visible = seen.has(n) || gone !== undefined;
      this.parts.bend(p, at.bent);
      this.parts.spread(n, p, at.spread);
      p.mesh.matrix.copy(at);
      // One line is enough: those of the outline go round several parts as one, and stay when these are there.
      p.glow.visible = on && !brought.has(n) && !marked.has(n);
      p.mesh.material.emissive.set(on ? this.accent : "#000000");
      p.mesh.material.emissiveIntensity = on ? 0.035 + 0.5 * flash + 0.3 * lit : 0;
      p.clear = added ? MathUtils.smoothstep(frame.time, ADDED.from, ADDED.from + ADDED.each) : 1;
      for (const {
        run: { glue },
        aside,
      } of layings) {
        if (glue && aside.has(n)) {
          p.clear = Math.min(
            p.clear,
            Math.max(
              1 - MathUtils.smoothstep(frame.time, glue.from - 0.55, glue.from - 0.2),
              MathUtils.smoothstep(frame.time, glue.to + 0.3, glue.to + 0.7),
            ),
          );
        }
      }
      for (const run of plan?.runs ?? []) {
        if (run.waste && this.wayHas(run, n)) {
          p.clear = Math.min(p.clear, 1 - MathUtils.smoothstep(frame.time, (run.from + run.to) / 2, run.to));
        }
      }
      this.parts.shade(p, through.has(n));
    }
    this.cuts.join(frame.step, frame.time, poses, seen);
    if (frame.step === null && frame.built) {
      this.wires.show(this.timeline.end!.step, Infinity, poses, frame.built);
    } else {
      this.wires.show(
        (end && frame.time < TOGETHER) || this.onTable(frame.step) ? null : (plan!.like ?? frame.step),
        frame.time,
        poses,
      );
    }
    this.wires.fade(frame.opening?.cables ?? 1);
    const cue = plan?.cues.findLast((c) => frame.time >= c.from);
    // The opening ends at the table, so the ground and the sun are the table's from its first picture on.
    const view = cue && !frame.opening ? this.viewOf(cue) : frame.built ? CONTENTS : TABLE;
    this.framing.look(frame.step, view, cut, stay);
    this.framing.goRound();
    this.stale = true;
  }
  /** The ground lies under what the step shows, the sun and its shadow cover it. */
  private light(floor: number, around: Sphere): void {
    this.ground.position.z = floor - this.size * 0.0005;
    this.sun.position
      .copy(SUN)
      .multiplyScalar(around.radius * 2)
      .add(around.center);
    this.sun.target.position.copy(around.center);
    const r = around.radius * 1.5;
    const c = this.sun.shadow.camera;
    Object.assign(c, { left: -r, right: r, top: r, bottom: -r, near: around.radius * 0.1, far: around.radius * 8 });
    c.updateProjectionMatrix();
  }
  /** At the end one can see the back of the wall that the product hangs on: what stands between it and the camera fades, whether the picture turns by itself or the reader turns it. */
  private uncover(): void {
    const { end } = this.timeline;
    if (!this.frame || !end?.around.size || this.frame.step !== end.step) {
      return;
    }
    const { around, pieces } = end;
    const come = this.calm
      ? Number(this.frame.time > LOOK_UP)
      : MathUtils.smoothstep(this.frame.time, LOOK_UP, LOOK_UP + 0.7);
    const whole = this.parts.bounds(pieces.flat(), this.now);
    const middle = whole.getCenter(new Vector3());
    const away = this.camera.position.clone().sub(middle).setZ(0).normalize();
    const through = new Set(this.through(this.frame.step));
    for (const name of around) {
      const box = this.parts.bounds([name], this.now);
      const p = this.parts.get(name)!;
      // The side it is on, if the product is wholly beside it there; what is under or over the product hides nothing.
      const side = (["x", "y"] as const).flatMap((axis) =>
        small(box, whole, axis)
          ? []
          : box.min[axis] >= middle[axis]
            ? [away[axis]]
            : box.max[axis] <= middle[axis]
              ? [-away[axis]]
              : [],
      );
      p.clear = come * (side.length ? 1 - MathUtils.smoothstep(Math.min(...side), 0.05, 0.4) : 1);
      p.mesh.visible = true;
      this.parts.shade(p, through.has(name));
    }
  }
  /** What the line goes round in a step: nothing, unless the guide asks for it. */
  private brought(step: number | null): ReadonlySet<string> {
    return step !== null && this.guide.outline === "new" ? this.timeline.brought(step) : NONE;
  }
  private through = (step: number | null): string[] =>
    step === null
      ? this.frame?.built
        ? this.standing.filter((n) => !this.frame!.built!.parts.has(n))
        : []
      : (
          (step === this.timeline.end?.step ? this.guide.finish?.through : this.guide.steps[step]!.through) ?? []
        ).flatMap((n) => this.timeline.members(n));

  /** Where the words stand now. */
  private overlay(): Overlay {
    const { step, time } = this.frame!;
    const seen = (name: string) => this.timeline.members(name).filter((n) => visible.has(n));
    this.camera.updateMatrixWorld();
    const spot = (p: Vector3): Spot => this.framing.share(p);
    if (step === null) {
      return {
        glue: null,
        cut: null,
        end: null,
        doing: null,
        round: null,
        arrows: [],
        marks: [],
        still: [],
        wires: this.wires.words(spot),
      };
    }
    const { runs, visible } = this.timeline.steps[step]!;
    const middle = (name: string) => this.parts.bounds(this.timeline.members(name), this.now).getCenter(new Vector3());
    const ended = runs.find((r) => r.move.end && !r.round?.index && time >= r.to - 0.02 && time < r.to + r.still);
    const going = runs.find((r) => time >= r.from && time < r.to && r.ways.length);
    const stretch = going?.ways[0]?.stretches.find((s) => time < going.from + s.to);
    let doing: Overlay["doing"] = null;
    const frame = (points: Vector3[]): Rect => {
      const on = points.map(spot);
      const x = on.map((p) => p.x);
      const y = on.map((p) => p.y);
      return { left: Math.min(...x), top: Math.min(...y), right: Math.max(...x), bottom: Math.max(...y) };
    };
    const room = (names: Iterable<string>, poses: Map<string, Stand>): Rect => {
      const b = this.parts.bounds(names, poses);
      return frame(
        [0, 1, 2, 3, 4, 5, 6, 7].map(
          (i) => new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z),
        ),
      );
    };
    const rooms = (run: Run, poses: Map<string, Stand>): Rect[] =>
      run.ways.map((w) => room(this.timeline.members(w.what), poses));
    const members = (run?: Run) => new Set(run?.ways.flatMap((w) => this.timeline.members(w.what)));
    const moving = members(ended ?? going);
    const tips = this.arrows.signs.flatMap((a) =>
      a.filter((_, i) => i % 3 === 0 || i === a.length - 1).map((p) => spot(p.clone())),
    );
    const set = runs.findLast(
      (r) =>
        r.round?.index === 0 &&
        time >= (r.glue?.to ?? r.from - 0.3) &&
        time < r.round.all.at(-1)!.to + (this.frame!.still ? 0 : 0.7),
    )?.round?.all;
    const round = set ? { now: Math.max(1, set.filter((r) => time >= r.from).length), of: set.length } : null;
    // The word is told once, with the first of equal parts.
    if (going && stretch?.do && !going.round?.index) {
      const box = this.parts.bounds(this.timeline.members(going.ways[0]!.what), this.now);
      const turn = angle(stretch);
      const axis = facing(axisOf(stretch), this.timeline.carrier(step, time, going.ways[0]!.what));
      const along = this.camera.position.clone().sub(box.getCenter(new Vector3())).normalize().dot(axis);
      const round = Math.abs(turn) < TURN || Math.abs(along) < 0.15 ? 0 : -Math.sign(turn * along);
      // What is still to come: where the part has been is free again.
      const now = Math.max(stretch.from, time - going.from);
      const own = members(going);
      const moments = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) =>
        rooms(going, this.timeline.matrices(step, going.from + now + ((stretch.to - now) * i) / 8, own)),
      );
      doing = { stretch, round, rooms: [rooms(going, this.now), ...moments], tips };
    }
    const side = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const high = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const hand = this.glue.bottle;
    const bottle = hand
      ? hand.stops.map(({ at, d }) => [
          frame([
            at.clone(),
            ...[side, high].flatMap((e) =>
              [-0.19, 0.19].map((k) =>
                at
                  .clone()
                  .addScaledVector(d, 0.92 * hand.long)
                  .addScaledVector(e, k * hand.long),
              ),
            ),
          ]),
        ])
      : null;
    return {
      glue: hand &&
        bottle && { kind: hand.kind, count: hand.count, rooms: bottle, tips: hand.drops.map((p) => spot(p.clone())) },
      cut: this.cuts.knife && {
        rooms: this.cuts.knife.rooms.map((points) => [frame(points)]),
        tips: this.cuts.knife.tips.map((p) => spot(p.clone())),
      },
      arrows: this.arrows.signs.map((a) => a.map((p) => spot(p.clone()))),
      end: ended ? { run: ended, rooms: [rooms(ended, this.now)], tips } : null,
      doing,
      round,
      still: moving.size ? [...visible].filter((n) => !moving.has(n)).map((n) => room([n], this.now)) : [],
      marks: (this.guide.steps[step]?.marks ?? []).map((m) => {
        const own = seen(m.on);
        return own.length
          ? spot(m.at ? new Vector3(...m.at).applyMatrix4(this.now.get(own[0]!)!) : middle(m.on))
          : null;
      }),
      wires: this.wires.words(spot),
    };
  }

  /** Draws no larger than `most` pixels for a unit of the model. */
  atMost(most: number): void {
    if (this.framing.atMost(most)) {
      this.stale = true;
    }
  }

  /** Turns and tilts the camera by degrees and brings it nearer, for a reader who has no pointer. */
  nudge(turn: number, tilt: number, nearer = 1): void {
    this.framing.nudge(turn, tilt, nearer);
    this.arrows.forget();
    this.stale = true;
  }
  /** Moves the model across the picture, in shares of its height. */
  shift(right: number, up: number): void {
    this.framing.shift(right, up);
    this.arrows.forget();
    this.stale = true;
  }
  /** Steps back or comes nearer until all of the step fills the picture; the reader's own turn stays. */
  gather(): void {
    this.framing.gather();
    this.arrows.forget();
    this.stale = true;
  }
  /** Back to the view the page has. */
  home(): void {
    this.framing.home();
    this.arrows.forget();
    this.stale = true;
  }
  /** The reader now asks for less motion, or no longer does. */
  still(calm: boolean): void {
    this.calm = calm;
    this.framing.still(calm);
  }

  /** The colours of the page have changed, with its theme for instance. */
  recolor(accent: string, ink: string): void {
    this.edges.color.set(ink);
    this.wires.recolor(accent, this.edges.color);
    this.stale = true;
    if (accent === this.accent) {
      return;
    }
    this.accent = accent;
    this.glowing.color.set(accent);
    this.cuts.recolor(accent);
    this.outline?.recolor(accent);
    if (this.frame) {
      this.show(this.frame);
    }
  }

  get flying(): boolean {
    return this.framing.flying || this.coming.size + this.going.size > 0 || this.outlined < 1;
  }

  /** The picture as it is now, without the `layer`. The browser clears it after the running task. */
  picture(): HTMLCanvasElement {
    const { visible } = this.layer;
    this.layer.visible = false;
    if (this.renderer.getPixelRatio() < this.sharp) {
      this.renderer.setPixelRatio(this.sharp);
    }
    this.stale = true;
    this.tick(0);
    this.layer.visible = visible;
    this.stale = visible && this.layer.children.length > 0;
    return this.renderer.domElement;
  }

  /**
   * Parts alone, as they are when finished, filling a square of `size` pixels, seen from where most of their shape shows.
   * With `built` they stand as in the product, seen from the front, with the cables of these steps. What else lies far apart in the product, a pair of straps for instance, is laid side by side. Drawn in a corner of the stage's own canvas, which is drawn again before the browser shows it.
   */
  portrait(names: string[], size: number, built?: ReadonlySet<number>): HTMLCanvasElement {
    this.cuts.join(built ? this.timeline.end!.step : null, 0, null, new Set(names));
    try {
      return this.portraits.draw(names, size, this.now, built);
    } finally {
      this.scene.add(this.wires.group);
      if (this.frame) {
        this.show(this.frame);
      }
      this.tick(0);
    }
  }

  /**
   * All that a step shows as it begins, or as it ends, in a small picture. Both are seen from the same place, so that one
   * sees what the step does; `alone` fills the picture with this one. Drawn as a `portrait` is.
   */
  moment(step: number, end: boolean, width: number, height: number, alone = false): HTMLCanvasElement {
    this.moments ??= new Moments(this.renderer, this.parts, this.edges);
    const at = (time: number): Moment => ({
      poses: this.timeline.matrices(step, time),
      visible: [...this.timeline.steps[step]!.visible].filter(
        (n) => !(time && this.timeline.steps[step]!.runs.some((r) => r.waste && this.wayHas(r, n))),
      ),
      through: new Set(this.through(step)),
    });
    const both = [at(0), at(Infinity)];
    const now = both[Number(end)]!;
    try {
      this.renderer.shadowMap.autoUpdate = true;
      this.wires.show(step, end ? Infinity : 0, now.poses);
      this.cuts.join(step, end ? Infinity : 0, now.poses, new Set(now.visible));
      return this.moments.draw(
        now,
        alone ? [now] : both,
        this.timeline.steps[step]!.cues[0]!.view,
        this.wires,
        width,
        height,
      );
    } finally {
      this.renderer.shadowMap.autoUpdate = false;
      this.scene.add(this.wires.group);
      if (this.frame) {
        this.show(this.frame);
      }
      this.stale = true;
    }
  }

  private wayHas = (run: Run, name: string): boolean =>
    run.ways.some((w) => this.timeline.members(w.what).includes(name));

  /** Moves the camera on by `dt` seconds and renders when something changed. */
  tick(dt: number): void {
    if ((this.coming.size || this.going.size) && dt) {
      for (const [n, g] of this.going) {
        g.t += dt / 0.25;
        if (g.t >= 1) {
          this.going.delete(n);
          this.parts.get(n)!.there = 1;
        }
      }
      for (const [n, t] of this.coming) {
        const p = this.parts.get(n)!;
        const k = Math.min(1, t + dt / 0.4);
        p.there = ease(k);
        if (k === 1) {
          this.coming.delete(n);
        } else {
          this.coming.set(n, k);
        }
      }
      if (this.frame) {
        this.show(this.frame);
      }
    }
    if (this.outlined < 1 && dt) {
      this.outlined = Math.min(1, this.outlined + dt / 0.4);
      this.stale = true;
    }
    if (this.framing.advance(dt)) {
      this.stale = true;
    }
    this.framing.swing(dt);
    this.pace(dt);
    if (this.stale || this.moved) {
      // At the end the walls round the product fade as the reader turns it, and their shadows with them.
      const fades = this.frame?.step === this.timeline.end?.step && Boolean(this.timeline.end?.around.size);
      this.renderer.shadowMap.needsUpdate = this.stale || fades;
      const opening = this.frame?.opening;
      const back = opening ? this.framing.open(opening, this.beyond?.top ?? 0) : this.framing.aside();
      this.uncover();
      if (this.frame) {
        this.arrows.find(this.frame, this.now, new Set(this.through(this.frame.step)));
      }
      const at = this.frame?.step ?? null;
      const time = this.frame?.time ?? 0;
      const sight = new Sight(this.camera, this.host.clientWidth, this.host.clientHeight);
      this.glue.draw(at, time, this.now, sight);
      this.glue.placeBottle(at, time, this.now, sight);
      this.cuts.draw(at, time, sight);
      this.camera.updateMatrixWorld();
      this.wires.name(this.camera);
      this.widen();
      if (this.watch) {
        this.watch({ parts: this.parts, camera: this.camera, far: this.framing.off });
      } else {
        this.renderer.render(this.scene, this.camera);
      }
      const brought = this.brought(at);
      if (!this.watch && brought.size + this.ringed.size) {
        this.outline ??= new OutlineStage(this.parts, this.accent);
        const room = this.parts.bounds([...brought, ...this.ringed], this.now);
        const lines = { brought, there: ease(this.outlined), marked: this.ringed, room };
        this.outline.draw(this.renderer, this.camera, lines);
      }
      if (this.beyond) {
        this.framing.clearRoom(at);
      }
      this.stale = this.moved = false;
      if (this.frame) {
        this.drawn(this.overlay());
      }
      back();
    }
  }

  /** Where turning the model is slow, it is drawn with fewer pixels until the hand has rested for a moment. */
  private pace(dt: number): void {
    if (!dt) {
      return;
    }
    const coarse = this.renderer.getPixelRatio() < this.sharp;
    if (this.moved) {
      this.rested = 0;
      this.slow = dt > SLOW ? this.slow + 1 : 0;
      if (!coarse && this.slow > 3) {
        this.renderer.setPixelRatio(this.sharp * COARSE);
      }
    } else if (coarse) {
      this.rested += dt;
      if (this.rested > 0.2) {
        this.slow = 0;
        this.renderer.setPixelRatio(this.sharp);
        this.moved = true;
      }
    }
  }
  /** Lets the camera see what lies beyond the host too, for as long as it draws. Arrows and words go by the host alone. */
  private widen(): void {
    if (this.beyond) {
      const { clientWidth: w, clientHeight: h } = this.host;
      const { top, right, bottom, left } = this.beyond;
      const { x, y } = this.framing.moved;
      const room = this.framing.room(this.frame?.step ?? null);
      const free = h - room.top - room.bottom;
      this.camera.setViewOffset(w, free, -left - x, -top - room.top - y, w + left + right, h + top + bottom);
    }
  }
  private drawnAt = "";
  resize(stay = false): void {
    const { clientWidth: w, clientHeight: h } = this.host;
    const room = this.room();
    const size = `${w} ${h} ${room.top} ${room.bottom}`;
    if (!w || !h || size === this.drawnAt) {
      return;
    }
    this.drawnAt = size;
    this.arrows.forget();
    const { top, right, bottom, left } = this.beyond ?? { top: 0, right: 0, bottom: 0, left: 0 };
    this.renderer.setSize(w + left + right, h + top + bottom);
    this.framing.reframe(stay);
    this.stale = true;
  }

  /** All parts under a point of the window, the nearest first. */
  partsAt(x: number, y: number): string[] {
    const seen = [...this.parts.values()].filter((p) => p.mesh.visible).map((p) => p.mesh);
    return [
      ...new Set(
        this.ray(x, y)
          .intersectObjects(seen, false)
          .map((h) => h.object.name),
      ),
    ];
  }
  /** The part a reader means there: a see-through one only where nothing stands behind it. */
  at(x: number, y: number): string | null {
    const all = this.partsAt(x, y);
    return all.find((n) => !this.parts.get(n)!.mesh.material.transparent) ?? all[0] ?? null;
  }

  dispose(): void {
    this.outline?.dispose();
    this.glue.dispose();
    this.cuts.dispose();
    this.wires.dispose();
    this.scene.remove(this.layer);
    this.scene.traverse((o) => {
      if (o instanceof Mesh || o instanceof LineSegments) {
        o.geometry.dispose();
        (o.material as MeshBasicMaterial).dispose();
      }
    });
    this.moments?.dispose();
    this.framing.dispose();
    this.sun.dispose();
    this.renderer.domElement.removeEventListener("webglcontextrestored", this.restored);
    this.renderer.dispose();
    if (!this.lost) {
      this.renderer.forceContextLoss();
    }
    this.renderer.domElement.remove();
  }
}

const NONE: ReadonlySet<string> = new Set();
const same = (a: Stand, b: Stand) =>
  a.bent?.a === b.bent?.a && a.elements.every((x, i) => Math.abs(x - b.elements[i]!) < 1e-3);

/** A moving part's outline: its hull a little larger, seen from inside, as wide on the screen at every distance. */
function outline(color: string): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ color, side: BackSide });
  m.onBeforeCompile = (x) => {
    x.vertexShader = x.vertexShader.replace(
      "#include <project_vertex>",
      "vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0); mvPosition.xyz += normalize(normalMatrix * normal) * -mvPosition.z * 0.0016; gl_Position = projectionMatrix * mvPosition; gl_Position.z += 0.004 * gl_Position.w;",
    );
  };
  return m;
}
