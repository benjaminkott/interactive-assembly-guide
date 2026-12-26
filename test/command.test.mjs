import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { strFromU8, unzipSync } from "fflate";
import { objectNames, openPacked } from "../dist/archive.js";

import { glb, object, threeMf } from "./model-files.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-"));
const hook = join(root, "examples/shelf-hook");
const run = (...args) => spawnSync(process.execPath, [join(root, "dist/cli.js"), ...args], { encoding: "utf8" });
after(() => rmSync(dir, { recursive: true }));
/** The shelf hook with German beside English; the examples are in English only. */
function bilingual() {
  const folder = join(dir, "bilingual");
  cpSync(hook, folder, { recursive: true });
  cpSync(join(root, "test/fixtures/shelf-hook.en-de.json"), join(folder, "guide.json"));
  return folder;
}

test("check passes the examples", () => {
  for (const e of ["side-table", "tipper-truck", "shelf-hook", "esp32-sensor", "key-rail", "toy-harbour"]) {
    const r = run("check", join(root, "examples", e));
    assert.equal(r.status, 0);
    assert.doesNotMatch(r.stdout, /^!/m);
  }
});
test("new begins a guide that check accepts, and keeps one that is there", () => {
  const folder = join(dir, "new");
  mkdirSync(folder);
  for (const f of ["hook.stl", "plate.stl"]) {
    cpSync(join(hook, f), join(folder, f));
  }
  assert.equal(run("new", folder).status, 0);
  assert.equal(run("check", folder).status, 0);
  assert.equal(run("new", folder).status, 1);
});
test("check says that it did not look at the files of a later size that are not there", () => {
  const folder = join(dir, "later-size");
  cpSync(join(root, "examples/side-table"), folder, { recursive: true });
  const g = JSON.parse(readFileSync(join(folder, "guide.json"), "utf8"));
  cpSync(join(folder, g.model), join(folder, "table_s.glb"));
  writeFileSync(
    join(folder, "guide.json"),
    JSON.stringify({ ...g, variants: ["s", "l"], model: "table_{variant}.glb" }),
  );
  const r = run("check", folder);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /not looked at, as they are not here: table_l\.glb/);
});
test("schema and instructions are printed whole", () => {
  assert.equal(JSON.parse(run("schema").stdout).properties.version.const, 1);
  assert.match(run("instructions").stdout, /Before it is done/);
});
test("parts measures, look draws", () => {
  assert.match(run("parts", hook).stdout, /plate {2}\[-16, -5, -34\] to \[16, 0, 34\]/);
  const r = run("look", hook, "--out", join(dir, "look"), "--step", "2");
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(dir, "look/step-2.png")));
  assert.ok(!existsSync(join(dir, "look/step-1.png")));
  assert.equal(run("look", hook, "--out", join(dir, "look"), "--step", "9").status, 1);
  // A number names all steps of the way that is picked; a step of a way that is not is told.
  const rail = join(root, "examples/key-rail");
  const out = join(dir, "look-rail");
  const way = run("look", rail, "--out", out, "--step", "2", "--choose", "strips");
  assert.equal(way.status, 0, way.stderr);
  assert.deepEqual(readdirSync(out).sort(), ["step-2.1.png", "step-2.2.png"]);
  assert.match(
    run("look", rail, "--out", out, "--step", "3", "--choose", "no tray").stderr,
    /step 3 is not there with screws, no tray/,
  );
  assert.match(run("look", rail, "--out", out, "--choose", "nails").stderr, /no way "nails"/);
});
test("look finds a step by its id, wherever it stands", () => {
  const folder = join(dir, "ids");
  cpSync(hook, folder, { recursive: true });
  const g = JSON.parse(readFileSync(join(folder, "guide.json"), "utf8"));
  g.steps[1].id = "turn-in";
  writeFileSync(join(folder, "guide.json"), JSON.stringify(g));
  const look = (id) => run("look", folder, "--out", join(dir, "look-id"), "--step", id);
  assert.equal(look("turn-in").status, 0);
  assert.deepEqual(readdirSync(join(dir, "look-id")), ["step-2.png"]);
  assert.match(look("turn-out").stderr, /--step is a number from 0 to 2, or end, or the id of a step/);
});
test("check names every problem at once", () => {
  const broken = join(dir, "broken");
  cpSync(hook, broken, { recursive: true });
  const g = JSON.parse(readFileSync(join(broken, "guide.json"), "utf8"));
  g.parts.hook.file = "gone.stl";
  g.steps[0].show.push("nobody");
  g.steps[1].tilte = "Turn";
  g["x-mine"] = 1;
  writeFileSync(join(broken, "guide.json"), JSON.stringify(g));
  const r = run("check", broken);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /gone\.stl/);
  assert.match(r.stderr, /nobody/);
  assert.match(r.stderr, /steps\.1: the format has no key "tilte"/);
  assert.doesNotMatch(r.stderr, /x-mine/);
});
test("check looks at every size, the other commands at the one they are for", () => {
  const folder = join(dir, "sizes");
  cpSync(hook, folder, { recursive: true });
  const g = JSON.parse(readFileSync(join(folder, "guide.json"), "utf8"));
  g.variants = ["s", "l"];
  g.steps.push({ title: "Only l", for: ["l"], show: ["nobody"] });
  writeFileSync(join(folder, "guide.json"), JSON.stringify(g));
  const all = run("check", folder);
  assert.equal(all.status, 1);
  assert.equal(all.stderr, '✖ l: steps.2.show.0: "nobody" is neither a part nor a group\n');
  assert.equal(run("check", folder, "--variant", "s").status, 0);
  assert.equal(run("check", folder, "--variant", "l").status, 1);
  assert.equal(run("pack", folder, "--out", join(dir, "s.guide")).status, 0);
});
test("check finds an object the model does not have", () => {
  const box = join(dir, "box");
  cpSync(join(root, "examples/tipper-truck"), box, { recursive: true });
  const g = JSON.parse(readFileSync(join(box, "guide.json"), "utf8"));
  g.groups.cab.parts.push("Hat");
  writeFileSync(join(box, "guide.json"), JSON.stringify(g));
  const r = run("check", box);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /"Hat"/);
});
test("pack holds the guide and its files, byte for byte", async () => {
  const file = join(dir, "hook.guide");
  assert.equal(run("pack", hook, "--out", file).status, 0);
  const { guide, read } = openPacked(readFileSync(file));
  assert.equal(guide.steps.length, 2);
  assert.deepEqual(Buffer.from(await read("hook.stl")), readFileSync(join(hook, "hook.stl")));
  await assert.rejects(read("other.stl"));
});
test("pack keeps the keys of tools, with sizes and without", () => {
  const folder = join(dir, "tools");
  cpSync(hook, folder, { recursive: true });
  const g = JSON.parse(readFileSync(join(folder, "guide.json"), "utf8"));
  g["x-editor"] = { zoom: 2 };
  g.steps[1]["x-id"] = "lid";
  for (const variants of [undefined, ["s", "l"]]) {
    writeFileSync(join(folder, "guide.json"), JSON.stringify({ ...g, variants }));
    const file = join(dir, "tools.guide");
    assert.equal(run("pack", folder, "--out", file).status, 0);
    const written = JSON.parse(strFromU8(unzipSync(readFileSync(file))["guide.json"]));
    assert.deepEqual([written["x-editor"], written.steps[1]["x-id"]], [{ zoom: 2 }, "lid"]);
  }
});
test("build writes a folder or one page; without a target it says so", () => {
  assert.equal(run("build", hook, "--out", join(dir, "site")).status, 0);
  for (const f of ["index.html", "assembly-guide.js", "guide/guide.json", "guide/plate.stl"]) {
    assert.ok(existsSync(join(dir, "site", f)), f);
  }
  assert.equal(run("build", hook, "--single", join(dir, "one.html")).status, 0);
  assert.ok(existsSync(join(dir, "one.html")));
  const r = run("build", hook);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--out or --single/);
});
test("the model's object names are read", () =>
  assert.ok(
    objectNames(readFileSync(join(root, "examples/tipper-truck/tipper-truck.3mf"))).includes("Wheel, front left"),
  ));
test("sheet prints a PDF or a page with every step", () => {
  const pdf = join(dir, "hook.pdf");
  const html = join(dir, "hook.html");
  assert.equal(run("sheet", hook, "--out", pdf).status, 0);
  assert.equal(readFileSync(pdf).subarray(0, 5).toString(), "%PDF-");
  assert.equal(run("sheet", bilingual(), "--out", html, "--lang", "de").status, 0);
  const text = readFileSync(html, "utf8");
  for (const t of ["Regalhaken", "Platte anschrauben", "Haken eindrehen", "Schraubendreher", "Nicht weiterdrehen"]) {
    assert.ok(text.includes(t), t);
  }
  assert.equal(text.match(/<figure>/g).length, 7);
  assert.equal(run("sheet", hook, "--out", join(dir, "hook.txt")).status, 1);
});
test("film writes every moment of a step", () => {
  const film = join(dir, "hook.mp4");
  const r = run("film", hook, "--out", film, "--step", "2", "--size", "320x240");
  assert.equal(r.status, 0, r.stderr);
  const bytes = readFileSync(film);
  assert.equal(bytes.subarray(4, 8).toString(), "ftyp");
  assert.ok(bytes.length > 10000, String(bytes.length));
  assert.equal(run("film", hook, "--out", join(dir, "hook.gif")).status, 1);
});
test("a page the command makes has a main and a heading", () => {
  const out = join(dir, "site");
  assert.equal(run("build", hook, "--out", out).status, 0);
  assert.match(
    readFileSync(join(out, "index.html"), "utf8"),
    /<main><h1>Shelf Hook<\/h1><assembly-guide [^>]*><\/assembly-guide><\/main>/,
  );
});
test("one chapter alone: its pages by their names, its sheet and its film", () => {
  const harbour = join(root, "examples/toy-harbour");
  const said = (r) => {
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const files = (...args) =>
    said(run("look", harbour, "--out", join(dir, "chapter"), ...args))
      .trim()
      .split("\n")
      .map((f) => f.split(/[\\/]/).at(-1));
  assert.match(said(run("check", harbour)), /4 chapters, 14 steps, 2 to choose/);
  assert.deepEqual(files("--chapter", "2", "--step", "3"), ["chapter-2-step-3.png"]);
  assert.deepEqual(
    files("--step", "4"),
    ["chapter-2-step-1.png"],
    "without a chapter the numbers go through all of them",
  );
  assert.match(run("look", harbour, "--chapter", "5", "--out", dir).stderr, /--chapter is a number from 1 to 4/);
  assert.match(
    run("look", harbour, "--chapter", "2", "--step", "5", "--out", dir).stderr,
    /--step is a number from 0 to 4, or end/,
  );
  assert.match(
    run("film", harbour, "--chapter", "4", "--choose", "no crane", "--out", join(dir, "x.webm")).stderr,
    /chapter 4 is not there with/,
  );
  assert.match(
    run("sheet", join(root, "examples/shelf-hook"), "--chapter", "1", "--out", join(dir, "x.pdf")).stderr,
    /the guide has no chapters/,
  );
  const file = join(dir, "crane.html");
  said(run("sheet", harbour, "--chapter", "4", "--link", "https://example.com/harbour/", "--out", file));
  const text = readFileSync(file, "utf8");
  assert.deepEqual(
    [...text.matchAll(/<h[12]>([^<]*)/g)].map((m) => m[1]),
    ["The crane", "Put up the tower", "Lay the arm on", "Hang the hook on"],
  );
  assert.match(text, /href="https:\/\/example\.com\/harbour\/#chapter-4"/);
  assert.match(text, /Toy harbour · Chapter 4 of 4 +<span class="tag">Optional/);
});
test("the sheet of a guide with chapters says in its contents on which page each begins", () => {
  const file = join(dir, "harbour.pdf");
  const r = run("sheet", join(root, "examples/toy-harbour"), "--out", file);
  assert.equal(r.status, 0, r.stderr);
  const pdf = readFileSync(file, "latin1");
  assert.deepEqual([...new Set([...pdf.matchAll(/\/(chapter-\d)\s*\[\d+ 0 R/g)].map((m) => m[1]))].sort(), [
    "chapter-1",
    "chapter-2",
    "chapter-3",
    "chapter-4",
  ]);
});

test("new and check say which objects have no name, and go on", () => {
  for (const [name, model, said] of [
    [
      "one.3mf",
      threeMf([object(1, 'name="a"'), object(2), object(3, 'name="b"')], [1, 2, 3]),
      "! one.3mf: 1 object has no name, so it is left out; give it a name in your CAD program and export again",
    ],
    [
      "two.glb",
      glb([{ name: "a", mesh: 0 }, { mesh: 0 }, { name: "b", mesh: 0 }, { mesh: 0 }]),
      "! two.glb: 2 objects have no name, so they are left out; give each a name in your CAD program and export again",
    ],
  ]) {
    const folder = join(dir, `unnamed-${name}`);
    mkdirSync(folder);
    writeFileSync(join(folder, name), model);
    const made = run("new", folder);
    assert.equal(made.status, 0, made.stderr);
    assert.ok(made.stdout.split("\n").includes(said), made.stdout);
    const checked = run("check", folder);
    assert.equal(checked.status, 0, checked.stderr);
    assert.ok(checked.stdout.split("\n").includes(said), checked.stdout);
    assert.match(checked.stdout, /to look at/);
  }
});

/** Every file below a folder with what is in it. */
const contents = (folder) =>
  Object.fromEntries(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => join(f.parentPath, f.name))
      .sort()
      .map((f) => [f, readFileSync(f, "base64")]),
  );
test("no command writes over a file of the guide it reads", () => {
  const home = join(dir, "own");
  const folder = join(home, "guide");
  cpSync(join(root, "examples/side-table"), folder, { recursive: true });
  const g = JSON.parse(readFileSync(join(folder, "guide.json"), "utf8"));
  for (const size of ["s", "l"]) {
    cpSync(join(folder, g.model), join(folder, `table_${size}.glb`));
  }
  const own = join(folder, "guide.json");
  writeFileSync(own, JSON.stringify({ ...g, variants: ["s", "l"], model: "table_{variant}.glb" }));
  cpSync(join(root, "test/step-file.mjs"), join(home, "frame.step"));
  const link = (name, to) => {
    mkdirSync(join(home, name, ".."), { recursive: true });
    symlinkSync(to, join(home, name));
    return join(home, name);
  };
  symlinkSync(folder, join(home, "same"));
  link("text-pictures/step-1.jpg", own);
  link("look/step-1.png", own);
  link("film-00-overview.mp4", own);
  const before = contents(home);
  for (const args of [
    ["build", folder, "--variant", "l", "--out", home],
    ["build", folder, "--single", own],
    ["pack", folder, "--out", own],
    // The file of another size, and the same file by another way.
    ["pack", folder, "--variant", "s", "--out", join(folder, "table_l.glb")],
    ["pack", folder, "--out", join(home, "same/table_s.glb")],
    ["bambu", folder, "--into", join(home, "print.3mf"), "--out", join(folder, "table_s.glb")],
    ["sheet", folder, "--out", link("sheet.html", own)],
    ["film", folder, "--out", link("film.mp4", own)],
    ["film", folder, "--pieces", "--step", "0", "--out", join(home, "film.mp4")],
    ["markdown", folder, "--out", link("own.md", own)],
    ["markdown", folder, "--out", join(home, "text.md")],
    ["look", folder, "--step", "1", "--out", join(home, "look")],
  ]) {
    const r = run(...args);
    assert.equal(r.status, 1, args.join(" "));
    assert.match(r.stderr, /^✖ .* is a file of the guide/, args.join(" "));
  }
  const step = run("step", join(home, "frame.step"), "--out", link("frame.glb", join(home, "frame.step")));
  assert.equal(step.status, 1);
  assert.match(step.stderr, /is the STEP file itself/);
  const after = contents(home);
  for (const [file, bytes] of Object.entries(before)) {
    assert.ok(after[file] === bytes, file);
  }
  assert.deepEqual(Object.keys(after), Object.keys(before));
  assert.ok(!existsSync(join(home, "index.html")));
  assert.equal(run("build", folder, "--variant", "l", "--out", join(home, "site")).status, 0);
});
test("a model file may end in capital letters", () => {
  const folder = join(dir, "capitals");
  mkdirSync(folder);
  cpSync(join(hook, "hook.stl"), join(folder, "hook.stl"));
  cpSync(join(hook, "plate.stl"), join(folder, "plate.STL"));
  assert.equal(run("new", folder, "--plain").status, 0);
  assert.equal(run("check", folder).status, 0);
  const r = run("parts", folder);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /plate {2}\[/);
});
