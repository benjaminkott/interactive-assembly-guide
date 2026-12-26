/** Between the guide that is worked on and its file: saving, and what to do when another program has written it. */
import { GUIDE } from "./folder.js";
import { differences } from "./history.js";
import { valueOf } from "./text.js";
import { messageOf, type Work } from "./work.js";

/** Another text is in the file, while there are changes here that are not in it. */
export interface Conflict {
  theirs: string;
  /** In words: which steps differ. */
  differs: string;
}
/** What was found in the file. */
export type Found = "same" | "taken" | "conflict" | "broken";

export class Keeper {
  conflict: Conflict | null = null;
  /** Why the text in the file cannot be shown, when another program has left it like that. */
  broken: string | null = null;
  private known: string | null = null;
  private busy: Promise<unknown> = Promise.resolve();

  constructor(readonly work: Work) {}

  /** One after the other: a look at the file while it is written would see half of it. */
  private alone<T>(does: () => Promise<T>): Promise<T> {
    const next = this.busy.then(does, does);
    this.busy = next.catch(() => {});
    return next;
  }
  /** Looks whether the file has changed. Without changes here its text is taken over; else somebody has to decide. */
  look(): Promise<Found> {
    return this.alone(async () => {
      if (!this.work.folder.writes) {
        return "same";
      }
      return this.compare(await this.work.folder.guide());
    });
  }
  private async compare(theirs: string | null): Promise<Found> {
    const { history } = this.work;
    if (theirs === null || theirs === history.saved) {
      this.conflict = this.broken = this.known = null;
      return "same";
    }
    if (theirs === this.work.text) {
      this.work.wrote(theirs);
      this.conflict = this.broken = null;
      return "same";
    }
    if (theirs === this.known) {
      return this.conflict ? "conflict" : this.broken ? "broken" : "same";
    }
    this.known = theirs;
    if (history.dirty) {
      return this.ask(theirs);
    }
    return this.take(theirs);
  }
  /** Somebody has to decide between the text here and the one in the file. */
  private ask(theirs: string): "conflict" {
    this.known = theirs;
    this.broken = null;
    this.conflict = { theirs, differs: inWords(this.work.text, theirs) };
    return "conflict";
  }
  private async take(theirs: string): Promise<Found> {
    try {
      if (!(await this.work.take(theirs))) {
        return this.ask(theirs);
      }
      this.conflict = this.broken = null;
      return "taken";
    } catch (e) {
      this.broken = messageOf(e);
      return "broken";
    }
  }
  /** Goes on with the text of the file; undo brings back what was here. */
  takeTheirs(): Promise<Found> {
    return this.alone(() => this.take(this.conflict!.theirs));
  }
  /** Goes on with the text here. The file is only written when somebody saves. */
  keepMine(): void {
    this.work.wrote(this.conflict!.theirs);
    this.conflict = this.broken = null;
  }
  /** Writes the file, unless something is in it that nobody here has seen. */
  save(): Promise<"saved" | "download" | "conflict"> {
    return this.alone(async () => {
      const { work } = this;
      const { folder, text } = work;
      if (folder.writes) {
        const theirs = await folder.guide();
        // Of a text that cannot be shown somebody was told already, and that saving replaces it.
        const told = this.broken !== null && !this.conflict && theirs === this.known;
        if (theirs !== null && theirs !== work.history.saved && theirs !== text && !told) {
          return this.ask(theirs);
        }
      }
      const { extra } = work;
      for (const own of extra) {
        await folder.write(own.name, own.data);
      }
      work.gave(extra);
      await folder.write(GUIDE, text);
      // Whatever was in the file before is news again when it comes back.
      this.broken = this.known = null;
      work.wrote(text);
      return folder.writes ? "saved" : "download";
    });
  }
}

export function inWords(mine: string, theirs: string): string {
  try {
    valueOf(theirs);
  } catch {
    return "The editor cannot read the file.";
  }
  const { steps, other } = differences(mine, theirs);
  const some = steps.length > 6 ? `${steps.slice(0, 5).join(", ")} and ${steps.length - 5} more` : steps.join(", ");
  const all = steps.length ? `${steps.length > 1 ? "Steps" : "Step"} ${some}` : "";
  if (!all) {
    return other
      ? "Data of the whole guide is different, such as its title or its parts."
      : "Only the layout of the text is different.";
  }
  return `${all} ${steps.length > 1 ? "are" : "is"} different${other ? ", and so is data of the whole guide" : ""}.`;
}
