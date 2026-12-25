/** The arrows of a moment: which ways are still to go, and where beside its part each arrow is seen best. */
import { Box3, MathUtils, type PerspectiveCamera, Raycaster, type Scene, Vector3 } from "three";
import { shells, bodies } from "./shells.js";
import { equals, type Run, type Stand, type Stretch, type Timeline } from "./timeline.js";
import { AIR, MOST, round, Sight, straight, within, type Body, type Placed } from "./arrow.js";
import { corners, facing, looking } from "./layout.js";
import type { Coords } from "./bend.js";
import type { DrawnParts } from "./drawn-parts.js";
import type { CameraStage } from "./camera-stage.js";
import type { WireStage } from "./wire-stage.js";

export class ArrowStage {
  private loose = new Map<string, { name: string; points: Vector3[] }[][]>();
  /** The ways still to go, each from its beginning to its tip, as the last `find` left them. */
  signs: Vector3[][] = [];
  /** Where each way's arrow stands, kept until the reader has turned the picture. */
  private chosen = new Map<string, { piece: number; kind: string; back: number; front: number } | null>();
  private hidden = new Map<Stretch, boolean>();
  private now = new Map<string, Stand>();
  private through: ReadonlySet<string> = new Set();

  constructor(
    private timeline: Timeline,
    private parts: DrawnParts,
    private size: number,
    private scene: Scene,
    private camera: PerspectiveCamera,
    private host: HTMLElement,
    private framing: CameraStage,
    private wires: WireStage,
    /** The page's slider or time line: no arrow lies under it. */
    private bar: () => HTMLElement | null,
    /** What comes at the same time has one arrow together, at the first part. */
    private one = false,
  ) {}

  /** The camera has moved: where the arrows stand is looked for again. */
  forget(): void {
    this.hidden.clear();
    this.chosen.clear();
  }

  /** The pieces of what moves that hang together, each by the points that make its outline. */
  private piecesOf(what: string): { name: string; points: Vector3[] }[][] {
    const known = this.loose.get(what);
    if (known) {
      return known;
    }
    const all = this.timeline
      .members(what)
      .flatMap((name) => shells(this.parts.get(name)!.mesh.geometry).map((box) => ({ name, box })));
    const groups = bodies(all.map((x) => x.box));
    const out = (groups.length > 8 ? [all.map((_, i) => i)] : groups).map((own) => {
      const names = [...new Set(own.map((i) => all[i]!.name))];
      return names.map((name) => ({
        name,
        points: outermost(
          this.parts.get(name)!.shapes[1]!.points,
          own.filter((i) => all[i]!.name === name).map((i) => all[i]!.box),
        ),
      }));
    });
    this.loose.set(what, out);
    return out;
  }
  /** The arrows of a moment, one for each way that is seen. */
  private place(step: number, run: Run, time: number, twin = false): Vector3[][] {
    const own = this.host.getBoundingClientRect();
    const bar = this.bar();
    const taken = (bar && !bar.hidden ? [bar] : []).map((e) => {
      const r = e.getBoundingClientRect();
      return { left: r.left - own.left, top: r.top - own.top, right: r.right - own.left, bottom: r.bottom - own.top };
    });
    const sight = new Sight(this.camera, this.host.clientWidth, this.host.clientHeight, taken);
    return run.ways.flatMap((way, w) => {
      const leg = this.timeline.leg(way, time - run.from);
      if (!leg || (w && this.one) || ((w || twin) && this.behind(way, leg.stretch))) {
        return [];
      }
      const ends = this.bentEnds(step, run, way, leg.stretch, Math.max(leg.stretch.from, time - run.from));
      if (ends) {
        return ends.flatMap((p) => {
          const cut = within(ahead(p, sight), sight);
          return cut ? [cut] : [];
        });
      }
      const { a, b } = leg;
      const bends = Boolean(a.bent ?? b.bent);
      const room = (t: number) =>
        this.parts.bounds(this.timeline.members(way.what), this.timeline.matrices(step, run.from + t));
      const d = bends
        ? room(leg.stretch.to).getCenter(new Vector3()).sub(room(leg.stretch.from).getCenter(new Vector3()))
        : b.move.clone().sub(a.move);
      const turn = b.degrees - a.degrees;
      const poses = (t: number) => this.timeline.matrices(step, t);
      const pieces = bends ? [[]] : this.piecesOf(way.what);
      const far = Math.max(
        ...pieces.flat().flatMap(({ points }) => points.map((p) => p.clone().sub(b.at).cross(b.axis).length())),
      );
      const swings = Math.abs(MathUtils.degToRad(turn)) * far > d.length() * 0.8 && Math.abs(turn) > 1;
      if (!swings && d.length() < this.size * 0.004) {
        return [];
      }
      const pull = leg.stretch.do === "pull";
      // The way and its axis are told as in the finished product; a group that stands turned over turns them too. A bend's way is measured where it is seen.
      const carrier = (t: number) => this.timeline.carrier(step, t, way.what);
      const go = (t: number) => (bends ? d.clone() : facing(d, carrier(t))).normalize();
      const body = (i: number, at: Map<string, Stand>, back = 0, front = 0): Body => {
        const points = bends
          ? corners(this.parts.bounds(this.timeline.members(way.what), at))
          : pieces[i]!.flatMap(({ name, points }) => points.map((p) => p.clone().applyMatrix4(at.get(name)!)));
        const middle = new Box3().setFromPoints(points).getCenter(new Vector3());
        return { points, middle, back, front };
      };
      const pivot = (t: number) => {
        const now = this.timeline.along(way, t - run.from);
        return now.at.clone().add(now.move).applyMatrix4(carrier(t));
      };
      const options = (i: number, t: number, s: Sight, back = 0, front = 0) => {
        const own = body(i, poses(t), back, front);
        return swings
          ? round(own, facing(b.axis, carrier(t)), pivot(t), turn, go(t), s)
          : straight(own, go(t), pull, s);
      };
      const key = `${step} ${this.timeline.steps[step]!.runs.indexOf(run)} ${w} ${leg.index}`;
      let is = this.chosen.get(key);
      if (is === undefined) {
        is = this.choose(
          way,
          pieces.length,
          run.from + leg.middle,
          poses,
          (i) => {
            const own = body(i, poses(run.from + leg.middle));
            return swings
              ? [0, 0]
              : this.surface(bends ? [] : this.timeline.members(way.what), own, go(run.from + leg.middle));
          },
          options,
          this.framing.arriving(sight),
        );
        this.chosen.set(key, is);
      }
      if (!is) {
        return [];
      }
      const found = options(is.piece, time, sight, is.back, is.front);
      const [kind, nth] = is.kind.split(" ");
      const points = within(found.filter((o) => o.kind === kind)[Number(nth)]!.points, sight);
      return points ? [points] : [];
    });
  }
  /** How far the part's surface is from its middle, against and along the way it goes. Where the line meets nothing, as in a nut, its outermost points count. */
  private surface(names: string[], own: Body, d: Vector3): [number, number] {
    const most = Math.max(...own.points.map((p) => p.distanceTo(own.middle))) * 1.01;
    return [d, d.clone().negate()].map((go) => {
      const hit = new Raycaster(own.middle.clone().addScaledVector(go, -most), go, 0, 2 * most).intersectObjects(
        names.map((n) => this.parts.get(n)!.mesh),
        false,
      )[0];
      const far = Math.max(...own.points.map((p) => -p.clone().sub(own.middle).dot(go)));
      return hit ? Math.min(far, most - hit.distance) : far;
    }) as [number, number];
  }
  /** The place where an arrow is inside the picture, in sight, and off the part. */
  private choose(
    way: Run["ways"][number],
    count: number,
    middle: number,
    poses: (t: number) => Map<string, Stand>,
    surface: (i: number) => [number, number],
    options: (i: number, t: number, s: Sight, back?: number, front?: number) => Placed[],
    sight: Sight,
  ): { piece: number; kind: string; back: number; front: number } | null {
    const own = new Set(this.timeline.members(way.what));
    const at = poses(middle);
    const meshes = [...this.parts].filter(([, p]) => p.mesh.visible).map(([, p]) => p.mesh);
    this.scene.updateMatrixWorld();
    for (const n of own) {
      this.parts.get(n)!.mesh.matrixWorld.copy(at.get(n)!);
    }
    let best: { piece: number; kind: string; back: number; front: number } | null = null;
    let least = 6;
    for (let i = 0; i < count && least > 0.25; i++) {
      const [back, front] = surface(i);
      const seen = new Map<string, number>();
      options(i, middle, sight, back, front).forEach((o, rank) => {
        const nth = seen.get(o.kind) ?? 0;
        seen.set(o.kind, nth + 1);
        if (least <= 0.25) {
          return;
        }
        let cost = rank * 0.2 + i * 0.05;
        const n = o.points.length - 1;
        const samples = [0, 0.25, 0.5, 0.75, 1].map((k) => o.points[Math.round(k * n)]!);
        samples.forEach((p, k) => {
          const head = k === 4 ? 2.5 : 1;
          const px = sight.px(p);
          if (!sight.inside(px)) {
            cost += 2 * head;
          } else if (sight.covers(px)) {
            cost += 1.2 * head;
          }
          const eye = sight.camera.position;
          const to = p.clone().sub(eye);
          const far = to.length();
          const hits = new Raycaster(eye, to.normalize()).intersectObjects(meshes, false);
          const hit = hits[0];
          if (!hit) {
            return;
          }
          if (hit.distance < far) {
            cost += (o.kind === "end" || o.kind === "middle" ? 0.4 : 0.9) * head;
          } else if (own.has(hit.object.name) && !(k > 2 && o.kind === "behind")) {
            cost += 0.12;
          }
        });
        if (cost < least) {
          least = cost;
          best = { piece: i, kind: `${o.kind} ${nth}`, back, front };
        }
      });
    }
    this.scene.updateMatrixWorld(true);
    return best;
  }
  /** Finds the arrows of this moment; the page draws them over the picture. */
  find(
    frame: { step: number | null; time: number; still?: boolean },
    now: Map<string, Stand>,
    through: ReadonlySet<string>,
  ): void {
    this.now = now;
    this.through = through;
    this.signs = [];
    const { step, time } = frame;
    if (step === null) {
      return;
    }
    this.signs = this.wires.arrows(new Sight(this.camera, this.host.clientWidth, this.host.clientHeight));
    if (this.signs.length) {
      return;
    }
    if (frame.still) {
      this.chosen.clear();
      this.hidden.clear();
    } // the arrows of parts still to come were looked for from another side
    const next = this.timeline.steps[step]!.runs.find(
      (r) => time >= r.from - 0.3 && time < r.to + (r.glue && !r.ways[0]!.stretches[0]!.places[0]!.bent ? r.still : 0),
    );
    if (next) {
      this.signs = [next, ...(frame.still ? this.beside(next) : [])].flatMap((r) =>
        this.place(step, r, Math.min(Math.max(time, r === next ? time : r.from), r.to - 1e-3), r !== next),
      ); // what is glued on is pressed on for a while
    }
  }

  /** The equal parts after this one that go in before the camera leaves. */
  private beside(run: Run): Run[] {
    const later = equals(run).slice((run.round?.index ?? 0) + 1);
    const other = later.findIndex((r) => r.move.view);
    return other < 0 ? later : later.slice(0, other);
  }

  /** Whether something solid hides a twin; its arrow would seem to push what is before it. Kept until the camera has moved. */
  private behind(way: Run["ways"][number], s: Stretch): boolean {
    let is = this.hidden.get(s);
    if (is !== undefined) {
      return is;
    }
    const own = new Set(this.timeline.members(way.what));
    const to = this.parts.bounds(own, this.now).getCenter(new Vector3()).sub(this.camera.position);
    const ray = new Raycaster(this.camera.position, to.clone().normalize(), 0, to.length());
    const first = ray.intersectObjects(
      [...this.parts].filter(([, p]) => p.mesh.visible && !p.mesh.material.transparent).map(([, p]) => p.mesh),
      false,
    )[0];
    is = Boolean(first && !own.has(first.object.name));
    if (!this.framing.flying) {
      this.hidden.set(s, is);
    }
    return is;
  }

  /** Which end of what is fed along its line the arrow goes with, chosen once for each stretch. */
  private fedEnds = new Map<Stretch, number>();
  /**
   * The end that leads, unless it cannot be seen and the other one can: a cover that runs under a floor is pushed by
   * its handle, and that is the way the reader has to see. It is asked from the page's own view, so that the arrow does
   * not jump while the part moves or the reader turns the picture.
   */
  private fedEnd(
    step: number,
    run: Run,
    way: Run["ways"][number],
    s: Stretch,
    lead: number,
    trace: (side: number, time: number) => Vector3[],
  ): number {
    let end = this.fedEnds.get(s);
    if (end === undefined) {
      const hidden = this.hiddenFrom(step, run.from + s.from, this.timeline.members(way.what));
      const unseen = (side: number) => {
        const points = trace(side, s.from).filter((_, i) => i % 10 === 0);
        return points.filter(hidden).length > points.length / 2;
      };
      this.fedEnds.set(s, (end = unseen(lead) && !unseen(1 - lead) ? 1 - lead : lead));
    }
    return end;
  }
  /** Whether something solid stands between a point and the page's own view of this moment; `own` and what is see-through there hide nothing. */
  private hiddenFrom(step: number, time: number, own: string[]): (point: Vector3) => boolean {
    const poses = this.timeline.matrices(step, time);
    const solid = [...this.timeline.steps[step]!.visible]
      .filter((n) => !own.includes(n) && !this.through.has(n))
      .map((n) => {
        const { mesh } = this.parts.get(n)!;
        mesh.matrixWorld.copy(poses.get(n)!);
        return mesh;
      });
    const eye = looking(this.framing.view!).eye;
    const near = 5e-3 * this.size;
    return (point) =>
      new Raycaster(point.clone().addScaledVector(eye, near), eye).intersectObjects(solid, false).length > 0;
  }
  /** A part that bends: the ways of its two ends where it lies still, on the side the camera sees; the way of the end that leads, in its middle, where it is fed along its line. */
  private bentEnds(step: number, run: Run, way: Run["ways"][number], s: Stretch, time: number): Vector3[][] | null {
    const bent = s.places[0]!.bent;
    const next = s.places.at(-1)!.bent?.a ?? bent?.bend.shapes.at(-1);
    if (!bent || !next || (bent.a.line === next.line && bent.a.slide === next.slide)) {
      return null;
    }
    const drawn = this.timeline.members(way.what).map((n) => ({ n, p: this.parts.get(n)! }));
    const all = drawn.map(({ n, p }) => ({
      n,
      p,
      c: this.parts.seenFrom(bent.bend, p.glow.geometry, p.shapes[1]!.points),
    }));
    const fed = bent.a.slide !== next.slide;
    const trace = (side: number, time: number): Vector3[] => {
      const own = all.reduce((a, b) => ((side ? b.c.range[1] > a.c.range[1] : b.c.range[0] < a.c.range[0]) ? b : a));
      const { points } = own.p.shapes[1]!;
      const end = own.c.range[side]!;
      const eye = this.camera.position;
      let best = -1;
      let near = Infinity;
      let first = -1;
      let last = -1;
      own.c.own.s.forEach((v, i) => {
        const d = Math.abs(v - end) < 0.05 ? eye.distanceTo(new Vector3().fromArray(points, 3 * i)) : Infinity;
        if (d < near) {
          near = d;
          best = i;
        }
        const z = own.c.own.z;
        if (d < Infinity) {
          if (first < 0 || z[i]! < z[first]!) {
            first = i;
          }
          if (last < 0 || z[i]! > z[last]!) {
            last = i;
          }
        }
      });
      const { own: c } = own.c;
      const from = MathUtils.clamp(time, s.from, s.to);
      const path = (best: number) => {
        const one: Coords = {
          s: c.s.slice(best, best + 1),
          along: c.along.slice(best, best + 1),
          off: c.off.slice(best, best + 1),
          z: c.z.slice(best, best + 1),
          home: c.home.slice(best, best + 1),
        };
        const to = new Float32Array(3);
        return Array.from({ length: 80 }, (_, i) => {
          const at = this.timeline.matrices(step, run.from + from + ((s.to - from) * i) / 79).get(own.n)!;
          if (at.bent) {
            at.bent.bend.apply(at.bent, one, own.c.range, to);
          } else {
            to.set(points.slice(3 * best, 3 * best + 3));
          }
          return new Vector3(...to).applyMatrix4(at);
        });
      };
      if (!fed) {
        return path(best);
      }
      const other = path(last);
      return path(first).map((p, i) => p.lerp(other[i]!, 0.5));
    };
    if (!fed) {
      return [0, 1].map((side) => trace(side, time));
    }
    return [trace(this.fedEnd(step, run, way, s, next.slide < bent.a.slide ? 0 : 1, trace), time)];
  }
}

/** A bent part's end: the first of the way that is still to go, clear of the end itself. */
function ahead(points: Vector3[], sight: Sight): Vector3[] {
  const out: Vector3[] = [];
  let long = 0;
  let was = sight.px(points[0]!);
  const air = 1.6 * AIR * sight.size;
  const most = MOST * sight.size;
  for (const [i, p] of points.entries()) {
    const at = sight.px(p);
    const by = Math.hypot(at.x - was.x, at.y - was.y);
    const from = long;
    was = at;
    long += by;
    if (!i || long <= air) {
      continue;
    }
    const q = points[i - 1]!;
    if (!out.length) {
      out.push(q.clone().lerp(p, (air - from) / by));
    }
    if (long >= air + most) {
      out.push(q.clone().lerp(p, (air + most - from) / by));
      break;
    }
    out.push(p);
  }
  return out.length > 1 ? out : points;
}
/** The points of a mesh inside some boxes that stand out furthest, in many directions: enough for its outline. */
function outermost(points: Float32Array, boxes: Box3[]): Vector3[] {
  const own: Vector3[] = [];
  const near = boxes.map((b) => b.clone().expandByScalar(0.01));
  for (let i = 0; i < points.length; i += 3) {
    const p = new Vector3(points[i], points[i + 1], points[i + 2]);
    if (near.some((b) => b.containsPoint(p))) {
      own.push(p);
    }
  }
  if (own.length < 160) {
    return own;
  }
  const out = new Set<Vector3>();
  const n = 140;
  for (let i = 0; i < n; i++) {
    const z = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - z * z);
    const a = i * 2.39996;
    const d = new Vector3(r * Math.cos(a), r * Math.sin(a), z);
    let best = own[0]!;
    let most = -Infinity;
    for (const p of own) {
      const k = p.dot(d);
      if (k > most) {
        most = k;
        best = p;
      }
    }
    out.add(best);
  }
  return [...out];
}
