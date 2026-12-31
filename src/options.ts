/** What stands behind the name of a command: which options each command takes, and what is said about any other. */
import { GuideError } from "./format.js";

/** The commands, and what each of them is given first. */
const COMMANDS = {
  instructions: null,
  schema: null,
  new: "folder",
  step: "file",
  parts: "folder",
  check: "folder",
  look: "folder",
  serve: "folder",
  build: "folder",
  pack: "folder",
  sheet: "folder",
  film: "folder",
  motion: "folder",
  markdown: "folder",
  bambu: "folder",
} as const;
export type Command = keyof typeof COMMANDS;
export const isCommand = (name: string | undefined): name is Command =>
  name !== undefined && Object.hasOwn(COMMANDS, name);

interface Option {
  /** The commands that take it. */
  for: readonly Command[];
  /** It stands alone, without a value. */
  alone?: true;
}
const options = <T extends Record<string, Option>>(all: T): Record<keyof T, Option> => all;
/** Every option there is. One that a command reads has to be here, and in docs/command.md. */
export const OPTIONS = options({
  "--out": { for: ["step", "look", "build", "pack", "sheet", "film", "motion", "markdown", "bambu"] },
  "--single": { for: ["build"] },
  "--into": { for: ["bambu"] },
  "--port": { for: ["serve"] },
  "--up": { for: ["new", "step"] },
  "--plain": { for: ["new"], alone: true },
  "--variant": {
    for: ["parts", "check", "look", "serve", "build", "pack", "sheet", "film", "motion", "markdown", "bambu"],
  },
  "--choose": { for: ["look", "film", "motion"] },
  "--chapter": { for: ["look", "sheet", "film", "motion", "markdown"] },
  "--step": { for: ["look", "film", "motion"] },
  "--lang": { for: ["sheet", "film", "motion", "markdown", "bambu"] },
  "--link": { for: ["sheet"] },
  "--size": { for: ["film", "motion"] },
  "--fps": { for: ["motion"] },
  "--pieces": { for: ["film"], alone: true },
  "--no-bar": { for: ["film"], alone: true },
  "--no-opening": { for: ["film"], alone: true },
  "--no-brand": { for: ["film"], alone: true },
  "--opening": { for: ["film"], alone: true },
  "--brand": { for: ["film"], alone: true },
  "--no-pictures": { for: ["markdown"], alone: true },
});
export type OptionName = keyof typeof OPTIONS;
const isOption = (name: string): name is OptionName => Object.hasOwn(OPTIONS, name);

export interface Given {
  /** The folder or file the command works on. */
  target: string | undefined;
  /** The value of an option; undefined where it is not given. */
  option: (name: OptionName) => string | undefined;
  /** Whether an option that stands alone is given. */
  has: (name: OptionName) => boolean;
}

/** Reads what stands behind the command, in any order. Throws a sentence for each thing the command does not take. */
export function given(command: Command, args: string[]): Given {
  const wrong: string[] = [];
  const values = new Map<string, string>();
  const plain: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (!/^-./.test(arg)) {
      plain.push(arg);
      continue;
    }
    const [name, joined] = arg.split(/=(.*)/s) as [string, string?];
    if (!isOption(name)) {
      wrong.push(unknown(command, name));
      continue;
    }
    const { for: takers, alone } = OPTIONS[name];
    const next = args[i + 1];
    const value = alone || next?.startsWith("--") ? undefined : next;
    if (value !== undefined) {
      i++;
    }
    if (!takers.includes(command)) {
      wrong.push(`${name} is not for ${command}, only for ${listed(takers)}`);
    } else if (joined !== undefined) {
      wrong.push(alone ? `${name} takes no value` : `${arg}: write ${name} ${joined || "<value>"}, without the "="`);
    } else if (!alone && !value) {
      wrong.push(`${name} needs a value`);
    } else if (!values.has(name)) {
      values.set(name, value ?? "");
    }
  }
  const kind = COMMANDS[command];
  const extra = plain.slice(kind ? 1 : 0);
  // What follows an option that is not known may be its value: that is told already.
  if (extra.length && !wrong.length) {
    wrong.push(
      `${command} takes ${kind ? `one ${kind}` : "nothing more"}, so ${extra.map((s) => JSON.stringify(s)).join(", ")} is too much; a name with spaces needs quotes`,
    );
  }
  if (wrong.length) {
    throw new GuideError(wrong);
  }
  return { target: plain[0], option: (name) => values.get(name), has: (name) => values.has(name) };
}

const listed = (all: readonly string[]) =>
  all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all.join();

function unknown(command: Command, name: string): string {
  const own = (Object.keys(OPTIONS) as OptionName[]).filter((o) => OPTIONS[o].for.includes(command));
  const bare = (s: string) => s.replace(/^-+/, "").toLowerCase();
  const asked = bare(name);
  const near = own
    .map((o) => ({
      o,
      far: asked && (bare(o).startsWith(asked) || asked.startsWith(bare(o))) ? 1 : distance(asked, bare(o)),
    }))
    .filter(({ far }) => far <= 2)
    .sort((a, b) => a.far - b.far)[0];
  return `${command} has no option ${name}${near ? `: did you mean ${near.o}?` : own.length ? `; it takes ${listed(own)}` : ", nor any other"}`;
}
/** How many letters have to be changed, added or left out to come from one word to the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let k = 0; k < b.length; k++) {
      next.push(Math.min(next[k]! + 1, row[k + 1]! + 1, row[k]! + (a[i] === b[k] ? 0 : 1)));
    }
    row = next;
  }
  return row[b.length]!;
}
