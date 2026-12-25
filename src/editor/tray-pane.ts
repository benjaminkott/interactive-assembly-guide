/** What a hand can take: the parts that are in no step yet, and what is built and lies on the floor. */
import { html, nothing } from "lit";
import type { GuideEditor } from "./app.js";
import { partTaken, takeable } from "./build.js";
import type { Held } from "./hand.js";
import { thingName } from "./joined.js";
import { placesOf, placesOfThing } from "./places.js";
import { picture } from "./steps-pane.js";

interface Tile {
  key: string;
  name: string;
  under: string;
  image: string;
  held: () => Held;
}
export function traySection(app: GuideEditor) {
  const work = app.work!;
  const at = work.seenAs(work.step);
  if (at === null) {
    return nothing;
  }
  const kinds = new Map<string, string[]>();
  for (const n of work.loose) {
    const name = work.name(n);
    kinds.set(name, [...(kinds.get(name) ?? []), n]);
  }
  // Each kind keeps its place in the list while its parts are used up.
  const order = new Map([...work.parts.keys()].toReversed().map((n, i) => [work.name(n), -i]));
  const sorted = [...kinds].sort((a, b) => order.get(a[0])! - order.get(b[0])!);
  const loose = sorted.map(([name, all]): Tile => {
    const part = all[0]!;
    const held = () => ({ name, taken: partTaken(part), places: placesOf(work, at, part) });
    return { key: name, name, under: all.length > 1 ? `× ${all.length}` : "", image: part, held };
  });
  const built = takeable(work, at).map(({ thing, taken }): Tile => {
    const count = `${thing.parts.length} parts`;
    const name = thingName(work, thing) ?? count;
    const held = () => ({ name, taken, places: placesOfThing(work, at, taken.what, thing) });
    const under = thing.parts.length > 1 ? `${count}, moves as one` : "";
    return { key: `thing ${taken.what}`, name, under, image: taken.parts.join("\n"), held };
  });
  const list = (title: string, text: string, all: Tile[]) =>
    all.length
      ? html`<section><h3>${title}</h3><bk-text variant="small" muted>${text}</bk-text><div class="tray">${all.map((t) => tile(app, t))}</div></section>`
      : nothing;
  return html`${list("Parts not used yet", "Pull a part into the picture. It fits where the picture is blue.", loose)}
    ${list("On the floor", built.length > 1 ? "Take one of them, and join it to another one or put it in its final place." : "Take it, and put it in its final place.", built)}`;
}
function tile(app: GuideEditor, t: Tile) {
  const press = (e: PointerEvent) => {
    if (!e.button) {
      app.picture?.reachFor(t.held, e);
    }
  };
  // The pointer has its own way to take a part; a click without one comes from the keyboard.
  const click = (e: MouseEvent) => {
    if (!e.detail) {
      app.picture?.take(t.held(), t.key);
    }
  };
  return html`<button type="button" class="tile" data-tile=${t.key} aria-pressed=${app.picture?.holds === t.key} @pointerdown=${press} @click=${click}>${picture(app, t.image)}<span>${t.name}${t.under ? html`<small>${t.under}</small>` : nothing}</span></button>`;
}
