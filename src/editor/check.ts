/** What the person should look at: whether every step can be done as the picture shows it, found from the shapes and the order. */
import { Matrix4, type Box3 } from "three";
import type { Cuts } from "../cut.js";
import { last, type StepPlan, type Timeline } from "../timeline.js";
import { wayOf, type V } from "./moves.js";
import { isHome, type Room } from "./room.js";
import { listed, nameIn, type Shown } from "./shown.js";

export interface Doubt {
  /** The step in the file. */
  step: number;
  kind: "blocked" | "floats" | "appears" | "jumps" | "apart";
  /** What is wrong, in one line. */
  text: string;
  /** The parts it is about. */
  parts: string[];
  /** What moves there, by its name in the guide. */
  what?: string;
  /** Other parts that say why: what is in the way, what would hold the part, or what it is cut off from. */
  by: string[];
  /** Where in the picture it goes wrong. */
  at?: V;
  /** The step in the file that brings what would hold the part. */
  later?: number;
}

/**
 * What stands still while a move of a step runs, seen from the place where one of its parts belongs, and where that place
 * is. What moves is told in the same way: parts of a group may come to their own places later.
 */
export function around(timeline: Timeline, plan: StepPlan, step: number, run: number, what: string) {
  const { to } = plan.runs[run]!;
  const poses = timeline.matrices(step, to);
  const frame = timeline.carrier(step, to, what);
  const back = new Matrix4().copy(frame).invert();
  const seen = (pose: Matrix4) => (isHome(frame) ? pose : back.clone().multiply(pose));
  const later = new Set(plan.runs.slice(run).flatMap((r) => r.ways.flatMap((w) => timeline.members(w.what))));
  const others = new Map<string, Matrix4>();
  for (const n of plan.visible) {
    const pose = poses.get(n);
    // What is bent now has another shape than the one that is known.
    if (pose && !later.has(n) && !pose.bent) {
      others.set(n, seen(pose));
    }
  }
  const own = new Map(timeline.members(what).map((n) => [n, seen(poses.get(n)!)]));
  return { own, others, frame };
}

/** The doubts about one step of the picture; asked step by step, because looking at the shapes takes a moment. */
export function doubtsAt(shown: Shown, timeline: Timeline, room: Room, i: number, cuts?: Cuts): Doubt[] {
  const { guide } = shown;
  const plan = timeline.steps[i]!;
  const step = shown.from[i]!;
  const out: Doubt[] = [];
  const name = (n: string) => nameIn(guide, n);
  const names = (all: string[]) => listed(all.map(name));
  const before = new Set(timeline.steps.slice(0, i).flatMap((s) => (s.ahead ? [] : [...s.visible])));

  // What a part runs through on the way that the picture shows.
  const blocked = new Map<string, Doubt>();
  plan.runs.forEach((run, k) => {
    for (const track of [run.move, ...(run.move.with ?? [])]) {
      const way = wayOf(track);
      const seen = run.ways.find((w) => w.what === track.what);
      if (!track.what || !seen || !("stages" in way) || !ends(seen)) {
        continue;
      }
      const { own, others, frame } = around(timeline, plan, i, k, track.what);
      const tight = run.move.end === "click" || way.stages.some((s) => s.turns);
      const hits = room.hits(own, way.stages, others, tight);
      if (!hits.length) {
        continue;
      }
      const by = hits.map((h) => h.other);
      const known = blocked.get(name(track.what));
      if (known) {
        known.parts.push(track.what);
        continue;
      }
      const other = listed(
        by.map((n) => (name(n) === name(track.what!) ? `another ${name(n)}` : name(n))),
        3,
      );
      const [x, y, z] = hits[0]!.at;
      const e = frame.elements;
      const at = [0, 1, 2].map((r) => e[r]! * x + e[r + 4]! * y + e[r + 8]! * z + e[r + 12]!) as V;
      const text = `${name(track.what)} goes through ${other}.`;
      blocked.set(name(track.what), { step, kind: "blocked", text, parts: [track.what], what: track.what, by, at });
    }
  });
  out.push(...blocked.values());

  if (!plan.ahead) {
    out.push(...floating(shown, timeline, room, i, before));
  }

  // A part that is there at once, beside others that stand there from before. What a step begins with has to be there.
  const moved = new Set(plan.runs.flatMap((r) => r.ways.flatMap((w) => timeline.members(w.what))));
  const beside = new Set(
    Object.keys(guide.steps[i]!.set ?? {}).flatMap((n) =>
      plan.held.get(n)!.move.length() > 1e-3 ? timeline.members(n) : [],
    ),
  );
  const product = (n: string) => guide.parts?.[n]?.kind !== "context" && !guide.parts?.[n]?.optional;
  const appears = [...plan.visible].filter((n) => !before.has(n) && !moved.has(n) && !beside.has(n) && product(n));
  const stayed = [...plan.visible].some((n) => before.has(n) && !moved.has(n) && product(n));
  if (appears.length && stayed && !plan.ahead) {
    const text = `${names(appears)} ${appears.length > 1 ? "appear" : "appears"} without a movement.`;
    out.push({ step, kind: "appears", text, parts: appears, by: [] });
  }

  const jumps = plan.runs.flatMap((run) =>
    run.ways.flatMap((way) => {
      const first = way.stretches[0]!.places[0]!;
      const here = timeline.members(way.what).some((n) => i > 0 && timeline.steps[i - 1]!.visible.has(n));
      const held = plan.held.get(way.what);
      const stood = held ? held.move.distanceTo(first.move) < 1e-3 : first.move.length() < 1e-3 && !first.degrees;
      const again = plan.runs.some((r) => r !== run && r.from < run.from && r.ways.some((w) => w.what === way.what));
      const kept = [...plan.visible].some(
        (n) => timeline.steps[i - 1]?.visible.has(n) && !timeline.members(way.what).includes(n),
      );
      return here && kept && !stood && !again ? [way.what] : [];
    }),
  );
  if (jumps.length) {
    const text = `${names(jumps)} ${jumps.length > 1 ? "are" : "is"} in place already and ${jumps.length > 1 ? "come" : "comes"} in again.`;
    out.push({ step, kind: "jumps", text, parts: jumps, by: [] });
  }

  // What is cut off and what stays are one sheet until then, if a group holds them.
  for (const [run, { off, stays }] of cuts?.of(i) ?? []) {
    if (!timeline.sheet(run)) {
      out.push({
        step,
        kind: "apart",
        text: "The sheet is in parts before the cut.",
        parts: [...off],
        what: run.move.what!,
        by: [...stays],
      });
    }
  }
  return out;
}
/** Whether a way ends where the part belongs. */
const ends = (way: StepPlan["runs"][number]["ways"][number]): boolean => {
  const { move, degrees } = last(way);
  return move.length() < 1e-3 && Math.abs(degrees % 360) < 1e-3;
};

/** Parts that hang in the air when the step is done: nothing that they touch stands on the ground, and what would hold them comes in a later step. */
function floating(shown: Shown, timeline: Timeline, room: Room, i: number, before: ReadonlySet<string>): Doubt[] {
  const { guide } = shown;
  const plan = timeline.steps[i]!;
  const poses = timeline.matrices(i, Infinity);
  const boxes = new Map<string, Box3>();
  for (const n of plan.visible) {
    if (poses.get(n)?.bent) {
      return [];
    }
    if (poses.has(n) && room.own(n).length) {
      boxes.set(n, room.boxAt(n, poses.get(n)!));
    }
  }
  const ground = Math.min(...[...boxes.values()].map((b) => b.min.z));
  const rest = new Set(boxes.keys());
  const hang: string[] = [];
  const holds = new Set<string>();
  let later = 0;
  while (rest.size) {
    const [first] = rest as Set<string>;
    const own = [first!];
    rest.delete(first!);
    for (const n of own) {
      for (const other of [...rest]) {
        if (room.touch(boxes.get(n)!, boxes.get(other)!)) {
          own.push(other);
          rest.delete(other);
        }
      }
    }
    const lies = own.some((n) => boxes.get(n)!.min.z < ground + room.near || guide.parts?.[n]?.kind === "context");
    if (lies || own.some((n) => before.has(n) || !isHome(poses.get(n)!))) {
      continue;
    }
    // What holds it, in the first later step that brings something that touches it.
    for (let j = i + 1; j < shown.from.length; j++) {
      const next = timeline.steps[j]!;
      const homes = timeline.matrices(j, Infinity);
      const by = [...next.visible].filter(
        (n) =>
          !next.ahead &&
          !plan.visible.has(n) &&
          isHome(homes.get(n)!) &&
          own.some((o) => room.touch(boxes.get(o)!, room.boxAt(n, homes.get(n)!))),
      );
      if (by.length) {
        hang.push(...own);
        by.forEach((n) => void holds.add(n));
        later = Math.max(later, j);
        break;
      }
    }
  }
  const all = listed(
    hang.map((n) => nameIn(guide, n)),
    1,
  );
  const text = `${all} ${hang.length > 1 ? "hang" : "hangs"} in the air.`;
  return hang.length
    ? [{ step: shown.from[i]!, kind: "floats", text, parts: hang, by: [...holds], later: shown.from[later]! }]
    : [];
}

/** Parts that come in no step, whatever the reader chooses: with names, equal ones together. */
export function looseParts(shown: Shown, timeline: Timeline, all: Iterable<string>): string[] {
  const { guide, gone } = shown;
  const seen = new Set(timeline.steps.flatMap((s) => (s.ahead ? [] : [...s.visible])));
  return [...all].filter((n) => !seen.has(n) && !gone.has(n) && guide.parts?.[n]?.kind !== "context");
}
