/**
 * The room in the picture that the player's own words and buttons take: below for the title, the line and the play button,
 * above on a phone for the switch. It is as high as the longest title of the guide needs, so that the model stands in the
 * same place on every page. The camera, the arrows, the words at the model and the cards of a question keep out of it.
 */
import type { Rect } from "./beside.js";
import { css, html, type TemplateResult } from "lit";
import { LOW, LOWEST, NARROW } from "./sizes.js";

/** Pixels at the edges of the picture that stay free. */
export interface Room {
  top: number;
  bottom: number;
}
export const NO_ROOM: Room = { top: 0, bottom: 0 };

/** The same as places in a picture of this size. */
export const edgesOf = ({ top, bottom }: Room, width: number, height: number): Rect[] => [
  ...(top ? [{ left: 0, top: 0, right: width, bottom: top }] : []),
  ...(bottom ? [{ left: 0, top: height - bottom, right: width, bottom: height }] : []),
];

/** What the room is measured by: laid out like the words that stand there, and never seen. */
export const roomFor = (titles: string[], number: string): TemplateResult =>
  html`<div class="room-top" aria-hidden="true"></div><div class="room-low" aria-hidden="true"><div class="room-where">&nbsp;</div><div class="room-what"><span>${number}</span><div>${titles.map((t) => html`<span>${t}</span>`)}</div></div></div>`;

const px = (host: HTMLElement, part: string) =>
  host.querySelector<HTMLElement>(`:scope > .kept > .${part}`)?.offsetHeight ?? 0;
/** How much is taken in the picture now; nothing where it stands alone. */
export const roomIn = (host: HTMLElement): Room => ({ top: px(host, "room-top"), bottom: px(host, "room-low") });

/** The same room for what is laid out on the picture. */
export function tellRoom(host: HTMLElement): void {
  const { top, bottom } = roomIn(host);
  host.style.setProperty("--room-above", `${top}px`);
  host.style.setProperty("--room-below", `${bottom}px`);
}

/** How many lines a title has at most in the picture. The text beside or below has it whole where that is not enough. */
export const CLAMPED = css`display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--lines); overflow: hidden;`;
export const roomStyles = css`
.frame { --lines: 4; }
@container (max-height: 560px) { .frame { --lines: 2; } }
@container ${NARROW} and (max-height: 899px) { .frame { --lines: 3; } }
@container ${LOW} { .frame { --lines: 2; } }
@container ${LOWEST} { .frame { --lines: 1; } }
.kept { position: absolute; inset: 0; visibility: hidden; pointer-events: none; }
/* However long a title is, the model keeps the larger part of a small picture. */
.room-top, .room-low { position: absolute; inset-inline: 0; box-sizing: border-box; overflow: hidden; }
.room-top { display: none; top: 0; height: calc(var(--bk-space-3) + var(--bk-control-md) + var(--bk-space-2)); max-height: 20%; }
.room-low {
  bottom: 0;
  max-height: 45%;
  /* The play button stands beside the words. */
  padding: var(--bk-space-5) var(--bk-space-6) calc(var(--bk-space-4) + 30px) calc(var(--bk-space-6) + var(--bk-space-4) + var(--bk-control-lg));
}
.room-where { font-size: var(--bk-text-sm); line-height: 1.35; }
.room-what {
  display: flex;
  gap: var(--bk-space-3);
  font-family: var(--bk-font-heading, var(--bk-font));
  font-size: 24px;
  font-weight: var(--bk-weight-heading, var(--bk-weight-semibold));
  line-height: 1.25;
  letter-spacing: var(--bk-tracking-heading);
  text-transform: var(--bk-transform-heading, none);
}
.room-what > span { flex: none; font-variant-numeric: tabular-nums lining-nums; }
.room-what > div { flex: 1; min-width: 0; display: grid; }
.room-what > div > span { grid-area: 1 / 1; align-self: start; text-wrap: balance; overflow-wrap: anywhere; ${CLAMPED} }
@container ${NARROW} {
  .room-top { display: block; }
  .room-low { padding: var(--bk-space-4) var(--bk-space-3) calc(var(--bk-space-2) + 30px) calc(2 * var(--bk-space-3) + var(--bk-control-lg)); }
  .room-where { font-size: 13px; }
  .room-what { gap: var(--bk-space-2); font-size: 19px; }
}
/* A low player leaves out the guide's name over the title. */
@container ${LOW} { .room-where { display: none; } .room-top { height: 44px; } }
@container (max-height: 440px) { .room-where { display: none; } }
`;
