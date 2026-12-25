/** What the player says about a page: which step it is, what it is called, and a way to every other one. The film has it drawn as a bar. */
import type { Words } from "./words.js";

/** One part of the line: a page, or the place of a choice that has no page yet. */
export interface Stop {
  /** What its button is called: "3: Close the lid". */
  label: string;
  title: string;
  state: "done" | "now" | "";
  /** How wide it is against the others: the steps of a way share the room of one. */
  share: number;
  /** The reader has left this out. */
  out?: boolean;
  /** A page that is no step: the first or the last one, of the guide or of a chapter. */
  edge?: boolean;
  go: () => void;
}
export interface TitleBar {
  /** The step's number; "list" before the first one, "done" after the last. */
  number: string;
  /** How many numbers there are. */
  count: number;
  title: string;
  /** What stands above the title in a guide with chapters, and leads to their list. */
  above?: { text: string; go: () => void };
  /** The headings of all pages. */
  titles: string[];
  stops: Stop[];
  guide: string;
  words: Words;
}

/** A tick, on a grid of 16: it stands where the last page has no number. */
export const TICK_ICON = "M3 8.5l3.4 3.4L13 4.8";
