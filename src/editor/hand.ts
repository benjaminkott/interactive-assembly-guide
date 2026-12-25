/**
 * A part in the hand. The picture shows every place where it fits in blue. Near one of them it is seen in that place, else it
 * is seen on the floor under the pointer. The guide is written once, when the hand lets go.
 */
import { Box3, Matrix4, Mesh, MeshBasicMaterial, Plane, Vector3 } from "three";
import type { Stage } from "../stage.js";
import { flatOn, floorAt, lay, put, type Taken } from "./build.js";
import type { Px } from "./handles.js";
import type { Place } from "./places.js";
import type { Outcome } from "./steps.js";
import type { Work } from "./work.js";

/** What the hand needs of the picture. */
export interface Reach {
  work(): Work;
  stage(): Stage | null;
  host(): HTMLElement;
  at(): number;
}
export interface Held {
  name: string;
  taken: Taken;
  places: Place[];
}
/** So near, in pixels, a part goes to its place; a large one from further away. */
const NEAR = 56;

export class Hand {
  held: Held | null = null;
  /** The place that is chosen: with the keys always one, with the pointer the one that is near. */
  pick: number | null = null;
  /** The pointer has the part, so it falls when the pointer lets go. */
  pointer = false;
  private flat: Matrix4 | null = null;
  private meshes: Mesh[] = [];
  private blue = [0.28, 0.75].map(
    (opacity) => new MeshBasicMaterial({ transparent: true, opacity, depthTest: false, depthWrite: false }),
  );
  private own = new MeshBasicMaterial({ transparent: true, opacity: 0.7, depthTest: false, depthWrite: false });

  constructor(private reach: Reach) {}

  recolor(blue: string, accent: string): void {
    this.blue.forEach((m) => void m.color.set(blue));
    this.own.color.set(accent);
  }
  take(held: Held, pointer: boolean): void {
    this.drop();
    this.held = held;
    this.pointer = pointer;
    this.pick = pointer || !held.places.length ? null : 0;
    this.reach.work().held = true;
    this.draw();
  }
  /** Lets go of it, as if nothing had been. True where there was something. */
  drop(): boolean {
    if (!this.held) {
      return false;
    }
    this.held = this.flat = null;
    this.pick = null;
    this.reach.work().held = false;
    this.clear();
    return true;
  }
  /** The next place. */
  next(): void {
    const { places } = this.held!;
    this.pick = places.length ? ((this.pick ?? -1) + 1) % places.length : null;
    this.flat = null;
    this.draw();
  }
  private middle(place: Place): Vector3 {
    const { room } = this.reach.work();
    return new Vector3(...room.middle(this.held!.taken.from ? this.held!.taken.what : place.part)).applyMatrix4(
      place.pose,
    );
  }
  /** Where the chosen place is seen, in the window. */
  spot(): Px | null {
    const place = this.pick === null ? null : this.held?.places[this.pick];
    return place ? this.reach.stage()!.project(this.middle(place)) : null;
  }
  /** Whether a place is out of the picture, or under the buttons. */
  outside(): boolean {
    const { left, top, width, height } = this.reach.host().getBoundingClientRect();
    const { room, parts } = this.reach.work();
    return this.held!.places.some((p) => {
      const names = this.held!.taken.from ? this.held!.taken.parts : [p.part];
      const box = names.filter((n) => parts.has(n)).reduce((all, n) => all.union(room.boxAt(n, p.pose)), new Box3());
      return [box.min, box.max].some((v) => {
        const at = this.reach.stage()!.project(v);
        return at.x < left + 20 || at.x > left + width - 20 || at.y < top + 50 || at.y > top + height - 80;
      });
    });
  }
  /** The place near a point of the window. */
  near({ x, y }: Px): number | null {
    const stage = this.reach.stage()!;
    const all = this.held!.places.map((p, i) => {
      const at = stage.project(this.middle(p));
      return { i, far: Math.hypot(at.x - x, at.y - y) };
    });
    const best = all.reduce<{ i: number; far: number } | null>((a, b) => (a && a.far <= b.far ? a : b), null);
    return best && best.far < NEAR ? best.i : null;
  }
  /** The pointer has moved. */
  move(at: Px): void {
    const { held } = this;
    if (!held) {
      return;
    }
    const near = this.near(at);
    if (near !== null || this.pointer) {
      this.pick = near;
    }
    this.flat = null;
    if (near === null && this.pointer) {
      this.flat = this.under(at);
    }
    this.draw();
  }
  /** How it lies on the floor under a point of the window. */
  private under({ x, y }: Px): Matrix4 | null {
    const work = this.reach.work();
    const { taken } = this.held!;
    const floor = floorAt(work, this.reach.at());
    const on = this.reach
      .stage()!
      .ray(x, y)
      .ray.intersectPlane(new Plane(new Vector3(0, 0, 1), -floor), new Vector3());
    if (!on || on.length() > 40 * work.room.size) {
      return null;
    }
    if (!taken.from) {
      return flatOn(work, this.reach.at(), taken.what, on);
    }
    const c = new Vector3(...work.room.middle(taken.what)).applyMatrix4(taken.from);
    return new Matrix4().makeTranslation(on.x - c.x, on.y - c.y, 0).multiply(taken.from);
  }
  /** What letting go here makes of the guide; null where it only goes back. */
  put(): Outcome | null {
    const { held, pick, flat } = this;
    const place = pick === null ? null : held!.places[pick]!;
    if (!place) {
      return flat && !held!.taken.from ? this.lie(flat) : null;
    }
    const { taken } = held!;
    const work = this.reach.work();
    // Of equal parts it is the one that belongs there.
    return put(work, work.step!, taken.from ? taken : { ...taken, what: place.part, parts: [place.part] }, place);
  }
  /** Lays a part that is new on the floor: here, or on the next free spot. */
  lie(pose: Matrix4 | null = null): Outcome {
    const work = this.reach.work();
    const { what } = this.held!.taken;
    return lay(work, work.step!, what, pose ?? flatOn(work, this.reach.at(), what, null));
  }

  // ── The picture ──────────────────────────────────────────────────────────────────────────────────────────────────

  private clear(): void {
    const stage = this.reach.stage();
    for (const m of this.meshes.splice(0)) {
      stage?.layer.remove(m);
    }
    stage?.redraw();
  }
  private draw(): void {
    this.clear();
    const stage = this.reach.stage();
    const { held } = this;
    if (!stage || !held) {
      return;
    }
    const { parts } = this.reach.work();
    const show = (names: string[], pose: Matrix4, material: MeshBasicMaterial) => {
      for (const n of names) {
        const mesh = new Mesh(parts.get(n)!.geometry, material);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(pose);
        mesh.renderOrder = 5;
        stage.layer.add(mesh);
        this.meshes.push(mesh);
      }
    };
    held.places.forEach((p, i) => {
      show(held.taken.from ? held.taken.parts : [p.part], p.pose, this.blue[Number(i === this.pick)]!);
    });
    if (this.flat) {
      show(held.taken.parts, this.flat, this.own);
    }
    stage.redraw();
  }
  dispose(): void {
    this.drop();
  }
}
