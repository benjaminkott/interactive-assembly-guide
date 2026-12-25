/** The glue of a step: where it goes on, what makes room for it, the drops and films of a moment and the bottle. */
import { Box3, MathUtils, type Mesh, type PerspectiveCamera, Raycaster, type Scene, Sphere, Vector3 } from "three";
import { equals, type Cue, type Run, type Stand, type Timeline } from "./timeline.js";
import type { View } from "./format.js";
import type { DrawnParts } from "./drawn-parts.js";
import type { Sight } from "./arrow.js";
import { looking, type Near } from "./layout.js";
import { inOrder, type Glue, type Glues } from "./glue.js";
import { along, GlueLook } from "./glue-look.js";

/** The glue of a move as it is drawn: each drop or film with the part of the time in which it is laid, the bottle's own way over them, which films it covers from their other end, and the parts that make room for it. */
export interface Laying {
  run: Run;
  glue: Glue;
  times: [number, number][];
  led: number[];
  back: boolean[];
  aside: Set<string>;
}
/** Pixels: the bottle's length as a share of the picture's height, and the least radius of a drop and of a line, so that they are found on a phone. */
const BOTTLE = 0.16;
const DOT = 2.6;
const BEAD = 1.5;
export class GlueStage {
  readonly look = new GlueLook();
  private layings = new Map<number, Laying[]>();
  /** Where the bottle stands at this moment, for the words beside it. */
  bottle: {
    kind: Glue["kind"];
    count: number;
    long: number;
    stops: { at: Vector3; d: Vector3 }[];
    drops: Vector3[];
  } | null = null;

  constructor(
    private timeline: Timeline,
    private parts: DrawnParts,
    private glues: Glues | null,
    private size: number,
    private scene: Scene,
    private host: HTMLElement,
    private camera: PerspectiveCamera,
    /** Where the stage looks from for a cue; a close look at glue is told there. */
    private looks: Map<Cue, View>,
  ) {}

  get group() {
    return this.look.group;
  }

  dispose(): void {
    this.look.dispose();
  }

  /** The glue of a step: where the camera has to look from to see it, and what stands in the way. Worked out once, when the step is first shown. */
  of(step: number | null): Laying[] {
    if (step === null || !this.glues) {
      return [];
    }
    const known = this.layings.get(step);
    if (known) {
      return known;
    }
    const out: Laying[] = [];
    const plan = this.timeline.steps[step]!;
    const all = this.glues.of(step);
    this.layings.set(step, out);
    for (const [run, glue] of all) {
      const cue = plan.cues.find((c) => c.glue === run)!;
      const poses = this.timeline.matrices(step, run.glue!.from);
      const spots = glue.spots.map((s) => this.glues!.seen(s, poses.get(s.part)!));
      const carriers = new Set(glue.spots.map((s) => s.part));
      const comes = new Set(
        equals(run)
          .flatMap((r) => r.ways)
          .flatMap((w) => this.timeline.members(w.what))
          .filter((n) => !carriers.has(n)),
      );
      const later = new Set(
        plan.runs
          .slice(plan.runs.indexOf(equals(run).at(-1)!) + 1)
          .flatMap((r) => r.ways.flatMap((w) => this.timeline.members(w.what)))
          .filter((n) => !carriers.has(n) && !comes.has(n)),
      );
      const meshes = (names: Iterable<string>) =>
        [...names].map((n) => {
          const m = this.parts.get(n)!.mesh;
          m.matrixWorld.copy(poses.get(n)!);
          return m;
        });
      const rest = meshes([...plan.visible].filter((n) => !comes.has(n) && !later.has(n)));
      const { view, seen } = this.facing(this.looks.get(cue) ?? cue.view, spots, rest);
      const eye = looking(view).eye;
      const all = spots.map((_, i) => i);
      const front = all.filter((i) => seen[i]);
      const told =
        glue.kind === "line"
          ? all
          : glue.kind === "drops"
            ? this.clearOf(
                front.length ? front : all,
                spots.map((s) => s.at),
                view,
              )
            : all.filter((i) => !front.length || front.some((k) => glue.spots[k]!.film === glue.spots[i]!.film));
      // What is glued on later may wait where it hides the glue.
      const waits = meshes(later);
      const far = 4 * this.size;
      const aside = new Set(comes);
      if (waits.length) {
        for (const i of told) {
          for (const h of new Raycaster(
            spots[i]!.at.clone().addScaledVector(eye, 1e-3 * this.size),
            eye,
            0,
            far,
          ).intersectObjects(waits, false)) {
            aside.add(h.object.name);
          }
        }
      }
      for (const w of plan.runs.flatMap((r) => r.ways)) {
        const own = this.timeline.members(w.what);
        if (own.some((n) => aside.has(n))) {
          for (const n of own) {
            if (!carriers.has(n)) {
              aside.add(n);
            }
          }
        }
      }
      const area = glue.kind === "area";
      const films = [...new Set(told.map((i) => glue.spots[i]!.film))];
      const ends = area
        ? films.flatMap((k) => {
            const f = glue.films[k]!;
            const p = poses.get(f.part)!;
            const out: Vector3[] = [];
            for (let i = 0; i < f.points.length; i += 3) {
              out.push(
                p.bent
                  ? this.glues!.seen({ part: f.part, at: new Vector3().fromArray(f.points, i), normal: f.normal }, p).at
                  : new Vector3().fromArray(f.points, i).applyMatrix4(p),
              );
            }
            return out;
          })
        : told.map((i) => spots[i]!.at);
      const ball = new Box3().setFromPoints(ends).getBoundingSphere(new Sphere());
      const carrier = this.parts.bounds(carriers, poses).getBoundingSphere(new Sphere());
      ball.radius = Math.max(1.3 * ball.radius, 0.42 * carrier.radius);
      this.looks.set(cue, { turn: view.turn, tilt: view.tilt, ball } as Near);
      // The bottle goes to those the reader sees; the others get theirs meanwhile. A long face takes longer than a short one.
      const lean = looking(view).right.add(looking(view).up);
      const ways = glue.films.map((f) =>
        [0, f.path.length - 1].map((i) =>
          this.glues!.seen({ part: f.part, at: f.path[i]!.at, normal: f.normal }, poses.get(f.part)!).at.dot(lean),
        ),
      );
      const back = ways.map(([a, b]) => b! < a!);
      const led = area ? inOrder(films.map((k) => ({ k, at: spots[5 * k + 2]!.at }))).map(({ k }) => k) : told;
      const long = led.map((k) => (area ? glue.films[k]!.long : 1));
      const total = long.reduce((a, b) => a + b, 0);
      const least = 0.5 / led.length;
      const parts = long.map((l) => least + ((1 - least * led.length) * l) / total);
      const count = area ? glue.films.length : spots.length;
      const times = Array.from({ length: count }, (_, i): [number, number] => {
        const k = led.indexOf(i);
        const at = k < 0 ? i / count : parts.slice(0, k).reduce((a, b) => a + b, 0);
        return [at, Math.min(1, at + (k < 0 ? 1 / count : parts[k]!))];
      });
      out.push({ run, glue, times, led, back, aside });
    }
    this.scene.updateMatrixWorld(true);
    return out;
  }
  /** The bottle leans to the upper right as a rule: it goes that way over a face too, so that it does not stand before the drops there are. */
  private clearOf(order: number[], at: Vector3[], view: View): number[] {
    const { right, up } = looking(view);
    const lean = right.add(up).normalize();
    const by = (i: number) => at[i]!.dot(lean);
    const own = [...order];
    const a = at[own[0]!]!;
    const b = at[own.at(-1)!]!;
    const d = b.clone().sub(a).normalize();
    const row = own.every((i) => {
      const p = at[i]!.clone().sub(a);
      return p.addScaledVector(d, -p.dot(d)).length() < 0.15 * a.distanceTo(b);
    });
    return !row && own.length < 7
      ? own.sort((i, j) => by(i) - by(j))
      : by(own.at(-1)!) < by(own[0]!)
        ? own.reverse()
        : own;
  }
  /** The view nearest to the one the step has from which the glue is seen, not from too flat, with nothing before it. */
  private facing(
    base: View,
    spots: { at: Vector3; normal: Vector3 }[],
    solid: Mesh[],
  ): { view: View; seen: boolean[] } {
    const worth = (v: View) => {
      const eye = looking(v).eye;
      return { eye, each: spots.map((s) => MathUtils.clamp((s.normal.dot(eye) - 0.08) / 0.5, 0, 1)) };
    };
    const sum = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    const views = [
      base,
      ...[0, 15, -15, 30, -30, 45, -45, 60, -60, 80, -80, 100, -100, 125, -125, 150, -150, 180].flatMap((by) =>
        [-55, -35, -15, 8, 20, 32, 45, 60, 72].map((tilt): View => ({ turn: base.turn + by, tilt })),
      ),
    ];
    const all = views.map((view) => {
      const { eye, each } = worth(view);
      const way = Math.acos(MathUtils.clamp(eye.dot(looking(base).eye), -1, 1)) / Math.PI;
      return { view, eye, each, cost: 0.35 * way + (view.tilt < 0 && base.tilt >= 0 ? 0.08 : 0), most: 0 };
    });
    for (const v of all) {
      v.most = sum(v.each) - v.cost;
    }
    all.sort((a, b) => b.most - a.most);
    const some = spots.length > 12 ? Math.ceil(spots.length / 12) : 1;
    let best: { view: View; seen: boolean[] } | null = null;
    let value = -Infinity;
    for (const v of all) {
      if (v.most <= value) {
        break;
      }
      const free = spots.map(
        (s, i) =>
          v.each[i]! > 0 &&
          (i % some !== 0 ||
            !new Raycaster(
              s.at.clone().addScaledVector(s.normal, 2e-3 * this.size),
              v.eye,
              0,
              6 * this.size,
            ).intersectObjects(solid, false).length),
      );
      const own = sum(v.each.map((e, i) => (free[i] ? e : 0))) - v.cost;
      if (own > value) {
        value = own;
        best = { view: v.view, seen: free };
      }
    }
    return best!;
  }
  /** Draws the glue of a moment. It lies flat and is gone when the part has come, or the last of several equal ones. How large a drop is depends on how near the camera stands. */
  draw(step: number | null, time: number, poses: Map<string, Stand>, sight: Sight): void {
    this.look.clear();
    let n = 0;
    let beads = 0;
    for (const { run, glue, times, back } of this.of(step)) {
      const { from, to } = run.glue!;
      if (time <= from || time >= equals(run).at(-1)!.to) {
        continue;
      }
      const share = MathUtils.clamp((time - from) / (to - from), 0, 1);
      glue.films.forEach((f, i) => {
        const m = poses.get(f.part)!;
        const [a, b] = times[i]!;
        this.look.spread(
          f,
          m,
          MathUtils.clamp((share - a) / (b - a), 0, 1),
          back[i]!,
          4e-4 * this.size,
          m.bent ? (p) => this.glues!.seen({ part: f.part, at: p, normal: f.normal }, m).at : null,
        );
      });
      if (glue.kind === "area") {
        continue;
      }
      const line = glue.kind === "line";
      const now = glue.spots.map((s, i) => {
        const { at, normal } = this.glues!.seen(s, poses.get(s.part)!);
        const own = this.thick(s, line, sight.unit(at));
        const full = own * 0.6;
        let height = full;
        if (s.meets && time > run.from) {
          const away = this.glues!.seen(s.meets, poses.get(s.meets.part)!).at.sub(at);
          const up = away.dot(normal);
          if (away.addScaledVector(normal, -up).length() < 3 * own) {
            height = MathUtils.clamp(up, 0, full);
          }
        }
        return {
          at,
          normal,
          r: own,
          height,
          grown: line ? 1 : MathUtils.clamp((share - times[i]![0]) / (times[i]![1] - times[i]![0]) / 0.7 - 0.4, 0, 1),
        };
      });
      if (line) {
        if (now.some((p) => p.height > 0.02)) {
          this.look.lay(beads++, now, Math.min(...now.map((p) => p.r)), Math.min(...now.map((p) => p.height)), share);
        }
      } else {
        for (const p of now) {
          const k = Math.cbrt(p.grown);
          if (p.height > 0.02) {
            this.look.put(n++, p.at, p.normal, p.r * k, p.height * k);
          }
        }
      }
    }
  }
  /** The radius of a drop or a line: as in the hand, larger where one would not see it, never wider than the face it sits on. */
  private thick({ r, most }: Glue["spots"][number], line: boolean, unit: number): number {
    return Math.max(1 / unit, Math.min(most, Math.max(r, (line ? BEAD : DOT) / unit)));
  }
  /** The bottle: over a face to and fro, along a line, or from drop to drop, lifted between them. It is as large in every picture, so it is placed when the camera stands. */
  placeBottle(step: number | null, time: number, poses: Map<string, Stand>, sight: Sight): void {
    this.bottle = null;
    if (step === null) {
      return;
    }
    for (const { run, glue, led, back, times } of this.of(step)) {
      const { from, to } = run.glue!;
      if (time < from - 0.25 || time > to + 0.12) {
        continue;
      }
      const { kind } = glue;
      const share = MathUtils.clamp((time - from) / (to - from), 0, 1);
      const see = (a: { part: string; at: Vector3; normal: Vector3 }) => this.glues!.seen(a, poses.get(a.part)!);
      const own = (
        kind === "area" ? led.flatMap((k) => glue.spots.filter((s) => s.film === k)) : led.map((i) => glue.spots[i]!)
      ).map(see);
      const long = Math.max(56, BOTTLE * this.host.clientHeight) / sight.unit(own[0]!.at);
      let at: Vector3;
      let normal: Vector3;
      if (kind === "area") {
        const k = led.findLast((k) => share >= times[k]![0]) ?? led[0]!;
        const f = glue.films[k]!;
        const [a, b] = times[k]!;
        const done = MathUtils.clamp((share - a) / (b - a), 0, 1);
        const x = (back[k] ? 1 - done : done) * (f.path.length - 1);
        const i = Math.min(f.path.length - 2, Math.floor(x));
        const p = f.path[i]!;
        const q = f.path[i + 1]!;
        // Over a wide face the hand goes to and fro, over a strip straight on.
        const sway = 0.55 * Math.sin(Math.PI * 5 * done) * MathUtils.smoothstep(f.wide / f.long, 0.1, 0.4);
        ({ at, normal } = see({
          part: f.part,
          at: p.at
            .clone()
            .addScaledVector(p.side, sway)
            .lerp(q.at.clone().addScaledVector(q.side, sway), x - i),
          normal: f.normal,
        }));
      } else if (kind === "line") {
        const p = along(
          own.map((o) => o.at),
          share,
        );
        at = p.at;
        normal = own[p.index]!.normal;
        at.addScaledVector(normal, this.thick(glue.spots[0]!, true, sight.unit(at)) * 0.6);
      } else {
        const x = Math.min(share * own.length, own.length - 1e-6);
        const i = Math.floor(x);
        const k = MathUtils.smoothstep(x - i, 0, 0.3);
        const was = own[Math.max(0, i - 1)]!;
        const is = own[i]!;
        at = was.at.clone().lerp(is.at, k);
        normal = was.normal.clone().lerp(is.normal, k);
        if (normal.length() < 0.1) {
          normal.copy(is.normal);
        }
        normal.normalize();
        at.addScaledVector(
          normal,
          this.thick(glue.spots[led[i]!]!, false, sight.unit(at)) * 0.6 +
            (i ? 0.15 * long * Math.sin(Math.PI * k) : 0.15 * long * (1 - k)),
        );
      }
      const few = own.filter((_, i) => i % Math.ceil(own.length / 4) === 0 || i === own.length - 1);
      const stops = (kind === "drops" ? own : few).map((o) => ({
        at: o.at,
        d: this.look.hold(o.at, o.normal, long, this.camera),
      }));
      this.bottle = {
        kind,
        count: glue.spots.length,
        long,
        stops: [{ at, d: this.look.hold(at, normal, long, this.camera) }, ...stops],
        drops: (kind === "drops" ? own : few).map((o) => o.at),
      };
      return;
    }
  }
}
