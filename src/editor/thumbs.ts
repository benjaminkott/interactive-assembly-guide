/**
 * The small pictures of the steps: how each begins and how it ends. They are drawn one at a time while nothing else is to do,
 * and only where a step looks different from before, so nobody who drags or types waits for them.
 */
import type { Stage } from "../stage.js";
import { lookOf } from "./floor.js";
import type { Work } from "./work.js";

const [WIDTH, HEIGHT] = [208, 156];
/** How a step begins and ends, seen from one place; and its end alone, as large as it can be, for the list. */
const KINDS = ["start", "end", "built"] as const;
export type Kind = (typeof KINDS)[number];
/** For how long the pictures may be compared at once, in milliseconds. */
const SPARE = 5;

export class Thumbs {
  private made = new Map<string, { look: string; src: string }>();
  private open = new Set<string>();

  /** `told` is called when a picture is there. */
  constructor(private told: () => void) {}

  /** The picture of a step by its number in the history; until a new one is there it is the last one. */
  of(id: number, kind: Kind): string | null {
    return this.made.get(`${id} ${kind}`)?.src || null;
  }
  /** The guide has changed: every picture is looked at once more. */
  changed(work: Work): void {
    this.open = new Set(work.shown.from.flatMap((i) => KINDS.map((kind) => `${work.history.ids[i]} ${kind}`)));
    for (const key of this.made.keys()) {
      if (!work.history.ids.includes(Number(key.split(" ")[0]))) {
        this.forget(key);
      }
    }
  }
  clear(): void {
    for (const key of [...this.made.keys()]) {
      this.forget(key);
    }
  }
  private forget(key: string): void {
    const own = this.made.get(key);
    this.made.delete(key);
    if (own) {
      URL.revokeObjectURL(own.src);
    }
  }
  /** Draws at most one picture. The step that is looked at comes first; of the others only the list is seen. */
  next(work: Work, stage: Stage): void {
    const until = performance.now() + SPARE;
    const now = work.step === null ? undefined : work.history.ids[work.step];
    while (this.open.size && performance.now() < until) {
      const key = KINDS.map((k) => `${now} ${k}`).find((k) => this.open.has(k)) ?? this.another();
      if (!key) {
        return;
      }
      this.open.delete(key);
      const id = Number(key.split(" ")[0]);
      const kind = key.split(" ")[1] as Kind;
      const at = work.seenAs(work.history.ids.indexOf(id));
      if (at === null) {
        continue;
      }
      const look = lookOf(work.plan, at, kind);
      if (this.made.get(key)?.look !== look) {
        this.draw(key, look, stage.moment(at, kind !== "start", WIDTH, HEIGHT, kind === "built"));
        return;
      }
    }
  }
  private another(): string | undefined {
    return [...this.open].find((k) => k.endsWith("built"));
  }
  /** The browser makes the file beside the page, so the page does not stand still for it. */
  private draw(key: string, look: string, canvas: HTMLCanvasElement): void {
    const src = this.made.get(key)?.src ?? "";
    this.made.set(key, { look, src });
    canvas.toBlob((blob) => {
      const own = this.made.get(key);
      if (!blob || own?.look !== look) {
        return;
      }
      if (own.src) {
        URL.revokeObjectURL(own.src);
      }
      this.made.set(key, { look, src: URL.createObjectURL(blob) });
      this.told();
    });
  }
}
