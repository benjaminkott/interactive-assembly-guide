/** The first guide for a folder that has only models: what `assembly-guide new` does, in the browser. */
import { bodiesOf } from "../bodies.js";
import { draft, written } from "../draft.js";
import { glbOf, modelFiles, partFiles, plainGuide, type ModelFiles } from "../first.js";
import { GuideError } from "../format.js";
import { readStep } from "../step.js";

export interface First {
  text: string;
  /** A model made from a STEP file, to be kept beside the guide. */
  extra: { name: string; data: Uint8Array }[];
  notes: string[];
}

/** Which files of a folder a first guide is made from, or why there can be none. */
export function modelsIn(files: string[]): ModelFiles {
  const own = modelFiles(files);
  if (own.whole.length > 1) {
    throw new GuideError([
      `The folder has ${own.whole.join(" and ")}. Keep only the model file of the complete product.`,
    ]);
  }
  if (!own.whole.length && !own.stl.length) {
    throw new GuideError([
      "The folder has no guide.json and no model file. Add a .3mf, .glb or .step file of the product, or one .stl file for each part.",
    ]);
  }
  return own;
}

export async function firstGuide(
  title: string,
  files: string[],
  read: (file: string) => Promise<Uint8Array>,
): Promise<First> {
  const { stl, whole, step } = modelsIn(files);
  const extra: First["extra"] = [];
  const model = step ? glbOf(whole[0]!) : whole[0];
  if (step) {
    extra.push({ name: model!, data: (await readStep(await read(whole[0]!))).glb });
  }
  const all = [...stl, ...(model ? [model] : [])];
  const bodies = await Promise.all(
    all.map(async (f) => bodiesOf(f, extra.find((x) => x.name === f)?.data ?? (await read(f)))),
  );
  const parts = partFiles(stl);
  const found = bodies.flat();
  if (found.length < 2) {
    const show = found.flatMap((b) => b.parts);
    return {
      text: written(plainGuide(title, model, parts, show.length ? show : undefined)),
      extra,
      notes: [
        "The model file has only one part, so the editor cannot find an order. Export the product with separate parts.",
      ],
    };
  }
  const { guide, notes } = draft(found, { title, model, files: parts });
  return { text: written(guide), extra, notes };
}
