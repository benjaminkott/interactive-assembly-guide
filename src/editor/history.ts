/** The text of a guide with everything that was done to it: undo goes back to the exact text. */
import { valueOf } from "./text.js";

/** A change: the new text and, where steps were added, taken away or moved, which step each one was; null is a new one. */
export interface Edit {
  text: string;
  from?: (number | null)[];
}
/** Numbers that stay with their steps, wherever these go. */
export type Ids = readonly number[];
interface Moment {
  text: string;
  ids: Ids;
  /** The step that was looked at. */
  at: number | null;
}

/** Letters typed one after the other within this time are one thing to undo. */
const BURST = 1200;
const count = (text: string): number => (valueOf(text) as { steps: unknown[] }).steps.length;

export class History {
  private now: Moment;
  private past: Moment[] = [];
  private future: Moment[] = [];
  private next = 1;
  /** The text as it is in the file; null when there is no file yet. */
  private file: string | null;
  private last: { key: string; at: number } | null = null;

  constructor(text: string, file: string | null = text) {
    this.now = { text, ids: this.fresh(count(text)), at: null };
    this.file = file;
  }
  private fresh = (n: number): number[] => Array.from({ length: n }, () => this.next++);

  get text(): string {
    return this.now.text;
  }
  get ids(): Ids {
    return this.now.ids;
  }
  get saved(): string | null {
    return this.file;
  }
  get dirty(): boolean {
    return this.now.text !== this.file;
  }
  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /**
   * Takes a change. `at` is the step it was made in, to come back to. Changes with the same `key` that follow each other
   * at once are one thing to undo.
   */
  change({ text, from }: Edit, at: number | null, key: string | null = null): void {
    if (text === this.now.text) {
      return;
    }
    const time = performance.now();
    const goesOn = key !== null && this.last?.key === key && time - this.last.at < BURST;
    if (!goesOn) {
      this.past.push({ ...this.now, at });
    }
    this.future = [];
    this.last = key === null ? null : { key, at: time };
    const { ids } = this.now;
    this.now = { text, ids: from ? from.map((i) => (i === null ? this.next++ : ids[i]!)) : ids, at };
  }
  /** What comes next is a thing of its own to undo. */
  settle(): void {
    this.last = null;
  }
  /** The text that undo or redo would go to; null where there is none. */
  would(way: "undo" | "redo"): string | null {
    return (way === "undo" ? this.past : this.future).at(-1)?.text ?? null;
  }
  /** Goes one change back, and says in which step it was made. */
  undo(): number | null {
    return this.step(this.past, this.future);
  }
  redo(): number | null {
    return this.step(this.future, this.past);
  }
  private step(from: Moment[], to: Moment[]): number | null {
    const next = from.pop();
    this.last = null;
    if (!next) {
      return null;
    }
    to.push({ ...this.now, at: next.at });
    this.now = next;
    return next.at;
  }

  /** The file holds this text now. */
  wrote(text: string): void {
    this.file = text;
    this.last = null;
  }
  /** Another program has written the file, and its text is the one to go on with; undo brings the old one back. */
  take(text: string, at: number | null): void {
    const [old, next] = [this.now.text, text].map((t) => (valueOf(t) as { steps: unknown[] }).steps.map(flat));
    const left = [...old!.keys()];
    const from = next!.map((own, i) => {
      const found = left.find((k) => old![k] === own) ?? (old!.length === next!.length ? i : undefined);
      if (found === undefined || !left.includes(found)) {
        return null;
      }
      left.splice(left.indexOf(found), 1);
      return found;
    });
    this.last = null;
    this.change({ text, from }, at);
    this.file = text;
  }
}
const flat = (x: unknown): string => JSON.stringify(x);

/** The numbers of the steps that are not the same in two texts, as each of them counts, and whether something else differs. */
export function differences(a: string, b: string): { steps: number[]; other: boolean } {
  const [one, two] = [a, b].map((t) => valueOf(t) as { steps?: unknown[] });
  const [x, y] = [one!, two!].map((g) => (Array.isArray(g.steps) ? g.steps.map(flat) : []));
  const most = Math.max(x!.length, y!.length);
  return {
    steps: Array.from({ length: most }, (_, i) => i)
      .filter((i) => x![i] !== y![i])
      .map((i) => i + 1),
    other: flat({ ...one, steps: 0 }) !== flat({ ...two, steps: 0 }),
  };
}
