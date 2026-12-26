/** The bought parts of the example models, from the files in scripts/hardware/. They need a build first: `npm run build`. */
import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { bodiesOf } from "../dist/bodies.js";
import type { Mesh } from "./solids.ts";

/** The corners of the triangles in `<name>.stl`, as `glb` in solids.ts takes them. Read a file once: what is used again is written once. */
export async function hardware(name: string): Promise<Mesh> {
  const file = `${name}.stl`;
  const [{ points }] = await bodiesOf(file, readFileSync(new URL(`hardware/${file}`, import.meta.url)));
  return Array.from({ length: points.length / 3 }, (_, i) => new Vector3().fromArray(points, 3 * i));
}
