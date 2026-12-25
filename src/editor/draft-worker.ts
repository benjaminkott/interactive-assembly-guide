/** Makes a first guide in a thread of its own. */
import { missing } from "./folder.js";
import type { Answer, Asked } from "./draft.js";
import { firstGuide } from "./first.js";

const answer = (a: Answer) => (postMessage as (message: unknown) => void)(a);
addEventListener("message", ({ data: { title, files, data } }: MessageEvent<Asked>) => {
  const read = (file: string) => (data[file] ? Promise.resolve(data[file]) : Promise.reject(missing(file)));
  firstGuide(title, files, read).then(
    (first) => answer({ first }),
    (e: unknown) => answer({ no: [e instanceof Error ? e.message : String(e)] }),
  );
});
