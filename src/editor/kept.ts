/** What a guide says that the editor shows and keeps, but does not change: a line for each, with its place in the file. */
import { chapterOf, say, type GuideText, type WrittenGuide } from "../format.js";
import { inStep, wayOf } from "./moves.js";
import { listed, nameIn } from "./shown.js";
import type { Path } from "./text.js";

export interface Kept {
  what: string;
  text: string;
  path: Path;
}
const quote = (all: (GuideText | undefined)[], language: string) =>
  all.flatMap((t) => (t ? [`“${say(t, language)}”`] : [])).join(", ");
const others = (texts: unknown[], language: string): string[] =>
  [
    ...new Set(
      texts
        .flatMap((t) => (t && typeof t === "object" ? Object.keys(t) : []))
        .filter((l) => /^[a-z]{2,3}(-|$)/.test(l)),
    ),
  ].filter((l) => l !== language);
const tongues = new Intl.DisplayNames(["en"], { type: "language" });
const spoken = (all: string[]) => listed(all.map((l) => tongues.of(l) ?? l));

export function keptIn(guide: WrittenGuide, at: number, language: string): Kept[] {
  const step = guide.steps[at]!;
  const path = ["steps", at] as const;
  const names = (all: Iterable<string>) => listed([...all].map((n) => nameIn(guide, n, language)));
  const out: Kept[] = [];
  const add = (key: string, what: string, text: string) => out.push({ what, text, path: [...path, key] });
  const chapter = step.chapter === undefined ? null : chapterOf(step as Parameters<typeof chapterOf>[0]);
  if (chapter) {
    add("chapter", "Chapter", `“${say(chapter.title, language)}” starts here`);
  }
  if (step.for) {
    add("for", "Only for", listed(step.for));
  }
  if (step.not) {
    add("not", "Not for", listed(step.not));
  }
  if (step.marks) {
    add(
      "marks",
      "Labels in the picture",
      quote(
        step.marks.map((m) => m.text),
        language,
      ),
    );
  }
  if (step.through) {
    add("through", "See-through", names(step.through));
  }
  if (step.set) {
    add("set", "Other place at the start", names(Object.keys(step.set)));
  }
  const words = {
    bend: "Movement that bends",
    path: "Movement along a path",
    turned: "Movement with a rotation",
    points: "Movement between named points",
    cable: "Wire",
  };
  const moves = step.moves ?? [];
  for (const m of inStep(step, at)) {
    const way = wayOf(m.track);
    if ("kept" in way) {
      out.push({
        what: words[way.kept],
        text: m.what ? names([m.what]) : cable(guide, m.track.wire, language),
        path: m.path,
      });
    }
  }
  moves.forEach((m, i) => {
    const own = [...path, "moves", i];
    if (m.glue) {
      const { at: drops, line } = m.glue as { at?: unknown[]; line?: unknown[] };
      const text = line ? "a line" : drops ? `${drops.length} ${drops.length === 1 ? "drop" : "drops"}` : "whole face";
      out.push({ what: "Glue", text, path: [...own, "glue"] });
    }
    if (typeof m.cut === "object") {
      out.push({ what: "Line of the cut", text: `${m.cut.line.length} points`, path: [...own, "cut", "line"] });
    }
    if (m.for ?? m.not) {
      out.push({ what: m.for ? "Part only for" : "Part not for", text: listed((m.for ?? m.not)!), path: own });
    }
  });
  const said = [step.title, step.text, ...(step.notes ?? []).flatMap((n) => [n, (n as { text?: unknown }).text])];
  const more = others(said, language);
  if (more.length) {
    out.push({ what: "Other languages", text: `${spoken(more)}. Change the text there too`, path: [...path, "title"] });
  }
  return out;
}
/** What a cable is called, else which pins it goes to. */
export const cable = (guide: WrittenGuide, wire: unknown, language: string): string => {
  const { name, from, to, color } = (typeof wire === "object" ? wire : {}) as {
    name?: GuideText;
    from?: unknown;
    to?: unknown;
    color?: string;
  };
  const end = (p: unknown) =>
    typeof p === "string"
      ? p.includes(".")
        ? `${nameIn(guide, p.split(".")[0]!, language)} ${p.split(".")[1]}`
        : p
      : "a point";
  return name ? say(name, language) : `${color ?? ""} from ${end(from)} to ${end(to)}`.trim();
};

/** The same for what belongs to the whole guide. */
export function keptAll(guide: WrittenGuide, language: string): Kept[] {
  const out: Kept[] = [];
  const add = (key: keyof WrittenGuide, what: string, text: string) => out.push({ what, text, path: [key] });
  if (guide.variants) {
    add("variants", "Sizes", listed(guide.variants, 8));
  }
  if (guide.choices) {
    add(
      "choices",
      "Questions to the reader",
      quote(
        guide.choices.map((c) => c.title),
        language,
      ),
    );
  }
  if (guide.groups) {
    add(
      "groups",
      "Groups",
      listed(
        Object.keys(guide.groups).map((n) => nameIn(guide, n, language)),
        8,
      ),
    );
  }
  if (guide.points) {
    add("points", "Named points", String(Object.keys(guide.points).length));
  }
  if (guide.finish?.add || guide.finish?.view || guide.finish?.through) {
    add("finish", "The last page", "has its own picture");
  }
  const more = others([guide.title, guide.intro, guide.finish?.title, guide.finish?.text], language);
  if (more.length) {
    add("title", "Other languages", `${spoken(more)}. Change the text there too`);
  }
  return out;
}
