/**
 * Changes single values inside the text of a guide.json and leaves every other character as it is: what the editor does
 * not know, how the file is laid out and the order of its keys all survive, and a diff shows only what was changed.
 */
import type { WrittenGuide } from "../format.js";

export type Path = readonly (string | number)[];
export interface Node {
  start: number;
  end: number;
  members?: Member[];
  items?: Node[];
}
interface Member {
  name: string;
  /** Where the key begins, with its quote. */
  start: number;
  /** Where the value ends. */
  end: number;
  value: Node;
}

/** What JSON counts as space, and the mark some programs put before the first letter of a file. */
const SPACE = /[\s\uFEFF]/;

class Reader {
  private at = 0;
  constructor(private text: string) {}

  whole(): Node {
    const root = this.value();
    this.space();
    if (this.at < this.text.length) {
      this.fail();
    }
    return root;
  }
  private fail(): never {
    const c = this.text[this.at];
    throw new SyntaxError(`unexpected ${c === undefined ? "end of the file" : `"${c}"`} at character ${this.at + 1}`);
  }
  private space(): void {
    while (SPACE.test(this.text[this.at] ?? "")) {
      this.at++;
    }
  }
  private string(): { start: number; end: number } {
    const start = this.at++;
    while (this.text[this.at] !== '"') {
      if (this.text[this.at] === undefined) {
        this.fail();
      }
      this.at += this.text[this.at] === "\\" ? 2 : 1;
    }
    return { start, end: ++this.at };
  }
  /** What stands between two brackets, with its commas. */
  private list(close: string, one: () => void): void {
    this.at++;
    this.space();
    while (this.text[this.at] !== close) {
      one();
      this.space();
      if (this.text[this.at] === ",") {
        this.at++;
        this.space();
      } else if (this.text[this.at] !== close) {
        this.fail();
      }
    }
    this.at++;
  }
  private value(): Node {
    this.space();
    const start = this.at;
    const first = this.text[this.at];
    if (first === '"') {
      return this.string();
    }
    if (first === "{") {
      const members: Member[] = [];
      this.list("}", () => {
        if (this.text[this.at] !== '"') {
          this.fail();
        }
        const key = this.string();
        this.space();
        if (this.text[this.at] !== ":") {
          this.fail();
        }
        this.at++;
        const value = this.value();
        const name = JSON.parse(this.text.slice(key.start, key.end)) as string;
        members.push({ name, start: key.start, end: value.end, value });
      });
      return { start, end: this.at, members };
    }
    if (first === "[") {
      const items: Node[] = [];
      this.list("]", () => items.push(this.value()));
      return { start, end: this.at, items };
    }
    while (/[^\s,\]}]/.test(this.text[this.at] ?? " ")) {
      this.at++;
    }
    if (this.at === start) {
      this.fail();
    }
    return { start, end: this.at };
  }
}

let known: { text: string; root: Node } | null = null;
/** The text as a tree of places. */
export function places(text: string): Node {
  if (known?.text !== text) {
    known = { text, root: new Reader(text).whole() };
  }
  return known.root;
}
/** The guide in a text, as JSON has it. */
export const valueOf = (text: string): unknown => JSON.parse(text.replace(/^\uFEFF/, ""));
export const guideOf = (text: string): WrittenGuide => valueOf(text) as WrittenGuide;

/** Of a key that stands there twice, JSON takes the last one. */
const member = (node: Node, name: string | number): Member | undefined =>
  node.members?.findLast((m) => m.name === String(name));
const below = (node: Node | undefined, key: string | number): Node | undefined =>
  node && (node.items ? node.items[key as number] : member(node, key)?.value);
/** The place of a value, or undefined. */
export const find = (text: string, path: Path): Node | undefined => path.reduce<Node | undefined>(below, places(text));
/** A value as it is written. */
export function raw(text: string, path: Path): string | undefined {
  const own = find(text, path);
  return own && text.slice(own.start, own.end);
}

// ── How the file is laid out ──────────────────────────────────────────────────────────────────────────────────────────

/** As wide as the draft writes a line. */
const WIDE = 150;
const cut = (text: string, start: number, end: number, by: string) => text.slice(0, start) + by + text.slice(end);
const lineStart = (text: string, at: number) => text.lastIndexOf("\n", at - 1) + 1;
/** The space a line begins with. */
const padAt = (text: string, at: number): string => /^[ \t]*/.exec(text.slice(lineStart(text, at)))![0];
/** Whether something is the first thing of its line. */
const leads = (text: string, at: number): boolean => /^[ \t]*$/.test(text.slice(lineStart(text, at), at));

interface Style {
  /** One step inwards. */
  unit: string;
  eol: string;
  /** Without any line or space, as a program writes it. */
  tight: boolean;
}
function styleOf(text: string): Style {
  const root = places(text);
  const first = root.members?.[0];
  const broken = text.slice(root.start, root.end).includes("\n");
  return {
    unit: (first && leads(text, first.start) && padAt(text, first.start)) || "  ",
    eol: text.includes("\r\n") ? "\r\n" : "\n",
    tight: !broken && !/[,:] /.test(text.slice(root.start, first?.end)),
  };
}

/** A value on one line, with the spaces a person puts there. */
function flat(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(flat).join(", ")}]`;
  }
  if (value && typeof value === "object") {
    const all = Object.entries(value).map(([k, x]) => `${JSON.stringify(k)}: ${flat(x)}`);
    return all.length ? `{ ${all.join(", ")} }` : "{}";
  }
  return JSON.stringify(value);
}
/** A value as a person would write it: what fits stands on one line. `pad` is what its line begins with, `used` how much of it is taken. */
function laid(value: unknown, style: Style, pad: string, used: number): string {
  if (style.tight) {
    return JSON.stringify(value);
  }
  const one = flat(value);
  if (!value || typeof value !== "object" || used + one.length <= WIDE) {
    return one;
  }
  const deep = pad + style.unit;
  const lines = Array.isArray(value)
    ? value.map((x) => deep + laid(x, style, deep, deep.length))
    : Object.entries(value).map(
        ([k, x]) => `${deep}${JSON.stringify(k)}: ${laid(x, style, deep, deep.length + k.length + 4)}`,
      );
  const [open, close] = Array.isArray(value) ? "[]" : "{}";
  return `${open}${style.eol}${lines.join(`,${style.eol}`)}${style.eol}${pad}${close}`;
}

/** What is put into the text: a value to write, or something that is written already, with the space its lines began with. */
export type Piece = { value: unknown } | { raw: string; pad: string };
/** A piece as it stands in a text, to be put somewhere else. */
export function pieceOf(text: string, path: Path): Piece {
  const own = find(text, path)!;
  return { raw: text.slice(own.start, own.end), pad: padAt(text, own.start) };
}
function put(piece: Piece, style: Style, pad: string, used: number): string {
  if ("value" in piece) {
    return laid(piece.value, style, pad, used);
  }
  return piece.raw
    .split("\n")
    .map((line, i) => (i && line.startsWith(piece.pad) ? pad + line.slice(piece.pad.length) : line))
    .join("\n");
}

// ── Changes ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Where a key belongs among its neighbours, as the format's reference has them. */
const ORDER: Record<string, string[]> = {
  guide:
    "$schema format version title intro up variants changes points model leave supplies choices parts groups wires steps outline finish".split(
      " ",
    ),
  step: "id chapter title text notes for not show through set view marks moves".split(" "),
  move: "for not what wire cut from legs path bend with again end glue view seconds".split(" "),
  leg: "by turn do view seconds".split(" "),
};
const orderOf = (holder: Path): string[] => {
  const above = holder.findLast((key) => typeof key === "string");
  return (
    (!holder.length
      ? ORDER.guide
      : above === "steps"
        ? ORDER.step
        : above === "moves" || above === "with" || above === "again"
          ? ORDER.move
          : above === "legs"
            ? ORDER.leg
            : undefined) ?? []
  );
};

const plain = (x: unknown): boolean => typeof x === "number" || typeof x === "string";

/** Sets the value at a path. Where the key is not there yet it is written among its neighbours, or in the place of the key `instead`. */
export function set(text: string, path: Path, value: unknown, instead?: string): string {
  const style = styleOf(text);
  const there = find(text, path);
  if (there?.items && Array.isArray(value) && value.length === there.items.length && value.every(plain)) {
    // Each number by itself, so that a list stays laid out as it is.
    return value.reduce<string>((t, x, i) => set(t, [...path, i], x), text);
  }
  if (there) {
    const old = text.slice(there.start, there.end);
    return JSON.stringify(valueOf(old)) === JSON.stringify(value)
      ? text
      : cut(
          text,
          there.start,
          there.end,
          laid(value, style, padAt(text, there.start), there.start - lineStart(text, there.start)),
        );
  }
  const above = path.slice(0, -1);
  const key = String(path.at(-1));
  const holder = find(text, above);
  if (!holder) {
    return set(text, above, { [key]: value });
  }
  if (!holder.members) {
    throw new Error(`nothing can be written at ${path.join(".")}`);
  }
  const body = (at: number) =>
    `${JSON.stringify(key)}:${style.tight ? "" : " "}${laid(value, style, padAt(text, at), at - lineStart(text, at) + key.length + 4)}`;
  const old = instead === undefined ? undefined : member(holder, instead);
  if (old) {
    return cut(text, old.start, old.end, body(old.start));
  }
  if (!holder.members.length) {
    return cut(text, holder.start, holder.end, laid({ [key]: value }, style, padAt(text, holder.start), WIDE / 2));
  }
  const order = orderOf(above);
  const own = order.indexOf(key);
  const before =
    own < 0
      ? holder.members.at(-1)!
      : holder.members.findLast((m) => {
          const at = order.indexOf(m.name);
          return at >= 0 && at < own;
        });
  const near = before ?? holder.members[0]!;
  const gap = leads(text, near.start) ? style.eol + padAt(text, near.start) : style.tight ? "" : " ";
  return before
    ? cut(text, before.end, before.end, `,${gap}${body(before.start)}`)
    : cut(text, near.start, near.start, `${body(near.start)},${gap}`);
}

/** Takes a key or an item of a list out, with its comma. */
export function remove(text: string, path: Path): string {
  const holder = find(text, path.slice(0, -1));
  const key = path.at(-1)!;
  const all: { start: number; end: number }[] = holder?.items ?? holder?.members ?? [];
  const n = holder?.items ? (key as number) : (holder?.members?.findIndex((m) => m.name === key) ?? -1);
  const own = all[n];
  if (!own || !holder) {
    return text;
  }
  if (all.length === 1) {
    return cut(text, holder.start, holder.end, holder.items ? "[]" : "{}");
  }
  return n ? cut(text, all[n - 1]!.end, own.end, "") : cut(text, own.start, all[1]!.start, "");
}
/** The same for a key; where its holder has nothing else, the holder goes too. */
export function drop(text: string, path: Path): string {
  const holder = find(text, path.slice(0, -1));
  const alone = (holder?.items ?? holder?.members)?.length === 1;
  return alone && path.length > 1 && find(text, path) ? remove(text, path.slice(0, -1)) : remove(text, path);
}

/** Puts pieces into a list, before the item that stands at `at` now. */
export function insert(text: string, path: Path, at: number, pieces: Piece[]): string {
  const list = find(text, path);
  if (!pieces.length) {
    return text;
  }
  if (!list?.items) {
    throw new Error(`there is no list at ${path.join(".")}`);
  }
  const { items } = list;
  const style = styleOf(text);
  const { eol, tight } = style;
  const pad = padAt(text, list.start);
  const deep = pad + style.unit;
  /** The whole list, each of its items on a line of its own. */
  const relaid = () => {
    const old: Piece[] = items.map((x) => ({ raw: text.slice(x.start, x.end), pad }));
    old.splice(at, 0, ...pieces);
    const lines = old.map((p) => deep + put(p, style, deep, deep.length));
    return cut(text, list.start, list.end, `[${eol}${lines.join(`,${eol}`)}${eol}${pad}]`);
  };
  const near = items[Math.min(at, items.length - 1)];
  if (near && leads(text, near.start)) {
    const own = padAt(text, near.start);
    const all = pieces.map((p) => put(p, style, own, own.length));
    return at < items.length
      ? cut(text, near.start, near.start, all.map((x) => `${x},${eol}${own}`).join(""))
      : cut(text, near.end, near.end, all.map((x) => `,${eol}${own}${x}`).join(""));
  }
  const all = pieces.map((p) => put(p, tight ? style : { ...style, tight: false }, pad, 0));
  const gap = tight ? "" : " ";
  const out = !near
    ? cut(text, list.start, list.end, `[${all.join(`,${gap}`)}]`)
    : at < items.length
      ? cut(text, near.start, near.start, all.map((x) => `${x},${gap}`).join(""))
      : cut(text, near.end, near.end, all.map((x) => `,${gap}${x}`).join(""));
  const more = out.length - text.length;
  const long = text.slice(lineStart(text, list.start), list.end).length + more;
  return tight || (long <= WIDE && !all.some((x) => x.includes("\n"))) ? out : relaid();
}
export const append = (text: string, path: Path, pieces: Piece[]): string =>
  insert(text, path, find(text, path)?.items?.length ?? 0, pieces);

/** Moves an item of a list, letter by letter; what stands between the items stays where it is. */
export function move(text: string, path: Path, from: number, to: number): string {
  const items = find(text, path)!.items!;
  const order = items.map((x) => text.slice(x.start, x.end));
  order.splice(to, 0, ...order.splice(from, 1));
  let out = text.slice(0, items[0]!.start);
  items.forEach((x, i) => {
    out += order[i] + text.slice(x.end, items[i + 1]?.start ?? x.end);
  });
  return out + text.slice(items.at(-1)!.end);
}

/** The lines a value stands on, counted from 1. */
export function linesOf(text: string, path: Path): [number, number] | null {
  const own = find(text, path);
  const count = (at: number) => text.slice(0, at).split("\n").length;
  return own ? [count(own.start), count(own.end)] : null;
}
