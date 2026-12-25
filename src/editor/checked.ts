/** Which steps somebody has found right, kept in this browser until the next time. A step that is changed elsewhere has to be looked at again. */
import type { Work } from "./work.js";

const keyOf = (work: Work) => `assembly-guide-checked:${work.folder.name}`;
/** A short number for a step as it is written. */
function mark(step: unknown): string {
  let h = 5381;
  for (const c of JSON.stringify(step)) {
    h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  }
  return h.toString(36);
}
export function recall(work: Work, store: Pick<Storage, "getItem"> = localStorage): void {
  try {
    const known = new Set(JSON.parse(store.getItem(keyOf(work)) ?? "[]") as string[]);
    work.steps.forEach((s, i) => {
      if (known.has(mark(s))) {
        work.checked.add(work.history.ids[i]!);
      }
    });
  } catch {
    // Nothing is remembered in a browser that keeps nothing.
  }
}
export function remember(work: Work, store: Pick<Storage, "setItem"> = localStorage): void {
  try {
    const all = work.steps.filter((_, i) => work.checked.has(work.history.ids[i]!)).map(mark);
    store.setItem(keyOf(work), JSON.stringify(all));
  } catch {}
}
