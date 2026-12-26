/** What a command reads is never what it writes over. */
import { statSync } from "node:fs";
import { join } from "node:path";
import { GuideError, guideFiles, type WrittenGuide } from "./format.js";
import { settle } from "./variant.js";

/** Which file a path leads to, whatever links are on the way; none where nothing is there yet. */
const fileAt = (path: string): string | undefined => {
  const at = statSync(path, { bigint: true, throwIfNoEntry: false });
  return at && `${at.dev}:${at.ino}`;
};

/** The files a guide is made of, those of all its sizes. */
export const filesOf = (folder: string, guide: WrittenGuide): string[] => [
  ...new Set(
    ["guide.json", ...(guide.variants ?? [undefined]).flatMap((v) => guideFiles(settle(guide, v).guide))].map((f) =>
      join(folder, f),
    ),
  ),
];

/** Refuses to write to `outputs` when one of them is a file that is read. To be asked before anything is written. */
export function keep(inputs: string[], outputs: string[], what = "a file of the guide"): void {
  const read = new Set(inputs.map(fileAt).filter((f) => f !== undefined));
  const over = outputs.filter((path) => read.has(fileAt(path) ?? ""));
  if (over.length) {
    throw new GuideError(over.map((path) => `${path} is ${what} and would be written over: write to another place`));
  }
}
