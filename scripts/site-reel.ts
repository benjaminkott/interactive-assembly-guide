/**
 * The film behind the claim of the start page: things that build themselves, and nothing else. It runs in the browser
 * that scripts/site-media.ts opens. The parts, their order and their ways are those of the guides; the player's
 * stops, arrows and words are left out, and a whole guide is told in a few seconds.
 */
import {
  Box3,
  type BufferAttribute,
  DirectionalLight,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Vector3,
  WebGLRenderer,
} from "three";
import { chosen } from "../dist/choices.js";
import { DrawnParts } from "../dist/drawn-parts.js";
import { loadParts, openUrl } from "../dist/load.js";
import { Planner, productOf } from "../dist/planner.js";
import type { Guide } from "../dist/format.js";
import { type Place, Stand, type Timeline, type Way } from "../dist/timeline.js";
import type { Film, Told } from "./site-loops.ts";

type Parts = Awaited<ReturnType<typeof loadParts>>;
/** One way of a part, and when it goes. */
interface Going {
  what: string;
  way: Way;
  places: Place[];
  bends: boolean;
  from: number;
  to: number;
}
/** Where the camera looks from; the place it looks at is at `x` and `y` of the picture, which is `tall` high there. */
interface View {
  turn: number;
  tilt: number;
  tall: number;
  x: number;
  y: number;
}
interface Sheet {
  c: HTMLCanvasElement;
  pen: CanvasRenderingContext2D;
  color: string;
}

const smooth = (x: number) => MathUtils.smootherstep(x, 0, 1);
/** How long a part takes for its way, and how soon the next one follows it, before all of it is fitted into its time. */
const WAY = 1.5;
const NEXT = 0.42;
/** What comes with others of its kind follows them faster. */
const AGAIN = 0.16;
const APPEAR = 0.35;
/** So much of a thing's building is over when it comes into the picture: there is never one part alone. */
const LEAD = 0.9;
const COME = 0.35;
/** How far off the camera stands, about, in radii of a finished thing. */
const FAR = 6;

/**
 * One guide that builds itself. `lanes` names the steps in the order of the film: each lane holds lists of steps that go
 * on side by side, and the next lane begins when all of them are done. A list may begin with `{ after }`, which keeps it
 * back that long. `skip` names what does not move here, such as the whole thing being turned over; `from` leaves out the
 * first places of a way. `turn` is the side it is seen from.
 */
class Thing {
  turn: number;
  group: Group;
  inner: Group;
  edges: LineBasicMaterial;
  parts: DrawnParts;
  timeline: Timeline;
  /** The parts of the finished product. */
  names: string[];
  scale: number;
  ways: Going[];
  /** When each part is seen for the first time. */
  born: Map<string, number>;
  length: number;
  constructor(guide: Guide, parts: Parts, { lanes, skip = [], from = {}, turn = 30 }: Told) {
    this.turn = turn;
    this.group = new Group();
    this.inner = new Group();
    this.group.add(this.inner);
    this.edges = new LineBasicMaterial({ color: "#17191c", transparent: true, opacity: 0.3 });
    this.parts = new DrawnParts(this.inner as Object3D as Scene, this.edges, new MeshBasicMaterial());
    for (const [name, p] of parts) {
      this.parts.draw(name, p);
    }
    const { timeline } = new Planner(parts).plan(guide);
    this.timeline = timeline;
    const last = timeline.matrices(guide.steps.length - 1, Infinity);
    const shown = timeline.steps.at(-1)!.visible;
    this.names = productOf(guide, parts.keys()).filter((n) => shown.has(n));
    const box = this.parts.bounds(this.names, new Map([...last].map(([n]) => [n, new Stand()])));
    const middle = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3());
    this.scale = 2 / size.length();
    this.inner.scale.setScalar(this.scale);
    this.inner.position.set(-middle.x, -middle.y, -box.min.z).multiplyScalar(this.scale);

    // Every way of every step, one after the other, or side by side.
    this.ways = [];
    const born = new Map<string, number>();
    const ends = new Map<string, number>();
    let at = 0;
    const step = (nr: number, begin: number) => {
      const plan = timeline.steps[nr - 1];
      let now = begin;
      let most = begin;
      for (const n of plan.visible) {
        if (!born.has(n)) {
          born.set(n, begin);
        }
      }
      for (const run of plan.runs) {
        const ways = run.ways.filter((w) => !skip.includes(w.what) && !skip.includes(`${nr}: ${w.what}`));
        if (!ways.length) {
          continue;
        }
        const own = new Set(ways.flatMap((w) => timeline.members(w.what)));
        // What moves whole waits until it is whole.
        const whole = Math.max(0, ...[...own].map((n) => ends.get(n) ?? 0));
        const start = Math.max(now, whole);
        for (const way of ways) {
          const places = way.stretches.flatMap((s, i) => (i ? s.places.slice(1) : s.places)).slice(from[way.what] ?? 0);
          const bends = places.some((p) => p.bent);
          this.ways.push({ what: way.what, way, places, bends, from: start, to: start + WAY });
          for (const n of timeline.members(way.what)) {
            ends.set(n, start + WAY);
            if (!plan.visible.has(n) || !born.has(n) || born.get(n)! >= begin) {
              born.set(n, Math.min(start, own.size > 1 ? (born.get(n) ?? start) : start));
            }
          }
        }
        most = Math.max(most, start + WAY);
        now = start + (run.round && run.round.index < run.round.all.length - 1 ? AGAIN : NEXT);
      }
      return { now, most };
    };
    for (const lane of lanes) {
      let most = at;
      for (const steps of lane) {
        let now = at;
        for (const nr of steps) {
          if (typeof nr !== "number") {
            now += nr.after;
            continue;
          }
          const done = step(nr, now);
          now = done.now;
          most = Math.max(most, done.now);
        }
      }
      at = most;
    }
    this.born = born;
    this.length = Math.max(...this.ways.map((w) => w.to));
  }
  /** Where a thing is on its way: without a stop between the pieces of it, and round the corners. */
  place({ way, places, bends }: Going, x: number): Place {
    if (bends) {
      return this.timeline.along(way, x * way.stretches.at(-1)!.to);
    }
    const far = places.slice(1).map((p, i) => {
      const by =
        p.move.distanceTo(places[i].move) + (Math.abs(p.degrees - places[i].degrees) * 0.25) / this.scale / 180;
      return Math.max(by, 1e-6);
    });
    const all = far.reduce((a, b) => a + b, 0);
    const on = (s: number) => {
      let i = 0;
      while (i < far.length - 1 && s > far[i]) {
        s -= far[i++];
      }
      const [a, b] = [places[i], places[i + 1]];
      const k = Math.min(1, s / far[i]);
      return { a, b, k, move: a.move.clone().lerp(b.move, k), degrees: MathUtils.lerp(a.degrees, b.degrees, k) };
    };
    const s = smooth(x) * all;
    const near = Math.min(s, all - s, all * 0.14);
    const now = on(s);
    const move = new Vector3();
    for (let i = -4; i <= 4; i++) {
      move.addScaledVector(on(s + (near * i) / 4).move, 1 / 9);
    }
    return { move, degrees: now.degrees, axis: now.b.axis, at: now.b.at };
  }
  /** The thing as it is when `share` of its building is done. */
  show(share: number): void {
    const t = share <= 0 ? 0 : MathUtils.lerp(LEAD, this.length, share);
    const places = new Map<string, Place>();
    for (const w of this.ways) {
      if (t >= w.from || !places.has(w.what)) {
        places.set(w.what, this.place(w, MathUtils.clamp((t - w.from) / (w.to - w.from), 0, 1)));
      }
    }
    // biome-ignore lint/complexity/useLiteralKeys: it is private
    const poses = this.timeline["compose"](places);
    for (const [n, p] of this.parts) {
      const from = this.born.get(n);
      p.mesh.visible = false;
      if (!this.names.includes(n) || from === undefined || t <= from) {
        continue;
      }
      p.mesh.visible = true;
      p.there = smooth(MathUtils.clamp((t - from) / APPEAR, 0, 1));
      const at = poses.get(n)!;
      this.parts.bend(p, at.bent);
      p.mesh.matrix.copy(at);
      this.parts.shade(p, false);
    }
  }
  /** The corners of the parts that are seen now, where the thing stands on the floor. */
  corners(): Vector3[] {
    const out: Vector3[] = [];
    for (const p of this.parts.values()) {
      if (p.mesh.visible) {
        const { min, max } = p.bent
          ? new Box3().setFromBufferAttribute(p.glow.geometry.getAttribute("position") as BufferAttribute)
          : p.box;
        for (let i = 0; i < 8; i++) {
          out.push(
            new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)
              .applyMatrix4(p.mesh.matrix)
              .multiplyScalar(this.scale)
              .add(this.inner.position),
          );
        }
      }
    }
    return out;
  }
}

/** The thing of a guide: its path, and how the film tells it. */
const load = async (src: string, told: Told) => {
  const { guide: whole, read } = await openUrl(`/${src}/guide.json`);
  const parts = await loadParts(whole, read);
  const guide = whole.choices
    ? {
        ...chosen(
          whole,
          whole.choices.map((c) => c.ways[0].name),
        ).guide,
      }
    : whole;
  return new Thing(guide, parts, told);
};

export class Reel {
  things!: Thing[];
  renderer!: WebGLRenderer;
  scene!: Scene;
  camera!: PerspectiveCamera;
  width!: number;
  height!: number;
  sheets!: Sheet[];
  views?: ((own: number) => View & { middle: Vector3 })[];
  static async make(
    host: HTMLElement,
    {
      width,
      height,
      things,
      ground,
    }: { width: number; height: number; things: [src: string, told: Told][]; ground: string[] },
  ): Promise<Reel> {
    const reel = new Reel();
    reel.things = await Promise.all(things.map(([src, told]) => load(src, told)));
    const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    const scene = new Scene();
    const sun = new DirectionalLight("#fff6e8", 3.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 6;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.004;
    sun.position.set(-2, -3, 6.4);
    sun.target.position.set(0, 0, 0.4);
    Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 0.1, far: 20 });
    const rim = new DirectionalLight("#dfe9ff", 1.1);
    rim.position.set(-2, 2.6, 1.6);
    const floor = new Mesh(new PlaneGeometry(200, 200), new ShadowMaterial({ opacity: 0.2 }));
    floor.position.z = -0.001;
    floor.receiveShadow = true;
    scene.add(new HemisphereLight("#ffffff", "#cfc7ba", 2.9), sun, sun.target, rim, floor);
    for (const t of reel.things) {
      scene.add(t.group);
    }
    const camera = new PerspectiveCamera(20, width / height, 0.1, 200);
    camera.up.set(0, 0, 1);
    Object.assign(reel, { renderer, scene, camera, width, height });
    // The same picture on each ground.
    reel.sheets = ground.map((color) => {
      const c = Object.assign(document.createElement("canvas"), { width, height });
      const pen = c.getContext("2d")!;
      return { c, pen, color };
    });
    host.append(renderer.domElement, ...reel.sheets.map((s) => s.c));
    return reel;
  }
  /** Looks from `turn` and `tilt` at a place that is then at `x` and `y` of the picture; the picture is `tall` high there. */
  look(target: Vector3, { turn, tilt, tall, x, y }: View): void {
    const { camera, width: w, height: h } = this;
    const [a, e] = [turn, tilt].map(MathUtils.degToRad);
    const far = tall / 2 / Math.tan(MathUtils.degToRad(camera.fov / 2));
    camera.position
      .set(Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e))
      .multiplyScalar(far)
      .add(target);
    camera.lookAt(target);
    camera.setViewOffset(w, h, (0.5 - x) * w, (0.5 - y) * h, w, h);
    camera.updateProjectionMatrix();
  }
  begin() {
    for (const { pen, color } of this.sheets) {
      pen.globalAlpha = 1;
      pen.fillStyle = color;
      pen.fillRect(0, 0, this.width, this.height);
    }
  }
  put(alpha = 1) {
    this.renderer.render(this.scene, this.camera);
    for (const { pen } of this.sheets) {
      pen.globalAlpha = alpha;
      pen.drawImage(this.renderer.domElement, 0, 0);
    }
  }
  /**
   * How the camera follows a thing: at every moment all of it is in the `room` of the picture, given as shares: left,
   * top, right, bottom. The edges of what is seen are taken for a while before and after, so the camera is never late and
   * never in a hurry.
   */
  follow(
    thing: Thing,
    { build, each, fade, wait, tilt, room, swing }: Film & { each: number },
  ): (own: number) => View & { middle: Vector3 } {
    const steps = 150;
    const long = each + fade;
    const turnAt = (own: number) => thing.turn + swing * (own / long - 0.7);
    const seen = Array.from({ length: steps + 1 }, (_, k) => {
      const own = (k / steps) * long;
      thing.show(Math.max(0, own - wait) / build);
      const [a, e] = [turnAt(own), tilt].map(MathUtils.degToRad);
      const right = new Vector3(Math.cos(a), Math.sin(a), 0);
      const eye = new Vector3(Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e));
      const up = eye.clone().cross(right);
      const edges = [Infinity, Infinity, -Infinity, -Infinity];
      for (const v of thing.corners()) {
        // What is nearer is seen larger.
        const k = 1 / (1 - v.dot(eye) / FAR);
        const [x, y] = [v.dot(right) * k, v.dot(up) * k];
        [x, y].forEach((c, i) => {
          edges[i] = Math.min(edges[i], c);
          edges[i + 2] = Math.max(edges[i + 2], c);
        });
      }
      return edges;
    });
    const first = seen.find((e) => e[0] < Infinity)!;
    const all = seen.map((e) => (e[0] < Infinity ? e : first));
    const by = Math.round(steps * 0.09);
    const near = (list: number[][], k: number) =>
      Array.from({ length: 2 * by + 1 }, (_, i) => list[MathUtils.clamp(k + i - by, 0, steps)]);
    const most = all.map((_, k) =>
      [0, 1, 2, 3].map((i) => Math[i < 2 ? "min" : "max"](...near(all, k).map((e) => e[i]))),
    );
    const soft = most.map((_, k) => {
      const own = near(most, k);
      const weights = own.map((_, i) => 1 + Math.cos((Math.PI * (i - by)) / (by + 1)));
      const sum = weights.reduce((a, b) => a + b);
      return [0, 1, 2, 3].map((i) => own.reduce((all, e, n) => all + e[i] * weights[n], 0) / sum);
    });
    const [left, top, end, bottom] = room;
    return (own) => {
      const at = MathUtils.clamp((own / long) * steps, 0, steps);
      const k = Math.min(steps - 1, Math.floor(at));
      const [x0, y0, x1, y1] = soft[k].map((c, i) => MathUtils.lerp(c, soft[k + 1][i], at - k));
      const tall = Math.max((x1 - x0) / (end - left) / (this.width / this.height), (y1 - y0) / (bottom - top), 1.2);
      const a = MathUtils.degToRad(turnAt(own));
      const e = MathUtils.degToRad(tilt);
      const middle = new Vector3(Math.cos(a), Math.sin(a), 0)
        .multiplyScalar((x0 + x1) / 2)
        .addScaledVector(
          new Vector3(-Math.sin(a) * Math.sin(e), Math.cos(a) * Math.sin(e), Math.cos(e)),
          (y0 + y1) / 2,
        );
      return { middle, turn: turnAt(own), tilt, tall, x: (left + end) / 2, y: (top + bottom) / 2 };
    };
  }
  /**
   * One thing after the other: a finished one goes, and `wait` seconds later the next one begins. `t` is from 0 to 1;
   * at 0 the first thing is as far as `begin` says, a share of its building.
   */
  draw(t: number, set: Film): void {
    const { seconds, build, fade, wait, begin } = set;
    const each = seconds / this.things.length;
    this.views ??= this.things.map((thing) => this.follow(thing, { ...set, each }));
    this.begin();
    this.things.forEach((thing, i) => {
      const own = (((t * seconds + wait + build * begin - i * each) % seconds) + seconds) % seconds;
      if (own >= each + fade) {
        return;
      }
      for (const other of this.things) {
        other.group.visible = other === thing;
      }
      thing.show(Math.max(0, own - wait) / build);
      const { middle, ...view } = this.views![i](own);
      this.look(middle, view);
      this.put(own > each ? 1 - smooth((own - each) / fade) : smooth(Math.min(1, Math.max(0, own - wait) / COME)));
    });
  }
  async picture(quality = 0.95): Promise<string[]> {
    return Promise.all(
      this.sheets.map(
        ({ c }) =>
          new Promise<string>((done) => {
            c.toBlob(
              (b) => {
                const r = new FileReader();
                r.onload = () => {
                  const url = r.result as string;
                  done(url.slice(url.indexOf(",") + 1));
                };
                r.readAsDataURL(b!);
              },
              "image/jpeg",
              quality,
            );
          }),
      ),
    );
  }
}
