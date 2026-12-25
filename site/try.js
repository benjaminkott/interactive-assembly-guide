/** The page to try a guide on: the text of a guide and the player, one of them at a time at the full width, and one line above both that says what is wrong. */
import { confirmDialog } from "@bk2k/ui/confirm.js";
import { GuideError, parseGuide } from "../dist/index.js";
import { EXAMPLES } from "./examples.mjs";
import { lineOf, readJson } from "./json.js";
const $ = (id) => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)");

export function start() {
  const text = $("text");
  const base = $("base");
  const view = $("view");
  const desk = $("desk");
  const state = $("state");
  const gutter = $("gutter").firstElementChild;
  const player = document.querySelector("assembly-guide");
  let read;
  let timer;
  let first = "";
  let example = "shelf-hook";
  let latest = 0;
  let lines = new Map();
  let area;

  // ── The text and its line numbers ───────────────────────────────────────────────────────────────────────────────────

  const number = (wrong = []) => {
    const count = text.value.split("\n").length;
    if (gutter.childElementCount !== count) {
      gutter.replaceChildren(
        ...Array.from({ length: count }, (_, i) =>
          Object.assign(document.createElement("div"), { textContent: i + 1 }),
        ),
      );
    }
    for (const [i, one] of [...gutter.children].entries()) {
      one.toggleAttribute("data-wrong", wrong.includes(i + 1));
    }
  };
  const follow = () => {
    gutter.style.translate = `0 ${-area.scrollTop}px`;
  };
  void text.updateComplete.then(() => {
    area = text.shadowRoot.querySelector("textarea");
    area.addEventListener("scroll", follow);
  });
  /** Brings a line into view with the caret on it; `mark` selects it. */
  const goTo = (line, mark) => {
    const all = text.value.split("\n");
    const from = all.slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
    area.setSelectionRange(from, mark ? from + all[line - 1].length : from);
    area.scrollTop = ((line - 1) * area.scrollHeight) / all.length - area.clientHeight / 3;
    area.scrollLeft = 0;
  };

  // ── One of the two views, at the same step ──────────────────────────────────────────────────────────────────────────

  /** The step of guide.json that the caret is in, from 0 on; -1 outside the steps. */
  const stepOfText = () => {
    const line = text.value.slice(0, area.selectionStart).split("\n").length;
    const at = [...lines].filter(([path, own]) => own <= line && /^\w+(\.\d+)?$/.test(path)).at(-1)?.[0] ?? "";
    return at.startsWith("steps.") ? Number(at.slice(6)) : -1;
  };
  /** The step of guide.json that the player shows; -1 on a page that is no step. */
  const stepOfPlayer = () => {
    const { pages, from } = player.loaded ?? {};
    const page = pages?.[player.step - 1];
    return page && !page.place.kind ? from[player.step - 1] : -1;
  };
  const show = async (to) => {
    if (desk.dataset.view === to) {
      return;
    }
    const [inText, inPlayer] = [stepOfText(), stepOfPlayer()];
    desk.dataset.view = view.value = to;
    if (to === "text") {
      const line = inPlayer !== inText && lines.get(`steps.${inPlayer}`);
      if (line) {
        goTo(line);
      }
      return;
    }
    const { pages, from } = player.loaded ?? {};
    const page = inText < 0 ? 0 : (pages?.findIndex((p, i) => !p.place.kind && from[i] === inText) ?? -1) + 1;
    if (page) {
      player.step = page;
      await player.updateComplete;
    }
    // It has played while nobody saw it.
    if (player.step && !calm.matches) {
      player.seek(0);
      player.toggle();
    }
  };
  view.addEventListener("change", (e) => void show(e.target.value));

  // ── What is wrong ───────────────────────────────────────────────────────────────────────────────────────────────────

  const button = (label, onClick) => {
    const b = Object.assign(document.createElement("bk-button"), { size: "sm", textContent: label });
    b.addEventListener("click", onClick);
    return b;
  };
  /** The line above both views: one problem at a time, with a button that goes to its place in the text. */
  const say = (list, more = "", at = 0) => {
    number(list.map((x) => x.line));
    text.invalid = list.length > 0;
    const one = list[at];
    const note = document.createElement("bk-alert");
    note.variant = "inline";
    note.tone = one ? "danger" : "success";
    note.live = true;
    note.textContent = one
      ? `${one.message.replace(/[^.]$/, "$&.")}${more && ` ${more}`}`
      : "No errors. The player shows this text.";
    const go = (line) =>
      button(`Go to line ${line}`, () => {
        void show("text");
        goTo(line, true);
        text.focus();
      });
    state.replaceChildren(
      note,
      ...(one?.line ? [go(one.line)] : []),
      ...(list.length > 1
        ? [button(`Next problem (${at + 1} of ${list.length})`, () => say(list, more, (at + 1) % list.length))]
        : []),
    );
  };
  /** The line of a name that a problem has in quotes, such as a file that is not there. */
  const lineWith = (message) => {
    const [, name] = /“(.+?)”/.exec(message) ?? [];
    return name ? text.value.split("\n").findIndex((line) => line.includes(JSON.stringify(name))) + 1 : 0;
  };
  const play = async () => {
    const mine = ++latest;
    const last = player.source && "The player shows the last correct text.";
    const now = readJson(text.value);
    if (now.wrong) {
      return say([now.wrong], last);
    }
    ({ lines } = now);
    const { value } = now;
    const told = (all) =>
      all.map(String).map((message) => ({ message, line: lineOf(lines, message) ?? lineWith(message) }));
    let guide;
    try {
      guide = parseGuide(value);
    } catch (e) {
      return say(told(e.problems), last);
    }
    try {
      const step = player.step;
      player.source = { guide, read };
      player.step = step;
      await player.ready();
      if (mine === latest) {
        say([]);
      }
    } catch (e) {
      if (mine === latest) {
        say(told(e instanceof GuideError ? e.problems : e.message.split("\n")));
      }
    }
  };
  const put = (own) => {
    first = text.value = own;
    number();
    void text.updateComplete.then(() => {
      area.setSelectionRange(0, 0);
      area.scrollTop = area.scrollLeft = 0;
    });
    player.step = 0;
    void play();
  };
  const missing = (file) => new Error(`The file “${file}” is not there. Correct the name in guide.json.`);
  const load = async (name) => {
    const from = new URL(`examples/${name}/`, location.href);
    const own = await (await fetch(new URL("guide.json", from))).text();
    example = name;
    read = async (file) => {
      const r = await fetch(new URL(file, from));
      if (!r.ok) {
        throw missing(file);
      }
      return new Uint8Array(await r.arrayBuffer());
    };
    put(own);
  };
  /** Asks before a changed text goes away. */
  const mayGo = async () =>
    text.value === first ||
    confirmDialog({
      heading: "Discard your changes?",
      message: "You did not save the text.",
      confirmLabel: "Discard the changes",
      cancelLabel: "Continue editing",
    });
  text.addEventListener("input", () => {
    number();
    clearTimeout(timer);
    timer = setTimeout(play, 600);
  });
  base.addEventListener("change", async (e) => {
    const to = e.target.value;
    if (await mayGo()) {
      void load(to);
    } else {
      base.value = example;
    }
  });
  $("open").addEventListener("click", async () => {
    if (await mayGo()) {
      $("files").click();
    }
  });
  $("files").addEventListener("change", async (e) => {
    const all = [...e.target.files];
    const main = all
      .filter((f) => f.name === "guide.json")
      .sort((a, b) => a.webkitRelativePath.length - b.webkitRelativePath.length)[0];
    e.target.value = "";
    if (!all.length) {
      return;
    }
    if (!main) {
      return say([{ message: "This folder has no guide.json. The command “assembly-guide new <folder>” makes one." }]);
    }
    const root = main.webkitRelativePath.slice(0, -"guide.json".length);
    const files = new Map(all.map((f) => [f.webkitRelativePath.slice(root.length), f]));
    read = async (file) => {
      const f = files.get(file);
      if (!f) {
        throw missing(file);
      }
      return new Uint8Array(await f.arrayBuffer());
    };
    example = base.value = "";
    put(await main.text());
  });
  $("save").addEventListener("click", () => {
    const a = Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(new Blob([text.value], { type: "application/json" })),
      download: "guide.json",
    });
    a.click();
    first = text.value;
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  const asked = location.hash.slice(1);
  base.value = EXAMPLES.some((e) => e.id === asked) ? asked : example;
  void load(base.value);
}
