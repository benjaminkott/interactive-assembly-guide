/** Asks for a first guide beside the page, so that the page stays quick meanwhile. */
import { GuideError } from "../format.js";
import type { Folder } from "./folder.js";
import { modelsIn, type First } from "./first.js";

/** A folder's name as a title: "side-table" is "Side table". */
export const titleOf = (name: string): string => {
  const words = name.replace(/[-_]+/g, " ").trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : "New guide";
};
export type Asked = { title: string; files: string[]; data: Record<string, Uint8Array> };
export type Answer = { first: First } | { no: string[] };

export async function firstOf(folder: Folder): Promise<First> {
  const files = await folder.files();
  const { stl, whole } = modelsIn(files);
  const own = [...stl, ...whole];
  const data = Object.fromEntries(await Promise.all(own.map(async (f) => [f, await folder.read(f)] as const)));
  const worker = new Worker(new URL("draft-worker.js", import.meta.url), { type: "module" });
  try {
    return await new Promise((done, fail) => {
      worker.onmessage = ({ data: answer }: MessageEvent<Answer>) =>
        "first" in answer ? done(answer.first) : fail(new GuideError(answer.no));
      worker.onerror = () => fail(new Error("The editor cannot read the shapes of the parts."));
      const asked: Asked = { title: titleOf(folder.name), files, data };
      worker.postMessage(asked);
    });
  } finally {
    worker.terminate();
  }
}
