/** Writes the version of package.json into the install commands of the texts. `npm version` runs it. */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
for (const file of ["README.md", "docs/get-started.md"]) {
  const text = readFileSync(file, "utf8");
  writeFileSync(
    file,
    text.replace(
      /(releases\/download\/v)[^/\s]+(\/bk2k-interactive-assembly-guide-)\S+?(\.tgz)/g,
      (_, before: string, between: string, end: string) => before + version + between + version + end,
    ),
  );
}
