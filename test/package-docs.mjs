/** Run from the temporary consumer project, so only files in the installed tarball count. */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { test } from "node:test";
import { marked } from "marked";

const root = resolve("node_modules/@bk2k/interactive-assembly-guide");
assert.ok(existsSync(join(root, "README.md")), "missing from package: README.md");
for (const folder of [root, join(root, "docs")]) {
  for (const name of readdirSync(folder).filter((file) => file.endsWith(".md"))) {
    const file = join(folder, name);
    test(`links and images in the installed ${name}`, () => {
      const check = (href) => {
        if (/^(?:[a-z]+:|#)/i.test(href)) {
          return;
        }
        const target = resolve(dirname(file), decodeURIComponent(href.split(/[?#]/)[0]));
        assert.ok(target.startsWith(root + sep) && existsSync(target), `missing from package: ${href}`);
      };
      const text = readFileSync(file, "utf8");
      marked.walkTokens(marked.lexer(text), (token) => {
        if (token.type === "link" || token.type === "image") {
          check(token.href);
        }
      });
      // The README uses a picture element for light and dark backgrounds.
      for (const [, href] of text.matchAll(/<(?:img|source)\b[^>]*\bsrc(?:set)?="([^"]+)"/g)) {
        check(href);
      }
    });
  }
}
