/** The sizes at which the player changes its layout, for the container queries of all its styles. */
import { css } from "lit";

/** The text stands under the picture. A phone held sideways is not narrow: it has the text beside the picture. */
export const NARROW = css`((max-width: 559px) or ((max-width: 760px) and (min-height: 441px)))`;
/** Narrow, and too low for everything: the model comes first. */
export const LOW = css`((max-width: 559px) or ((max-width: 760px) and (min-height: 441px))) and (max-height: 640px)`;
/** One line is all that a title gets. */
export const LOWEST = css`((max-width: 559px) or ((max-width: 760px) and (min-height: 441px))) and (max-height: 520px)`;
/** Wide and low, as a phone held sideways. */
export const SIDEWAYS = css`(min-width: 560px) and (max-height: 440px)`;
