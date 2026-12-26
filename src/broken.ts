/** Model files that are empty or were cut off, as by a download that stopped. The loaders of three.js only fail on them. */
import { extname } from "node:path";
import { GuideError } from "./format.js";

/** Throws a sentence that names the file when its bytes cannot be all of it. What is wrong inside a file is for its reader to say. */
export function whole(file: string, bytes: Uint8Array): void {
  if (!bytes.length) {
    throw new GuideError([`${file} is empty: export it again`]);
  }
  const kind = extname(file).toLowerCase();
  if ((kind === ".stl" && !wholeStl(bytes)) || (kind === ".glb" && !wholeGlb(bytes))) {
    throw new GuideError([`${file} is cut off or no ${kind.slice(1).toUpperCase()} file: export it again`]);
  }
}
/** A binary STL says how many triangles follow, one of text ends with a word. */
function wholeStl(bytes: Uint8Array): boolean {
  if (bytes.length < 84) {
    return false;
  }
  const count = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true);
  return 84 + 50 * count <= bytes.length || /endsolid/i.test(new TextDecoder().decode(bytes.subarray(-2048)));
}
/** A GLB says how long it is. */
function wholeGlb(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return bytes.length >= 20 && view.getUint32(0, true) === 0x46546c67 && view.getUint32(8, true) <= bytes.length;
}
