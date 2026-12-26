/** A guide for one size and one way of each choice, and everything that is wrong with it. Needs neither a page nor the drawing. */
import { planeOf } from "./bend-lines.js";
import { lostSteps, picksOf, someAnswers } from "./choices.js";
import {
  readGuide,
  unknownKeys,
  unknownNames,
  variantsOf,
  type Guide,
  type Track,
  type WrittenGuide,
} from "./format.js";
import { GuideError, once, Problem, type Path } from "./problem.js";
import { clashes, placeOf, settle } from "./variant.js";

export { GuideError, Problem, type Path, type ProblemKind } from "./problem.js";
export type { Guide, WrittenGuide } from "./format.js";

/** The names of the objects in a model file, "" for one without; null when there is no such file, undefined when nobody has looked. */
export type Objects = (file: string) => readonly string[] | null | undefined;

export interface ResolvedStep {
  /** Its place in the file as it was written. */
  path: Path;
  /** The same of each of its moves. */
  moves: Path[];
}
export interface ResolvedGuide {
  /** What is left of the guide; null when it cannot be read at all. With problems it is only as good as it can be. */
  guide: Guide | null;
  problems: Problem[];
  steps: ResolvedStep[];
  /** Where anything of `guide` stands in the file: ["steps", 0, "moves", 1, "from"] may be ["steps", 2, "moves", 3, "from"] there. */
  place: (path: Path) => Path;
}

/** Runs something that may throw problems, and gives what it gives, or nothing. */
function gather<T>(problems: Problem[], work: () => T): T | null {
  try {
    return work();
  } catch (e) {
    if (!(e instanceof GuideError)) {
      throw e;
    }
    problems.push(...e.problems);
    return null;
  }
}

/** What is wrong with the model files of a guide, and with the names it uses. Files that are not there are a fault, or only noted in `missing`. */
function names(guide: Guide, objects: Objects, missing?: Set<string>): Problem[] {
  const problems: Problem[] = [];
  const known = new Map<string, readonly string[] | null | undefined>();
  const look = (file: string, path: Path) => {
    if (!known.has(file)) {
      const wrong: Problem[] = [];
      const own = gather(wrong, () => ({ all: objects(file) }));
      if (own?.all === null && missing) {
        missing.add(file);
      } else if (own?.all === null) {
        wrong.push(new Problem([], `${file} does not exist`, "file"));
      }
      problems.push(...wrong.map((p) => new Problem(placeOf(guide, path), p.message, "file")));
      known.set(file, own?.all);
    }
    return known.get(file);
  };
  const model = guide.model === undefined ? [] : look(guide.model, ["model"]);
  for (const [id, p] of Object.entries(guide.parts ?? {})) {
    const own = p.file === undefined ? model : look(p.file, ["parts", id, "file"]);
    if (p.box || !own) {
      continue;
    }
    if (p.object ? !own.includes(p.object) : p.file !== undefined && !own.length) {
      problems.push(
        new Problem(
          placeOf(guide, ["parts", id, p.object ? "object" : "file"]),
          `${p.file ?? guide.model ?? "the guide"} has no ${p.object ? `object "${p.object}"` : "mesh"}`,
          "file",
        ),
      );
    }
    if (p.file === undefined && !p.object && !own.includes(id)) {
      problems.push(
        new Problem(placeOf(guide, ["parts", id]), "no file, no box, and the model has no object of this name", "file"),
      );
    }
  }
  return model ? [...problems, ...unknownNames(guide, model)] : problems;
}

/** Movements that bend along lines a part cannot follow. */
function unbendable(guide: Guide): Problem[] {
  return guide.steps.flatMap((step, i) =>
    (step.moves ?? []).flatMap((move, k) => {
      const at: Path = ["steps", i, "moves", k];
      const tracks: [Pick<Track, "what" | "bend">, Path][] = [
        [move, at],
        ...(move.with ?? []).map((t, n): [Track, Path] => [t, [...at, "with", n]]),
        ...(move.again ?? []).map((t, n): [Track, Path] => [t, [...at, "again", n]]),
      ];
      return tracks.flatMap(([t, path]) => {
        const plane = t.bend && planeOf(t.bend);
        return typeof plane === "string"
          ? [new Problem(placeOf(guide, [...path, "bend"]), `"${t.what}": ${plane}`, "format")]
          : [];
      });
    }),
  );
}

/** What only shows once the choices are made: steps nobody ever sees, and answers that leave no step. */
function answers(guide: Guide): Problem[] {
  const problems: Problem[] = [];
  problems.push(...(gather(problems, () => lostSteps(guide)) ?? []));
  for (const picks of gather(problems, () => someAnswers(guide, 64)) ?? []) {
    const own = settle(guide, undefined, new Set(picks));
    problems.push(...own.problems, ...clashes(own.guide));
  }
  return problems;
}

/**
 * The guide in `data`, the content of a guide.json, for one size and one way of each choice.
 *
 * `variant` is the size, the first one if left out. `ways` are the ways taken; of a choice that has none of them the first
 * one is. Without `ways` the choices stay open and everything that is for any way is there. With `objects` the names of
 * parts are looked up too.
 */
export function resolveGuide(
  data: unknown,
  options: { variant?: string; ways?: Iterable<string>; objects?: Objects } = {},
): ResolvedGuide {
  const problems: Problem[] = [];
  const own = gather(problems, () => {
    const written = readGuide(data);
    problems.push(...unknownKeys(data));
    const open = settle(written, options.variant);
    problems.push(...open.problems, ...unbendable(open.guide));
    if (!open.guide.choices) {
      problems.push(...clashes(open.guide));
    }
    if (options.ways === undefined) {
      return open.guide;
    }
    const chosen = settle(open.guide, undefined, new Set(picksOf(open.guide, options.ways)));
    problems.push(...chosen.problems, ...(open.guide.choices ? clashes(chosen.guide) : []));
    return chosen.guide;
  });
  if (own && options.objects) {
    problems.push(...names(own, options.objects));
  }
  const place = (path: Path) => placeOf(own, path);
  return {
    guide: own,
    problems: once(problems),
    steps: (own?.steps ?? []).map((step, i) => ({
      path: place(["steps", i]),
      moves: (step.moves ?? []).map((_, k) => place(["steps", i, "moves", k])),
    })),
    place,
  };
}

/**
 * Everything that is wrong with a guide in any of its sizes and ways, each problem once, with its place in the file. What
 * is wrong in some sizes only says in which. `objects` is asked for the model files of every size, or only of `variant`
 * where that is given. The first size has to have its files; those of the others may not be made yet, and then a problem
 * of the kind "look" says that they were not looked at.
 */
export function problemsOf(data: unknown, options: { variant?: string; objects?: Objects } = {}): Problem[] {
  const problems: Problem[] = [];
  const written: WrittenGuide | null = gather(problems, () => readGuide(data));
  if (!written) {
    return problems;
  }
  problems.push(...unknownKeys(data));
  const all = variantsOf(written);
  /** What the models of all sizes hold; null once one of them was not looked at. */
  let held: Set<string> | null = new Set();
  const missing = new Set<string>();
  const found = new Map<string, { problem: Problem; variants: string[] }>();
  if (options.variant !== undefined && !all.includes(options.variant)) {
    gather(problems, () => settle(written, options.variant));
    return problems;
  }
  for (const variant of all.length ? all : [undefined]) {
    const { guide, problems: own } = settle(written, variant);
    if (!own.length) {
      own.push(...answers(guide));
    }
    own.push(...unbendable(guide));
    if (options.objects && (options.variant === undefined || variant === options.variant)) {
      const needed = options.variant !== undefined || variant === all[0];
      own.push(...names(guide, options.objects, needed ? undefined : missing));
      const objects = guide.model === undefined ? [] : gather([], () => options.objects!(guide.model!));
      held = held && objects ? new Set([...held, ...objects]) : null;
    } else {
      held = null;
    }
    for (const problem of once(own)) {
      const key = String(problem);
      const known = found.get(key) ?? { problem, variants: [] };
      known.variants.push(variant ?? "");
      found.set(key, known);
    }
  }
  for (const { problem, variants } of found.values()) {
    if (all.length && variants.length < all.length) {
      problem.variants = variants;
    }
    problems.push(problem);
  }
  const known = (name: string) =>
    !held || held.has(name) || [written.parts, written.groups].some((all) => all && Object.hasOwn(all, name));
  written.changes?.forEach((change, i) =>
    change.without?.forEach((name, k) => {
      if (!known(name)) {
        problems.push(new Problem(["changes", i, "without", k], `"${name}" is in no size of the guide`, "look"));
      }
    }),
  );
  if (missing.size) {
    const files = [...missing];
    const some = files.length > 4 ? `${files.slice(0, 3).join(", ")} and ${files.length - 3} more` : files.join(", ");
    problems.push(
      new Problem([], `the names in these files were not looked at, as they are not here: ${some}`, "look"),
    );
  }
  written.leave?.forEach((name, i) => {
    if (held && !held.has(name)) {
      problems.push(new Problem(["leave", i], `the model has no object "${name}"`, "name"));
    }
  });
  return problems;
}
