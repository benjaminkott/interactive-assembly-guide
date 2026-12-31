/** Where every part of a guide is at a moment, for a program that draws the guide by itself. Needs neither a page nor the player. */
import { Box3, Matrix4, type BufferAttribute, type BufferGeometry } from "three";
import type { Read } from "./archive.js";
import { range, type Bends, type Bent, type Coords } from "./bend.js";
import { GuideError, type Guide } from "./format.js";
import { lift } from "./lift.js";
import { loadParts, plain3mf } from "./load.js";
import { radius } from "./planner.js";
import { Timeline } from "./timeline.js";

/** A part as it is when the product is finished. */
export interface PosesPart {
  /**
   * Its shape, in its place in the finished product: millimetres, z up. It has positions, and may have an index and
   * normals or not. Several parts may share one geometry, and the poses are worked out from it: clone it before you change it.
   */
  readonly geometry: BufferGeometry;
  /**
   * "#rrggbb": the guide's colour, else the one in the model file, else a grey. The colours in a 3MF are only read where
   * there is a `DOMParser`, as in a browser; elsewhere such a part is grey unless the guide gives it a colour.
   */
  readonly color: string;
  /** "part" is made for the product, "bought" is hardware such as a screw, "context" is not the product's. */
  readonly kind: "part" | "bought" | "context";
}

/** Where a part is at a moment. */
export interface Pose {
  /**
   * Puts the part's finished shape where it is now, in millimetres with z up. It is the whole way from `PosesPart.geometry`:
   * the groups round the part are in it already. The identity is its place in the finished product.
   */
  matrix: Matrix4;
  /**
   * Bends the part into the shape it has at this moment; null while it has its finished shape. The matrix comes after it.
   *
   * It writes `position`, and `normal` if there is one, into `geometry`; both have to be plain attributes of 32-bit floats.
   * The function stays right for its moment, and can be used for several geometries.
   *
   * With `geometry` alone, give it the finished shape: a clone of the part's geometry, or one made from it, such as its
   * edges. What is bent already would be bent twice, so every moment needs a fresh clone.
   *
   * With `finished` the finished shape is read from there, and it does not matter what `geometry` held before: one clone does
   * for all moments. This is much faster, as what was worked out for `finished` is kept as long as that object lives. So do
   * not change `finished` after its first use. Both need the same number of points and attributes of their own, and
   * `finished` needs normals if `geometry` has some; otherwise it is a `RangeError`, also if both are the same geometry.
   */
  bend: ((geometry: BufferGeometry, finished?: BufferGeometry) => void) | null;
}

/**
 * The parts of a guide and where they are.
 *
 * Steps count from 1, as in the player: step 1 is `guide.steps[0]`. The pages the player adds, for the start, the chapters
 * and the end, are no steps here. A step that the guide does not have is a `RangeError`.
 *
 * `names` are parts or groups, and stand for all parts in them. A name that is neither is a `RangeError`.
 */
export interface Poses {
  /** Every part of the guide by its name, also those that no step shows. */
  readonly parts: ReadonlyMap<string, PosesPart>;
  /** The parts that a name stands for: those of a group, also of the groups in it, or the part itself. Empty if there is no such name. */
  members(name: string): string[];
  /** The parts that a step moves, each once, in the order in which they first move; with `names` only those of them. */
  moved(step: number, names?: Iterable<string>): string[];
  /**
   * Where the parts are, `share` of the way through a step.
   *
   * 0 is the beginning, where each part waits at the start of its first move. 1 is the end of the last move. The moves
   * run one after the other without the pauses between them, each with the time and the pace it has in the player. With
   * `names` only the moves that touch one of these parts take time, and only these parts are in the result. If there is no
   * such move, every share gives the same. Less than 0 counts as 0, more than 1 as 1; NaN is a `RangeError`.
   *
   * A part that is not to be seen is not in the result: one that comes in a later step, that this step does not show, or
   * that was cut off as waste, from the end of the move that takes it away. So a part that is there and has the identity
   * as its matrix is in its place.
   *
   * The map and its matrices are made anew by every call and are yours to change.
   */
  at(step: number, share: number, names?: Iterable<string>): Map<string, Pose>;
}

/** Whether an attribute can be written from the same one of the finished shape. */
function fits(kind: "position" | "normal", to: BufferAttribute, finished: BufferGeometry): void {
  const from = finished.getAttribute(kind) as BufferAttribute | undefined;
  if (!from) {
    throw new RangeError(`the finished geometry has no ${kind} attribute, and the one to bend has`);
  }
  if (from.array === to.array) {
    throw new RangeError(`the finished geometry and the one to bend share their ${kind} attribute: bend a clone`);
  }
  if (from.count !== to.count) {
    throw new RangeError(
      `the finished geometry has ${from.count} points in ${kind}, and the one to bend has ${to.count}: bend a clone of it`,
    );
  }
}

/**
 * Loads the parts of a guide and works out how they move.
 *
 * `guide` is what `resolveGuide` or `parseGuide` gives, for one size; do not change it afterwards. If it has choices, take
 * the ways first: `resolveGuide(data, { ways: [] })` takes the first way of each. `read` gives the bytes of a file that the
 * guide names. Throws a `GuideError` if ways are still open or the model files do not have what the guide names, and
 * whatever `read` throws.
 */
export async function openPoses(guide: Guide, read: Read): Promise<Poses> {
  if (guide.choices?.length) {
    throw new GuideError(["the guide still has choices: take the ways first, with ways in resolveGuide"]);
  }
  const loaded = await loadParts(guide, read, typeof DOMParser === "undefined" ? plain3mf : undefined);
  const points = (name: string) => loaded.get(name)!.geometry.getAttribute("position") as BufferAttribute;
  const size = radius([...loaded.keys()].map((n) => new Box3().setFromBufferAttribute(points(n))));
  // Without the times for glue and cuts: they are pauses between the moves.
  const timeline = new Timeline(guide, new Set(loaded.keys()), size);
  lift(timeline, size, (name) => points(name).array);

  const planOf = (step: number) => {
    if (!Number.isInteger(step) || step < 1 || step > guide.steps.length) {
      throw new RangeError(`there is no step ${step}: the guide has the steps 1 to ${guide.steps.length}`);
    }
    return timeline.steps[step - 1]!;
  };
  const named = (names: Iterable<string> | undefined): Set<string> | null =>
    names === undefined
      ? null
      : new Set(
          [...names].flatMap((name) => {
            const own = timeline.members(name);
            if (!own.length) {
              throw new RangeError(`the guide has no part or group "${name}"`);
            }
            return own;
          }),
        );

  /** The room of a whole part along its line: a geometry made from it may have less, and has to bend with it. */
  const rooms = new WeakMap<Bends, Map<string, [number, number]>>();
  const roomOf = (name: string, bend: Bends): [number, number] => {
    const all = rooms.get(bend) ?? new Map<string, [number, number]>();
    rooms.set(bend, all);
    const own = all.get(name) ?? range(bend.coords(points(name)));
    all.set(name, own);
    return own;
  };
  /** The points of finished shapes, seen from the line of each bend: a part may bend more than once, along other lines. */
  const known = new WeakMap<Bends, WeakMap<BufferGeometry, Coords>>();
  const coordsOf = (bend: Bends, finished: BufferGeometry): Coords => {
    const all = known.get(bend) ?? new WeakMap<BufferGeometry, Coords>();
    known.set(bend, all);
    const own = all.get(finished) ?? bend.coords(finished.getAttribute("position") as BufferAttribute);
    all.set(finished, own);
    return own;
  };
  const bending = (name: string, bent: Bent) => (geometry: BufferGeometry, finished?: BufferGeometry) => {
    const position = geometry.getAttribute("position") as BufferAttribute;
    const normal = geometry.getAttribute("normal") as BufferAttribute | undefined;
    if (finished) {
      fits("position", position, finished);
      if (normal) {
        fits("normal", normal, finished);
      }
    }
    const from = (finished ?? geometry).getAttribute("normal") as BufferAttribute | undefined;
    bent.bend.apply(
      bent,
      finished ? coordsOf(bent.bend, finished) : bent.bend.coords(position),
      roomOf(name, bent.bend),
      position.array as Float32Array,
      normal && from && { from: from.array as Float32Array, to: normal.array as Float32Array },
    );
    position.needsUpdate = true;
    if (normal) {
      normal.needsUpdate = true;
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  };

  return {
    parts: new Map(
      [...loaded].map(([name, { geometry, color }]) => [
        name,
        { geometry, color, kind: guide.parts?.[name]?.kind ?? "part" },
      ]),
    ),
    members: (name) => timeline.members(name),
    moved(step, names) {
      const { runs, visible } = planOf(step);
      const only = named(names);
      const all = runs.flatMap((r) => r.ways.flatMap((w) => timeline.members(w.what)));
      return [...new Set(all)].filter((n) => visible.has(n) && (only?.has(n) ?? true));
    },
    at(step, share, names) {
      const plan = planOf(step);
      if (Number.isNaN(share)) {
        throw new RangeError("the share of a step is a number from 0 to 1");
      }
      const only = named(names);
      const seen = new Set([...plan.visible].filter((n) => only?.has(n) ?? true));
      const membersOf = (run: (typeof plan.runs)[number]) => run.ways.flatMap((w) => timeline.members(w.what));
      // Moves of cables have no parts, and take no time here.
      const runs = plan.runs.filter((r) => membersOf(r).some((n) => only?.has(n) ?? true));
      let time = share >= 1 ? Infinity : 0;
      let left = Math.max(0, share) * runs.reduce((sum, r) => sum + r.to - r.from, 0);
      for (const run of time ? [] : runs) {
        time = Math.min(run.from + left, run.to);
        left -= run.to - run.from;
        if (left <= 0) {
          break;
        }
      }
      for (const run of runs) {
        if (run.waste && time >= run.to) {
          for (const n of membersOf(run)) {
            seen.delete(n);
          }
        }
      }
      return new Map(
        [...timeline.matrices(step - 1, time, seen)].map(([name, stand]) => [
          name,
          { matrix: new Matrix4().copy(stand), bend: stand.bent && bending(name, stand.bent) },
        ]),
      );
    },
  };
}
