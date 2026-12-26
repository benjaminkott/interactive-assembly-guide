/** Reads JSON as its writer sees it: what is wrong in plain words with its line, and on which line everything stands. */
class Wrong extends Error {
  at: number;
  constructor(message: string, at: number) {
    super(message);
    this.at = at;
  }
}

/** On which line each path of a guide stands. */
export type Lines = Map<string, number>;
export interface Mistake {
  line: number;
  message: string;
}
/** `lines` has the line of every path, such as "steps.0.moves"; `wrong` is there where the text cannot be read. */
export function readJson(
  text: string,
): { lines: Lines; wrong: Mistake } | { lines: Lines; wrong?: undefined; value: unknown } {
  let i = 0;
  let end = 0;
  const lines: Lines = new Map();
  const line = (at: number) => text.slice(0, at).split("\n").length;
  const space = () => {
    while (/\s/.test(text[i] ?? "")) {
      i++;
    }
  };
  const took = () => {
    end = i;
  };
  const fail: (message: string, at?: number) => never = (message, at = i) => {
    throw new Wrong(message, at);
  };
  const string = (what: string): string => {
    const from = i++;
    for (; i < text.length && text[i] !== '"'; i++) {
      if (text[i] === "\n") {
        fail(`the closing quote of ${what} is missing`, from);
      }
      if (text[i] === "\\") {
        i++;
      }
    }
    if (i >= text.length) {
      fail(`the closing quote of ${what} is missing`, from);
    }
    i++;
    took();
    try {
      return JSON.parse(text.slice(from, i));
    } catch {
      return fail(`${what} has a character that has to be written with a backslash`, from);
    }
  };
  const list = (open: string, close: string, one: (n: number) => void) => {
    const from = i++;
    for (let n = 0; ; n++) {
      space();
      if (text[i] === close) {
        if (n) {
          fail(`the comma before “${close}” has nothing after it`, end - 1);
        }
        i++;
        took();
        return;
      }
      if (i >= text.length) {
        fail(`“${open}” is never closed`, from);
      }
      one(n);
      space();
      if (text[i] === ",") {
        i++;
        took();
        continue;
      }
      if (text[i] === close) {
        i++;
        took();
        return;
      }
      if (i >= text.length) {
        fail(`“${open}” is never closed`, from);
      }
      if (/["{[\-\w]/.test(text[i])) {
        fail("a comma is missing at the end", end - 1);
      }
      fail(`“${text[i]}” is not expected here`);
    }
  };
  const value: (path: string) => void = (path) => {
    space();
    lines.set(path, line(i));
    const c = text[i];
    if (c === undefined) {
      fail("something is missing at the end", Math.max(0, end - 1));
    }
    if (c === '"') {
      return string("a text");
    }
    if (c === "[") {
      return list("[", "]", (n) => value(path ? `${path}.${n}` : `${n}`));
    }
    if (c === "{") {
      return list("{", "}", () => {
        if (text[i] !== '"') {
          fail(
            /[\w'“”]/.test(text[i])
              ? 'a key stands in straight quotes, such as "title"'
              : `“${text[i]}” is not expected here`,
          );
        }
        const at = i;
        const key = string("a key");
        space();
        if (text[i] !== ":") {
          fail(`a colon is missing after "${key}"`, end - 1);
        }
        i++;
        took();
        space();
        if (i >= text.length || text[i] === "," || text[i] === "}") {
          fail(`"${key}" has no value`, at);
        }
        const own = path ? `${path}.${key}` : key;
        value(own);
        lines.set(own, line(at));
      });
    }
    const [word] = /^[^\s,\]}]+/.exec(text.slice(i)) ?? [c];
    if (!/^(true|false|null|-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?)$/.test(word)) {
      fail(
        /^[+-]?[\d.]/.test(word)
          ? `“${word}” is not a number as JSON writes it`
          : `“${word}” is not expected here; a text stands in straight quotes`,
      );
    }
    i += word.length;
    took();
  };
  try {
    space();
    if (i >= text.length) {
      return { lines, wrong: { line: 1, message: "The field is empty. Pick an example, or open your folder." } };
    }
    value("");
    space();
    if (i < text.length) {
      fail("there is something after the end of the guide");
    }
  } catch (e) {
    if (!(e instanceof Wrong)) {
      throw e;
    }
    return { lines, wrong: { line: line(e.at), message: `Line ${line(e.at)}: ${e.message}.` } };
  }
  return { lines, value: JSON.parse(text) };
}
/** The line of the place a problem names at its beginning, or of the nearest above it that is there. */
export function lineOf(lines: Lines, problem: string) {
  for (let p = /^([\w$. -]+?):/.exec(problem)?.[1]; p; p = p.includes(".") ? p.slice(0, p.lastIndexOf(".")) : "") {
    if (lines.has(p)) {
      return lines.get(p)!;
    }
  }
  return null;
}
