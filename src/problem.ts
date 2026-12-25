/** What is wrong with a guide, and where: for the command's lines and for an editor that marks the field. */

/** The way to a place in a guide.json, key by key: ["steps", 2, "moves", 0, "from"]. */
export type Path = (string | number)[];

/**
 * format: a value the format does not allow. key: a key the format does not know. name: something that is named and not
 * there. ambiguous: what can be read in two ways. variant: the sizes and ways leave something wrong. file: a model file.
 * look: no fault, but worth a look. other: anything else.
 */
export type ProblemKind = "format" | "key" | "name" | "ambiguous" | "variant" | "file" | "look" | "other";

export class Problem {
  /** The sizes it is found in, where those are not all the guide has. */
  declare variants?: string[];
  /** The ways it takes, where it is not there with all of them. */
  declare ways?: string[];
  constructor(
    /** Its place in the file as it was written, whatever size or way it was found in; empty for the guide as a whole. */
    readonly path: Path,
    readonly message: string,
    readonly kind: ProblemKind = "other",
  ) {}

  /** As the command says it: "5x5: steps.2.show: "Lid" is neither a part nor a group". */
  toString(): string {
    // A key that should not be there is told at what holds it.
    const at = (this.kind === "key" ? this.path.slice(0, -1) : this.path).join(".");
    const where = at || (this.kind === "key" || this.kind === "format" ? "guide" : "");
    return `${this.variants ? `${this.variants.join(", ")}: ` : ""}${this.ways ? `with ${this.ways.join(", ")}: ` : ""}${where ? `${where}: ` : ""}${this.message}`;
  }
}

/** Everything that is wrong at once. A problem turns into its line by itself, so that a list of them can be joined. */
export class GuideError extends Error {
  readonly problems: Problem[];
  constructor(problems: (Problem | string)[]) {
    super(problems.join("\n"));
    this.name = "GuideError";
    this.problems = problems.map((p) => (typeof p === "string" ? new Problem([], p) : p));
  }
}

/** The same problem once, however many sizes and ways it was found in. */
export const once = (problems: Problem[]): Problem[] => [...new Map(problems.map((p) => [String(p), p])).values()];
