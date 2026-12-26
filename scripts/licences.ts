/**
 * The licences of what others made and a bundle contains, as one text. It is worked out from the bundle itself, so nothing
 * can be forgotten: a package without a licence text, or with a licence nobody has looked at, stops the build.
 */
import { readFileSync, readdirSync } from "node:fs";
import type { Metafile } from "esbuild";

interface Entry {
  name: string;
  version: string;
  license: string;
  /** Where its source is. */
  home: string;
  text: string;
}

const read = (path: string) => readFileSync(new URL(`../node_modules/${path}`, import.meta.url), "utf8").trim();
/** These go together with the Apache licence of this package. The MPL asks for the way to the source, which every entry has. */
const KNOWN = ["MIT", "ISC", "BSD-3-Clause", "Apache-2.0", "MPL-2.0"];
/** What a package has taken in from another one without its licence text. */
const INSIDE: Record<string, Entry> = {
  three: {
    name: "earcut",
    version: "3.0.2, inside three",
    license: "ISC",
    home: "https://github.com/mapbox/earcut",
    text: `ISC License

Copyright (c) 2024, Mapbox

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.`,
  },
};

/** The packages of which something is in the bundle; `metafile` is esbuild's. */
export const packagesIn = (metafile: Pick<Metafile, "outputs">): string[] => {
  const names = Object.values(metafile.outputs).flatMap(({ inputs }) =>
    Object.keys(inputs).flatMap((path) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(path)?.[1] ?? []),
  );
  // three brings a copy of fflate.
  const all = new Set(names);
  if (all.has("three")) {
    all.add("fflate");
  }
  return [...all].sort();
};

function entry(name: string): Entry {
  const { version, license, homepage, repository } = JSON.parse(read(`${name}/package.json`));
  const file = readdirSync(new URL(`../node_modules/${name}/`, import.meta.url)).find((f) => /^licen[cs]e/i.test(f));
  if (!file || !KNOWN.includes(license)) {
    throw new Error(`${name}: ${file ? `is ${license} fine for this package?` : "it has no licence text"}`);
  }
  const source = (repository?.url ?? repository ?? homepage).replace(/^git\+|\.git$/g, "");
  return { name, version, license, home: source, text: read(`${name}/${file}`) };
}

/** The whole text. `fonts` adds the licences of the fonts, where they are given along. */
export function licences(metafile: Pick<Metafile, "outputs">, { fonts = false } = {}): string {
  const names = packagesIn(metafile);
  const entries = names.flatMap((name) => [entry(name), ...(INSIDE[name] ? [INSIDE[name]] : [])]);
  // One text for all that share it, such as the packages of Lit.
  const texts = Map.groupBy(entries, (e) => e.text);
  const line = "=".repeat(80);
  const chapter = (title: string, text: string) => `${line}\n${title}\n${line}\n\n${text}`;
  return `${[
    `${readFileSync(new URL("../NOTICE", import.meta.url), "utf8").trim()}

Licensed under the Apache License, Version 2.0: https://www.apache.org/licenses/LICENSE-2.0

It contains the work of others. Thank you! Their licences follow.

${entries.map((e) => `- ${e.name} ${e.version}: ${e.license}, ${e.home}`).join("\n")}`,
    ...[...texts].map(([text, own]) => chapter(own.map((e) => e.name).join(", "), text)),
    ...(names.includes("@bk2k/ui")
      ? [chapter("What @bk2k/ui contains, its icons too", read("@bk2k/ui/THIRD-PARTY-LICENSES.txt"))]
      : []),
    ...(fonts
      ? ["Inter", "JetBrainsMono"].map((f) => chapter(`The font ${f}`, read(`@bk2k/ui/dist/fonts/${f}-LICENSE.txt`)))
      : []),
  ].join("\n\n")}\n`;
}
