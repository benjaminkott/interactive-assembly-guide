/** One variant of a guide: a plain guide, as if it had been written for that size alone. The same for the ways a reader chooses. */
import { z } from "zod";
import {
  chapterOf,
  FILE,
  guideSchema,
  places,
  type Chapter,
  type Guide,
  type Pose,
  type WrittenGuide,
} from "./format.js";
import { rowOf, rowsOf } from "./pins.js";
import { GuideError, once, Problem, type Path } from "./problem.js";

type Vector = [number, number, number];
interface Bound {
  for?: string[] | undefined;
  not?: string[] | undefined;
}

/** Whether a name fits a pattern, in which * stands for any characters. Without a regular expression, whose time grows without end with the stars. */
export function matches(pattern: string, name: string): boolean {
  const [first, ...rest] = pattern.split("*") as [string, ...string[]];
  const last = rest.pop();
  if (last === undefined) {
    return pattern === name;
  }
  const end = name.length - last.length;
  let at = first.length;
  if (at > end || !name.startsWith(first) || !name.endsWith(last)) {
    return false;
  }
  // The first place where each piece fits leaves the most room for the next ones.
  for (const piece of rest) {
    const found = name.indexOf(piece, at);
    if (found < 0 || found + piece.length > end) {
      return false;
    }
    at = found + piece.length;
  }
  return true;
}
const without = <T extends object, K extends string>(o: T, ...keys: K[]) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k as K))) as Omit<T, K>;

/** A part with what a size changes about it. It has either a file or a box: the one that is named takes the other's place. */
const over = (part: WrittenPart, change: Partial<WrittenPart>): WrittenPart => ({
  ...(change.file ? without(part, "box") : change.box ? without(part, "file") : part),
  ...change,
});

/** The keys that tools have put there for themselves. */
const toolKeys = (of: object): string[] => Object.keys(of).filter((key) => key.startsWith("x-"));

/** A choice's ways as the reader sees them: a way alone is a yes or no, and "no" is a way too. */
export const waysOf = (choice: { ways: { name: string; parts?: string[] | undefined }[] }) =>
  choice.ways.length === 1 ? [...choice.ways, { name: `no ${choice.ways[0]!.name}`, parts: undefined }] : choice.ways;

/** The parts something is made of: itself, or what is in the group. */
export function partsOf(
  guide: { groups?: Record<string, { parts: string[] }> },
  names: string[],
  seen = new Set<string>(),
): string[] {
  return names.flatMap((n) => {
    if (seen.has(n)) {
      return [];
    }
    seen.add(n);
    return Object.hasOwn(guide.groups ?? {}, n) ? partsOf(guide, guide.groups![n]!.parts, seen) : [n];
  });
}

/** The object of the guide's model that is this part under a name of the guide's own. */
export const takenBy = (
  part: { object?: string | undefined; file?: string | undefined; box?: unknown },
  model: string | undefined,
): string | undefined =>
  part.object && !part.box && (part.file === undefined || part.file === model) ? part.object : undefined;

type Step = WrittenGuide["steps"][number];
type WrittenPart = NonNullable<WrittenGuide["parts"]>[string];
type WrittenMove = NonNullable<Step["moves"]>[number];
type WrittenTrack = NonNullable<WrittenMove["with"]>[number];

// ── Places in the file ────────────────────────────────────────────────────────────────────────────────────────────────

/** For what was put together out of a guide: which of its keys came from another place in the file. */
const origins = new WeakMap<object, Map<PropertyKey, Path>>();
/** Where something of a guide stands in the file it was read from: the third step of a size may be the fifth one there. */
export function placeOf(guide: unknown, path: Path): Path {
  let at: Path = [];
  let value = guide;
  for (const key of path) {
    const held = typeof value === "object" && value !== null ? value : null;
    at = (held && origins.get(held)?.get(key)) ?? [...at, key];
    value = held && (held as Record<PropertyKey, unknown>)[key];
  }
  return at;
}
/** Something made anew from something else: its keys come from where those did. */
function inherits<T extends object>(made: T, from: object): T {
  const own = origins.get(from);
  if (own) {
    origins.set(made, own);
  }
  return made;
}

/** The names of all ways the file has, also of those a size has decided about; there for every guide that was made here. */
const decided = new WeakMap<object, string[]>();
export const waysInFile = (guide: Guide): string[] =>
  decided.get(guide) ?? (guide.choices ?? []).flatMap((c) => waysOf(c).map((way) => way.name));

// ── One size, one way of each choice ──────────────────────────────────────────────────────────────────────────────────

export const variantOf = (guide: WrittenGuide, asked?: string): Guide => resolve(guide, asked).guide;

export interface Resolved {
  guide: Guide;
  /** For every step left, which one it was. */
  from: number[];
  /** The parts and groups that went. */
  gone: Set<string>;
}
/** The same, for someone who wants a guide only when nothing is wrong with it. */
export function resolve(guide: WrittenGuide, asked?: string, picks?: ReadonlySet<string>): Resolved {
  const { problems, ...own } = settle(guide, asked, picks);
  if (problems.length) {
    throw new GuideError(problems);
  }
  return own;
}

/**
 * What is left of a guide for one size, and for the ways that are picked, one of each choice. Without picks the choices
 * stay, and what is bound to their ways stays bound; but a way whose parts this size does not have goes. Where something
 * is wrong there is a guide all the same, without that.
 */
export function settle(
  guide: WrittenGuide,
  asked?: string,
  picks?: ReadonlySet<string>,
): Resolved & { problems: Problem[] } {
  const all = guide.variants ?? [];
  const variant = asked ?? all[0];
  const problems: Problem[] = [];
  if (asked !== undefined && !all.includes(asked)) {
    throw new GuideError([
      new Problem(
        [],
        `the guide is not for "${asked}"${all.length ? `: it is for ${all.join(", ")}` : ", it has no variants"}`,
        "variant",
      ),
    ]);
  }
  /** Paths are those in `guide`, which may have been put together itself. */
  const wrong = (path: Path, message: string, kind: Problem["kind"] = "name") =>
    problems.push(new Problem(placeOf(guide, path), message, kind));
  /** Remembers where the keys of something new come from. */
  const comes = <T extends object>(made: T, from: Iterable<[PropertyKey, Path]>): T => {
    const own = new Map<PropertyKey, Path>(origins.get(made));
    for (const [key, path] of from) {
      own.set(key, placeOf(guide, path));
    }
    origins.set(made, own);
    return made;
  };
  const keysAt = (of: object, path: Path) => Object.keys(of).map((key): [string, Path] => [key, [...path, key]]);
  /** A list with what is left of another one, each with its place there. */
  type Left<T> = [T, Path][];
  const list = <T>(left: Left<T>): T[] =>
    comes(
      left.map(([x]) => x),
      left.map(([, path], i) => [i, path]),
    );

  /** Every way with the choice it is of, and whether it is the one: sure, gone, or for the reader to say. */
  const choices = guide.choices ?? [];
  const ways = new Map<string, { of: number; is: "sure" | "gone" | "open" }>();
  choices.forEach((c, of) =>
    waysOf(c).forEach(({ name }, k) => {
      const path = ["choices", of, "ways", Math.min(k, c.ways.length - 1), "name"];
      if (all.some((v) => v === name)) {
        wrong(path, `"${name}" is one of the guide's variants too`, "ambiguous");
      }
      if (ways.has(name)) {
        wrong(path, `there is another way "${name}"`, "ambiguous");
      }
      ways.set(name, { of, is: !picks ? "open" : picks.has(name) ? "sure" : "gone" });
    }),
  );
  /** What is left of the binding of something that is there; null for what is not. A name that is none is found in every variant. */
  const mine = (b: Bound, path: Path): Bound | null => {
    const left: Bound = {};
    const sizes = (key: "for" | "not") => b[key]?.filter((p) => !ways.has(p)) ?? [];
    const bound = (key: "for" | "not") => b[key]?.filter((p) => ways.has(p)) ?? [];
    for (const key of ["for", "not"] as const) {
      for (const p of sizes(key)) {
        if (!all.some((v) => matches(p, v))) {
          wrong([...path, key], `"${p}" is none of the guide's variants${ways.size ? " or ways" : ""}`);
        }
      }
    }
    if (
      (sizes("for").length && !sizes("for").some((p) => matches(p, variant ?? ""))) ||
      sizes("not").some((p) => matches(p, variant ?? ""))
    ) {
      return null;
    }
    // Of each choice that is named, one way has to be the one.
    for (const of of new Set(bound("for").map((n) => ways.get(n)!.of))) {
      const own = bound("for").filter((n) => ways.get(n)!.of === of);
      if (own.some((n) => ways.get(n)!.is === "sure")) {
        continue;
      }
      const open = own.filter((n) => ways.get(n)!.is === "open");
      if (!open.length) {
        return null;
      }
      left.for = [...(left.for ?? []), ...open];
    }
    if (bound("not").some((n) => ways.get(n)!.is === "sure")) {
      return null;
    }
    const open = bound("not").filter((n) => ways.get(n)!.is === "open");
    if (open.length) {
      left.not = open;
    }
    return left;
  };
  const kept = <T extends Bound>(all: T[] | undefined, path: Path): Left<T> =>
    (all ?? []).flatMap((x, i): Left<T> => {
      const at = [...path, i];
      const left = mine(x, at);
      return left ? [[inherits({ ...without(x, "for", "not"), ...left } as T, x), at]] : [];
    });

  (guide.changes ?? []).forEach((c, i) => {
    for (const key of ["for", "not"] as const) {
      for (const p of c[key] ?? []) {
        if (ways.has(p)) {
          wrong(["changes", i, key], `"${p}" is a way to choose, and changes are for variants`, "variant");
        }
      }
    }
    for (const p of Object.keys(c.points ?? {})) {
      if (!Object.hasOwn(guide.points ?? {}, p)) {
        wrong(["changes", i, "points", p], `the guide's points have no "${p}"`);
      }
    }
    for (const p of Object.keys(c.parts ?? {})) {
      if (!Object.hasOwn(guide.parts ?? {}, p)) {
        wrong(["changes", i, "parts", p], `the guide's parts have no "${p}"`);
      }
    }
  });
  if (!decided.has(guide)) {
    twoReadings(guide).forEach((p) => problems.push(p));
    guide.leave?.forEach((name, i) => {
      const own = guide.parts && Object.hasOwn(guide.parts, name) ? guide.parts[name]! : null;
      const id =
        own && !own.file && !own.box && !own.object
          ? name
          : Object.entries(guide.parts ?? {}).find(([, p]) => takenBy(p, guide.model) === name)?.[0];
      if (id !== undefined) {
        wrong(["leave", i], `"${name}" is the part "${id}" of this guide; take it out of one of them`, "ambiguous");
      }
    });
  }
  const changes = kept(guide.changes, ["changes"]);
  const points: Record<string, Vector> = Object.assign({}, guide.points, ...changes.map(([c]) => c.points));
  const parts = Object.fromEntries(
    Object.entries(guide.parts ?? {}).map(([id, p]) => {
      const more = changes.flatMap(([c, path]) =>
        c.parts && Object.hasOwn(c.parts, id)
          ? [[c.parts[id]!, [...path, "parts", id]] as [Partial<WrittenPart>, Path]]
          : [],
      );
      return [
        id,
        comes(
          more.reduce((was, [own]) => over(was, own), { ...p }),
          [...keysAt(p, ["parts", id]), ...more.flatMap(([own, path]) => keysAt(own, path))],
        ),
      ];
    }),
  );
  const gone = new Set(changes.flatMap(([c]) => c.without ?? []));
  for (const [id, p] of Object.entries(parts)) {
    if (!mine(p, ["parts", id])) {
      gone.add(id);
    }
  }
  // A group is gone when nothing of it is left, and a part of a group that is named as gone goes too.
  const groups = guide.groups ?? {};
  const drop = (id: string) => {
    for (const n of Object.hasOwn(groups, id) ? groups[id]!.parts : []) {
      if (!gone.has(n)) {
        gone.add(n);
        drop(n);
      }
    }
  };
  for (const id of [...gone]) {
    drop(id);
  }
  // A way goes with the last of its parts. Where that leaves one of several, nothing is left to choose.
  const lost = (names: string[] | undefined) => {
    const own = partsOf(guide, names ?? []);
    return own.length > 0 && own.every((n) => gone.has(n));
  };
  for (const c of choices) {
    const own = waysOf(c);
    for (const w of own) {
      if (lost(w.parts)) {
        ways.get(w.name)!.is = "gone";
      }
    }
    const open = own.filter((w) => ways.get(w.name)!.is === "open");
    if (open.length === 1) {
      ways.get(open[0]!.name)!.is = "sure";
    }
  }
  const going = [...ways].filter(([, w]) => w.is === "gone").map(([n]) => n);
  const partsIn = (own: (name: string) => boolean) =>
    partsOf(
      guide,
      choices.flatMap((c) => c.ways.filter((w) => own(w.name)).flatMap((w) => w.parts ?? [])),
    );
  const staying = new Set(partsIn((n) => !going.includes(n)));
  for (const n of partsIn((n) => going.includes(n))) {
    if (!staying.has(n)) {
      gone.add(n);
    }
  }
  for (const [id, p] of Object.entries(parts)) {
    if (!mine(p, ["parts", id])) {
      gone.add(id);
      drop(id);
    }
  }
  for (let more = true; more; ) {
    more = false;
    for (const [id, g] of Object.entries(groups)) {
      if (!gone.has(id) && g.parts.every((n) => gone.has(n))) {
        gone.add(id);
        more = true;
      }
    }
  }
  const there = (names: string[], path: Path) =>
    list(names.flatMap((n, i): Left<string> => (gone.has(n) ? [] : [[n, [...path, i]]])));

  /** A cable goes with either of the parts it joins. */
  const stays = (w: { from: string | Vector; to: string | Vector }) =>
    [w.from, w.to].every((ref) => {
      const part = typeof ref === "string" ? rowOf(guide, ref)?.part : undefined;
      return part === undefined || !gone.has(part);
    });
  const look = <T extends { on?: string[] | undefined }>(v: T, path: Path): T => {
    if (!v.on) {
      return v;
    }
    const on = there(v.on, [...path, "on"]);
    return on.length ? { ...v, on } : (without(v, "on") as T);
  };
  /** What is left of a move: another part may take the first one's place in it, with the end of the whole move. */
  const moving = (move: WrittenMove, path: Path): WrittenMove | null => {
    const own = without(move, "with", "again", "end", "glue", "view", "seconds", "for", "not") as WrittenTrack;
    const { what: _, legs, ...way } = without(own, ...toolKeys(own)) as WrittenTrack;
    const here = ([t]: [WrittenTrack, Path]) => (t.wire ? stays(t.wire) : !gone.has(t.what!));
    // A name alone goes the way of the first one; the camera's places on it are for the first.
    const follow = (move.again ?? [])
      .map((t, i): [Exclude<typeof t, string>, Path] => {
        const at = [...path, "again", i];
        if (typeof t !== "string") {
          return [t, at];
        }
        const same = {
          what: t as string,
          ...way,
          ...(legs && { legs: legs.map((l) => without(l, "view", ...toolKeys(l))) }),
        };
        return [comes(same, [...keysAt(same, path), ["what", at]]), at];
      })
      .filter(here);
    const tracks = [
      [own, path] as [WrittenTrack, Path],
      ...(move.with ?? []).map((t, i): [WrittenTrack, Path] => [t, [...path, "with", i]]),
    ].filter(here);
    if (!tracks.length && follow.length) {
      const [t, at] = follow.shift()!;
      tracks.push([inherits(without(t, "view"), t), at]);
    }
    const [first, ...others] = tracks;
    if (!first) {
      return null;
    }
    const [track, at] = first;
    const made: WrittenMove = {
      ...Object.fromEntries(toolKeys(move).map((key) => [key, (move as Record<string, unknown>)[key]])),
      ...(move.for && { for: move.for }),
      ...(move.not && { not: move.not }),
      ...track,
      ...(track.legs && {
        legs: track.legs.map((l, i) => ({
          ...l,
          ...(l.view && { view: look(l.view, [...at, "legs", i, "view"]) }),
        })),
      }),
      ...(others.length && { with: list(others) }),
      ...(follow.length && {
        again: list(
          follow.map(([t, p]): [typeof t, Path] => [
            t.view ? inherits({ ...t, view: look(t.view, [...p, "view"]) }, t) : t,
            p,
          ]),
        ),
      }),
      ...(move.end !== undefined && { end: move.end }),
      ...(move.glue && {
        glue: move.glue.on !== undefined && gone.has(move.glue.on) ? without(move.glue, "on", "at", "line") : move.glue,
      }),
      ...(move.view && { view: look(move.view, [...path, "view"]) }),
      ...(move.seconds !== undefined && { seconds: move.seconds }),
    };
    return origins.has(track) ? inherits(made, track) : comes(made, keysAt(track, at));
  };

  /** The chapter the steps are in: what is left of its binding, null when it is for others, and whether a step has begun it yet. */
  let chapter = null as { own: Chapter | null; begun: boolean; path: Path } | null;
  const from: number[] = [];
  const steps = guide.steps.flatMap((step, i): Left<Step> => {
    const at: Path = ["steps", i];
    if (step.chapter !== undefined) {
      const own = chapterOf(step)!;
      const path = [...at, "chapter"];
      const left = mine(own, path);
      chapter = {
        own: left && {
          ...without(own, "for", "not", "makes"),
          ...(own.makes !== undefined && !gone.has(own.makes) && { makes: own.makes }),
          ...left,
        },
        begun: false,
        path,
      };
    }
    const moves = kept(step.moves, [...at, "moves"]).flatMap(([move, path]): Left<WrittenMove> => {
      const own = moving(move, path);
      return own ? [[own, path]] : [];
    });
    const marks = kept(step.marks, [...at, "marks"]).filter(([m]) => !gone.has(m.on));
    const show = step.show && there(step.show, [...at, "show"]);
    const through = step.through && there(step.through, [...at, "through"]);
    const notes = step.notes?.flatMap((n, k): Left<NonNullable<Step["notes"]>[number]> => {
      const path = [...at, "notes", k];
      if (typeof n === "string" || !isNote(n)) {
        return [[n, path]];
      }
      const left = mine(n, path);
      return !left
        ? []
        : [
            [
              n.kind || left.for || left.not || toolKeys(n).length ? { ...without(n, "for", "not"), ...left } : n.text,
              path,
            ],
          ];
    });
    const left = mine(step, at);
    if ((chapter && !chapter.own) || !left || (step.moves?.length && !moves.length) || (step.show && !show!.length)) {
      return [];
    }
    // A chapter begins with the first of its steps that is left.
    const begins = chapter && !chapter.begun ? chapter : null;
    if (chapter) {
      chapter.begun = true;
    }
    from.push(i);
    const own: Step = {
      ...left,
      ...(begins && { chapter: Object.keys(begins.own!).length === 1 ? begins.own!.title : begins.own! }),
      ...without(step, "for", "not", "chapter", "moves", "marks", "show", "through", "notes", "view", "set"),
      ...(step.show && { show }),
      ...(through?.length && { through }),
      ...(notes?.length && { notes: list(notes) }),
      ...(step.view && { view: look(step.view, [...at, "view"]) }),
      ...(marks.length && { marks: list(marks) }),
      ...(moves.length && { moves: list(moves) }),
      ...(step.set && { set: Object.fromEntries(Object.entries(step.set).filter(([n]) => !gone.has(n))) }),
    };
    return [[begins ? comes(own, [["chapter", begins.path]]) : own, at]];
  });
  if (!steps.length) {
    const of = [
      ...(variant === undefined ? [] : [`for "${variant}"`]),
      ...(picks?.size ? [`with ${[...picks].join(", ")}`] : []),
    ];
    wrong(
      [],
      `no step is left${of.length ? ` ${of.join(" ")}` : ""}${picks?.size ? ": a guide needs a step that is there whatever the reader takes" : ""}`,
      "variant",
    );
  }

  /** The name of a size becomes a piece of a file's name, and must not lead out of the guide's folder either. */
  const file = (name: string, path: Path): string => {
    const own = name.replaceAll("{variant}", () => variant ?? "");
    if (!FILE.is.test(own)) {
      wrong(path, `with "${variant}" it is no name of a file: ${FILE.or}`, "format");
    }
    return own;
  };
  const finish = guide.finish;
  const add = finish?.add?.flatMap((x, i): Left<typeof x> => {
    const at = ["finish", "add", i];
    if (typeof x === "string") {
      return gone.has(x) ? [] : [[x, at]];
    }
    const left = mine(x, at);
    return !left || gone.has(x.what)
      ? []
      : left.for || left.not || toolKeys(x).length
        ? [[{ ...without(x, "for", "not"), ...left }, at]]
        : [[x.what, [...at, "what"]]];
  });
  const seen = finish?.through && there(finish.through, ["finish", "through"]);
  const choosing = choices.flatMap((c, i): Left<typeof c> => {
    const own = c.ways.flatMap((w, k): Left<typeof w> => {
      const at = ["choices", i, "ways", k];
      return ways.get(w.name)!.is === "open"
        ? [[{ ...without(w, "parts"), ...(w.parts && { parts: there(w.parts, [...at, "parts"]) }) }, at]]
        : [];
    });
    return own.length ? [[{ ...c, ways: list(own) }, ["choices", i]]] : [];
  });
  const own = Object.fromEntries(
    Object.entries(parts)
      .filter(([id]) => !gone.has(id))
      .map(([id, p]) => [
        id,
        inherits(
          {
            ...without(p, "for", "not"),
            ...mine(p, ["parts", id]),
            ...(p.file && { file: file(p.file, ["parts", id, "file"]) }),
          },
          p,
        ),
      ]),
  );
  // The object of a part that went goes with it: it does not come back under its own name.
  const taken = new Set(Object.values(own).map((p) => takenBy(p, guide.model)));
  const leave = new Set(guide.leave);
  for (const [id, p] of Object.entries(parts)) {
    const object = gone.has(id) ? takenBy(p, guide.model) : undefined;
    if (object !== undefined && !taken.has(object) && !Object.hasOwn(own, object)) {
      leave.add(object);
    }
  }
  const written = comes(
    {
      ...without(
        guide,
        "leave",
        "changes",
        "points",
        "parts",
        "groups",
        "steps",
        "supplies",
        "wires",
        "choices",
        "finish",
      ),
      ...Object.assign(
        {},
        ...changes.map(([c]) => ({ ...(c.title && { title: c.title }), ...(c.intro && { intro: c.intro }) })),
      ),
      ...(guide.model && { model: file(guide.model, ["model"]) }),
      ...(guide.parts && { parts: own }),
      ...(leave.size && { leave: [...leave] }),
      ...(guide.groups && {
        groups: Object.fromEntries(
          Object.entries(groups)
            .filter(([id]) => !gone.has(id))
            .map(([id, g]) => [id, { ...g, parts: there(g.parts, ["groups", id, "parts"]) }]),
        ),
      }),
      ...(guide.wires && { wires: list(kept(guide.wires, ["wires"]).filter(([w]) => stays(w))) }),
      ...(guide.supplies && { supplies: list(kept(guide.supplies, ["supplies"])) }),
      ...(choosing.length && { choices: list(choosing) }),
      ...(finish && {
        finish: {
          ...without(finish, "add", "through", "view"),
          ...(add?.length && { add: list(add) }),
          ...(seen?.length && { through: seen }),
          ...(finish.view && { view: look(finish.view, ["finish", "view"]) }),
        },
      }),
      steps: list(steps),
    } as WrittenGuide,
    (["title", "intro"] as const).flatMap((key): [string, Path][] => [
      [key, [key]],
      ...changes.flatMap(([c, path]): [string, Path][] => (c[key] ? [[key, [...path, key]]] : [])),
    ]),
  );
  // A guide that was put together before has numbers already.
  const out = decided.has(guide) ? (written as Guide) : withNumbers(written, points, problems);
  decided.set(out, waysInFile(guide as Guide));
  return { guide: out, from, gone, problems: once(problems) };
}

/** Names of points and pins that can be read in two ways, whatever the size. */
function twoReadings(guide: WrittenGuide): Problem[] {
  const out: Problem[] = [];
  for (const name of Object.keys(guide.points ?? {})) {
    if (rowsOf(guide, name).length) {
      out.push(new Problem(["points", name], `"${name}" is a pin too; give the point another name`, "ambiguous"));
    }
  }
  const look = (wire: { from: string | Vector; to: string | Vector }, path: Path) => {
    for (const side of ["from", "to"] as const) {
      const ref = wire[side];
      const all = typeof ref === "string" ? rowsOf(guide, ref) : [];
      if (all.length > 1) {
        const ways = all.map(({ part }) => `"${(ref as string).slice(part.length + 1)}" of "${part}"`).join(" or ");
        out.push(
          new Problem(
            [...path, side],
            `"${ref as string}" is ${ways}; give one of the parts another name`,
            "ambiguous",
          ),
        );
      }
    }
  };
  guide.wires?.forEach((wire, i) => look(wire, ["wires", i]));
  guide.steps.forEach((step, i) =>
    step.moves?.forEach((move, k) => {
      const path = ["steps", i, "moves", k];
      if (move.wire) {
        look(move.wire, [...path, "wire"]);
      }
      move.with?.forEach((t, n) => t.wire && look(t.wire, [...path, "with", n, "wire"]));
    }),
  );
  return out;
}

/**
 * Groups that share some of their parts and are away from their place at the same time, where neither is inside the
 * other. A part in both would stand elsewhere depending on which of them carries the other, and nothing says which does.
 * For a guide whose choices are made; `held` is what stands elsewhere since an earlier step.
 */
export function clashes(guide: Guide): Problem[] {
  const groups = guide.groups ?? {};
  const names = Object.keys(groups);
  const out: Problem[] = [];
  const parts = new Map(names.map((n) => [n, new Set(partsOf(guide, [n]))]));
  /** Whether `a` holds `b`, straight away or through another group. */
  const holds = (a: string, b: string, seen = new Set<string>()): boolean =>
    !seen.has(a) &&
    Object.hasOwn(groups, a) &&
    Boolean(seen.add(a)) &&
    groups[a]!.parts.some((n) => n === b || holds(n, b, seen));
  const unclear = new Map<string, string>();
  names.forEach((a, i) => {
    for (const b of names.slice(i + 1)) {
      const [x, y] = [parts.get(a)!, parts.get(b)!];
      const shared = [...x].find((n) => y.has(n));
      // The larger one carries the smaller one when that is all in it; two of the same parts say nothing.
      const inside = x.size !== y.size && [...(x.size < y.size ? x : y)].every((n) => x.has(n) && y.has(n));
      if (shared !== undefined && !inside && !holds(a, b) && !holds(b, a)) {
        unclear.set(JSON.stringify([a, b]), shared);
      }
    }
  });
  if (!unclear.size) {
    return out;
  }
  const away = new Set<string>();
  const put = (name: string, home: boolean) => void (home ? away.delete(name) : away.add(name));
  guide.steps.forEach((step, i) => {
    for (const [name, pose] of Object.entries(step.set ?? {})) {
      put(name, isHome(pose));
    }
    const tracks = (step.moves ?? []).flatMap((m) => [m, ...(m.with ?? []), ...(m.again ?? [])]);
    const now = new Set([...away, ...tracks.flatMap((t) => t.what ?? [])]);
    for (const [key, shared] of unclear) {
      const [a, b] = JSON.parse(key) as [string, string];
      if (now.has(a) && now.has(b)) {
        unclear.delete(key);
        out.push(
          new Problem(
            placeOf(guide, ["steps", i]),
            `the groups "${a}" and "${b}" both have "${shared}", neither is inside the other, and both are away from their place here: nothing says where "${shared}" is; put one group into the other, or move them in different steps`,
            "ambiguous",
          ),
        );
      }
    }
    for (const t of tracks) {
      if (t.what !== undefined) {
        put(t.what, !t.path || isHome(t.path.at(-1)!));
      }
    }
  });
  return out;
}
const isHome = (pose: Pose): boolean =>
  Array.isArray(pose)
    ? pose.every((x) => x === 0)
    : (pose.move ?? []).every((x) => x === 0) && (pose.turn?.degrees ?? 0) % 360 === 0;

// ── The names of points ───────────────────────────────────────────────────────────────────────────────────────────────

type Schema = z.core.$ZodType;
type Def = {
  type: string;
  innerType?: Schema;
  element?: Schema;
  valueType?: Schema;
  items?: Schema[];
  options?: Schema[];
  shape?: Record<string, Schema>;
};
const defOf = (schema: Schema) => schema._zod.def as unknown as Def;
/** Whether something in what a schema describes may be the name of a point. */
const bearing = new WeakMap<Schema, boolean>();
function bears(schema: Schema): boolean {
  let own = bearing.get(schema);
  if (own === undefined) {
    const def = defOf(schema);
    const inside = [def.innerType, def.element, def.valueType, ...(def.items ?? []), ...(def.options ?? [])];
    own =
      places.get(schema) !== undefined ||
      [...inside, ...Object.values(def.shape ?? {})].some((s) => s !== undefined && bears(s));
    bearing.set(schema, own);
  }
  return own;
}

/** A guide with the numbers of its points in place of their names, wherever the schema says that a point may stand. */
function withNumbers(guide: WrittenGuide, points: Record<string, Vector>, problems: Problem[]): Guide {
  const walk = (schema: Schema, value: unknown, path: Path): unknown => {
    if (value === undefined || !bears(schema)) {
      return value;
    }
    const place = places.get(schema);
    if (place) {
      if (typeof value !== "string") {
        return value;
      }
      if (Object.hasOwn(points, value)) {
        const own = points[value]!;
        if (place.zero !== undefined && own.every((x) => x === 0)) {
          problems.push(new Problem(placeOf(guide, path), `the point "${value}" is ${place.zero}`, "format"));
        }
        return own;
      }
      // The ends of a cable are pins, unless they have the name of a point.
      if (place.takes === "pin") {
        return value;
      }
      problems.push(new Problem(placeOf(guide, path), `"${value}" is none of the guide's points`, "name"));
      return [0, 0, 0];
    }
    const def = defOf(schema);
    if (def.innerType) {
      return walk(def.innerType, value, path);
    }
    if (def.options) {
      const own = def.options.find((s) => z.safeParse(s, value).success);
      return own ? walk(own, value, path) : value;
    }
    const inside = (key: string | number) =>
      def.element ??
      def.valueType ??
      def.items?.[key as number] ??
      (def.shape && Object.hasOwn(def.shape, key) ? def.shape[key] : undefined);
    const own = (x: unknown, key: string | number) => {
      const s = inside(key);
      return s ? walk(s, x, [...path, key]) : x;
    };
    const made: object = Array.isArray(value)
      ? value.map(own)
      : Object.fromEntries(Object.entries(value as object).map(([k, x]) => [k, own(x, k)]));
    return inherits(made, value as object);
  };
  return walk(guideSchema, guide, []) as Guide;
}

/** A note with a kind or a variant of its own, not a text in several languages. */
const isNote = (n: object): n is { kind?: "tip" | "warning"; text: string | Record<string, string> } & Bound =>
  "text" in n;
