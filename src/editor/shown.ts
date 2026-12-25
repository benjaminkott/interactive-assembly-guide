/** A guide for one of its sizes and one way of each choice, with the place in the file of every step that is there then. */
import { chosen, everyPick, namesOf, picksOf } from "../choices.js";
import { say, readGuide, type Choice, type Guide, type GuideText, type WrittenGuide } from "../format.js";
import { resolve } from "../variant.js";
import { partsIn } from "./moves.js";

/** What the picture shows of a guide that is for more than one product, or lets the reader choose. */
export interface Sight {
  variant?: string | undefined;
  picks: string[];
}
export interface Shown {
  written: WrittenGuide;
  guide: Guide;
  sight: Sight;
  /** For every step in the picture, which one of the file it is. */
  from: number[];
  /** What the reader is asked, for this size. */
  choices: Choice[];
  /** Parts that are not there with these answers. */
  gone: ReadonlySet<string>;
}
/** Throws where the guide cannot be played. */
export function shownOf(data: unknown, sight: Sight): Shown {
  const written = readGuide(data);
  const variant = written.variants?.includes(sight.variant ?? "") ? sight.variant : written.variants?.[0];
  const sized = resolve(written, variant);
  const known = new Set((sized.guide.choices ?? []).flatMap(namesOf));
  const picks = picksOf(
    sized.guide,
    sight.picks.filter((name) => known.has(name)),
  );
  const own = chosen(sized.guide, picks);
  return {
    written,
    guide: own.guide,
    sight: { variant, picks },
    choices: (sized.guide.choices ?? []) as Choice[],
    from: own.from.map((i) => sized.from[i]!),
    gone: own.gone,
  };
}
/** How a step of the file can be seen that is not there now: for another size, or with other answers. */
export function sightFor(shown: Shown, step: number): Sight | null {
  const { written, sight } = shown;
  const sizes = [sight.variant, ...(written.variants ?? []).filter((v) => v !== sight.variant)];
  for (const variant of sizes) {
    const sized = resolve(written, variant).guide;
    for (const picks of [sight.picks, ...everyPick(sized, 64)]) {
      const own = shownOf(written, { variant, picks });
      if (own.from.includes(step)) {
        return own.sight;
      }
    }
  }
  return null;
}

/** The language the guide is worked on in: the page's where the guide has it, else its first one. Null where its texts are plain. */
export function languageOf(texts: (GuideText | undefined)[]): string | null {
  const all = new Set(texts.flatMap((t) => (t && typeof t === "object" ? Object.keys(t) : [])));
  return all.size ? (all.has("en") ? "en" : [...all][0]!) : null;
}
/** The name of a part or group as the reader has it; its key where it has none. */
export function nameIn(guide: Pick<WrittenGuide, "parts" | "groups">, id: string, language = "en"): string {
  const own = guide.groups?.[id]?.name ?? guide.parts?.[id]?.name;
  return own ? say(own, language) : id;
}
/** Several names as a person says them: "Leg, Shelf and Top"; equal ones once, with their number. */
export function listed(names: string[], most = 4): string {
  const counts = new Map<string, number>();
  for (const n of names) {
    counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  const all = [...counts].map(([n, k]) => (k > 1 ? `${k} × ${n}` : n));
  const own =
    all.length > most ? [...all.slice(0, Math.max(1, most - 1)), `${all.length - Math.max(1, most - 1)} more`] : all;
  return own.length < 2 ? own.join("") : `${own.slice(0, -1).join(", ")} and ${own.at(-1)}`;
}
export const membersIn =
  (guide: Pick<WrittenGuide, "groups">) =>
  (name: string): string[] =>
    partsIn(guide, [name]);
