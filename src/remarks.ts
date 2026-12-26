/** What a valid guide still gets wrong: found by following every part through the steps. */
import { BENDING, DOING, ENDING, say as words, type Guide, type GuideText, type Track } from "./format.js";
import { askedAgain, chaptersOf, chosen, numbered, placesOf, someAnswers } from "./choices.js";
import { partsOf, placeOf } from "./variant.js";
import { once, Problem, type Path } from "./problem.js";
import { Box3 } from "three";
import { Cuts } from "./cut.js";
import { Glues } from "./glue.js";
import { hovering } from "./hover.js";
import { passing } from "./through.js";
import type { LoadedPart } from "./load.js";
import { wiresOf } from "./pins.js";
import { cableOf, doubts } from "./wires.js";
import { last, Timeline, type Place } from "./timeline.js";
import { matrix } from "./turning.js";

/** A bend may begin with the finished shape: a cover that is opened and closed again. */
const inShape = ({ bent }: Place) => !bent || (bent.a.line === bent.bend.shapes.at(-1)!.line && !bent.a.slide);
const home = (p: Place) => inShape(p) && p.move.length() < 1e-6 && Math.abs(p.degrees % 360) < 1e-6;
const same = (a: Place, b: Place) =>
  inShape(a) === inShape(b) &&
  matrix(a).elements.every((x, i) => Math.abs(x - matrix(b).elements[i]!) < (i < 12 ? 1e-6 : 0.02));
const say = (p: Place) =>
  `[${p.move
    .toArray()
    .map((x) => Math.round(x * 100) / 100)
    .join(", ")}]${inShape(p) ? "" : ", in another shape"}${p.degrees ? ` turned by ${p.degrees}°` : ""}`;

/** Many answers make very many guides; this many are followed. */
const MOST = 64;

/** Takes what is worth a look, at a place in `guide`, with its place in the file. */
const pad = (guide: Guide) => {
  const all: Problem[] = [];
  return {
    all,
    say: (path: Path, message: string) => void all.push(new Problem(placeOf(guide, path), message, "look")),
  };
};

/**
 * What has no name in a model file is in no guide: the player takes its parts by their names. An .stl has none to begin
 * with, and a part that takes a whole file takes it without. `guides` are one for each size.
 */
export function unnamed(guides: Guide[], count: (file: string) => number): Problem[] {
  const parts = guides.flatMap((g) => Object.values(g.parts ?? {}).map((p) => ({ ...p, from: p.file ?? g.model })));
  const whole = new Set(parts.filter((p) => p.file && !p.object).map((p) => p.file));
  const named = new Set([...guides.map((g) => g.model), ...parts.filter((p) => p.object).map((p) => p.from)]);
  return [...named].flatMap((file) => {
    const n = file && !whole.has(file) && !/\.stl$/i.test(file) ? count(file) : 0;
    if (!file || !n) {
      return [];
    }
    const [has, it, give] = n > 1 ? ["objects have", "they are", "each"] : ["object has", "it is", "it"];
    const said = `${file}: ${n} ${has} no name, so ${it} left out; give ${give} a name in your CAD program and export again`;
    return [new Problem([], said, "file")];
  });
}

/** What is worth a look, whatever the reader chooses. What only some answers bring is said with them. */
export function remarks(guide: Guide, parts: ReadonlySet<string>): Problem[] {
  const all = someAnswers(guide, MOST);
  const places = placesOf(guide);
  const found = new Map<string, { problem: Problem; picks: string[][] }>();
  /** For each step as written, what is there in it without having come, and with which answers. */
  const sudden = new Map<number, { parts: Set<string>; picks: string[][] }>();
  const played = all.map((picks) => ({ picks, ...chosen(guide, picks, places) }));
  for (const { picks, guide: own, from, gone } of played) {
    const { out: seen, uncome } = followed(own, new Set([...parts].filter((n) => !gone.has(n))));
    for (const [i, names] of uncome) {
      const at = sudden.get(from[i]!) ?? { parts: new Set<string>(), picks: [] };
      names.forEach((n) => void at.parts.add(n));
      at.picks.push(picks);
      sudden.set(from[i]!, at);
    }
    const said = [...seen, ...unmoved(guide, own, from)];
    for (const [line, problem] of new Map(said.map((p) => [String(p), p]))) {
      found.set(line, { problem, picks: [...(found.get(line)?.picks ?? []), picks] });
    }
  }
  // One remark for a step, however many answers it is there with, and however many parts they differ in.
  for (const [step, { parts: names, picks }] of sudden) {
    const problem = new Problem(placeOf(guide, ["steps", step]), uncomeSays([...names]), "look");
    found.set(String(problem), { problem, picks });
  }
  const out = [...found.values()].map(({ problem, picks: some }) => {
    const shared = some[0]!.filter((name) => some.every((picks) => picks.includes(name)));
    if (some.length < all.length && shared.length) {
      problem.ways = shared;
    }
    return problem;
  });
  const { all: more, say } = pad(guide);
  const texts = new Map(played.map(({ picks, guide: own }) => [picks.join(), JSON.stringify(own)]));
  const written = (picks: string[]) => {
    const key = picks.join();
    if (!texts.has(key)) {
      texts.set(key, JSON.stringify(chosen(guide, picks, places).guide));
    }
    return texts.get(key);
  };
  guide.choices?.forEach((choice, c) => {
    if (!askedAgain(places, c)) {
      say(["choices", c], "no step is for one of its ways, so the reader is asked on the first page only");
    }
    const usual = choice.ways[0]!.name;
    for (const [k, way] of choice.ways.entries()) {
      const other = k ? usual : choice.ways.length > 1 ? null : `no ${usual}`;
      if (
        other !== null &&
        all.every(
          (picks) => picks[c] !== way.name || written(picks) === written(picks.map((p, i) => (i === c ? other : p))),
        )
      ) {
        say(
          ["choices", c, "ways", k],
          `"${way.name}" changes nothing; name its parts, or say for: ["${way.name}"] where something is only for it`,
        );
      }
    }
  });
  // A step made for one way that also moves something everyone has does not go with the way: half of it stays.
  guide.choices?.forEach((choice, c) => {
    if (choice.ways.length < 2) {
      return;
    }
    guide.steps.forEach((step, i) => {
      if (step.for?.some((name) => choice.ways.some((way) => way.name === name))) {
        return;
      }
      const moved = choice.ways.map(
        (way) =>
          new Set(
            played.flatMap(({ picks, guide: own, from }) =>
              picks[c] === way.name && from.includes(i) ? moving(own, own.steps[from.indexOf(i)]!) : [],
            ),
          ),
      );
      const every = new Set(moved.flatMap((own) => [...own]));
      const named = (fits: (own: Set<string>) => boolean) =>
        choice.ways
          .filter((_, k) => fits(moved[k]!))
          .map((way) => way.name)
          .join(", ");
      const halves = named((own) => own.size > 0 && own.size < every.size);
      const whole = named((own) => own.size > 0 && own.size === every.size);
      if (halves && whole) {
        say(
          ["steps", i],
          `with ${halves} only a part of what it moves is left; if the step is for ${whole} alone, say so with for`,
        );
      }
    });
  });
  more.push(...nearWords(guide), ...chapterRemarks(guide));
  const end = guide.steps.at(-1)!;
  if (!end.moves?.length && /^(all )?(done|finished|complete|fertig)\b/i.test(words(end.title, "en"))) {
    say(
      ["steps", guide.steps.length - 1],
      `the player ends with the finished product by itself; drop this step, and put what it says or shows into finish`,
    );
  }
  return [...out, ...more, ...languagesOf(guide)];
}

/** Words that are one letter away from one of the player's and mean something else. */
const MEANT = new Set(["left"]);
/** Texts for `end` and `do` that were meant to be one of the player's words: "Click", "clikc". They are shown as they stand, and nothing snaps. */
function nearWords(guide: Guide): Problem[] {
  const { all, say } = pad(guide);
  const look = (value: GuideText | undefined, own: readonly string[], path: Path) => {
    const text = typeof value === "object" ? value.en : value;
    if (value === undefined || text === undefined || (typeof value === "string" && own.includes(value))) {
      return;
    }
    const plain = text.trim().toLowerCase();
    const word = own.find((w) => w === plain) ?? (MEANT.has(plain) ? undefined : own.find((w) => near(w, plain)));
    if (word) {
      say(
        path,
        `"${text}" is shown as a text of your own; the player's word is "${word}", in the reader's language${path.at(-1) === "end" ? " and with what happens then" : ""}`,
      );
    }
  };
  guide.steps.forEach((step, i) =>
    step.moves?.forEach((move, k) => {
      const at = ["steps", i, "moves", k];
      look(move.end, ENDING, [...at, "end"]);
      const beside = (["with", "again"] as const).flatMap((key) =>
        (move[key] ?? []).map((t, n): [Track, Path] => [t, [...at, key, n]]),
      );
      for (const [track, path] of [[move, at] as [Track, Path], ...beside]) {
        track.legs?.forEach((leg, n) => look(leg.do, DOING, [...path, "legs", n, "do"]));
        track.path?.forEach((p, n) => {
          if (!Array.isArray(p)) {
            look((p as { do?: GuideText }).do, DOING, [...path, "path", n, "do"]);
          }
        });
        track.bend?.from.forEach((shape, n) => look(shape.do, BENDING, [...path, "bend", "from", n, "do"]));
      }
    }),
  );
  // Equal parts that follow by name have the words of the first one, which stand in the file once.
  return once(all);
}
/** Whether one letter too many, too few, wrong or swapped with its neighbour is all that is between two words. */
function near(a: string, b: string): boolean {
  let from = 0;
  while (from < a.length && a[from] === b[from]) {
    from++;
  }
  const [x, y] = [a.slice(from), b.slice(from)];
  return (
    x.slice(1) === y.slice(1) ||
    x.slice(1) === y ||
    x === y.slice(1) ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  );
}

/** More steps than this without a break are hard to follow. */
const LONG = 25;
function chapterRemarks(guide: Guide): Problem[] {
  const chapters = chaptersOf(guide);
  const counts = chapters.map((c) => new Set(numbered(placesOf(guide), chapters.indexOf(c))).size);
  const { all, say } = pad(guide);
  if (!chapters.length && guide.steps.length > 2 * LONG) {
    say([], `${guide.steps.length} steps are much in one row; give the first step of each part of the work a chapter`);
  }
  chapters.forEach(({ steps }, i) => {
    if (counts[i]! > LONG) {
      say(["steps", steps[0]!, "chapter"], `${counts[i]} steps are much for one chapter; begin another one on the way`);
    }
  });
  return all;
}
/** Groups that a chapter makes and no later step puts in, for the ways picked: `own` is what is left of the guide, `from` the steps it was. */
function unmoved(guide: Guide, own: Guide, from: number[]): Problem[] {
  const all = chaptersOf(guide);
  const moved = own.steps.map((s) =>
    (s.moves ?? [])
      .flatMap((m) =>
        [m, ...(m.with ?? []), ...(m.again ?? [])].flatMap((t) => (typeof t === "string" ? [t] : (t.what ?? []))),
      )
      .map((n) => new Set(partsOf(own, [n]))),
  );
  return chaptersOf(own).flatMap(({ steps, makes }) => {
    if (makes === undefined) {
      return [];
    }
    const group = partsOf(own, [makes]);
    if (moved.slice(steps[0]).some((step) => step.some((parts) => group.every((n) => parts.has(n))))) {
      return [];
    }
    const begins = all.find((c) => c.steps.includes(from[steps[0]!]!))!.steps[0]!;
    return [
      new Problem(
        placeOf(guide, ["steps", begins, "chapter"]),
        `no step moves "${makes}" to its place: it is alone to the end of the chapter, and after that it is there at once; move the group where it is put in`,
        "look",
      ),
    ];
  });
}
/** Every part and cable a step moves, whether it goes first, comes along or follows. */
const moving = (guide: Guide, step: Guide["steps"][number]): string[] =>
  (step.moves ?? [])
    .flatMap((m) => [m, ...(m.with ?? []), ...(m.again ?? [])])
    .flatMap((t) =>
      typeof t !== "string" && "wire" in t && t.wire
        ? [JSON.stringify([t.wire.from, t.wire.to])]
        : partsOf(guide, [typeof t === "string" ? t : t.what!]),
    );

/** How many names a remark lists before it only counts them. */
const NAMED = 4;
function uncomeSays(names: string[]): string {
  const listed = names.slice(0, NAMED).map((n) => `"${n}"`);
  if (names.length > NAMED) {
    listed.push(`${names.length - NAMED} more`);
  }
  const [is, it] = names.length > 1 ? ["are", "them"] : ["is", "it"];
  return `${listed.join(", ")} ${is} there without having come; lay ${it} beside with set, or let a first movement bring ${it}, and name ${it} in the text`;
}

/** What one way through the guide gets wrong, and, step by step, the parts that are there without having come. */
function followed(guide: Guide, parts: ReadonlySet<string>): { out: Problem[]; uncome: Map<number, string[]> } {
  const { all: out, say: remark } = pad(guide);
  const timeline = new Timeline(guide, parts, 100);
  const kind = (n: string) => guide.parts?.[n]?.kind ?? "part";
  const ever = new Set<string>();
  const stands = new Map<string, Place>();
  const spare = new Set<string>();
  /** Parts that have had their beginning: brought by a move, laid beside, or reported. */
  const come = new Set<string>();
  const uncome = new Map<number, string[]>();
  let before = new Set<string>();
  let glue = false;
  timeline.steps.forEach((plan, i) => {
    const step = guide.steps[i]!;
    const at: Path = ["steps", i];
    if (!plan.ahead) {
      const brought = new Set(plan.runs.flatMap((r) => r.ways.flatMap((w) => timeline.members(w.what))));
      const beside = new Set(
        Object.keys(step.set ?? {}).flatMap((n) =>
          n === plan.base || !home(plan.held.get(n)!) ? timeline.members(n) : [],
        ),
      );
      const sudden = [...plan.visible].filter(
        (n) =>
          !come.has(n) && !brought.has(n) && !beside.has(n) && kind(n) !== "context" && !guide.parts?.[n]?.optional,
      );
      if (sudden.length) {
        uncome.set(i, sudden);
      }
      for (const n of plan.visible) {
        ever.add(n);
        come.add(n);
      }
      for (const n of brought) {
        come.add(n);
      }
    }
    for (const [n, p] of plan.held) {
      stands.set(n, p);
    }
    const moved = new Set<string>();
    for (const { nth: k, ways } of plan.runs) {
      for (const way of ways) {
        const own = timeline.members(way.what);
        const first = way.stretches[0]!.places[0]!;
        const was = stands.get(way.what);
        const unseen = own.filter((n) => !plan.visible.has(n));
        if (unseen.length) {
          remark([...at, "moves", k], `${unseen.map((n) => `"${n}"`).join(", ")} moves but is not in show`);
        }
        // A subassembly made in the step before may come back anywhere; beside something that stayed it may not.
        const here =
          moved.has(way.what) ||
          (own.some((n) => before.has(n)) && [...before].some((n) => plan.visible.has(n) && !own.includes(n)));
        // The first movement supplies its own start even while it waits for an earlier movement.
        if (!moved.has(way.what) && Object.hasOwn(step.set ?? {}, way.what) && was && !same(was, first)) {
          remark(
            [...at, "set", way.what],
            `set puts "${way.what}" at ${say(was)}, but its first movement starts at ${say(first)}. The player uses the movement. Remove this set entry or match the two poses.`,
          );
        } else if (here && (was ? !same(was, first) : !home(first)) && own.some((n) => plan.visible.has(n))) {
          remark(
            [...at, "moves", k],
            `"${way.what}" was seen at ${was ? say(was) : "[0, 0, 0]"} and jumps to ${say(first)}; start there, or put it there with set`,
          );
        }
        stands.set(way.what, last(way));
        moved.add(way.what);
        // Shown going in and back out again: an optional part, left beside the product.
        const poses = way.stretches.flatMap((s) => s.places);
        if (poses.slice(1, -1).some(home) && same(first, last(way))) {
          spare.add(way.what);
        } else {
          spare.delete(way.what);
        }
      }
    }
    glue ||= plan.runs.some((r) => r.move.end === "glue");
    for (const [k, move] of (step.moves ?? []).entries()) {
      if (
        move.end === "glue" &&
        [move, ...(move.with ?? []), ...(move.again ?? [])].some((t) => typeof t === "object" && t.bend)
      ) {
        remark(
          [...at, "moves", k],
          `bends and ends with glue, so the glue comes before the bending; first a movement that bends without glue, then one that lifts the part off, then the glue`,
        );
      }
    }
    for (const { nth: k, wiring } of plan.runs) {
      for (const { a, b } of wiring?.cables ?? []) {
        for (const pin of [a, b]) {
          if (pin.part && !plan.visible.has(pin.part)) {
            remark(
              [...at, "moves", k],
              `a wire goes to ${pin.key}, but "${pin.part}" is not in the step; the wire is not seen`,
            );
          }
        }
      }
    }
    // What is in the product already and moves together is a mechanism, such as two jaws and their gear.
    const there = new Set(before);
    for (const run of plan.runs) {
      const come = run.ways.filter((w) => !timeline.members(w.what).some((n) => there.has(n)));
      // Where the new parts have a line round them, the guide shows places and no hands.
      if (come.length > 2 && guide.outline !== "new") {
        remark(
          [...at, "moves", run.nth],
          `${come.length} parts come at the same time, and nobody has more than two hands; name equal ones in again, and give different ones a movement each`,
        );
      }
      for (const w of run.ways) {
        for (const n of timeline.members(w.what)) {
          there.add(n);
        }
      }
    }
    const moves = step.moves?.length ?? 0;
    if (moves > 5) {
      remark(at, `${moves} movements are much for one step; split it`);
    }
    if (plan.runs.length && !step.text) {
      remark(at, `moves something and has no text`);
    }
    before = plan.ahead ? new Set() : plan.visible;
  });
  for (const [n, p] of stands) {
    if (
      !home(p) &&
      !timeline.members(n).every((m) => timeline.wasted.has(m)) &&
      !spare.has(n) &&
      !timeline.members(n).every((m) => guide.parts?.[m]?.optional)
    ) {
      remark([], `"${n}" ends at ${say(p)}, not in its place`);
    }
  }
  const added = new Set((guide.finish?.add ?? []).flatMap((x) => timeline.members(typeof x === "string" ? x : x.what)));
  for (const n of parts) {
    if (!ever.has(n) && kind(n) !== "context") {
      if (added.has(n)) {
        remark(["finish", "add"], `"${n}" is in no step and not of the kind context`);
      } else {
        const why =
          guide.parts && Object.hasOwn(guide.parts, n) ? "" : "; if it is no part of this guide, name it in leave";
        remark([], `"${n}" is in no step${why}`);
      }
    }
  }
  if (glue && !guide.supplies?.length) {
    remark([], "a step needs glue, but supplies is empty");
  }
  out.push(...doubts(guide));
  return { out, uncome };
}

function languagesOf(guide: Guide): Problem[] {
  const { all, say } = pad(guide);
  const texts: [Path, GuideText][] = [];
  collect(guide, [], texts);
  const languages = new Set(texts.flatMap(([, t]) => (typeof t === "string" ? [] : Object.keys(t))));
  if (languages.size > 1) {
    for (const [where, t] of texts) {
      if (typeof t !== "string") {
        const missing = [...languages].filter((l) => !(l in t));
        if (missing.length) {
          say(where, `no text in ${missing.join(", ")}`);
        }
      }
    }
  }
  return all;
}

/** What only the parts themselves tell: where the glue goes, where the pins are, what hangs in the air, and what goes through another part. */
export async function dry(guide: Guide, load: () => Promise<Map<string, LoadedPart>>): Promise<Problem[]> {
  const glued = guide.steps.some((s) => s.moves?.some((m) => m.end === "glue"));
  const cut = guide.steps.some((s) => s.moves?.some((m) => m.cut));
  const { fixed, put } = wiresOf(guide);
  const wired = fixed.length + put.length > 0;
  let parts: Map<string, LoadedPart>;
  try {
    parts = await load();
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return [
      ...(glued ? [new Problem([], `where the glue goes was not looked at: ${why}`, "look")] : []),
      ...(cut ? [new Problem([], `where something is cut was not looked at: ${why}`, "look")] : []),
      ...(wired ? [new Problem([], `where the pins are was not looked at: ${why}`, "look")] : []),
      new Problem([], `whether every part lies on something was not looked at: ${why}`, "look"),
      new Problem([], `whether a part goes through another one was not looked at: ${why}`, "look"),
    ];
  }
  const points = new Map(
    [...parts].map(([n, { geometry: g }]) => [n, (g.index ? g.toNonIndexed() : g).getAttribute("position").array]),
  );
  return [
    ...(wired ? astray(guide, points) : []),
    ...(glued || cut ? unclear(guide, points, (n) => parts.get(n)!.color) : []),
    ...hovering(guide, points, MOST),
    ...passing(guide, points, MOST),
  ];
}

/** How far a pin may stand out of the box of its part, and how near another object has to be to hold it, in mm. */
const OUT = 3;
const HELD = 1;

/** Pins away from their part: a cable ends in the air there. */
function astray(guide: Guide, points: Map<string, ArrayLike<number>>): Problem[] {
  const boxes = new Map([...points].map(([n, p]) => [n, new Box3().setFromArray(p)]));
  const long = (b: Box3) => b.min.distanceTo(b.max);
  const apart = (a: Box3, b: Box3) =>
    Math.hypot(...(["x", "y", "z"] as const).map((k) => Math.max(0, a.min[k] - b.max[k], b.min[k] - a.max[k])));
  const found = new Map<string, Problem>();
  const places = placesOf(guide);
  for (const picks of someAnswers(guide, MOST)) {
    const { guide: own } = chosen(guide, picks, places);
    const { fixed, put } = wiresOf(own);
    for (const { wire, path } of [...fixed.map((wire, i) => ({ wire, path: ["wires", i] as Path })), ...put]) {
      const { a, b } = cableOf(own, wire);
      for (const pin of [a, b]) {
        const box = pin.part ? boxes.get(pin.part) : undefined;
        const far = box?.distanceToPoint(pin.at) ?? 0;
        // The metal of a pin is often an object of its own: a small one that sits on the part.
        const held = () =>
          [...boxes].some(
            ([n, other]) =>
              n !== pin.part &&
              other.distanceToPoint(pin.at) <= HELD &&
              apart(other, box!) <= OUT &&
              long(other) <= long(box!),
          );
        if (far > OUT && !found.has(pin.key) && !held()) {
          const by = Math.round(far * 10) / 10;
          found.set(
            pin.key,
            new Problem(
              placeOf(own, path),
              `${pin.key} is ${by} mm away from its part, so the wire ends in the air`,
              "look",
            ),
          );
        }
      }
    }
  }
  return [...found.values()];
}

/** Glued moves and cuts of which the player cannot show the place, and cuts that look different from what the author means. */
function unclear(guide: Guide, points: Map<string, ArrayLike<number>>, color: (part: string) => string): Problem[] {
  const room = new Box3();
  for (const p of points.values()) {
    room.union(new Box3().setFromArray(p));
  }
  const out: Problem[] = [];
  const seen = new Set<number>();
  const places = placesOf(guide);
  for (const picks of someAnswers(guide, MOST)) {
    const { guide: own, from, gone } = chosen(guide, picks, places);
    const fresh = from.flatMap((step, i) => (seen.has(step) ? [] : [i]));
    if (!fresh.length) {
      continue;
    }
    const timeline = new Timeline(
      own,
      new Set([...points.keys()].filter((n) => !gone.has(n))),
      room.min.distanceTo(room.max) / 2,
      true,
    );
    const glues = new Glues(own, timeline, (n) => points.get(n)!);
    const cuts = new Cuts(timeline, (n) => points.get(n)!);
    for (const i of fresh) {
      glues.of(i);
      for (const [run, { off, stays }] of cuts.of(i)) {
        const say = (message: string) =>
          out.push(new Problem(placeOf(own, ["steps", i, "moves", run.nth]), message, "look"));
        const name = (parts: Set<string>) => [...parts].map((n) => `"${n}"`).join(", ");
        const all = new Set([...off, ...stays]);
        if (new Set([...all].map((n) => color(n).toLowerCase())).size > 1) {
          say(`${name(all)} are one sheet until the cut, but have different colours; give them the same color`);
        }
        const sheet = timeline.sheet(run);
        if (!sheet) {
          say(
            `no group holds ${name(all)}, so the sheet is not one piece on the first page; name them together in groups`,
          );
        }
      }
      seen.add(from[i]!);
    }
    out.push(
      ...glues.unclear.map(
        ({ step, move, why }) =>
          new Problem(
            placeOf(own, ["steps", step, "moves", move]),
            `the player cannot show where the glue goes: ${why}`,
            "look",
          ),
      ),
      ...cuts.unclear.map(
        ({ step, move, why }) =>
          new Problem(placeOf(own, ["steps", step, "moves", move]), `the player cannot show the cut: ${why}`, "look"),
      ),
    );
  }
  return out;
}

const TEXTS = new Set(["title", "intro", "text", "name"]);
/** What holds things under names of the author's own; such a name may be "text" too. */
const KEYED = new Set(["parts", "groups", "points", "set"]);
/** `named` says that the keys of `value` are such names. */
function collect(value: unknown, where: Path, out: [Path, GuideText][], named = false): void {
  if (typeof value !== "object" || value === null) {
    return;
  }
  for (const [k, v] of Object.entries(value)) {
    const key = Array.isArray(value) ? Number(k) : k;
    const at = [...where, key];
    const plain =
      !named &&
      typeof v === "object" &&
      v !== null &&
      !Array.isArray(v) &&
      Object.values(v).every((x) => typeof x === "string") &&
      Object.keys(v).length > 0;
    if (
      plain &&
      (TEXTS.has(k) ||
        key === "do" ||
        key === "end" ||
        (key === "chapter" && !("title" in v)) ||
        (where.at(-1) === "notes" && !("text" in v)))
    ) {
      out.push([at, v as GuideText]);
    } else {
      collect(v, at, out, !named && !Array.isArray(v) && KEYED.has(k));
    }
  }
}
