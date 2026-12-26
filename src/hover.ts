/** Parts that a step leaves in the air: nobody can let go of them there. */
import { Box3, Matrix4, Vector3 } from "three";
import { chosen, placesOf, someAnswers } from "./choices.js";
import type { Guide } from "./format.js";
import { Problem } from "./problem.js";
import { Timeline } from "./timeline.js";
import { placeOf } from "./variant.js";

/** How far two parts may be apart and still count as touching: 1 mm, for the play in a joint, or this share of a large product. */
const PLAY = 1;
const SHARE = 0.005;
/** How many names a remark lists before it only counts them. */
const NAMED = 4;

/** The box round a part where it stands. Many steps only shift it, and then its points need not be gone through again. */
function boxes(points: Map<string, ArrayLike<number>>): (name: string, at: Matrix4) => Box3 {
  const known = new Map<string, Box3>();
  return (name, at) => {
    const turned = at.clone().setPosition(0, 0, 0);
    const key = `${name} ${turned.elements.map((x) => x.toFixed(5)).join()}`;
    let box = known.get(key);
    if (!box) {
      box = new Box3();
      const all = points.get(name)!;
      const p = new Vector3();
      for (let i = 0; i < all.length; i += 3) {
        box.expandByPoint(p.set(all[i]!, all[i + 1]!, all[i + 2]!).applyMatrix4(turned));
      }
      known.set(key, box);
    }
    return box.clone().translate(p0.setFromMatrixPosition(at));
  };
}
const p0 = new Vector3();

/**
 * What a step has moved and leaves in the air at its end. A part is held by the floor, which is as low as the lowest thing
 * that is seen then, by what is not the product's, or by a part that is held itself. Boxes decide what touches: a part that
 * hovers inside the box of another one is not found, and none is named that lies on something.
 */
export function hovering(guide: Guide, points: Map<string, ArrayLike<number>>, most: number): Problem[] {
  const boxOf = boxes(points);
  const still = new Matrix4();
  const whole = [...points.keys()].reduce((all, n) => all.union(boxOf(n, still)), new Box3());
  const size = whole.min.distanceTo(whole.max);
  const play = Math.max(PLAY, SHARE * size);
  const out = new Map<string, Problem>();
  const places = placesOf(guide);
  for (const picks of someAnswers(guide, most)) {
    const { guide: own, gone } = chosen(guide, picks, places);
    const timeline = new Timeline(own, new Set([...points.keys()].filter((n) => !gone.has(n))), size / 2);
    timeline.steps.forEach((plan, i) => {
      const moved = new Set(plan.runs.flatMap((r) => r.ways.flatMap((w) => timeline.members(w.what))));
      const stands = timeline.matrices(i, plan.length);
      const all = [...plan.visible]
        .filter((n) => !timeline.wasted.has(n))
        .map((name) => ({
          name,
          box: boxOf(name, stands.get(name)!).expandByScalar(play / 2),
        }));
      const floor = Math.min(...all.map(({ box }) => box.min.z)) + play;
      const held = all.filter(({ name, box }) => box.min.z <= floor || own.parts?.[name]?.kind === "context");
      const left = new Set(all.filter((x) => !held.includes(x)));
      // `held` grows while it is gone through: what touches something held is held too.
      for (const { box } of held) {
        for (const x of left) {
          if (x.box.intersectsBox(box)) {
            left.delete(x);
            held.push(x);
          }
        }
      }
      const names = [...left].map((x) => x.name).filter((n) => moved.has(n) && !own.parts?.[n]?.optional);
      if (names.length) {
        const problem = new Problem(placeOf(own, ["steps", i]), says(names), "look");
        out.set(String(problem), problem);
      }
    });
  }
  return [...out.values()];
}

function says(names: string[]): string {
  const listed = names.slice(0, NAMED).map((n) => `"${n}"`);
  if (names.length > NAMED) {
    listed.push(`${names.length - NAMED} more`);
  }
  const [hangs, it] = names.length > 1 ? ["hang", "them"] : ["hangs", "it"];
  return `${listed.join(", ")} ${hangs} in the air at the end of the step: neither the floor nor another part holds ${it}; lay ${it} on the floor or on another part`;
}
