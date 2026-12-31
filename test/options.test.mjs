/** What the command says about options it does not take and about files it cannot use. None of it needs a browser. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { given, OPTIONS } from "../dist/options.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const hook = join(root, "examples/shelf-hook");
const table = join(root, "examples/side-table");
const dir = mkdtempSync(join(tmpdir(), "guide-options-"));
after(() => rmSync(dir, { recursive: true }));
const run = (...args) =>
  spawnSync(process.execPath, [join(root, "dist/cli.js"), ...args], { encoding: "utf8", cwd: dir, timeout: 20_000 });
/** It ends with exit code 1, and says this and nothing else. */
const refused = (args, ...lines) => {
  const r = run(...args);
  assert.equal(r.stderr, lines.map((l) => `✖ ${l}\n`).join(""), args.join(" "));
  assert.equal(r.status, 1, args.join(" "));
};

test("an option that a command does not take is an error", () => {
  refused(["check", hook, "--varient", "x"], "check has no option --varient: did you mean --variant?");
  refused(["sheet", hook, "--out", "s.html", "--step", "1"], "--step is not for sheet, only for look, film and motion");
  refused(
    ["pack", hook, "--out", "--lang", "de"],
    "--out needs a value",
    "--lang is not for pack, only for sheet, film, motion, markdown and bambu",
  );
  refused(["film", hook, "--out"], "--out needs a value");
  refused(["film", hook, "--out", ""], "--out needs a value");
  refused(["check", hook, "--colour"], "check has no option --colour; it takes --variant");
  refused(["schema", "--colour"], "schema has no option --colour, nor any other");
  refused(["check", hook, "--variant=x"], '--variant=x: write --variant x, without the "="');
  refused(["film", hook, "--out", "a.mp4", "--pieces=no"], "--pieces takes no value");
  refused(
    ["look", hook, "--out", "p", "--choose", "no", "tray"],
    'look takes one folder, so "tray" is too much; a name with spaces needs quotes',
  );
  assert.deepEqual(readdirSync(dir), []);
});
test("the options may stand before the folder", () => {
  const { target, option, has } = given("film", ["--pieces", "--step", "end", "guide", "--out", "-a.mp4"]);
  assert.deepEqual([target, option("--step"), option("--out")], ["guide", "end", "-a.mp4"]);
  assert.deepEqual([has("--pieces"), has("--no-bar"), option("--size")], [true, false, undefined]);
});
test("--help shows the help after any command", () => {
  const { stdout } = run("--help");
  for (const args of [["check", "--help"], ["film", hook, "--size", "--help"], ["schema", "-h"], ["help"], []]) {
    const r = run(...args);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, stdout);
  }
  assert.equal(run("chekc", hook).status, 1);
  assert.equal(run("check").status, 1);
});
test("the help and docs/command.md name every option, and the commands that take it", () => {
  const help = run("--help").stdout;
  const docs = readFileSync(join(root, "docs/command.md"), "utf8");
  for (const [name, { for: takers }] of Object.entries(OPTIONS)) {
    const named = new RegExp(`${name}(?![a-z-])`);
    assert.match(help, named);
    assert.match(docs, named);
    const row = docs.split("\n").find((l) => l.startsWith("| `--") && named.test(l.split("|")[1]));
    const said = row?.split("|")[2];
    if (said && !said.includes("all that read a guide")) {
      assert.deepEqual(said.replace("--pieces", "").match(/[a-z]+(?=[` ])/g), [...takers], name);
    }
  }
});
test("a port and a size are looked at before anything starts", async () => {
  for (const port of ["abc", "-1", "65536", "1.5"]) {
    refused(["serve", hook, "--port", port], "--port is a number from 0 to 65535; 0 takes any that is free");
  }
  for (const size of ["0x0", "1x1", "15x100", "20000x20000", "100x8193"]) {
    refused(["film", hook, "--out", "a.mp4", "--size", size], `--size ${size}: each side has from 16 to 8192 pixels`);
  }
  const other = createServer();
  await new Promise((done) => other.listen(0, "127.0.0.1", done));
  const { port } = other.address();
  refused(["serve", hook, "--port", String(port)], `port ${port} is in use: choose another one with --port`);
  await new Promise((done) => other.close(done));
});
test("a wrong file or folder is told in a sentence", () => {
  const file = join(dir, "file.txt");
  writeFileSync(file, "");
  refused(["bambu", table, "--into", "missing.3mf", "--out", "b.3mf"], "missing.3mf does not exist");
  refused(["bambu", table, "--into", dir, "--out", "b.3mf"], `--into ${dir} is a folder, not a .3mf`);
  refused(["new", file], `${file} is a file: new takes the folder it is in`);
  refused(["pack", hook, "--out", dir], `${dir} is a folder, not a file`);
  refused(["build", hook, "--out", file], `${file}: a file is where a folder has to be`);
});
test("an empty or cut-off model file is named", () => {
  const broken = (name, from, file, bytes) => {
    const folder = join(dir, name);
    cpSync(from, folder, { recursive: true });
    writeFileSync(join(folder, file), bytes);
    return folder;
  };
  const cut = "is cut off or no STL file: export it again";
  const stl = readFileSync(join(hook, "hook.stl"));
  const glb = readFileSync(join(table, "side-table.glb"));
  for (const [name, from, file, bytes, said] of [
    ["empty", hook, "hook.stl", "", "is empty: export it again"],
    ["short", hook, "hook.stl", stl.subarray(0, 40), cut],
    ["half", hook, "hook.stl", stl.subarray(0, 700), cut],
    ["text", hook, "hook.stl", `solid x\n${"facet normal 0 0 1\nouter loop\nvertex 0 0 0\n".repeat(9)}`, cut],
    ["glb", table, "side-table.glb", glb.subarray(0, 3000), cut.replace("STL", "GLB")],
  ]) {
    const folder = broken(name, from, file, bytes);
    const r = run("check", folder);
    assert.equal(r.status, 1, name);
    assert.match(r.stderr, new RegExp(`^✖ [^\n]*: ${file} ${said}\n$`), name);
    rmSync(join(folder, "guide.json"));
    refused(["new", folder], `${file} ${said}`);
    assert.ok(!existsSync(join(folder, "guide.json")));
  }
  // One of text, as short as it may be, is whole.
  const facet = "facet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\n";
  const folder = join(dir, "whole");
  mkdirSync(folder);
  writeFileSync(join(folder, "a.stl"), `solid a\n${facet}endsolid a\n`);
  assert.equal(run("new", folder).status, 0);
  assert.equal(run("check", folder).status, 0);
});
test("a fault of the program itself keeps its stack", () => {
  // A copy without the file that build puts into the page.
  const home = join(dir, "copy");
  cpSync(join(root, "dist"), join(home, "dist"), { recursive: true });
  cpSync(join(root, "package.json"), join(home, "package.json"));
  rmSync(join(home, "dist/standalone.js"));
  symlinkSync(join(root, "node_modules"), join(home, "node_modules"));
  const r = spawnSync(process.execPath, [join(home, "dist/cli.js"), "build", hook, "--single", join(dir, "x.html")], {
    encoding: "utf8",
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /standalone\.js[\s\S]*\n {4}at /);
});
