/** Changes what the guide says: titles, texts, tips, the names of its parts, and the camera. */
import { say, type GuideText, type View, type WrittenGuide } from "../format.js";
import { drop, find, insert, remove, set, valueOf, type Path } from "./text.js";

const guideOf = (text: string) => valueOf(text) as WrittenGuide;
const valueAt = (text: string, path: Path): unknown => {
  const own = find(text, path);
  return own && valueOf(text.slice(own.start, own.end));
};

/** Writes a text in the language it is worked on in; other languages stay. An empty text takes the key away. */
export function setText(text: string, path: Path, value: string, language: string): string {
  const old = valueAt(text, path) as GuideText | undefined;
  if (old && typeof old === "object") {
    if (value) {
      return set(text, [...path, language], value);
    }
    return Object.keys(old).some((l) => l !== language) ? remove(text, [...path, language]) : remove(text, path);
  }
  return value ? set(text, path, value) : remove(text, path);
}

// ── Notes ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export type Kind = "tip" | "warning" | "plain";
type Note = NonNullable<WrittenGuide["steps"][number]["notes"]>[number];
const worded = (n: Note): n is Extract<Note, { text: unknown }> => typeof n === "object" && "text" in n;
export const noteText = (n: Note): GuideText => (worded(n) ? (n.text as GuideText) : (n as GuideText));
export const noteKind = (n: Note): Kind => (worded(n) && (n as { kind?: Kind }).kind) || "plain";

/** Where the words of a note stand. */
const wordsOf = (text: string, step: number, i: number): Path => {
  const path = ["steps", step, "notes", i];
  return worded(guideOf(text).steps[step]!.notes![i]!) ? [...path, "text"] : path;
};
export function setNote(text: string, step: number, i: number, value: string, language: string): string {
  return value ? setText(text, wordsOf(text, step, i), value, language) : removeNote(text, step, i);
}
export function setKind(text: string, step: number, i: number, kind: Kind): string {
  const path = ["steps", step, "notes", i];
  const own = guideOf(text).steps[step]!.notes![i]!;
  if (kind === "plain") {
    return worded(own) ? remove(text, [...path, "kind"]) : text;
  }
  return worded(own) ? set(text, [...path, "kind"], kind) : set(text, path, { text: own, kind });
}
export function addNote(text: string, step: number, kind: Kind, value: string): string {
  const path = ["steps", step, "notes"];
  const note = kind === "plain" ? value : { text: value, kind };
  const all = guideOf(text).steps[step]!.notes;
  return all ? insert(text, path, all.length, [{ value: note }]) : set(text, path, [note]);
}
export const removeNote = (text: string, step: number, i: number): string => drop(text, ["steps", step, "notes", i]);

// ── Names ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Everything the reader knows by the same name: parts of one name are one line in the list of parts. */
export function sameName(guide: WrittenGuide, id: string, all: Iterable<string>, language: string): string[] {
  if (guide.groups?.[id]) {
    return [id];
  }
  const name = guide.parts?.[id]?.name;
  const own = name && say(name, language);
  return own
    ? [...new Set([...all, ...Object.keys(guide.parts ?? {})])].filter((n) => {
        const other = guide.parts?.[n]?.name;
        return other && say(other, language) === own;
      })
    : [id];
}
/** Gives a part another name, and all that had the same one. */
export function rename(text: string, id: string, value: string, language: string, all: Iterable<string>): string {
  const guide = guideOf(text);
  const holder = guide.groups?.[id] ? "groups" : "parts";
  return sameName(guide, id, all, language).reduce(
    (t, n) => setText(t, [holder, n, "name"], value.trim(), language),
    text,
  );
}

// ── The camera ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Writes the view somebody has turned the picture to. What it looks at stays as the guide has it, where there is something. */
export function setView(text: string, path: Path, seen: View): string {
  const old = valueAt(text, path) as View | undefined;
  let next = old ? text : set(text, path, seen);
  if (old) {
    for (const key of ["turn", "tilt", "on", "zoom"] as const) {
      const value = seen[key];
      if (JSON.stringify(value) !== JSON.stringify(old[key])) {
        next = value === undefined ? remove(next, [...path, key]) : set(next, [...path, key], value);
      }
    }
  }
  return next;
}
