/** Files from strangers: what a guide and its model files may not do. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { strToU8, zipSync } from "fflate";
import { objectNames, openPacked } from "../dist/archive.js";
import { GuideError, parseGuide } from "../dist/format.js";
import { loadParts } from "../dist/load.js";
import { matches } from "../dist/variant.js";
import { glb } from "./model-files.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-"));
after(() => rmSync(dir, { recursive: true }));
const guide = (more) => ({ format: "assembly-guide", version: 1, title: "T", steps: [{ title: "x" }], ...more });
const refused = (work, about) => assert.throws(work, (e) => e instanceof GuideError && about.test(e.message));

test("a line break in a file's name does not lead out of the folder, nor does a size's name", () => {
  for (const file of ["x\n/../../secret.stl", "x\r/../s.stl", "x\u2028/../s.stl", "a\u0000.stl", "\n../a.stl"]) {
    refused(() => parseGuide(guide({ parts: { a: { file } } })), /parts\.a\.file: a file is a relative path/);
    refused(() => parseGuide(guide({ model: file })), /model/);
  }
  const sized = (variant) => guide({ variants: [variant], model: "case_{variant}.3mf" });
  refused(() => parseGuide(sized("/../../secret")), /^model: with "\/\.\.\/\.\.\/secret" it is no name of a file/);
  refused(() => parseGuide(sized("a\n/../../secret")), /no name of a file/);
  assert.equal(parseGuide(sized("5 x $& 3")).model, "case_5 x $& 3.3mf");
});
test("a GLB that asks for something from elsewhere is refused, by the player's reader and by the command", async () => {
  const nodes = [{ name: "a", mesh: 0 }];
  const calls = [];
  const { fetch } = globalThis;
  globalThis.fetch = (url) => {
    calls.push(String(url));
    return Promise.reject(new Error("no"));
  };
  try {
    for (const more of [
      { buffers: [{ byteLength: 36, uri: "https://example.com/spy.bin" }] },
      { images: [{ uri: "//example.com/spy.png" }] },
      { images: [{ uri: "beside.png" }] },
    ]) {
      const file = glb(nodes, more);
      refused(() => objectNames(file), /the \.glb asks for .*: export it with everything inside/);
      await assert.rejects(
        loadParts(parseGuide(guide({ model: "m.glb" })), async () => file),
        (e) => e instanceof GuideError && /^m\.glb: the \.glb asks for/.test(e.message),
      );
    }
  } finally {
    globalThis.fetch = fetch;
  }
  assert.deepEqual(
    calls.filter((url) => !url.startsWith("data:")),
    [],
  );
  assert.deepEqual(objectNames(glb(nodes, { asset: { version: "2.0", extras: { uri: "https://example.com" } } })), [
    "a",
  ]);
  assert.deepEqual(objectNames(glb(nodes, { images: [{ uri: "data:image/png;base64,AA==" }] })), ["a"]);
});
test("stars are matched as before, and many of them take no time", () => {
  const old = (pattern, name) =>
    new RegExp(
      `^${pattern
        .split("*")
        .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
        .join(".*")}$`,
    ).test(name);
  const letters = ["", "a", "b", "ab", "aab", "aba", "abab", "b.a", "ba", "bb", "aabb"];
  const patterns = [
    "*",
    "**",
    "a*",
    "*a",
    "a*a",
    "a*b",
    "*b*",
    "a*b*a",
    "*ab*ab",
    "ab",
    "",
    "b.a",
    "a**b",
    "*.*",
    "ab*b",
  ];
  for (const p of patterns) {
    for (const n of letters) {
      assert.equal(matches(p, n), old(p, n), `${p} on ${n}`);
    }
  }
  const start = performance.now();
  assert.equal(matches(`${"*a".repeat(2000)}*b`, "a".repeat(20000)), false);
  assert.ok(performance.now() - start < 1000);
});
test("a small archive that holds very much is refused before it is unpacked", () => {
  // The size a zip names for a file is what would be made room for; here it is said to be large.
  const claims = (name, size) => {
    const zip = zipSync({ [name]: [randomBytes(700_000), { level: 9 }] });
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    for (let i = 0; i < zip.length - 4; i++) {
      if (view.getUint32(i, true) === 0x02014b50) {
        view.setUint32(i + 24, size, true);
      }
    }
    return zip;
  };
  refused(() => openPacked(claims("guide.json", 600 * 1024 * 1024)), /unpacks to more than 512 MB/);
  refused(() => objectNames(claims("3D/3dmodel.model", 600 * 1024 * 1024)), /unpacks to more than 512 MB/);
  refused(() => objectNames(strToU8("PK, but no archive at all")), /the archive cannot be read/);
});
test("a 3MF of nothing but beginnings of objects takes no time", () => {
  const file = zipSync({ "3D/3dmodel.model": strToU8("<object ".repeat(200_000)) });
  const start = performance.now();
  assert.deepEqual(objectNames(file), []);
  assert.ok(performance.now() - start < 1500);
});
test("a guide.json with a byte order mark is read by check and in a package", () => {
  const folder = join(dir, "marked");
  cpSync(join(root, "examples/shelf-hook"), folder, { recursive: true });
  const text = `\ufeff${readFileSync(join(folder, "guide.json"), "utf8")}`;
  writeFileSync(join(folder, "guide.json"), text);
  const { status, stderr } = spawnSync(process.execPath, [join(root, "dist/cli.js"), "check", folder], {
    encoding: "utf8",
  });
  assert.equal(status, 0, stderr);
  assert.equal(openPacked(zipSync({ "guide.json": strToU8(text) })).guide.title, "Shelf Hook");
});
