/** The lines of a guide as the site shows them: short, in colours, each with the path of what it says. Runs in the build and in the browser. */
import type { Guide, GuideText, Move } from "../dist/format.js";
import type { AssemblyGuide } from "../dist/index.js";
import { loadedOf } from "./loaded.ts";

/** One line: its depth, its path and its text. `fold` are the lines behind one that opens. */
interface Line {
  depth: number;
  path: string;
  text: string;
  fold?: Line[];
  last?: boolean;
}
/** `whole` folds nothing of a short one. */
interface Way {
  path?: string;
  depth?: number;
  key?: string;
  end?: string;
  whole?: boolean;
}
/** A stretch of a step, in shares of it from 0 to 1, with the path of its line and a sentence about it. */
export interface Cue {
  from: number;
  to: number;
  path: string;
  say: string;
}
/** When the lines of a step play, and how long all of it takes. */
export interface Cues {
  seconds: number;
  cues: Cue[];
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const compact = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(compact).join(", ")}]`
    : v && typeof v === "object"
      ? `{ ${Object.entries(v)
          .map(([k, x]) => `${JSON.stringify(k)}: ${compact(x)}`)
          .join(", ")} }`
      : JSON.stringify(v);
/** Keys, texts and numbers in their colours. */
const colored = (text: string) =>
  text.replace(/("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?)/g, (_, string, colon, number) =>
    number
      ? `<i class="n">${number}</i>`
      : colon
        ? `<i class="k">${escape(string)}</i>${colon}`
        : `<i class="s">${escape(string)}</i>`,
  );
/** What is opened up, so that each stage can be marked alone. All else is one line, which the browser wraps. */
const opened = /^(ways|moves(\.\d+)?|moves\.\d+\.(legs|wire|bend|bend\.from))$/;
/** Equal parts, and what does not play: one line that stands for them and opens. */
const equal = /\.(with|again)$/;
const quiet = new Set(["show", "view", "notes", "marks", "through", "set"]);

/** The lines of `value`, one object each. */
export function linesOf(value: unknown, { path = "", depth = 0, key = "", end = "", whole = false }: Way = {}): Line[] {
  const head = key ? `${JSON.stringify(key)}: ` : "";
  const list = Array.isArray(value);
  const [a, b] = list ? "[]" : "{}";
  const few = list && /\.again$/.test(path) && value.length <= 4 && value.every((v) => compact(v).length < 120); // short enough to show each as it plays
  if (path && !few && !opened.test(path)) {
    const flat = compact(value);
    if (list && equal.test(path) && (value.length > 1 || flat.length > 60)) {
      return [
        {
          depth,
          path,
          text: `${head}[ … ${value.length} more like it ]${end}`,
          fold: value.map((v, i) => ({
            depth: depth + 1,
            path: `${path}.${i}`,
            text: compact(v) + (i < value.length - 1 ? "," : ""),
          })),
        },
      ];
    }
    return [{ depth, path, text: head + flat + end }];
  }
  const all = Object.entries(value as object);
  const side = path || list || whole ? [] : all.filter(([k]) => quiet.has(k));
  const main = all.filter((x) => !side.includes(x));
  const deeper = path ? depth + 1 : depth;
  const own = main.flatMap(([k, v], i) =>
    linesOf(v, {
      path: path ? `${path}.${k}` : k,
      depth: deeper,
      key: list ? "" : k,
      end: i < main.length - 1 || side.length ? "," : "",
    }),
  );
  if (side.length) {
    own.push({
      depth,
      path: "*",
      text: `… ${side.map(([k]) => k).join(", ")}`,
      fold: side.map(([k, v], i) => ({
        depth,
        path: k,
        text: `${JSON.stringify(k)}: ${compact(v)}${i < side.length - 1 ? "," : ""}`,
      })),
    });
  }
  return path ? [{ depth, path, text: head + a }, ...own, { depth, path, text: b + end, last: true }] : own;
}
/** Short lists of numbers stay in one piece where a line wraps. */
const kept = (html: string) => html.replace(/\[(?:<i class="n">[^<]*<\/i>(?:, )?)+\]/g, '<span class="kept">$&</span>');
const item = (l: Line): string =>
  `<li${l.path ? ` data-path="${escape(l.path)}"` : ""} style="--depth:${l.depth}">${l.fold ? `<button type="button" aria-expanded="false">${colored(l.text)}</button>` : `<code>${kept(colored(l.text))}</code>`}</li>${l.fold ? l.fold.map((x) => item(x).replace("<li", "<li hidden data-folded")).join("") : ""}`;
export const linesHtml = (value: unknown, more?: Way) =>
  `<ol class="lines">${linesOf(value, more).map(item).join("")}</ol>`;

// ── In words ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const WAYS = [
  ["to the right", "to the left"],
  ["to the back", "to the front"],
  ["up", "down"],
];
const PLACES = [
  ["right of", "left of"],
  ["behind", "in front of"],
  ["above", "below"],
];
const mm = (x: number) => `${Math.abs(Math.round(x * 10) / 10)} mm`;
const told = (v: number[], words: string[][]) =>
  v
    .flatMap((x, i): [number, string][] =>
      Math.abs(x) > 0.05 ? [[Math.abs(x), `${mm(x)} ${words[i][x > 0 ? 0 : 1]}`]] : [],
    )
    .sort((a, b) => b[0] - a[0])
    .map(([, t]) => t);
const turned = ({ degrees }: { degrees: number }) => {
  const d = Math.abs(degrees);
  return d >= 720
    ? `turns ${Math.round(d / 360)} times`
    : d === 90
      ? "turns a quarter"
      : d === 180
        ? "turns half round"
        : `turns ${d}°`;
};
const text = (t: GuideText | undefined) => (typeof t === "string" ? t : (t?.en ?? ""));
const COUNT = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];

/** The end, which plays without a line; `finish` says more. `whole` is its length in seconds. The player turns the product for the last 16, and before that adds what shows it in use. */
function endOf({ finish = {}, parts = {}, groups = {} }: Guide, whole: number) {
  const turns = whole - 16;
  const adds = finish.add?.length;
  const added = turns - (adds ? 1 : 0);
  const together = added - 0.7;
  const cues: Cue[] = [];
  const tell = (from: number, to: number, path: string, say: string) =>
    cues.push({ from: +(from / whole).toFixed(4), to: +(to / whole).toFixed(4), path, say });
  const names = [
    ...new Set(
      (finish.add ?? [])
        .map((x) => (typeof x === "string" ? x : x.what))
        .map((id) => (text(parts[id]?.name ?? groups[id]?.name) || id).toLowerCase()),
    ),
  ];
  tell(0, finish.view ? 1.1 : together, "", "The parts come together. The player does that by itself.");
  if (finish.view) {
    tell(1.1, together, "view", "Seen from here.");
  }
  tell(
    together,
    added,
    finish.text ? "text" : "",
    finish.text ? "It lights up. Beside it stand a tick and this text." : "It lights up. Beside it stands a tick.",
  );
  if (adds) {
    tell(added, turns, "add", `Now in use: ${names.join(", ")}.`);
  }
  tell(turns, whole, "", "It turns once.");
  return cues;
}

/** One sentence about the line of a move that is playing. */
export function inWords(guide: Guide, move: Move, part: string) {
  const name = (id: string) =>
    (text(guide.parts?.[id]?.name ?? guide.groups?.[id]?.name) || id || "").replace(/^\p{Lu}(?=[\p{Ll} ])/u, (c) =>
      c.toLowerCase(),
    );
  const own = name(move.what ?? "");
  const [kind, , n] = part.split(".");
  const at = (s: unknown) => {
    const [id, pin] = String(s).split(".");
    return typeof s === "string" ? `${pin.split("#")[0]} on the ${name(id)}` : "its end";
  };
  if (part === "from") {
    const v = Array.isArray(move.from) ? move.from : (move.from?.move ?? [0, 0, 0]);
    const [first] = told(v, PLACES);
    return first ? `The ${own} starts ${first} its place and goes home.` : `The ${own} goes home.`;
  }
  if (kind === "legs") {
    const leg = move.legs![Number(part.split(".")[1])];
    const [first] = told(leg.by ?? [], WAYS);
    return `The ${own} ${[first && `goes ${first}`, leg.turn && turned(leg.turn)].filter(Boolean).join(" and ")}.`;
  }
  if (kind === "bend") {
    const shape = move.bend!.from[Number(n)];
    const [off] = told(shape.move ?? [], PLACES);
    return shape.do === "insert" || off
      ? `The ${own} is still flat, ${off ?? "off"} its place.`
      : `The ${own} bends along the line.`;
  }
  if (kind === "path") {
    return `The ${own} follows its path.`;
  }
  if (kind === "glue") {
    const { at: drops, line } = move.glue ?? {};
    return line
      ? "A line of glue, from point to point."
      : drops
        ? `${(COUNT[drops.length] ?? `${drops.length}`).replace(/^./, (c) => c.toUpperCase())} drop${drops.length > 1 ? "s" : ""} of glue, one at each place.`
        : "Glue goes on the whole face.";
  }
  if (kind === "cut") {
    return "The knife cuts along the line.";
  }
  if (kind === "end") {
    return move.end === "click"
      ? "It clicks."
      : move.end === "screw"
        ? "The screw is tight."
        : move.end === "glue"
          ? move.glue?.hold
            ? `Hold it for ${move.glue.hold} seconds.`
            : "Press it on."
          : `The picture says “${text(move.end)}”.`;
  }
  if (kind === "wire") {
    return part === "wire.from"
      ? `One plug goes onto ${at(move.wire!.from)}.`
      : part === "wire.to"
        ? `The other goes onto ${at(move.wire!.to)}.`
        : "Both pins are shown with their names.";
  }
  return "";
}

/**
 * When each line of a step, or of the end after the last one, plays: shares of the step from 0 to 1, the path of the line, and a sentence.
 * `player` is an <assembly-guide> that is ready.
 */
export function cuesOf(player: AssemblyGuide, step: number): Cues {
  player.moments(step); // the player then knows where the glue goes, and how long that takes
  const { guide, timeline } = loadedOf(player)!;
  const plan = timeline.steps[step - 1];
  const all = plan.length || 1;
  const out: Cue[] = [];
  if (step > guide.steps.length) {
    return { seconds: +all.toFixed(2), cues: endOf(guide, all) };
  }
  const moves = guide.steps[step - 1].moves ?? [];
  const add = (from: number, to: number, i: number, part: string) =>
    out.push({
      from: +(from / all).toFixed(4),
      to: +(to / all).toFixed(4),
      path: `moves.${i}${part ? `.${part}` : ""}`,
      say: inWords(guide, moves[i], part),
    });
  for (const [k, run] of plan.runs.entries()) {
    const { move } = run;
    const i = run.nth ?? (moves.indexOf(move) < 0 ? k : moves.indexOf(move));
    if (run.round?.index) {
      add(run.from, run.to, i, `again.${run.round.index - 1}`);
      out.at(-1)!.say = `Number ${run.round.index + 1} of ${run.round.all.length}.`;
      continue;
    }
    if (run.wiring) {
      const {
        marked,
        phases: { first, second },
      } = run.wiring;
      const at = (x: number) => run.from + (run.to - run.from) * x;
      add(marked.from, marked.to, i, "wire");
      add(marked.to, at(second[0]), i, "wire.from");
      add(Math.max(at(first[1]), at(second[0])), run.to + run.still, i, "wire.to");
      continue;
    }
    if (run.glue) {
      add(run.glue.from - 0.8, run.glue.to, i, move.glue?.at || move.glue?.line ? "glue" : "end");
      out.at(-1)!.say = inWords(guide, move, "glue");
    }
    if (run.cut) {
      add(run.cut.from, run.cut.to, i, "cut");
    }
    const stretches = run.ways[0].stretches;
    if (move.legs || move.bend) {
      stretches.forEach((s, n) =>
        add(run.from + s.from, run.from + s.to, i, move.legs ? `legs.${n}` : `bend.from.${n}`),
      );
    } else {
      add(run.from, run.to, i, move.path ? "path" : "from");
    }
    if (move.end) {
      add(run.to, run.to + run.still + 0.3, i, "end");
    }
  }
  return { seconds: +plan.length.toFixed(2), cues: out };
}
