/** What somebody has typed into a field and the guide does not have yet. The field shows it until the guide takes it. */

/** Puts the words of a field into the guide, and says why when that cannot be done. */
type Take = (value: string) => string | null | Promise<string | null>;
interface Draft {
  value: string;
  error: string;
  take: Take;
  /** The guide is taking it over right now. */
  taking?: Promise<boolean>;
}

export class Typed {
  private readonly all = new Map<string, Draft>();
  constructor(private readonly changed: () => void) {}

  get waits(): boolean {
    return this.all.size > 0;
  }
  of(key: string): Readonly<Draft> | undefined {
    return this.all.get(key);
  }
  keep(key: string, value: string, take: Take, error = ""): void {
    this.all.set(key, { value, error, take });
    this.changed();
  }
  drop(key: string): void {
    if (this.all.delete(key)) {
      this.changed();
    }
  }
  clear(): void {
    this.all.clear();
  }
  /** Lets the guide take one over. If it cannot, the words stay, with the reason. Says whether nothing is left. */
  take(key: string): Promise<boolean> {
    const own = this.all.get(key);
    if (!own) {
      return Promise.resolve(true);
    }
    own.taking ??= this.pass(key, own);
    return own.taking;
  }
  private async pass(key: string, own: Draft): Promise<boolean> {
    const no = await own.take(own.value);
    own.taking = undefined;
    // Somebody may have typed on in the meantime.
    if (this.all.get(key) === own) {
      if (no === null) {
        this.all.delete(key);
      } else {
        own.error = no;
      }
    }
    this.changed();
    return no === null;
  }
  /** Lets the guide take over everything, or only what it has not refused before. Says whether it could. */
  async takeAll(again = true): Promise<boolean> {
    const keys = [...this.all].filter(([, own]) => again || !own.error).map(([key]) => key);
    return (await Promise.all(keys.map((key) => this.take(key)))).every(Boolean);
  }
}

/** Whether somebody leaves the field. When the whole window loses the keys, the field keeps its place. */
export const leaves = (e: Event): boolean => document.activeElement !== e.currentTarget;
