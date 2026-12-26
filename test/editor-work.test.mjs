/** What the visual editor does without a page: the words, opening, drafting, undo, saving and what is worth a look. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { recall, remember } from "../dist/editor/checked.js";
import { firstGuide, modelsIn } from "../dist/editor/first.js";
import { keptAll, keptIn } from "../dist/editor/kept.js";
import { Keeper } from "../dist/editor/keeper.js";
import { addPart, joinStep, moveStep, removePart } from "../dist/editor/steps.js";
import { valueOf } from "../dist/editor/text.js";
import { addNote, removeNote, rename, setKind, setNote, setText, setView } from "../dist/editor/words.js";
import { remedyFor } from "../dist/editor/remedy.js";
import { OUTDATED, Work } from "../dist/editor/work.js";

const example = (name) => fileURLToPath(new URL(`../examples/${name}/`, import.meta.url));
const textOf = (name) => readFileSync(`${example(name)}guide.json`, "utf8");
/** The lines that are not the same in two texts. */
const lines = (a, b) => {
  const [x, y] = [a, b].map((t) => t.split("\n"));
  return y.filter((l, i) => l !== x[i]).length;
};
/** A folder that holds an example, and a guide that a test can change behind the editor's back. */
class Fake {
  constructor(name, guide = textOf(name)) {
    this.name = name;
    this.writes = true;
    this.at = example(name);
    this.now = guide;
    this.written = [];
  }
  files = async () => readdirSync(this.at).filter((f) => f !== "guide.json" || this.now !== null);
  read = async (f) => new Uint8Array(readFileSync(this.at + f));
  guide = async () => this.now;
  write = async (f, data) => {
    this.written.push(f);
    if (f === "guide.json") {
      this.now = data;
    }
  };
}
const open = async (folder) => {
  const work = await Work.open(folder, await folder.guide());
  return { work, keeper: new Keeper(work) };
};
const titled = (work, title) => work.change({ text: setText(work.text, ["title"], title, "en") });

// ── Words ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

test("a text is written in the language it is worked on in, and the others stay", () => {
  const text = '{\n  "title": { "en": "Hook", "de": "Haken" },\n  "intro": "Hang it up."\n}\n';
  assert.equal(setText(text, ["title"], "Big hook", "en"), text.replace('"Hook"', '"Big hook"'));
  assert.equal(setText(text, ["intro"], "Put it up.", "en"), text.replace("Hang", "Put"));
  assert.deepEqual(valueOf(setText(text, ["title"], "", "en")), { title: { de: "Haken" }, intro: "Hang it up." });
  assert.deepEqual(Object.keys(valueOf(setText(text, ["intro"], "", "en"))), ["title"]);
});
test("a tip can be added, become a warning, be changed and go", () => {
  const text = JSON.stringify({ steps: [{ title: "One" }] }, null, 2);
  const one = addNote(text, 0, "plain", "Slowly");
  assert.deepEqual(valueOf(one).steps[0].notes, ["Slowly"]);
  const two = setKind(one, 0, 0, "warning");
  assert.deepEqual(valueOf(two).steps[0].notes, [{ text: "Slowly", kind: "warning" }]);
  const three = setNote(two, 0, 0, "Very slowly", "en");
  assert.equal(valueOf(three).steps[0].notes[0].text, "Very slowly");
  assert.equal(valueOf(setKind(three, 0, 0, "plain")).steps[0].notes[0].kind, undefined);
  assert.equal(removeNote(three, 0, 0), text);
});
test("a new name goes to every part that had the same one", async () => {
  const text = textOf("side-table");
  const guide = valueOf(text);
  const legs = Object.keys(guide.parts).filter((n) => guide.parts[n].name === "Leg A");
  assert.ok(legs.length > 1);
  const next = rename(text, legs[0], "Front leg", "en", Object.keys(guide.parts));
  assert.deepEqual(
    Object.keys(guide.parts).filter((n) => valueOf(next).parts[n].name === "Front leg"),
    legs,
  );
  assert.equal(lines(text, next), legs.length);
});
test("a view changes only the numbers that are others now", () => {
  const text = '{ "view": { "turn": 30, "tilt": 20, "on": ["lid"], "zoom": 2 } }';
  const next = setView(text, ["view"], { turn: 45, tilt: 20, on: ["lid"] });
  assert.equal(next, '{ "view": { "turn": 45, "tilt": 20, "on": ["lid"] } }');
  assert.deepEqual(valueOf(setView('{ "title": "x" }', ["view"], { turn: 1, tilt: 2 })).view, { turn: 1, tilt: 2 });
});
test("what the editor does not change is named, with its place in the file", () => {
  const all = ["shelf-hook", "key-rail", "side-table", "tipper-truck", "toy-harbour", "esp32-sensor"].flatMap(
    (name) => {
      const guide = valueOf(textOf(name));
      return [...keptAll(guide, "en"), ...guide.steps.flatMap((_, i) => keptIn(guide, i, "en"))].map((k) => {
        assert.ok(k.text, `${name}: ${k.what}`);
        assert.notEqual(
          k.path.reduce((o, key) => o?.[key], guide),
          undefined,
          `${name}: ${k.path.join(".")}`,
        );
        return k.what;
      });
    },
  );
  for (const what of [
    "Chapter",
    "Labels in the picture",
    "See-through",
    "Wire",
    "Glue",
    "Groups",
    "Questions to the reader",
  ]) {
    assert.ok(all.includes(what), what);
  }
});

// ── Opening and drafting ──────────────────────────────────────────────────────────────────────────────────────────────

test("a folder without a guide gets one, and a folder without a model is told what is missing", async () => {
  const folder = new Fake("side-table", null);
  const first = await firstGuide("Side table", await folder.files(), folder.read);
  const guide = valueOf(first.text);
  assert.equal(guide.title, "Side table");
  assert.ok(guide.steps.length > 5);
  const work = await Work.open(folder, first.text, first);
  assert.ok(work.history.dirty, "nothing of it is in the folder yet");
  assert.equal(await new Keeper(work).save(), "saved");
  assert.deepEqual(folder.written, ["guide.json"]);
  assert.throws(() => modelsIn(["notes.txt"]), /no guide.json and no model file/);
  assert.throws(() => modelsIn(["a.3mf", "b.glb"]), /Keep only the model file/);
});

// ── Changes ───────────────────────────────────────────────────────────────────────────────────────────────────────────

test("undo and redo go back to the exact text and to the step it was", async () => {
  const { work } = await open(new Fake("side-table"));
  const texts = [work.text];
  await work.go(3);
  assert.equal(work.change(moveStep(work.text, 3, 4)), null);
  assert.equal(work.step, 4, "one stays with the step that moved");
  texts.push(work.text);
  assert.equal(work.change(joinStep(work.text, 5)), null);
  texts.push(work.text);
  await work.undo();
  assert.equal(work.text, texts[1]);
  await work.undo();
  assert.equal(work.text, texts[0]);
  assert.equal(work.step, 3);
  assert.equal(work.history.dirty, false);
  await work.redo();
  await work.redo();
  assert.equal(work.text, texts[2]);
});
test("a change the player could not show is refused, and nothing changes", async () => {
  const { work } = await open(new Fake("shelf-hook"));
  const { text } = work;
  assert.match(work.change({ text: addPart(text, 0, "nothing", [0, 0, 1]).text }), /nothing/);
  assert.equal(typeof (await work.retype(text.replace('"steps"', '"stepz"'))), "string");
  assert.equal(typeof (await work.retype(`${text} {`)), "string");
  assert.equal(work.text, text);
  assert.equal(work.history.canUndo, false);
});
test("a part taken out is named as in no step, and a part that nothing brings is worth a look", async () => {
  const { work } = await open(new Fake("side-table"));
  const looked = () => new Promise((done) => work.addEventListener("doubts", done, { once: true }));
  await looked();
  assert.deepEqual(work.loose, []);
  assert.ok(
    work.steps.every((_, i) => work.doubtsOf(i).every((d) => d.kind !== "appears")),
    "the examples keep the rule",
  );
  const last = work.steps.length - 1;
  const top = work.members(last).find((m) => /top/i.test(work.name(m.what)));
  const again = looked();
  assert.equal(work.change(removePart(work.text, last, top.move, top.nth)), null);
  await again;
  const out = work.loose.length ? work.loose : work.doubtsOf(last).find((d) => d.kind === "appears")?.parts;
  assert.deepEqual(out, [top.what]);
});

test("a step that is only for another answer is shown with that answer", async () => {
  const { work } = await open(new Fake("key-rail"));
  const strips = work.steps.findIndex((s) => s.for?.includes("strips"));
  assert.equal(work.seenAs(strips), null);
  assert.equal(work.shown.choices.length, work.written.choices.length);
  await work.go(strips);
  assert.notEqual(work.seenAs(strips), null);
  assert.ok(work.shown.sight.picks.includes("strips"));
});

// ── The file ──────────────────────────────────────────────────────────────────────────────────────────────────────────

test("saving writes the text; what was changed elsewhere meanwhile is taken over when nothing is unsaved", async () => {
  const folder = new Fake("shelf-hook");
  const { work, keeper } = await open(folder);
  assert.equal(titled(work, "Mine"), null);
  assert.equal(await keeper.save(), "saved");
  assert.equal(folder.now, work.text);
  assert.equal(work.history.dirty, false);
  folder.now = setText(folder.now, ["title"], "Theirs", "en");
  assert.equal(await keeper.look(), "taken");
  assert.equal(work.written.title, "Theirs");
  assert.equal(work.history.dirty, false);
  await work.undo();
  assert.equal(work.written.title, "Mine", "undo brings back what was here");
});
test("nothing is written over a text nobody here has seen", async () => {
  const folder = new Fake("shelf-hook");
  const { work, keeper } = await open(folder);
  titled(work, "Mine");
  const theirs = setText(folder.now, ["steps", 1, "title"], "Theirs", "en");
  folder.now = theirs;
  assert.equal(await keeper.save(), "conflict");
  assert.equal(folder.now, theirs);
  assert.match(keeper.conflict.differs, /Step 2 is different, and so is data/);
  keeper.keepMine();
  assert.equal(folder.now, theirs, "only saving writes");
  assert.equal(await keeper.look(), "same");
  assert.equal(await keeper.save(), "saved");
  assert.equal(folder.now, work.text);
  assert.equal(work.written.title, "Mine");

  titled(work, "Again mine");
  folder.now = theirs;
  assert.equal(await keeper.look(), "conflict");
  assert.equal(await keeper.takeTheirs(), "taken");
  assert.equal(work.text, theirs);
  await work.undo();
  assert.equal(work.written.title, "Again mine");
});
test("a text that cannot be shown leaves the picture as it was, and is told once", async () => {
  const folder = new Fake("shelf-hook");
  const { work, keeper } = await open(folder);
  const { text } = work;
  folder.now = '{ "title": ';
  assert.equal(await keeper.look(), "broken");
  assert.ok(keeper.broken);
  assert.equal(work.text, text);
  folder.now = text;
  assert.equal(await keeper.look(), "same");
  assert.equal(keeper.broken, null);
});
test("a text that cannot be shown is replaced by saving, but not a newer one that nobody was told of", async () => {
  const folder = new Fake("shelf-hook");
  const { work, keeper } = await open(folder);
  folder.now = '{ "title": ';
  assert.equal(await keeper.look(), "broken");
  folder.now = '{ "title": "x';
  assert.equal(await keeper.save(), "conflict");
  assert.deepEqual(folder.written, []);
  keeper.keepMine();
  folder.now = '{ "title": ';
  titled(work, "Mine");
  assert.equal(await keeper.look(), "conflict");
  keeper.keepMine();
  assert.equal(await keeper.save(), "saved");

  folder.now = '{ "title": ';
  assert.equal(await keeper.look(), "broken");
  assert.equal(await keeper.save(), "saved");
  assert.equal(folder.now, work.text);
  assert.equal(keeper.broken, null);
});

// ── Files made from others ────────────────────────────────────────────────────────────────────────────────────────────

/** The side table as if its model had been made from a STEP file: the folder does not have it. */
async function made() {
  const folder = new Fake("side-table", null);
  const { read } = folder;
  const name = "side-table.glb";
  const files = new Map();
  folder.read = async (f) => {
    if (!files.has(f)) {
      throw new Error(`“${f}” is not in the folder.`);
    }
    return files.get(f);
  };
  const { write } = folder;
  folder.write = async (f, data) => {
    await write(f, data);
    if (folder.writes) {
      files.set(f, data);
    }
  };
  const data = await read(name);
  const first = { ...(await firstGuide("Side table", [name], read)), extra: [{ name, data }] };
  const work = await Work.open(folder, first.text, first);
  return { folder, work, keeper: new Keeper(work), name };
}
/** The same guide with one more part of its model file, so that the files are read again. */
const more = (text) => {
  const guide = valueOf(text);
  guide.parts = {
    ...guide.parts,
    extra: {
      box: [
        [0, 0, 0],
        [1, 1, 1],
      ],
    },
  };
  return JSON.stringify(guide, null, 2);
};

test("a model made from another file is saved also after another program wrote guide.json", async () => {
  const { folder, work, keeper, name } = await made();
  folder.now = setText(work.text, ["title"], "Theirs", "en");
  assert.equal(await keeper.look(), "conflict");
  keeper.keepMine();
  assert.deepEqual(folder.written, []);
  assert.equal(await keeper.save(), "saved");
  assert.deepEqual(folder.written, [name, "guide.json"]);
  assert.equal(work.extra.length, 0);
  assert.equal(await work.retype(more(work.text)), null, "it is read from the folder now");
});
test("a model that went to the downloads is not saved again, and can still be read", async () => {
  const { folder, work, keeper, name } = await made();
  folder.writes = false;
  assert.equal(await keeper.save(), "download");
  assert.deepEqual(folder.written, [name, "guide.json"]);
  assert.equal(work.extra.length, 0);
  assert.equal(await work.retype(more(work.text)), null);
});
test("a made model that the guide of another program does not name need not be saved", async () => {
  const { folder, work, keeper } = await made();
  folder.now = JSON.stringify({
    format: "assembly-guide",
    version: 1,
    title: "Box",
    parts: {
      box: {
        box: [
          [0, 0, 0],
          [1, 1, 1],
        ],
      },
    },
    steps: [{ title: "One", show: ["box"] }],
  });
  assert.equal(await keeper.look(), "conflict");
  assert.equal(await keeper.takeTheirs(), "taken");
  assert.equal(work.extra.length, 0);
  await work.undo();
  assert.equal(work.extra.length, 1, "with the text from before it is needed again");
});

// ── While files load ──────────────────────────────────────────────────────────────────────────────────────────────────

/** A guide in two sizes with a plate of their own, and a folder whose files come when the test says so. */
async function slow() {
  const guide = {
    format: "assembly-guide",
    version: 1,
    title: "Plates",
    variants: ["small", "large"],
    parts: { plate: { file: "plate.stl" }, hook: { file: "hook.stl" } },
    changes: [{ for: ["large"], parts: { plate: { file: "screw-top.stl" } } }],
    steps: ["One", "Two", "Three"].map((title) => ({ title, show: ["plate"] })),
  };
  const folder = new Fake("shelf-hook", JSON.stringify(guide, null, 2));
  const { read } = folder;
  const own = await open(folder);
  const wait = [];
  folder.gone = new Set();
  folder.read = async (f) => {
    await new Promise((go) => wait.push(go));
    if (folder.gone.has(f)) {
      throw new Error(`“${f}” is not in the folder.`);
    }
    return read(f);
  };
  /** Lets everything load that is asked for until this is done. */
  const loaded = async (what) => {
    let over = false;
    const end = Promise.resolve(what).finally(() => (over = true));
    end.catch(() => {});
    while (!over) {
      wait.splice(0).forEach((go) => void go());
      await new Promise((go) => setTimeout(go));
    }
    return end;
  };
  const agree = () => {
    assert.equal(own.work.steps.length, valueOf(own.work.text).steps.length, "the steps are those of the text");
    // The picture ends with the finished product.
    assert.equal(own.work.plan.timeline.steps.length, own.work.steps.length + 1, "and the picture has them");
  };
  const no = [];
  own.work.addEventListener("refused", (e) => no.push(e.detail));
  return { ...own, folder, loaded, agree, no };
}
const otherFile = (text) => text.replace('"hook.stl"', '"screw-bottom.stl"');

test("a step deleted while another size loads is gone from the text and from the picture", async () => {
  const { work, loaded, agree } = await slow();
  const seen = work.see({ variant: "large", picks: [] });
  assert.equal(work.change(joinStep(work.text, 1)), null);
  await loaded(seen);
  assert.equal(work.steps.length, 2);
  assert.equal(work.shown.sight.variant, "large");
  agree();
});
test("of two sizes chosen one after the other the last one counts", async () => {
  const { work, loaded } = await slow();
  const large = work.see({ variant: "large", picks: [] });
  await work.see({ variant: "small", picks: [] });
  await loaded(large);
  assert.equal(work.shown.sight.variant, "small");
});
test("undo to a file that is gone says so and leaves text and picture as they are", async () => {
  const { work, folder, loaded, agree, no } = await slow();
  const before = work.text;
  assert.equal(await loaded(work.retype(otherFile(before))), null);
  const { text } = work;
  folder.gone.add("hook.stl");
  await loaded(work.undo());
  assert.equal(work.text, text);
  assert.equal(work.written.parts.hook.file, "screw-bottom.stl");
  assert.match(no.join(), /hook\.stl.* is not in the folder/);
  assert.ok(work.history.canUndo);
  agree();
  folder.gone.clear();
  await loaded(work.undo());
  assert.equal(work.text, before);
  assert.equal(work.written.parts.hook.file, "hook.stl");
  await loaded(work.redo());
  assert.equal(work.text, text);
});
test("a size whose file is gone leaves the one that is seen", async () => {
  const { work, folder, loaded, no } = await slow();
  folder.gone.add("screw-top.stl");
  await loaded(work.see({ variant: "large", picks: [] }));
  assert.equal(work.shown.sight.variant, "small");
  assert.equal(no.length, 1);
});
test("a change made while undo loads is not undone", async () => {
  const { work, loaded, agree } = await slow();
  await loaded(work.retype(otherFile(work.text)));
  const undone = [work.undo(), work.undo()];
  await Promise.resolve();
  assert.equal(titled(work, "Mine"), null);
  await loaded(Promise.all(undone));
  assert.equal(work.written.title, "Mine");
  assert.equal(work.written.parts.hook.file, "screw-bottom.stl");
  agree();
});
test("a typed text with other files does not replace a change made while they load", async () => {
  const { work, loaded, agree } = await slow();
  const typed = work.retype(otherFile(work.text));
  assert.equal(titled(work, "Mine"), null);
  assert.equal(await loaded(typed), OUTDATED);
  assert.equal(work.written.title, "Mine");
  agree();
});
test("a change made while the text of another program loads is asked about, not replaced", async () => {
  const { work, keeper, folder, loaded, agree } = await slow();
  folder.now = otherFile(work.text);
  const found = keeper.look();
  await new Promise((go) => setTimeout(go));
  assert.equal(titled(work, "Mine"), null);
  assert.equal(await loaded(found), "conflict");
  assert.equal(work.written.title, "Mine");
  assert.equal(keeper.conflict.theirs, folder.now);
  assert.equal(await loaded(keeper.takeTheirs()), "taken");
  assert.equal(work.text, folder.now);
  agree();
});

test("a step stays checked until it is another one", async () => {
  const folder = new Fake("side-table");
  const store = new Map();
  const memory = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const { work } = await open(folder);
  work.checked.add(work.history.ids[1]).add(work.history.ids[2]);
  remember(work, memory);
  folder.now = setText(folder.now, ["steps", 2, "title"], "Another", "en");
  const next = (await open(folder)).work;
  recall(next, memory);
  assert.deepEqual(
    next.history.ids.flatMap((id, i) => (next.checked.has(id) ? [i] : [])),
    [1],
  );
});

/** What is said about an example, or about the draft for its model: "6 blocked Flag". */
async function said(name, drafted = false) {
  const folder = new Fake(name, drafted ? null : undefined);
  const first = drafted
    ? await firstGuide(
        name,
        (await folder.files()).filter((f) => f !== "guide.json"),
        folder.read,
      )
    : undefined;
  const work = await Work.open(folder, first?.text ?? textOf(name), first);
  await new Promise((done) => work.addEventListener("doubts", done, { once: true }));
  return hints(work);
}
function hints(work) {
  const all = work.steps.flatMap((_, i) => work.doubtsOf(i));
  return { work, all, lines: all.map((d) => `${d.step + 1} ${d.kind} ${work.name(d.parts[0])}`) };
}
test("a right guide opens without a hint, and a draft has only hints that are true", async () => {
  for (const name of ["esp32-sensor", "key-rail", "shelf-hook"]) {
    assert.deepEqual((await said(name)).lines, [], name);
  }
  // The flag comes before the mast that holds it, the hook before the arm.
  assert.deepEqual((await said("toy-harbour", true)).lines, ["18 floats Flag", "20 floats Hook"]);
});
test("the drafted hook clears the plate with a quarter turn but not straight on", async () => {
  const { work, lines } = await said("shelf-hook", true);
  const guide = JSON.parse(work.text);
  assert.deepEqual(guide.steps[0].set, { plate: [0, 0, 0] });
  assert.equal(work.comesIn("plate"), 0);
  assert.deepEqual(work.loose, []);
  const move = guide.steps[1].moves[0];
  assert.equal(move.what, "hook");
  assert.equal(move.legs[1].turn.degrees, -90);
  assert.deepEqual(lines, []);

  guide.steps[1].moves[0] = { what: move.what, from: move.legs[0].by.map((x) => -x) };
  const checked = new Promise((done) => work.addEventListener("doubts", done, { once: true }));
  assert.equal(work.change({ text: JSON.stringify(guide) }), null);
  await checked;
  assert.deepEqual(hints(work).lines, ["2 blocked Hook"]);
});
test("a rail above another one is not in its way", async () => {
  const { all } = await said("side-table");
  assert.ok(all.every((d) => d.kind !== "blocked"));
});
/** Takes what a hint offers, and says what is left to say about the guide. */
async function solved({ work, all }, i) {
  const { act } = remedyFor(work, all[i]);
  assert.ok(act, "there is a way out");
  const again = new Promise((done) => work.addEventListener("doubts", done, { once: true }));
  assert.equal(work.change(act.edit), null);
  await again;
  return { label: act.label, left: work.steps.flatMap((_, k) => work.doubtsOf(k)).map((d) => d.text) };
}
test("a part that runs through another one is offered a side that is free", async () => {
  // The flag's cloth is on the left of the mast.
  const folder = new Fake("toy-harbour");
  const text = folder.now.replace(/("what": "Flag",\s*)"path": .*?\n {10}\]/s, '$1"from": [35, 0, 0]');
  const work = await Work.open(folder, text);
  await new Promise((done) => work.addEventListener("doubts", done, { once: true }));
  const all = work.steps.flatMap((_, i) => work.doubtsOf(i));
  assert.deepEqual(
    all.map((d) => d.text),
    ["Flag goes through Mast."],
  );
  assert.deepEqual(await solved({ work, all }, 0), { label: "Move Flag in from the left", left: [] });
});
test("a part that nothing holds goes to the step that brings what does", async () => {
  const own = await said("toy-harbour", true);
  const { why } = remedyFor(own.work, own.all[0]);
  assert.equal(why, "Mast comes only in step 19.");
  assert.deepEqual(await solved(own, 0), { label: "Move Flag to step 19", left: ["Hook hangs in the air."] });
});
