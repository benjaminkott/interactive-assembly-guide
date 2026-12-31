/** The camera: where it stands for a page, how it flies there, what the reader turns, and that words and buttons do not cover what matters. */
import { Box3, MathUtils, MOUSE, type PerspectiveCamera, Raycaster, Sphere, Spherical, Vector2, Vector3 } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ease, type Cue, Stand, type Timeline } from "./timeline.js";
import type { View } from "./format.js";
import { Sight } from "./arrow.js";
import { corners, looking, shadowOf, type Near } from "./layout.js";
import type { Rect } from "./beside.js";
import type { Room } from "./room.js";
import { TABLE, turnedBy } from "./ending.js";
import type { DrawnParts } from "./drawn-parts.js";

/** What the camera asks of the stage, and tells it. */
export interface Framed {
  /** What the page around the picture takes of it for its words and buttons. */
  room(): Room;
  /** Pixels at the lower edge that a page keeps free for other words. */
  foot(step: number | null): number;
  frame(): { step: number | null; time: number } | null;
  visible(step: number | null): Iterable<string>;
  poses(step: number | null, time: number): Map<string, Stand>;
  /** Points along the cables that are drawn now. */
  cables(): Vector3[];
  viewOf(cue: Cue): View;
  /** The camera looks at something else: how low it reaches, and the ball round it, for the ground and the sun. */
  light(floor: number, around: Sphere): void;
  /** The camera has moved by the reader's hand. */
  moved(): void;
  /** The reader has let go of it. */
  released(): void;
  /** `scale` has changed. */
  framed(): void;
}

/** A moment of a film's opening: the finished product turns beside its name, then the camera goes to the table. */
export interface Opening {
  /** Where the product and its shadow have to stay at first, in pixels of the host. It may lie above the host. */
  room: Rect;
  /** Words stand on the left of it, not above it. */
  beside: boolean;
  /** How far round the product is, from -1 to 1. */
  turn: number;
  /** How far the camera is on its way to the table, from 0 to 1. */
  away: number;
  /** How much is seen of the cables, from 0 to 1. They are gone before the parts they join fly apart. */
  cables: number;
}
/** Where the opening begins and ends. `shift` is how far the picture is moved in the host, in halves of it. */
interface Way {
  room: Rect;
  view: View;
  middle: Vector3;
  far: number;
  shift: { x: number; y: number };
  table: { middle: Vector3; far: number };
}
/** The product turns by so many degrees to each side of the view it has at the end. */
const SWAY = 13;

/** How many times further off a close-up may go to show the whole product. */
const STEP_BACK = 1.45;
/** Seconds in which the picture makes up for most of what the reader's hand is ahead. */
const FOLLOW = 0.04;
const turned = (v: Vector3) => new Vector3(v.x, v.z, -v.y);
const back = (v: Vector3) => new Vector3(v.x, -v.z, v.y);

export class CameraStage {
  private controls: OrbitControls;
  private fly: { t: number; from: Spherical; to: Spherical; start: Vector3; end: Vector3 } | null = null;
  private aimed: { step: number | null; view: View } | null = null;
  /** How far off the page's own view stands; what the zoom by keys goes by. */
  private far = 1;
  /** Pixels for a unit of the model where the camera looks, as this picture would frame it alone. */
  scale = 0;
  /** No more than this many, for pictures that are seen at one scale. */
  private most = Infinity;
  private round = 0;
  /** Where the page's own view looks. */
  private middle: Vector3 | null = null;

  constructor(
    private camera: PerspectiveCamera,
    canvas: HTMLElement,
    private host: HTMLElement,
    private timeline: Timeline,
    private parts: DrawnParts,
    private size: number,
    private calm: boolean,
    private stage: Framed,
    /** Nobody turns this picture, so what moves may not leave it: for a film. */
    private whole = false,
    /** A small picture on a card of a question: all of its step is in it at every moment, whatever the guide's zoom. */
    private card = false,
  ) {
    camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(camera, canvas);
    this.controls.enableDamping = !calm;
    // The right and the middle button move it, the left one with Shift or Ctrl, and two fingers.
    this.controls.mouseButtons.MIDDLE = MOUSE.PAN;
    canvas.addEventListener("mousedown", (e) => {
      if (e.button === 1) {
        e.preventDefault(); // the browser would begin to scroll by itself
      }
    });
    this.controls.addEventListener("start", () => {
      this.fly = null;
      if (this.middle) {
        this.controls.cursor.copy(this.middle);
        this.controls.maxTargetRadius = this.leash();
        // The camera's angle spans the free part of the picture only, and the model is to stay under the pointer.
        const { top, bottom } = this.room(this.aimed!.step);
        this.controls.panSpeed = host.clientHeight / (host.clientHeight - top - bottom);
      }
    });
    this.controls.addEventListener("change", () => stage.moved());
    this.controls.addEventListener("end", () => stage.released());
  }

  /** Another guide of the same parts: the camera and what the reader has turned stay. */
  update(timeline: Timeline): void {
    this.timeline = timeline;
  }
  /** As if nothing had been looked at yet: the next page is seen at once from its own view. */
  forget(): void {
    this.stop();
    this.aimed = null;
    this.round = this.scale = 0;
    this.most = Infinity;
  }
  /** Ends the flight where it is, and the swing after the reader's hand. */
  stop(): void {
    this.fly = null;
    const at = this.camera.position.clone();
    const target = this.controls.target.clone();
    this.controls.enableDamping = false;
    this.controls.update(); // takes what is left of the swing at once
    this.controls.enableDamping = !this.calm;
    this.camera.position.copy(at);
    this.controls.target.copy(target);
    this.camera.lookAt(target);
  }
  /** How far the reader may move the picture away from where the page looks, so that the model is never lost. */
  private leash(): number {
    return Math.max(this.size, this.far / 3, this.controls.target.distanceTo(this.middle!));
  }
  /** Whether the reader's pointer, finger and wheel turn the picture. */
  turning(on: boolean): void {
    if (!on) {
      this.stop();
    }
    this.controls.enabled = on;
  }

  /** A place in the picture, in shares of it. */
  share(point: Vector3): { x: number; y: number } {
    const p = point.clone().project(this.camera);
    return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
  }
  /** A place in the window, in the pixels a pointer event has. */
  project(point: Vector3): { x: number; y: number } {
    this.camera.updateMatrixWorld();
    const { x, y } = this.share(point);
    const r = this.host.getBoundingClientRect();
    return { x: r.left + x * r.width, y: r.top + y * r.height };
  }
  /** The other way round: what lies under a point of the window is on this ray. */
  ray(x: number, y: number): Raycaster {
    const r = this.host.getBoundingClientRect();
    const ray = new Raycaster();
    this.camera.updateMatrixWorld();
    ray.setFromCamera(new Vector2((2 * (x - r.left)) / r.width - 1, 1 - (2 * (y - r.top)) / r.height), this.camera);
    return ray;
  }

  /** The page's own view, whatever the reader has turned it to. */
  get view(): View | undefined {
    return this.aimed?.view;
  }
  /** Where it looks from now, by the reader's hand too, as a guide says it: from here the page is seen the same way. */
  seen(): View | null {
    if (!this.aimed) {
      return null;
    }
    const { on, zoom = 1 } = this.aimed.view;
    const at = this.camera.position.clone().sub(this.controls.target);
    const far = at.length();
    const nearer = Math.round(((zoom * this.far) / far) * 100) / 100;
    const degrees = (x: number) => Math.round(MathUtils.radToDeg(x)) + 0;
    return {
      turn: degrees(Math.atan2(at.x, -at.y)),
      tilt: degrees(Math.asin(MathUtils.clamp(at.z / far, -1, 1))),
      ...(on && { on }),
      // The hand hardly ever finds the same distance again.
      ...(Math.abs(nearer - 1) > 0.03 && { zoom: nearer }),
    };
  }
  /** How far the camera is from where it looks. */
  get off(): number {
    return this.camera.position.distanceTo(this.controls.target);
  }
  get flying(): boolean {
    return this.fly !== null;
  }
  /** The next move of the flight ends it. */
  land(): void {
    if (this.fly) {
      this.fly.t = 1;
    }
  }
  /** Moves the flight on by `dt` seconds; false when there is none. */
  advance(dt: number): boolean {
    if (!this.fly) {
      return false;
    }
    const f = this.fly;
    f.t = Math.min(1, f.t + dt / 1.1);
    const k = ease(f.t);
    this.controls.target.lerpVectors(f.start, f.end, k);
    this.camera.position
      .copy(
        back(
          new Vector3().setFromSpherical(
            new Spherical(
              MathUtils.lerp(f.from.radius, f.to.radius, k),
              MathUtils.lerp(f.from.phi, f.to.phi, k),
              MathUtils.lerp(f.from.theta, f.to.theta, k),
            ),
          ),
        ),
      )
      .add(this.controls.target);
    if (f.t === 1) {
      this.fly = null;
      this.goRound();
    }
    return true;
  }
  /** Follows the reader's hand. How closely goes by the time and not by the number of pictures: a slow computer lags no more than a fast one. */
  swing(dt: number): void {
    this.controls.dampingFactor = 1 - Math.exp(-dt / FOLLOW);
    this.controls.update();
  }
  dispose(): void {
    this.controls.dispose();
  }

  /** Looks at a page from a view; where that is what it does already, the reader's own turn is left alone. With `stay` the camera is not moved: only what goes by the view is set, for the ground, the sun and the way back. */
  look(step: number | null, view: View, cut: boolean, stay = false): void {
    if (this.aimed?.step === step && this.aimed.view === view) {
      return;
    }
    if (stay && this.aimed) {
      this.measure(step, view);
    } else {
      this.aim(step, view, cut || this.aimed === null);
    }
  }
  /** The picture has another size. With `stay` the reader's own turn and zoom are kept, as they lie to the page's own view. */
  reframe(stay = false): void {
    this.clearRoom(this.aimed?.step ?? null);
    if (this.aimed && this.middle && stay && !this.fly) {
      const { far, middle } = this;
      const { target } = this.controls;
      const off = this.camera.position.clone().sub(target);
      const to = this.measure(this.aimed.step, this.aimed.view);
      if (to) {
        target.add(to.middle).sub(middle);
        this.camera.position.copy(target).addScaledVector(off, this.far / far);
        this.camera.lookAt(target);
        if (to.changed) {
          this.stage.framed();
        }
      }
    } else if (this.aimed) {
      this.aim(this.aimed.step, this.aimed.view, true);
      this.goRound();
    }
  }
  /** Everything of the page is in the picture again, seen from the side the reader has turned it to. */
  gather(): void {
    const to = this.aimed && this.measure(this.aimed.step, this.aimed.view);
    if (to) {
      this.fly = null;
      const { target } = this.controls;
      const off = this.camera.position.clone().sub(target).normalize();
      target.copy(to.middle);
      this.camera.position.copy(target).addScaledVector(off, this.far);
      this.camera.lookAt(target);
      if (to.changed) {
        this.stage.framed();
      }
    }
  }
  /** Draws no larger than `most` pixels for a unit of the model; false when that was so already. */
  atMost(most: number): boolean {
    if (most === this.most) {
      return false;
    }
    this.most = most;
    if (this.aimed) {
      this.aim(this.aimed.step, this.aimed.view, this.fly === null);
      this.goRound();
    }
    return true;
  }
  /** Turns and tilts by degrees and comes nearer. */
  nudge(turn: number, tilt: number, nearer = 1): void {
    this.fly = null;
    const at = new Spherical().setFromVector3(turned(this.camera.position.clone().sub(this.controls.target)));
    const own = this.far;
    at.theta += MathUtils.degToRad(turn);
    at.phi = MathUtils.clamp(at.phi + MathUtils.degToRad(tilt), 0.02, Math.PI - 0.02);
    at.radius = MathUtils.clamp(at.radius / nearer, own / 4, own * 2.5);
    this.camera.position.copy(back(new Vector3().setFromSpherical(at))).add(this.controls.target);
    this.camera.lookAt(this.controls.target);
  }
  /** Moves the model across the picture, in shares of its height: to the right and up. */
  shift(right: number, up: number): void {
    if (!this.middle) {
      return;
    }
    this.fly = null;
    const { target } = this.controls;
    const most = this.leash();
    const off = this.camera.position.clone().sub(target);
    const tall = 2 * off.length() * Math.tan(MathUtils.degToRad(this.camera.fov / 2));
    this.camera.updateMatrixWorld();
    const [x, y] = [0, 1].map((i) => new Vector3().setFromMatrixColumn(this.camera.matrixWorld, i));
    target.addScaledVector(x!, -right * tall).addScaledVector(y!, -up * tall);
    target.sub(this.middle).clampLength(0, most).add(this.middle);
    this.camera.position.copy(target).add(off);
    this.camera.lookAt(target);
  }
  /** Back to the view the page has. */
  home(): void {
    if (this.aimed) {
      this.aim(this.aimed.step, this.aimed.view, false);
    }
  }
  still(calm: boolean): void {
    this.calm = calm;
    this.controls.enableDamping = !calm;
  }

  /** At the end the camera goes once round the product, from wherever the reader has turned it. */
  goRound(): void {
    const { end } = this.timeline;
    const frame = this.stage.frame();
    if (this.fly || !frame || !end || frame.step !== end.step) {
      return;
    }
    const to = this.calm ? 0 : turnedBy(frame.time, end.added.size > 0);
    const by = to - this.round;
    this.round = to;
    if (by) {
      const { target } = this.controls;
      this.camera.position.sub(target).applyAxisAngle(this.camera.up, by).add(target);
      this.camera.lookAt(target);
    }
  }
  /** The picture as it will be when the camera has arrived. */
  arriving(now: Sight): Sight {
    if (!this.fly) {
      return now;
    }
    const c = this.camera.clone();
    const f = this.fly;
    c.position.copy(back(new Vector3().setFromSpherical(f.to))).add(f.end);
    c.up.set(0, 0, 1);
    c.lookAt(f.end);
    return new Sight(c, now.width, now.height, now.taken);
  }

  /** How the table is seen whole. What lies there is wide and flat, a ball round it would leave the picture half empty. */
  private reach(names: string[], half: number): { middle: Vector3; far: number } {
    const points = names.flatMap((n) => corners(this.parts.bounds([n], this.parts.laid!.places)));
    const middle = this.centred(points, TABLE, 6 * this.size);
    return { middle, far: 1.06 * this.distance(points, TABLE, middle, half) };
  }
  /** How far from `middle` the camera has to stand for all the points to be in the picture. */
  private distance(points: Vector3[], view: View, middle: Vector3, half: number): number {
    const { right, up, eye } = looking(view);
    const tall = Math.tan(half);
    const wide = tall * this.camera.aspect;
    return Math.max(
      ...points.map((p) => {
        const d = p.clone().sub(middle);
        return d.dot(eye) + Math.max(Math.abs(d.dot(right)) / wide, Math.abs(d.dot(up)) / tall);
      }),
    );
  }

  /** Where the camera has to look for the points to lie in the middle of the picture, seen from about `far` away. */
  private centred(points: Vector3[], view: View, far: number): Vector3 {
    const { right, up, eye } = looking(view);
    const middle = new Box3().setFromPoints(points).getCenter(new Vector3());
    // What is nearer is seen larger, so the middle is found in a few rounds.
    for (let round = 0; round < 4; round++) {
      for (const side of [right, up]) {
        const seen = points.map((p) => {
          const d = p.clone().sub(middle);
          return d.dot(side) / (1 - d.dot(eye) / (1.4 * far));
        });
        middle.addScaledVector(side, (Math.min(...seen) + Math.max(...seen)) / 2);
      }
    }
    return middle;
  }

  /**
   * A close-up the player chose itself would often cut just a corner off the product. Where a few steps back
   * are enough to show all of what stands still, the camera takes them; else the close-up stays as it is.
   */
  private stepBack(step: number, view: Near, far: number, half: number): { middle: Vector3; far: number } {
    const { ball } = view;
    const { right, up } = looking(view);
    const plan = this.timeline.steps[step]!;
    const moving = new Set(plan.runs.flatMap((r) => r.ways.flatMap((w) => this.timeline.members(w.what))));
    const resting = this.parts.bounds(
      [...plan.visible].filter((n) => !moving.has(n)),
      this.stage.poses(step, 0),
    );
    if (resting.isEmpty()) {
      return { middle: ball.center, far };
    }
    const edges = [right, up].flatMap((d) =>
      [ball.radius, -ball.radius].map((r) => ball.center.clone().addScaledVector(d, r)),
    );
    const points = [...corners(resting), ...edges];
    const middle = this.centred(points, view, far);
    const whole = 1.05 * this.distance(points, view, middle, half);
    return whole <= STEP_BACK * far ? { middle, far: Math.max(far, whole) } : { middle: ball.center, far };
  }

  /**
   * The same view from far enough away for everything that moves while it is shown, and without a close-up for all that
   * the step shows. A guide's `zoom` is made for a wide picture; in a tall one it would cut off the sides.
   */
  private holding(
    step: number,
    view: View,
    fitted: { middle: Vector3; far: number },
    half: number,
    everything: boolean,
  ): { middle: Vector3; far: number } {
    const plan = this.timeline.steps[step]!;
    const points: Vector3[] = [];
    if (step === this.timeline.end?.step) {
      // The product turns once: it has to be in the picture from every side.
      const all = [...this.stage.visible(step)].flatMap((n) =>
        corners(this.parts.bounds([n], this.stage.poses(step, Infinity))),
      );
      const { middle } = fitted;
      const sides = Array.from({ length: 24 }, (_, i) => ({ ...view, turn: view.turn + 15 * i }));
      // Its shadow stays off the words below it.
      const floor = Math.min(...all.map((p) => p.z));
      const low = this.stage.foot(step) ? all.map((p) => shadowOf(p, floor)) : [];
      const tall = Math.tan(half);
      const far = sides.flatMap((v) => {
        const { up, eye } = looking(v);
        return [
          1.04 * this.distance(all, v, middle, half),
          ...low.map((p) => {
            const d = p.clone().sub(middle);
            return d.dot(eye) - d.dot(up) / tall;
          }),
        ];
      });
      return { middle, far: Math.max(fitted.far, ...far) };
    }
    const add = (names: Iterable<string>, poses: Map<string, Stand>) => {
      for (const n of names) {
        points.push(...corners(this.parts.bounds([n], poses)));
      }
    };
    const from = Math.max(0, plan.cues.find((c) => this.stage.viewOf(c) === view)?.from ?? 0);
    const to = plan.cues.find((c) => c.from > from)?.from ?? Infinity;
    if (everything && !("ball" in view)) {
      add(plan.visible, this.stage.poses(step, from));
    }
    for (const run of plan.runs.filter((r) => r.from < to && r.to > from)) {
      const moving = run.ways.flatMap((w) => this.timeline.members(w.what));
      for (let k = 0; k <= 8; k++) {
        const time = run.from + ((run.to - run.from) * k) / 8;
        if (time >= from && time <= to) {
          add(moving, this.stage.poses(step, time));
        }
      }
    }
    if (!points.length || 1.04 * this.distance(points, view, fitted.middle, half) <= fitted.far) {
      return fitted;
    }
    // What the close-up is about stays in the picture too.
    const { right, up } = looking(view);
    const reach = fitted.far * Math.sin(Math.min(half, Math.atan(Math.tan(half) * this.camera.aspect)));
    if (!everything || "ball" in view) {
      points.push(
        ...[right, up].flatMap((d) => [reach, -reach].map((r) => fitted.middle.clone().addScaledVector(d, 0.9 * r))),
      );
    }
    const middle = this.centred(points, view, fitted.far);
    return { middle, far: Math.max(fitted.far, 1.04 * this.distance(points, view, middle, half)) };
  }

  /** The step from the first moment to the last, as near as it goes in and in the middle. Where nothing moves, as it stands at the end. */
  private complete(step: number, view: View, half: number): { middle: Vector3; far: number } | null {
    const plan = this.timeline.steps[step]!;
    const names = view.on ? view.on.flatMap((n) => this.timeline.members(n)) : [...plan.visible];
    const points = names.flatMap((n) => corners(this.parts.bounds([n], this.stage.poses(step, Infinity))));
    for (const run of this.calm ? [] : plan.runs) {
      const moving = run.ways.flatMap((w) => this.timeline.members(w.what));
      for (let k = 0; k <= 16; k++) {
        const poses = this.stage.poses(step, run.from + ((run.to - run.from) * k) / 16);
        points.push(...moving.flatMap((n) => corners(this.parts.bounds([n], poses))));
      }
    }
    if (!points.length) {
      return null;
    }
    const about = this.distance(points, view, new Box3().setFromPoints(points).getCenter(new Vector3()), half);
    const middle = this.centred(points, view, about);
    return { middle, far: 1.06 * this.distance(points, view, middle, half) };
  }

  /**
   * At the end of a film the parts come from the wide table while the camera is on its way to the product. For as long as
   * they reach over the edge it stands further off. Gives back what puts it where it was.
   */
  aside(): () => void {
    const { end } = this.timeline;
    const { step, time } = this.stage.frame() ?? { step: null, time: 0 };
    const own = this.camera.position.clone();
    if (this.whole && end && step === end.step) {
      const { target } = this.controls;
      const off = own.clone().sub(target);
      const far = off.length();
      const turn = MathUtils.radToDeg(Math.atan2(off.x, -off.y));
      const tilt = MathUtils.radToDeg(Math.asin(MathUtils.clamp(off.z / far, -1, 1)));
      const poses = this.stage.poses(step, time);
      const points = [...this.stage.visible(step)].flatMap((n) => corners(this.parts.bounds([n], poses)));
      const half = MathUtils.degToRad(this.camera.fov / 2);
      const needed = 1.02 * this.distance(points, { turn, tilt }, target, half);
      if (needed > far) {
        this.camera.position.copy(target).addScaledVector(off, needed / far);
      }
    }
    return () => this.camera.position.copy(own);
  }

  private way: Way | null = null;
  /** How far the opening moves the picture in the host, in pixels. */
  moved = { x: 0, y: 0 };
  /** Finds the opening's way: the product fills its room on every side it shows, and the table is seen as on the first page. */
  private wayFrom({ room, beside }: Opening): Way {
    const { step, added } = this.timeline.end!;
    const { clientWidth: w, clientHeight: h } = this.host;
    const half = MathUtils.degToRad(this.camera.fov / 2);
    const own = this.stage.viewOf(this.timeline.steps[step]!.cues.at(-1)!);
    const view = { turn: ((((own.turn + 180) % 360) + 360) % 360) - 180, tilt: own.tilt };
    const poses = this.stage.poses(step, Infinity);
    const names = [...this.stage.visible(step)].filter((n) => !added.has(n));
    const points = names.flatMap((n) => corners(this.parts.bounds([n], poses)));
    const box = new Box3().setFromPoints(points);
    const middle = box.getCenter(new Vector3());
    points.push(...this.stage.cables());
    const shade = points.map((p) => shadowOf(p, box.min.z));
    const tall = Math.tan(half);
    const wide = (tall * w) / h;
    const sides = [-1, -0.5, 0, 0.5, 1].map((k) => looking({ ...view, turn: view.turn + k * SWAY }));
    /** The edges of all that is seen from so far away, in halves of the host. */
    const seen = (far: number) => {
      const out = { left: Infinity, right: -Infinity, top: -Infinity, bottom: Infinity };
      for (const { right, up, eye } of sides) {
        const at = (p: Vector3) => {
          const d = p.clone().sub(middle);
          const deep = far - d.dot(eye);
          return { x: d.dot(right) / (wide * deep), y: d.dot(up) / (tall * deep) };
        };
        for (const { x, y } of points.map(at)) {
          out.left = Math.min(out.left, x);
          out.right = Math.max(out.right, x);
          out.top = Math.max(out.top, y);
          out.bottom = Math.min(out.bottom, y);
        }
        // The shadow keeps off the words. Where there are none it may leave the picture.
        for (const { x, y } of shade.map(at)) {
          out.left = beside ? Math.min(out.left, x) : out.left;
          out.bottom = Math.min(out.bottom, y);
        }
      }
      return out;
    };
    let far = 4 * box.getSize(new Vector3()).length();
    for (let round = 0; round < 8; round++) {
      const { left, right, top, bottom } = seen(far);
      far *= Math.max(
        ((right - left) * w) / (2 * (room.right - room.left)),
        ((top - bottom) * h) / (2 * (room.bottom - room.top)),
      );
    }
    const { left, right, top, bottom } = seen(far);
    const table = this.reach([...this.stage.visible(null)], half);
    return {
      room,
      view,
      middle,
      far,
      shift: {
        x: (room.left + room.right) / w - 1 - (left + right) / 2,
        y: 1 - (room.top + room.bottom) / h - (top + bottom) / 2,
      },
      table,
    };
  }
  /** Stands where a moment of the opening is seen from. The parts stay in the host, and `above` it for as long as nothing else is there. */
  open(opening: Opening, above: number): () => void {
    const { step, time } = this.stage.frame()!;
    this.clearRoom(step);
    if (this.way?.room !== opening.room) {
      this.way = this.wayFrom(opening);
    }
    const { clientWidth: w, clientHeight: h } = this.host;
    const { view, table, ...from } = this.way!;
    const { away } = opening;
    // It turns to where the table is seen from, and goes on turning while the camera leaves.
    const turn = view.turn - (view.turn < 0 ? -1 : 1) * SWAY * opening.turn;
    const now = {
      turn: MathUtils.lerp(turn, TABLE.turn, away),
      tilt: MathUtils.lerp(view.tilt, TABLE.tilt, away),
    };
    const middle = from.middle.clone().lerp(table.middle, away);
    const x = from.shift.x * (1 - away);
    const y = from.shift.y * (1 - away);
    const poses = this.stage.poses(step, time);
    const { right, up, eye } = looking(now);
    const tall = Math.tan(MathUtils.degToRad(this.camera.fov / 2));
    const wide = tall * this.camera.aspect;
    const top = 1 + (1 - away) * ((2 * above) / h);
    // What only stands beside the product at the end fades and never lies on the table.
    const { added, around } = this.timeline.end!;
    const needed = [...this.stage.visible(step)]
      .filter((n) => !added.has(n) && !around.has(n))
      .flatMap((n) => corners(this.parts.bounds([n], poses)))
      .map((p) => {
        const d = p.sub(middle);
        const across = d.dot(right) / wide;
        const high = d.dot(up) / tall;
        return d.dot(eye) + Math.max(across / (1 - x), -across / (1 + x), high / (top - y), -high / (1 + y));
      });
    const far = Math.max(MathUtils.lerp(from.far, table.far, away), 1.02 * Math.max(...needed));
    this.controls.target.copy(middle);
    this.camera.position.copy(middle).addScaledVector(eye, far);
    this.camera.lookAt(middle);
    this.moved = { x: (x * w) / 2, y: (-y * h) / 2 };
    return () => {
      this.moved = { x: 0, y: 0 };
    };
  }

  /** The room that is taken at the edges: the camera frames what matters between them. */
  room(step: number | null): Room {
    const { top, bottom } = this.stage.room();
    return { top, bottom: bottom || this.stage.foot(step) };
  }
  /** Lets the camera's angle span the free part of the picture; what is above and below it is drawn beyond that angle. */
  clearRoom(step: number | null): void {
    const { clientWidth: w, clientHeight: h } = this.host;
    const { top, bottom } = this.room(step);
    const free = h - top - bottom;
    this.camera.aspect = w / free;
    this.camera.setViewOffset(w, free, 0, 0 - top, w, h);
  }

  /** The parts of its chapter, which a step is framed by; null where everything is. A chapter's last page shows all that is built. */
  private ownParts(step: number | null): ReadonlySet<string> | null {
    const plan = step === null ? null : this.timeline.steps[step]!;
    return plan && plan.mark !== "end" ? plan.near : null;
  }
  /** Finds where the camera stands to have everything in the picture that the step moves through. */
  private measure(step: number | null, view: View): { middle: Vector3; pos: Vector3; changed: boolean } | null {
    this.clearRoom(step);
    this.aimed = { step, view };
    const table = view === TABLE;
    const end = step !== null && step === this.timeline.end?.step ? this.timeline.end : null;
    const names = end && table ? end.pieces.flat() : [...this.stage.visible(step)];
    const room = new Box3();
    let floor = Infinity;
    const plan = step === null ? null : this.timeline.steps[step]!;
    for (const time of end && !table
      ? [Infinity]
      : plan?.runs.length
        ? [0, ...plan.runs.map((r) => (r.from + r.to) / 2), plan.length]
        : [0]) {
      const poses = this.stage.poses(step, time);
      room.union(this.parts.bounds(names, poses));
      floor = Math.min(floor, this.parts.lowest(names, poses));
    }
    if (room.isEmpty()) {
      // Nothing is there yet: the room for the whole product.
      const all = [...this.parts.keys()];
      room.copy(this.parts.bounds(all, new Map(all.map((n) => [n, new Stand()]))));
    }
    if (room.isEmpty()) {
      return null;
    }
    const whole = room.getBoundingSphere(new Sphere());
    const near = new Box3();
    const own = this.ownParts(step);
    if (view.on && plan) {
      const shown = view.on.flatMap((n) => this.timeline.members(n));
      const from = Math.max(0, plan.cues.find((c) => this.stage.viewOf(c) === view)?.from ?? 0);
      const to = Math.min(plan.length, plan.cues.find((c) => c.from > from)?.from ?? plan.length);
      for (const k of end ? [1] : [0, 0.5, 1]) {
        near.union(this.parts.bounds(shown, this.stage.poses(step, from + (to - from) * k)));
      }
    } else if (plan && own && !table) {
      for (const time of plan.runs.length ? [0, ...plan.runs.map((r) => (r.from + r.to) / 2), Infinity] : [Infinity]) {
        near.union(
          this.parts.bounds(
            [...own].filter((n) => time === Infinity || plan.visible.has(n)),
            this.stage.poses(step, time),
          ),
        );
      }
    }
    const chosen = view as Partial<Near>;
    const half = MathUtils.degToRad(this.camera.fov / 2);
    const ball = chosen.ball ?? (near.isEmpty() ? whole : near.getBoundingSphere(new Sphere()));
    const fit = Math.min(half, Math.atan(Math.tan(half) * this.camera.aspect));
    const close = (ball.radius * 1.04) / Math.sin(fit) / (view.zoom ?? 1);
    const fitted = table
      ? this.reach(names, half)
      : chosen.ball && step !== null
        ? this.stepBack(step, view as Near, close, half)
        : { middle: ball.center, far: close };
    const { middle, far: off } =
      (this.card && plan && !table && this.complete(step!, view, half)) ||
      (this.whole && plan && !table ? this.holding(step!, view, fitted, half, near.isEmpty()) : fitted);
    const { top, bottom } = this.room(step);
    const unit = (this.host.clientHeight - top - bottom) / (2 * Math.tan(half));
    const scale = unit / off;
    const far = unit / Math.min(scale, this.most);
    const changed = scale !== this.scale;
    this.scale = scale;
    const a = MathUtils.degToRad(view.turn);
    const e = MathUtils.degToRad(MathUtils.clamp(view.tilt, -89, 89));
    const pos = new Vector3(Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)).multiplyScalar(far);
    this.camera.near = far / 50;
    this.camera.far = far * 20 + this.size * 40;
    this.camera.updateProjectionMatrix();
    this.stage.light(Number.isFinite(floor) ? floor : room.min.z, whole);
    this.far = far;
    this.middle = middle.clone();
    this.controls.maxTargetRadius = Infinity; // until the hand takes hold again
    return { middle, pos, changed };
  }
  /** Goes there. */
  private aim(step: number | null, view: View, jump: boolean): void {
    const to = this.measure(step, view);
    if (to) {
      this.go(to, jump);
    }
  }
  private go({ middle, pos, changed }: { middle: Vector3; pos: Vector3; changed: boolean }, jump: boolean): void {
    if (jump || this.calm) {
      this.fly = null;
      this.round = 0;
      this.controls.target.copy(middle);
      this.camera.position.copy(middle).add(pos);
      this.camera.lookAt(middle);
      if (changed) {
        this.stage.framed();
      }
      return;
    }
    const from = new Spherical().setFromVector3(turned(this.camera.position.clone().sub(this.controls.target)));
    const to = new Spherical().setFromVector3(turned(pos));
    to.theta =
      from.theta + (((((to.theta - from.theta + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI);
    this.round = 0;
    this.fly = { t: 0, from, to, start: this.controls.target.clone(), end: middle.clone() };
    if (changed) {
      this.stage.framed();
    }
  }

  /** How far the drawn parts reach over the edge of the free picture, the room of the words left out, in shares of it; 0 is all inside. */
  overflow(): number {
    if (
      this.aimed?.view.on ||
      this.aimed?.view.zoom ||
      (this.aimed && "ball" in this.aimed.view) ||
      this.ownParts(this.aimed?.step ?? null)
    ) {
      return 0;
    }
    this.camera.updateMatrixWorld();
    let out = 0;
    const v = new Vector3();
    const room = this.room(this.aimed?.step ?? null);
    const [high, low] = [room.top, room.bottom].map((r) => 1 - (2 * r) / this.host.clientHeight) as [number, number];
    for (const p of this.parts.values()) {
      if (p.mesh.visible) {
        const { mesh } = p;
        const box =
          p.bent || p.spread
            ? new Box3().setFromBufferAttribute(p.glow.geometry.getAttribute("position") as never)
            : p.box;
        for (let i = 0; i < 8; i++) {
          v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
            .applyMatrix4(mesh.matrix)
            .project(this.camera);
          out = Math.max(out, Math.abs(v.x) - 1, v.y - high, -v.y - low);
        }
      }
    }
    return out;
  }
}
