/** The text of a STEP file (ISO 10303-21): its entities by number, each parsed when it is first asked for. */

export class StepError extends Error {}
export class Ref {
  constructor(readonly id: number) {}
}
/** `LENGTH_MEASURE(25.4)`: a value that says its type. */
export class Typed {
  constructor(
    readonly type: string,
    readonly args: Value[],
  ) {}
}
/** Strings are strings, `.ENUM.` keeps its dots, `$` and `*` are null. */
export type Value = number | string | null | Ref | Typed | Value[];
/** A simple entity has one record, a complex one several. */
export interface Entity {
  id: number;
  type: string;
  args: Value[];
  records: Typed[];
}

const QUOTE = 39;
const HASH = 35;
const SEMICOLON = 59;
const OPEN = 40;
const CLOSE = 41;
const COMMA = 44;
const SLASH = 47;
const STAR = 42;
const DOLLAR = 36;
const DOT = 46;
const BINARY = 34;
const digit = (c: number) => c >= 48 && c <= 57;
const letter = (c: number) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 33;
const space = (c: number) => c <= 32;

export class StepText {
  readonly #text: string;
  readonly #starts = new Map<number, number>();
  readonly #known = new Map<number, Entity | null>();
  readonly #types = new Map<string, number[]>();

  constructor(bytes: Uint8Array) {
    if (bytes.length > 500e6) {
      throw new StepError(`the file is too large to read (${Math.round(bytes.length / 1e6)} MB)`);
    }
    this.#text = decode(bytes);
    this.#index();
  }
  get size(): number {
    return this.#starts.size;
  }

  /** The numbers of all entities that have a record of this type. */
  all(type: string): number[] {
    return this.#types.get(type) ?? [];
  }

  get(of: Value | number | undefined): Entity | null {
    const id = of instanceof Ref ? of.id : typeof of === "number" ? of : -1;
    let found = this.#known.get(id);
    if (found !== undefined) {
      return found;
    }
    const start = this.#starts.get(id);
    if (start === undefined) {
      return null;
    }
    const reader = new Reader(this.#text, start);
    const records = reader.records();
    found = records
      ? { id, type: records.length === 1 ? records[0]!.type : "", args: records[0]!.args, records }
      : null;
    this.#known.set(id, found);
    return found;
  }

  /** The arguments of one record of an entity, simple or complex. */
  args(of: Value | number | undefined, type: string): Value[] | null {
    return this.get(of)?.records.find((r) => r.type === type)?.args ?? null;
  }

  /** One run through the file: where every entity begins and what it is. */
  #index(): void {
    const s = this.#text;
    const n = s.length;
    let i = s.search(/\bDATA\s*[;(]/);
    let ended = false;
    if (i < 0) {
      throw new StepError("it has no DATA section");
    }
    while (i < n) {
      i = skip(s, i);
      if (i >= n) {
        break;
      }
      const statement = i;
      let id = -1;
      if (s.charCodeAt(i) === HASH) {
        id = 0;
        for (i++; digit(s.charCodeAt(i)); i++) {
          id = id * 10 + s.charCodeAt(i) - 48;
        }
        i = skip(s, i);
        if (s[i] === "=") {
          i = skip(s, i + 1);
        } else {
          id = -1;
        }
      }
      const start = i;
      let depth = 0;
      let closed = false;
      const complex = s.charCodeAt(i) === OPEN;
      for (; i < n; i++) {
        const c = s.charCodeAt(i);
        if (c === QUOTE || c === BINARY) {
          i = s.indexOf(c === QUOTE ? "'" : '"', i + 1);
          if (i < 0) {
            i = n;
          }
        } else if (c === SEMICOLON) {
          closed = true;
          break;
        } else if (c === SLASH && s.charCodeAt(i + 1) === STAR) {
          i = s.indexOf("*/", i + 2);
          if (i < 0) {
            i = n;
          } else {
            i++;
          }
        } else if (c === OPEN) {
          depth++;
        } else if (c === CLOSE) {
          depth--;
        } else if (complex && depth === 1 && id >= 0 && letter(c)) {
          const from = i;
          while (letter(s.charCodeAt(i)) || digit(s.charCodeAt(i))) {
            i++;
          }
          this.#note(s.slice(from, i), id);
          i--;
        }
      }
      if (!closed) {
        break;
      }
      if (id >= 0) {
        this.#starts.set(id, start);
        if (!complex) {
          let e = start;
          while (letter(s.charCodeAt(e)) || digit(s.charCodeAt(e))) {
            e++;
          }
          this.#note(s.slice(start, e), id);
        }
      } else if (/^(ENDSEC|END-ISO)/.test(s.slice(statement, statement + 7))) {
        ended = true;
      }
      i++;
    }
    if (!ended) {
      throw new StepError("it breaks off in the middle");
    }
  }
  #note(type: string, id: number): void {
    const own = this.#types.get(type.toUpperCase());
    if (own) {
      own.push(id);
    } else {
      this.#types.set(type.toUpperCase(), [id]);
    }
  }
}

function skip(s: string, i: number): number {
  for (;;) {
    while (i < s.length && space(s.charCodeAt(i))) {
      i++;
    }
    if (s.charCodeAt(i) !== SLASH || s.charCodeAt(i + 1) !== STAR) {
      return i;
    }
    i = s.indexOf("*/", i + 2);
    if (i < 0) {
      return s.length;
    }
    i += 2;
  }
}

/** Reads values from one place on. What is no valid STEP gives null, never an endless loop: every step moves on or gives up. */
class Reader {
  constructor(
    readonly s: string,
    public i: number,
  ) {}
  records(): Typed[] | null {
    try {
      this.i = skip(this.s, this.i);
      if (this.s.charCodeAt(this.i) !== OPEN) {
        return [this.#typed(0)];
      }
      const out: Typed[] = [];
      this.i = skip(this.s, this.i + 1);
      while (this.s.charCodeAt(this.i) !== CLOSE) {
        out.push(this.#typed(0));
        this.i = skip(this.s, this.i);
      }
      return out.length ? out : null;
    } catch (e) {
      if (e instanceof StepError) {
        return null;
      }
      throw e;
    }
  }
  #typed(depth: number): Typed {
    const s = this.s;
    const from = this.i;
    while (letter(s.charCodeAt(this.i)) || digit(s.charCodeAt(this.i))) {
      this.i++;
    }
    const type = s.slice(from, this.i).toUpperCase();
    this.i = skip(s, this.i);
    if (!type || s.charCodeAt(this.i) !== OPEN) {
      throw new StepError("syntax");
    }
    return new Typed(type, this.#list(depth + 1));
  }
  #list(depth: number): Value[] {
    if (depth > 50) {
      throw new StepError("syntax");
    }
    const out: Value[] = [];
    const s = this.s;
    this.i = skip(s, this.i + 1);
    if (s.charCodeAt(this.i) === CLOSE) {
      this.i++;
      return out;
    }
    for (;;) {
      out.push(this.#value(depth));
      this.i = skip(s, this.i);
      const c = s.charCodeAt(this.i++);
      if (c === CLOSE) {
        return out;
      }
      if (c !== COMMA) {
        throw new StepError("syntax");
      }
      this.i = skip(s, this.i);
    }
  }
  #value(depth: number): Value {
    const s = this.s;
    const c = s.charCodeAt(this.i);
    const from = this.i;
    if (c === HASH) {
      let id = 0;
      for (this.i++; digit(s.charCodeAt(this.i)); this.i++) {
        id = id * 10 + s.charCodeAt(this.i) - 48;
      }
      return new Ref(id);
    }
    if (c === OPEN) {
      return this.#list(depth + 1);
    }
    if (c === DOLLAR || c === STAR) {
      this.i++;
      return null;
    }
    if (c === QUOTE) {
      for (this.i++; ; this.i++) {
        this.i = s.indexOf("'", this.i);
        if (this.i < 0) {
          throw new StepError("syntax");
        }
        if (s.charCodeAt(this.i + 1) !== QUOTE) {
          break;
        }
        this.i++;
      }
      return unescape(s.slice(from + 1, this.i++));
    }
    if (c === BINARY) {
      const end = s.indexOf('"', this.i + 1);
      if (end < 0) {
        throw new StepError("syntax");
      }
      this.i = end + 1;
      return s.slice(from + 1, end);
    }
    if (c === DOT && letter(s.charCodeAt(this.i + 1))) {
      const end = s.indexOf(".", this.i + 1);
      if (end < 0) {
        throw new StepError("syntax");
      }
      this.i = end + 1;
      return s.slice(from, end + 1).toUpperCase();
    }
    if (letter(c)) {
      return this.#typed(depth);
    }
    for (;;) {
      const d = s.charCodeAt(this.i);
      if (digit(d) || d === DOT || d === 43 || d === 45 || d === 69 || d === 101) {
        this.i++;
      } else {
        break;
      }
    }
    const x = Number(s.slice(from, this.i));
    if (this.i === from || Number.isNaN(x)) {
      throw new StepError("syntax");
    }
    return x;
  }
}

/** The standard allows ASCII alone, but some programs write UTF-8 or the letters of Windows as they are. */
function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** `K\X\F6rper`, `\X2\00D6\X0\se`, `\S\v`: the ways a STEP string writes letters beyond ASCII. */
export function unescape(raw: string): string {
  const s = raw.replace(/''/g, "'");
  if (!s.includes("\\")) {
    return s.replace(/[\r\n]+/g, "");
  }
  let page = "A";
  const hex = (digits: string, size: number) => {
    let out = "";
    for (let i = 0; i + size <= digits.length; i += size) {
      const code = parseInt(digits.slice(i, i + size), 16);
      out += code <= 0x10ffff ? (size === 4 ? String.fromCharCode(code) : String.fromCodePoint(code)) : "\ufffd";
    }
    return out;
  };
  return s
    .replace(/[\r\n]+/g, "")
    .replace(
      /\\X2\\([0-9A-Fa-f]*)\\X0\\|\\X4\\([0-9A-Fa-f]*)\\X0\\|\\X\\([0-9A-Fa-f]{2})|\\P([A-I])\\|\\S\\([\s\S])|\\[NF]\\|\\\\/g,
      (all, two?: string, four?: string, one?: string, to?: string, high?: string) => {
        if (two !== undefined) {
          return hex(two, 4);
        }
        if (four !== undefined) {
          return hex(four, 8);
        }
        if (one !== undefined) {
          return hex(one, 2);
        }
        if (to !== undefined) {
          page = to;
          return "";
        }
        if (high !== undefined) {
          return new TextDecoder(`iso-8859-${page.charCodeAt(0) - 64}`).decode(
            Uint8Array.of((high.charCodeAt(0) + 128) & 255),
          );
        }
        return all === "\\\\" ? "\\" : " ";
      },
    );
}
