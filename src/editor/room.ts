/** What the shapes of the parts say: which way a part can leave, what is in its way, and what it lies against. */
import { Box3, Vector3, type Matrix4 } from "three";
import type { LoadedPart } from "../load.js";
import { dot, same, shapesOf, type Shape } from "../shapes.js";
import { sweep, turned, type Hit } from "../sweep.js";
import { Along, type Look } from "../ways.js";
import { long, times, unit, type Stage, type V } from "./moves.js";
import { SIDES, type Places } from "./ways.js";

/** As fine as a person's correction needs it, and quick enough to look at every side while one waits. */
const FINE = 140;

export class Room implements Places {
  readonly size: number;
  readonly centre: V;
  private boxes = new Map<string, Box3>();
  private made: Shape[] | null = null;
  private index = new Map<string, number>();
  private lines = new Map<string, Along>();
  private looks = new Map<string, Look>();

  constructor(
    private parts: ReadonlyMap<string, LoadedPart>,
    private membersOf: (name: string) => string[],
  ) {
    for (const [name, p] of parts) {
      this.index.set(name, this.index.size);
      this.boxes.set(name, new Box3().setFromBufferAttribute(p.geometry.getAttribute("position") as never));
    }
    const whole = [...this.boxes.values()].reduce((a, b) => a.union(b), new Box3());
    this.size = whole.getSize(new Vector3()).length() / 2 || 1;
    this.centre = whole.getCenter(new Vector3()).toArray() as V;
  }
  /** The groups have changed. */
  regroup(membersOf: (name: string) => string[]): void {
    this.membersOf = membersOf;
  }
  /** Only the parts that are loaded; what a group names beside them is said elsewhere. */
  own(name: string): string[] {
    return this.membersOf(name).filter((n) => this.boxes.has(n));
  }
  box(name: string): Box3 {
    return this.own(name).reduce((all, n) => all.union(this.boxes.get(n)!), new Box3());
  }
  middle(name: string): V {
    return this.box(name).getCenter(new Vector3()).toArray() as V;
  }

  /** Working this out takes a moment, so it waits until somebody asks. */
  private get shapes(): Shape[] {
    this.made ??= shapesOf(
      [...this.parts].map(([id, { geometry: g }]) => ({
        id,
        parts: [id],
        points: Float32Array.from((g.index ? g.toNonIndexed() : g).getAttribute("position").array),
      })),
    );
    return this.made;
  }
  /** Whether two parts have the same shape, whichever way each of them stands. A left one and a right one have not. */
  same(a: string, b: string): boolean {
    return same(this.shapes[this.index.get(a)!]!, this.shapes[this.index.get(b)!]!);
  }
  private bodies = new Map<string, { centre: V; probes: Vector3[]; points: Float32Array }>();
  /** The middle of the surface of a part, which turns with it, and some of its points. */
  body(name: string): { centre: V; probes: Vector3[]; points: Float32Array } {
    let own = this.bodies.get(name);
    if (!own) {
      const { points } = this.shapes[this.index.get(name)!]!.body;
      const [a, b, c, sum] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
      let all = 0;
      for (let i = 0; i + 8 < points.length; i += 9) {
        a.fromArray(points, i);
        b.fromArray(points, i + 3);
        c.fromArray(points, i + 6);
        const area = b.clone().sub(a).cross(c.clone().sub(a)).length();
        sum.addScaledVector(a.add(b).add(c), area / 3);
        all += area;
      }
      const every = 3 * Math.max(1, Math.floor(points.length / 3 / 60));
      const probes: Vector3[] = [];
      for (let i = 0; i + 2 < points.length; i += every) {
        probes.push(new Vector3().fromArray(points, i));
      }
      own = { centre: sum.divideScalar(all || 1).toArray() as V, probes, points };
      this.bodies.set(name, own);
    }
    return own;
  }
  /** Whether a part that is moved covers another one: how far their corners lie apart on the average, or null where even the boxes differ. */
  covers(a: string, b: string, m: Matrix4): number | null {
    const [mine, its] = [this.body(a), this.body(b)];
    const [box, v] = [new Box3(), new Vector3()];
    for (let i = 0; i + 2 < mine.points.length; i += 3) {
      box.expandByPoint(v.fromArray(mine.points, i).applyMatrix4(m));
    }
    const other = this.boxes.get(b)!;
    if (box.min.distanceTo(other.min) > this.near || box.max.distanceTo(other.max) > this.near) {
      return null;
    }
    let sum = 0;
    for (const p of mine.probes) {
      v.copy(p).applyMatrix4(m);
      let least = Infinity;
      for (let i = 0; i + 2 < its.points.length; i += 3) {
        least = Math.min(
          least,
          (its.points[i]! - v.x) ** 2 + (its.points[i + 1]! - v.y) ** 2 + (its.points[i + 2]! - v.z) ** 2,
        );
      }
      sum += Math.sqrt(least);
    }
    return sum / (mine.probes.length || 1);
  }
  /** Whether a part that is round about an axis goes along it, as a screw or a plug does, and how far its thread or its ribs reach from there. */
  private axial(name: string, out: V, m?: Matrix4): { thread: number; barbed: boolean } | null {
    const { axis, crest, barbed } = this.shapes[this.index.get(name)!]!;
    const own = axis && (m ? (new Vector3(...axis).transformDirection(m).toArray() as V) : axis);
    return own && Math.abs(dot(own, out)) > 0.99 ? { thread: crest, barbed } : null;
  }
  /** How wide a strip may be in the way of a part before it is an obstacle; `along`: it goes along its axis, where a thread cuts in and ribs squeeze in. */
  private give(s: Shape, tight: boolean, along: boolean): number {
    const size = tight ? Math.min(1.6, 0.25 * s.size[2]) : Math.min(0.4, 0.08 * s.size[2]);
    // A strip as wide as the thread is deep is seen up to a tenth wider in the grid.
    return Math.max(s.play, along ? 1.1 * s.notch : 0, size);
  }
  private look(name: string, line: V): Look {
    const key = `${line.map((x) => x.toFixed(4))} ${name}`;
    let own = this.looks.get(key);
    if (!own) {
      const along = `${line.map((x) => x.toFixed(4))}`;
      if (!this.lines.has(along)) {
        this.lines.set(along, new Along(this.shapes, line, Math.min(0.4, Math.max(0.05, this.size * 0.002))));
      }
      this.looks.set(
        key,
        (own = this.lines.get(along)!.look(this.index.get(name)!, undefined, FINE, undefined, this.axial(name, line))),
      );
    }
    return own;
  }
  /** Every part beside one of these, seen along a direction: how wide it stands in the way, and how far it is to be past it. */
  private *beside(name: string, out: V, there: ReadonlySet<string>, tight = false) {
    // One look along a line answers for both of its ends.
    const forth = (out.find((x) => Math.abs(x) > 1e-6) ?? 1) > 0;
    const line = (forth ? out : out.map((x) => -x + 0)) as V;
    const own = new Set(this.own(name));
    const names = [...this.index.keys()];
    for (const n of own) {
      const look = this.look(n, line);
      const s = this.shapes[this.index.get(n)!]!;
      const slack = Math.max(2 * look.cell, this.give(s, tight, !!this.axial(n, line)));
      for (const [j, p] of look.pairs) {
        const other = names[j]!;
        if (there.has(other) && !own.has(other)) {
          yield { other, wide: forth ? p.ahead : p.behind, far: forth ? p.out : p.back, slack };
        }
      }
    }
  }
  /**
   * What a part runs through on its way, stage by stage, and nothing beyond where the way begins. `parts` are what moves and
   * `others` what is there, each as it stands seen from the place the way ends at; `tight`: it may squeeze past a catch or a thread.
   */
  hits(
    parts: ReadonlyMap<string, Matrix4>,
    stages: Stage[],
    others: ReadonlyMap<string, Matrix4>,
    tight = false,
  ): (Hit & { other: string })[] {
    // Where each stretch in one line ends, counted back from the part's place.
    const lines: { out: V; far: number; end: V }[] = [];
    let end: V = [0, 0, 0];
    for (const { by } of [...stages].reverse()) {
      const far = long(by);
      const out = times(unit(by), -1);
      const last = lines.at(-1);
      if (last?.out.every((x, k) => Math.abs(x - out[k]!) < 1e-6)) {
        last.far += far;
      } else if (far > 1e-6) {
        lines.push({ out, far, end });
      }
      end = end.map((x, k) => x - by[k]!) as V;
    }
    const found = new Map<string, Hit & { other: string }>();
    for (const [n, own] of parts) {
      const s = this.shapes[this.index.get(n)!]!;
      for (const { out, far, end } of lines) {
        const along = this.axial(n, out, own);
        const give = this.give(s, tight, !!along);
        const box = this.boxAt(n, own).translate(new Vector3(...end));
        box.union(box.clone().translate(new Vector3(...times(out, far))));
        for (const [other, m] of others) {
          if (!this.boxes.has(other) || !this.boxAt(other, m).intersectsBox(box)) {
            continue;
          }
          const [a, b] = [this.points(n, out, own), this.points(other, out, m)];
          const hit = sweep(a, b, out, end, far, FINE, Math.min(0.4, Math.max(0.05, this.size * 0.002)), along);
          if (hit && hit.wide > Math.max(2 * hit.cell, give) && hit.wide > (found.get(other)?.wide ?? 0)) {
            found.set(other, { ...hit, other });
          }
        }
      }
    }
    return [...found.values()].sort((a, b) => b.wide - a.wide);
  }
  private seen = new Map<string, Float32Array>();
  /** The points of a part with a direction as their third axis. A part that stands in its place is asked for again and again. */
  private points(name: string, out: V, m: Matrix4): Float32Array {
    const own = this.shapes[this.index.get(name)!]!.body.points;
    if (!isHome(m)) {
      return turned(own, out, m);
    }
    const key = `${out.map((x) => x.toFixed(4))} ${name}`;
    let points = this.seen.get(key);
    if (!points) {
      this.seen.set(key, (points = turned(own, out)));
    }
    return points;
  }

  /** What a part would run through when it leaves in this direction, of the parts that are there. `tight`: it may squeeze past a catch or a thread. */
  blocked(name: string, out: V, there: ReadonlySet<string>, tight = false): string[] {
    const all = [...this.beside(name, out, there, tight)].filter((p) => p.wide > p.slack);
    return [...new Set(all.sort((a, b) => b.wide - a.wide).map((p) => p.other))];
  }
  /** How far a part goes to be seen apart from what is there: past all it goes through, and then a little. */
  away(name: string, out: V, there: ReadonlySet<string>): number {
    const past = Math.max(0, ...[...this.beside(name, out, there)].map((p) => p.far).filter(Number.isFinite));
    const s = this.box(name).getSize(new Vector3());
    const long = Math.abs(s.x * out[0]) + Math.abs(s.y * out[1]) + Math.abs(s.z * out[2]);
    return Math.round((past + Math.max(0.3 * Math.min(long, this.size / 1.5), 0.08 * this.size)) * 10) / 10;
  }
  /** Where a part comes from when nobody has said it: from above if it can, else from the first free side. */
  comes(name: string, there: ReadonlySet<string>): V {
    const order = ["above", "front", "right", "left", "back", "below"].map((key) => SIDES.find((s) => s.key === key)!);
    const side = order.find((s) => !this.blocked(name, s.d as V, there).length) ?? order[0]!;
    const far = this.away(name, side.d as V, there);
    return side.d.map((x) => x * far + 0) as V;
  }
  /** Whether two parts may touch, each as it stands. Boxes answer it: a part is never said to hang in the air when it may touch something. */
  touch(a: Box3, b: Box3): boolean {
    return a.clone().expandByScalar(this.near).intersectsBox(b);
  }
  /** How near is as good as touching. */
  get near(): number {
    return Math.max(0.5, 0.005 * this.size);
  }
  /** The box round a part where it stands. */
  boxAt(name: string, m: Matrix4): Box3 {
    return this.boxes.get(name)!.clone().applyMatrix4(m);
  }
}
const HOME = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const isHome = (m: Matrix4): boolean => m.elements.every((x, i) => Math.abs(x - HOME[i]!) < 1e-3);
