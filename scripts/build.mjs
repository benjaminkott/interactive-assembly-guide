import { execFileSync } from "node:child_process";
import { appendFileSync, chmodSync, copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { licences } from "./licences.mjs";
rmSync("dist", { recursive: true, force: true });
execFileSync("node_modules/.bin/tsc", { stdio: "inherit" });
// Everything in one file, for a page without a build of its own.
const { metafile } = await build({
  entryPoints: ["dist/standalone.js"],
  outfile: "dist/standalone.js",
  allowOverwrite: true,
  bundle: true,
  minify: true,
  format: "esm",
  conditions: ["bk-static", "bk-lang-de"],
  legalComments: "none",
  banner: {
    js: "/*! Interactive Assembly Guide, Copyright 2026 Benjamin Kott, Apache-2.0. The licences of what it contains stand at the end of this file. */",
  },
  metafile: true,
  logLevel: "warning",
});
// In the file itself as well: it is copied to other pages, and into every guide that is one file.
const others = licences(metafile);
writeFileSync("dist/THIRD-PARTY-LICENSES.txt", others);
appendFileSync("dist/standalone.js", `/*!\n${others.replaceAll("*/", "* /")}*/\n`);
chmodSync("dist/cli.js", 0o755);
// What the command draws is set in Inter, so that it looks the same on every computer. The player keeps the page's font.
const fonts = "node_modules/@bk2k/ui/dist/fonts";
mkdirSync("dist/fonts");
for (const file of ["inter-latin-wght-normal.woff2", "Inter-LICENSE.txt"]) {
  copyFileSync(`${fonts}/${file}`, `dist/fonts/${file}`);
}
