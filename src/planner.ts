/** Works a guide out for the parts that are loaded: its times, and where its glue goes. */
import { Box3, Sphere } from "three";
import { Cuts, type CutMemory } from "./cut.js";
import type { Guide } from "./format.js";
import { Glues, type GlueMemory } from "./glue.js";
import type { LoadedPart } from "./load.js";
import { lift } from "./lift.js";
import { Timeline, type Mark } from "./timeline.js";
import { partsOf } from "./variant.js";

/** What a stage shows: a guide, and what was worked out for it. */
export interface Planned {
  guide: Guide;
  timeline: Timeline;
  glues: Glues;
  cuts: Cuts;
}

export function radius(boxes: Box3[]): number {
  return boxes.reduce((all, b) => all.union(b), new Box3()).getBoundingSphere(new Sphere()).radius || 1;
}

/** The parts that are the product's: not what is around it, nor what only the end adds. */
export function productOf(guide: Guide, names: Iterable<string>): string[] {
  const named = (all: string[]) => partsOf(guide, all);
  const added = new Set(named((guide.finish?.add ?? []).map((x) => (typeof x === "string" ? x : x.what))));
  for (const n of named(
    guide.steps.flatMap((s) => [
      ...(s.show ?? []),
      ...(s.moves ?? []).flatMap((m) =>
        [m, ...(m.with ?? []), ...(m.again ?? [])].flatMap((t) => (typeof t === "string" ? t : (t.what ?? []))),
      ),
    ]),
  )) {
    added.delete(n);
  }
  return [...names].filter((n) => guide.parts?.[n]?.kind !== "context" && !added.has(n));
}

/**
 * One for each set of loaded parts. It remembers the glue and the cuts of the last guide: a move that stands as it did is not
 * searched again, so a change to one step costs no more than that step.
 */
export class Planner {
  private readonly size: number;
  private corners = new Map<string, ArrayLike<number>>();
  private glue: GlueMemory = new Map();
  private cuts: CutMemory = new Map();

  constructor(private parts: ReadonlyMap<string, LoadedPart>) {
    this.size = radius(
      [...parts.values()].map((p) => new Box3().setFromBufferAttribute(p.geometry.getAttribute("position") as never)),
    );
  }

  /** The corners of a part's triangles, one after the other. */
  private points = (name: string): ArrayLike<number> => {
    let own = this.corners.get(name);
    if (!own) {
      const g = this.parts.get(name)!.geometry;
      this.corners.set(name, (own = (g.index ? g.toNonIndexed() : g).getAttribute("position").array));
    }
    return own;
  };

  /** `marks` says which steps are pages of chapters. Throws where the guide cannot be played; a stage goes on with what it has then. */
  plan(guide: Guide, marks: Mark[] = []): Planned {
    const next: GlueMemory = new Map();
    const cut: CutMemory = new Map();
    let glues!: Glues;
    let cuts!: Cuts;
    const timeline = new Timeline(
      guide,
      new Set(this.parts.keys()),
      this.size,
      (built) => {
        glues = new Glues(guide, built, this.points, { last: this.glue, next });
        cuts = new Cuts(built, this.points, { last: this.cuts, next: cut });
        return [...glues.unplaced(), ...cuts.unplaced()];
      },
      marks,
    );
    timeline.close();
    lift(timeline, this.size, this.points);
    this.glue = next;
    this.cuts = cut;
    return { guide, timeline, glues, cuts };
  }
}
