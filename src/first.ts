/** What the command and the visual editor share when a folder gets its first guide. It knows no folder and no page. */
import type { Guide } from "./format.js";

export interface ModelFiles {
  /** One file for each part. */
  stl: string[];
  /** Files with the whole product. More than one is one too many. */
  whole: string[];
  /** Whether they are STEP files, which have to become a GLB first. */
  step: boolean;
}

/** Sorts out the model files of a folder. A STEP file counts only where there is no other model. */
export function modelFiles(files: string[]): ModelFiles {
  const of = (kind: RegExp) => files.filter((f) => kind.test(f)).sort();
  const stl = of(/\.stl$/i);
  const models = of(/\.(3mf|glb)$/i);
  const step = !stl.length && !models.length;
  return { stl, whole: step ? of(/\.(step|stp)$/i) : models, step };
}
/** The GLB that is made from a STEP file. */
export const glbOf = (step: string): string => step.replace(/\.[^.]+$/, ".glb");
/** The parts that are files of their own, by name. */
export const partFiles = (stl: string[]): Record<string, string> =>
  Object.fromEntries(stl.map((f) => [f.slice(0, -".stl".length), f]));

/** One step with every part, where no order can be drafted. */
export const plainGuide = (
  title: string,
  model: string | undefined,
  files: Record<string, string>,
  show?: string[],
): Guide => ({
  format: "assembly-guide",
  version: 1,
  title,
  ...(model && { model }),
  ...(Object.keys(files).length && {
    parts: Object.fromEntries(Object.entries(files).map(([id, file]) => [id, { file }])),
  }),
  steps: [{ title: "All parts", ...(show && { show }) }],
});
