/** The cables of a picture: the way each takes round the parts, the side its ends are seen from, and what is told about them. */
import {
  Box3,
  MathUtils,
  Matrix4,
  type Mesh,
  Ray,
  Raycaster,
  Sphere,
  Vector3,
  type Color,
  type Group,
  type PerspectiveCamera,
} from "three";
import { straight, within, type Sight } from "./arrow.js";
import type { View } from "./format.js";
import { looking } from "./layout.js";
import { printed } from "./pins.js";
import type { Built, Cue, Run, Shot, Stand, Strung, Timeline } from "./timeline.js";
import { curve, housing, HOUSING, SHAPES, stood, type Cable, type End, type Pin, type Shape } from "./wires.js";
import { side, WireLook } from "./wire-look.js";

type Poses = Map<string, Stand>;
export interface Spot {
  x: number;
  y: number;
}
/** A pin that is told by its name: `at` is where it stands, `open` whether its plug is still to come. */
export interface Named {
  key: string;
  name: string;
  color: string;
  at: Spot;
  open: boolean;
}
/** What the page writes about cables: the pins, the cables' ways to keep the words off them, and the plug that is moving. */
export interface Told {
  pins: Named[];
  ways: Spot[][];
  plug: { bare: boolean; corners: Spot[] } | null;
}
interface Body {
  mesh: Mesh;
  box: Box3;
}

export class WireStage {
  private look = new WireLook();
  readonly group: Group = this.look.group;
  private now: { all: Strung[]; ways: Vector3[][]; poses: Poses; step: number; time: number } | null = null;
  private shapes = new Map<string, Shape>();
  private colors = { accent: "#000000", on: "#ffffff", paper: "#ffffff", ink: "#000000" };
  readonly any: boolean;

  constructor(
    private timeline: Timeline,
    private parts: Map<string, Body>,
    private size: number,
  ) {
    this.any = timeline.fixed.length > 0 || timeline.steps.some((s) => s.runs.some((r) => r.wiring));
  }

  recolor(accent: string, ink: Color): void {
    this.look.recolor(accent, ink);
    const dark = ink.getHSL({ h: 0, s: 0, l: 0 }).l > 0.5;
    this.colors = { accent, on: "#ffffff", paper: dark ? "#26262b" : "#ffffff", ink: `#${ink.getHexString()}` };
  }

  private solid(names: Iterable<string>, poses: Poses): Mesh[] {
    return [...names].flatMap((n) => {
      const p = this.parts.get(n);
      if (!p) {
        return [];
      }
      p.mesh.matrixWorld.copy(poses.get(n)!);
      return [p.mesh];
    });
  }
  /** Where a cable leaves its plugs. */
  private leaves = (cable: Cable, ends: [End, End]): [End, End] =>
    ends.map((e, i) => ({ at: e.at.clone().addScaledVector(e.out, housing(i ? cable.b : cable.a)), out: e.out })) as [
      End,
      End,
    ];
  /** How much is seen of all cables, from 0 to 1. */
  fade(there: number): void {
    this.look.fade(there);
  }
  /** Where the cables run that are seen now. */
  get strung(): Vector3[] {
    return this.now?.ways.flat() ?? [];
  }
  private along(cable: Cable, ends: [End, End], shape: Shape, near: [number, number], poses: Poses): Vector3[] {
    // The points on the way are in the finished product; they go with the part the cable begins at.
    const [a, b] = this.leaves(cable, ends);
    const carrier = cable.a.part ?? cable.b.part;
    const home = carrier ? poses.get(carrier) : undefined;
    const { length } = cable.wire;
    return curve(
      a,
      b,
      near[1] > 0 ? cable.via.map((p) => (home ? p.clone().applyMatrix4(home) : p)) : [],
      shape,
      length === undefined ? undefined : length - housing(cable.a) - housing(cable.b),
    );
  }

  /**
   * The way of a cable: the plainest that runs through no part and not along another cable. It is looked for in the
   * finished product where its ends stand to each other as they do now, so that it lies the same in every step.
   */
  private shapeOf(cable: Cable, step: number): Shape {
    const last = this.timeline.steps.length - 1;
    const at = (s: number) => {
      const poses = this.timeline.matrices(s, Infinity);
      return {
        poses,
        ends: [cable.a, cable.b].map((p) => stood(p, p.part ? poses.get(p.part) : undefined)) as [End, End],
        names: this.timeline.steps[s]!.visible,
      };
    };
    const here = at(step);
    const done = at(last);
    const sign = ([a, b]: [End, End]) =>
      [a.at.distanceTo(b.at), a.out.dot(b.out), a.out.z, b.out.z].map((x) => x.toFixed(1)).join();
    const all =
      [cable.a, cable.b].every((p) => !p.part || done.names.has(p.part)) && sign(here.ends) === sign(done.ends);
    const from = all ? done : here;
    const key = `${cable.a.key}|${cable.b.key}|${sign(from.ends)}|${all}`;
    const known = this.shapes.get(key);
    if (known) {
      return known;
    }
    const solid = this.solid(from.names, from.poses);
    const others = [
      ...this.timeline.fixed,
      ...this.timeline.steps.slice(0, step + 1).flatMap((s) => s.runs.flatMap((r) => r.wiring?.cables ?? [])),
    ]
      .filter((c) => c !== cable)
      .flatMap((c) => {
        const ends = [c.a, c.b].map((p) => stood(p, p.part ? from.poses.get(p.part) : undefined)) as [End, End];
        const shape = this.shapes.get(`${c.a.key}|${c.b.key}|${sign(ends)}|${all}`);
        return shape ? [this.along(c, ends, shape, [1, 1], from.poses)] : [];
      });
    let best = SHAPES[0]!;
    let least = Infinity;
    for (const [i, shape] of SHAPES.entries()) {
      const points = this.along(cable, from.ends, shape, [1, 1], from.poses);
      const up = 1.2 * cable.thick;
      let cost = 0.12 * i;
      for (const by of [0, up, -up]) {
        for (let k = 2; k < points.length - 1; k += 2) {
          const a = points[k - 1]!.clone();
          const b = points[Math.min(points.length - 1, k + 1)]!.clone();
          if (k > 3 && k < points.length - 4) {
            a.z += by;
            b.z += by;
          }
          const d = b.sub(a);
          const far = d.length();
          if (new Raycaster(a, d.normalize(), 0, far).intersectObjects(solid, false).length) {
            cost += by ? 0.6 : 2;
          }
        }
      }
      for (const o of others) {
        if (
          points.some((p, k) => k > 4 && k < points.length - 5 && o.some((q) => p.distanceTo(q) < 1.3 * cable.thick))
        ) {
          cost += 0.5;
        }
      }
      if (cost < least) {
        least = cost;
        best = shape;
      }
      if (cost === 0.12 * i) {
        break;
      }
    }
    this.shapes.set(key, best);
    return best;
  }

  /** Lays the cables of a moment; with `only` those of what is built. */
  show(step: number | null, time: number, poses: Poses, only?: Built): void {
    if (!this.any) {
      return;
    }
    if (step === null) {
      this.now = null;
      this.look.draw([], [], () => false);
      this.look.name([], NOBODY, this.colors);
      return;
    }
    const all = this.timeline.strung(step, time, poses, only);
    const ways = all.map((s) => this.along(s.cable, s.ends, this.shapeOf(s.cable, step), s.near, poses));
    const { run, all: ended } = this.told(step, time);
    this.now = { all, ways, poses, step, time };
    this.look.draw(all, ways, (s) => s.run !== null && (ended || s.run === run));
  }
  /** The move whose cables are told about at a moment; at the end of a step it is all of them. */
  private told(step: number, time: number): { run: Run | null; all: boolean } {
    const plan = this.timeline.steps[step]!;
    const own = plan.runs.filter((r) => r.wiring);
    const last = own.at(-1);
    if (!last) {
      return { run: null, all: false };
    }
    if (time >= last.to + 0.3) {
      return plan.runs.at(-1) === last ? { run: last, all: true } : { run: null, all: false };
    }
    return { run: own.find((r) => time >= r.wiring!.marked.from && time < r.to + 0.3) ?? null, all: false };
  }

  /** The views of a step that show ends of cables, found once: from where the pins are seen side by side, with nothing before them. */
  frame(step: number, looks: Map<Cue, View>): void {
    const plan = this.timeline.steps[step]!;
    const open = plan.cues.filter((c) => c.ends && !looks.has(c));
    const found = new Map<string, View>();
    for (const cue of open) {
      const poses = this.timeline.matrices(step, Math.max(0, cue.from));
      const pins = cue.ends!.flatMap(({ cable, ends }) => ends.map((e) => (e ? cable.b : cable.a)));
      const key = pins.map((p) => p.key).join("|");
      const known = found.get(key);
      if (known) {
        looks.set(cue, known);
        continue;
      }
      const comes = new Set(
        plan.runs.filter((r) => r.from > cue.from).flatMap((r) => r.ways.flatMap((w) => this.timeline.members(w.what))),
      );
      const solid = this.solid(
        [...plan.visible].filter((n) => !comes.has(n)),
        poses,
      );
      const lines = this.lines(step, cue, poses);
      const at = pins.map((pin) => ({ pin, ...stood(pin, poses.get(pin.part!)) }));
      const ball = new Box3()
        .setFromPoints(at.flatMap(({ pin, at, out }) => [at, at.clone().addScaledVector(out, housing(pin) + 9)]))
        .getBoundingSphere(new Sphere());
      ball.radius = Math.max(
        1.08 * ball.radius + 3,
        7.5 * Math.min(4, ...pins.flatMap((p) => (p.row ? [p.row.length()] : []))),
      );
      const view = { ...this.facing(cue.view, at, poses, solid, lines), ball } as View;
      found.set(key, view);
      looks.set(cue, view);
    }
  }
  /** The cables that are there already at a cue, without those it looks at: they hide pins as parts do. */
  private lines(step: number, cue: Cue, poses: Poses): Line[] {
    const own = new Set(cue.ends!.map((e) => e.cable));
    const time = Math.max(0, cue.from);
    return this.timeline
      .strung(step, time, poses)
      .filter((s) => !own.has(s.cable) && (!s.run || s.run.to <= time))
      .map((s) => {
        const way = this.along(s.cable, s.ends, this.shapeOf(s.cable, step), s.near, poses);
        const plugs = [s.cable.a, s.cable.b].map((p) => (housing(p) ? HOUSING.wide : s.cable.thick) / 2);
        return { points: [s.ends[0].at, ...way, s.ends[1].at], thick: s.cable.thick / 2, plugs };
      });
  }

  private facing(
    base: View,
    pins: { pin: Pin; at: Vector3; out: Vector3 }[],
    poses: Poses,
    solid: Mesh[],
    lines: Line[],
  ): { turn: number; tilt: number } {
    const views = [0, 12, -12, 25, -25, 40, -40, 60, -60, 85, -85, 110, -110, 140, -140, 180].flatMap((by) =>
      [base.tilt, 30, 42, 54, 66, -30, -48].map((tilt) => ({ turn: base.turn + by, tilt })),
    );
    const from = looking(base).eye;
    const all = views.map((view) => {
      const { eye } = looking(view);
      const each = pins.map(({ pin, out }) => {
        const row = pin.row?.clone().transformDirection(poses.get(pin.part!)!);
        const apart = row ? Math.sqrt(Math.max(0, 1 - row.dot(eye) ** 2)) : 1;
        const o = out.dot(eye);
        return Math.min(1, apart / 0.8) * MathUtils.clamp(1 - 1.3 * Math.abs(o - 0.68), 0, 1);
      });
      return { view, eye, each, cost: (0.45 * Math.acos(MathUtils.clamp(eye.dot(from), -1, 1))) / Math.PI };
    });
    const worth = (each: number[], cost: number) =>
      (each.reduce((a, b) => a + b, 0) / each.length) * 0.5 + Math.min(...each) * 0.5 - cost;
    all.sort((a, b) => worth(b.each, b.cost) - worth(a.each, a.cost));
    let best = all[0]!;
    let value = -Infinity;
    for (const v of all) {
      if (worth(v.each, v.cost) <= value) {
        break;
      }
      const free = pins.map(
        ({ pin, at, out }, i) =>
          v.each[i]! *
          // Where a cable covers the pin itself, its name points at the cable.
          (covered(at, v.eye, lines) ? 0.5 : 1) *
          [1.2, 5, Math.max(8, housing(pin))].reduce(
            (s, h) => s + (hidden(at.clone().addScaledVector(out, h), v.eye, 6 * this.size, solid, lines) ? 0 : 1 / 3),
            0,
          ),
      );
      const own = worth(free, v.cost);
      if (own > value) {
        value = own;
        best = v;
      }
    }
    return best.view;
  }

  /** The names along the rows of the pins that are told about; to be written when the camera stands. */
  name(camera: PerspectiveCamera): void {
    if (!this.any) {
      return;
    }
    const rows = new Map<string, { pin: Pin; stand: Matrix4; middle: Vector3; chosen: Set<string> }>();
    for (const { pin } of this.pins()) {
      const id = `${pin.part} ${pin.among[0]!.name}`;
      let r = rows.get(id);
      if (!r) {
        rows.set(
          id,
          (r = {
            pin,
            stand: this.now!.poses.get(pin.part!)!,
            middle: this.parts.get(pin.part!)!.box.getCenter(new Vector3()),
            chosen: new Set(),
          }),
        );
      }
      r.chosen.add(pin.name);
    }
    this.look.name(
      [...rows.values()].filter((r) => r.pin.among.length > 1),
      camera,
      this.colors,
    );
  }
  private pins(): { pin: Pin; cable: Cable; end: 0 | 1 }[] {
    if (!this.now) {
      return [];
    }
    const { step, time } = this.now;
    const { run, all } = this.told(step, time);
    const own = all
      ? this.timeline.steps[step]!.runs.flatMap((r) => r.wiring?.cables ?? [])
      : (run?.wiring?.cables ?? []);
    return own.flatMap((cable) =>
      [cable.a, cable.b].flatMap((pin, end) =>
        pin.part && this.timeline.steps[step]!.visible.has(pin.part) ? [{ pin, cable, end: end as 0 | 1 }] : [],
      ),
    );
  }

  /** What is written about the cables now. */
  words(spot: (p: Vector3) => Spot): Told {
    const now = this.now;
    if (!now) {
      return { pins: [], ways: [], plug: null };
    }
    const plug = this.moving();
    return {
      pins: this.pins().map(({ pin, cable, end }) => {
        const { at, out } = stood(pin, now.poses.get(pin.part!));
        const s = now.all.find((s) => s.cable === cable);
        return {
          key: pin.key,
          name: printed(pin.name),
          color: cable.color,
          at: spot(at.addScaledVector(out, pin.kind === "pin" ? 3 : 0.5)),
          open: !s || s.near[end] < 0.75,
        };
      }),
      ways: now.ways.map((w) => w.filter((_, i) => i % 3 === 0).map((p) => spot(p.clone()))),
      plug: plug && { bare: plug.pin.kind === "bare", corners: this.corners(plug).map((p) => spot(p)) },
    };
  }
  /** The plug that goes on at this moment. */
  private moving(): { pin: Pin; end: End; cable: Cable } | null {
    const s = this.now?.all.find(
      (s) => s.run && this.now!.time >= s.run.wiring!.marked.to - 1e-6 && this.now!.time < s.run.to,
    );
    if (!s || !this.now) {
      return null;
    }
    const { phases } = s.run!.wiring!;
    const share = (this.now.time - s.run!.from) / (s.run!.to - s.run!.from);
    const end = share < phases.first[1] ? 0 : share > phases.second[0] ? 1 : null;
    return end === null ? null : { pin: end ? s.cable.b : s.cable.a, end: s.ends[end], cable: s.cable };
  }
  private corners({ pin, end: { at, out }, cable }: { pin: Pin; end: End; cable: Cable }): Vector3[] {
    const x = side(out);
    const y = out.clone().cross(x);
    const long = housing(pin) || 6;
    const w = (housing(pin) ? HOUSING.wide : cable.thick) / 2;
    return [0, long].flatMap((h) =>
      [
        [-w, -w],
        [w, -w],
        [w, w],
        [-w, w],
      ].map(([a, b]) => at.clone().addScaledVector(out, h).addScaledVector(x, a!).addScaledVector(y, b!)),
    );
  }
  /** The arrow beside the plug that goes on. */
  arrows(sight: Sight): Vector3[][] {
    const plug = this.moving();
    if (!plug) {
      return [];
    }
    const points = this.corners(plug);
    const middle = points.reduce((s, p) => s.add(p), new Vector3()).multiplyScalar(1 / points.length);
    const half = (housing(plug.pin) || 6) / 2;
    for (const o of straight(
      { points, middle, back: half, front: half },
      plug.end.out.clone().negate(),
      false,
      sight,
    )) {
      if (o.kind === "beside") {
        const cut = within(o.points, sight);
        if (cut) {
          return [cut];
        }
      }
    }
    return [];
  }
  dispose(): void {
    this.look.dispose();
  }
}
const NOBODY = { position: new Vector3(), matrixWorld: new Matrix4() } as PerspectiveCamera;
export type { Shot };

/** A cable that passes this near a line of sight covers the pin, or its name. */
const CLEAR = 1;

/** The way of a cable with its two plugs, and how far each of them reaches round its line. */
interface Line {
  points: Vector3[];
  thick: number;
  plugs: number[];
}

/** Whether a part or a cable stands before a point, seen along `eye`. */
function hidden(from: Vector3, eye: Vector3, far: number, solid: Mesh[], lines: Line[]): boolean {
  return (
    new Raycaster(from, eye, 0, far).intersectObjects(solid, false).some((x) => x.distance > 0.8) ||
    covered(from, eye, lines)
  );
}

function covered(from: Vector3, eye: Vector3, lines: Line[]): boolean {
  const ray = new Ray(from, eye);
  const near = new Vector3();
  return lines.some(({ points, thick, plugs }) =>
    points.slice(1).some((p, i) => {
      const wide = i === 0 ? plugs[0]! : i === points.length - 2 ? plugs[1]! : thick;
      return ray.distanceSqToSegment(points[i]!, p, near) < (wide + CLEAR) ** 2 && near.distanceTo(from) > 0.8;
    }),
  );
}
