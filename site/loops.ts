/** The loops of the site, and the lines that are marked while a step plays. */
import { resolvedTheme, THEME_CHANGE_EVENT } from "@bk2k/ui/theme.js";
import type { AssemblyGuide } from "../dist/index.js";
import type { Cue, Cues } from "./lines.ts";

/** What media/loops.json says about a loop; `whole` is the length of a step of which the loop shows the beginning only. */
interface Told extends Cues {
  guide: string;
  step: number;
  whole?: number;
}

const calm = matchMedia("(prefers-reduced-motion: reduce)");
/** What plays a loop: it plays while it is seen, and not at all where the reader wants less motion, until they press play. */
class Loop {
  host: HTMLElement;
  video: HTMLVideoElement;
  button: HTMLElement;
  wanted: boolean;
  seen: boolean;
  /** The player stands in its place. */
  off = false;
  constructor(host: HTMLElement) {
    this.host = host;
    this.video = host.querySelector("video")!;
    this.button = host.querySelector<HTMLElement>(".hold")!;
    this.wanted = !calm.matches;
    this.seen = false;
    this.button.addEventListener("click", () => {
      this.wanted = this.video.paused;
      this.go();
    });
    for (const e of ["play", "pause"]) {
      this.video.addEventListener(e, () => this.button.setAttribute("aria-pressed", String(!this.video.paused)));
    }
    // The picture stays until the film has one of its own.
    this.video.addEventListener("timeupdate", () => {
      if (this.video.paused || host.dataset.shown !== undefined) {
        return;
      }
      host.dataset.shown = "";
      this.lift();
    });
    new IntersectionObserver(
      ([e]) => {
        this.seen = e.isIntersecting;
        this.go();
      },
      { threshold: 0.35 },
    ).observe(host);
    for (const on of [window, document]) {
      on.addEventListener(THEME_CHANGE_EVENT, () => this.look());
    }
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => this.look());
  }
  /** Browsers show the ground of a film a shade darker than the same ground in a picture. What is missing, read from a corner of both, is laid over the film as light. */
  lift() {
    const still = [...this.host.querySelectorAll("img")].find((i) => i.offsetWidth && i.naturalWidth);
    const pen = new OffscreenCanvas(1, 1).getContext("2d")!;
    const corner = (x: CanvasImageSource) => {
      pen.drawImage(x, 4, 4, 1, 1, 0, 0, 1, 1);
      return pen.getImageData(0, 0, 1, 1).data;
    };
    if (!still) {
      return;
    }
    const film = corner(this.video);
    const less = [...corner(still)].slice(0, 3).map((c, i) => c - film[i]);
    this.host.style.setProperty("--lift", less.every((c) => c >= 0 && c < 6) ? `rgb(${less})` : "transparent");
  }
  get file() {
    const { loop, one } = this.host.dataset;
    return `media/${loop}${one === undefined ? `-${resolvedTheme()}` : ""}.mp4`;
  }
  look() {
    if (!this.video.getAttribute("src") || this.video.getAttribute("src") === this.file) {
      return;
    }
    const at = this.video.currentTime;
    delete this.host.dataset.shown;
    this.video.src = this.file;
    this.video.currentTime = at;
    this.go();
  }
  go() {
    if (!this.seen || !this.wanted || this.off) {
      return this.video.pause();
    }
    if (!this.video.getAttribute("src")) {
      this.video.src = this.file;
    }
    this.video.play().catch(() => {});
  }
}

/** Marks the lines of `list` that belong to a moment. `seek` goes to the moment of a line that is chosen. */
class Marks {
  list: HTMLElement;
  say: HTMLElement;
  cues: Cue[];
  items: HTMLLIElement[];
  now: Cue | null | undefined;
  constructor(list: HTMLElement, say: HTMLElement, { cues }: Cues, seek: (at: number) => void) {
    this.list = list;
    this.say = say;
    this.cues = cues;
    this.items = [...list.querySelectorAll("li")];
    this.now = undefined;
    for (const li of this.items) {
      const more = li.querySelector("button");
      const cue = cues.find((c) => c.path === li.dataset.path);
      if (more) {
        more.addEventListener("click", () => {
          const open = more.getAttribute("aria-expanded") !== "true";
          more.setAttribute("aria-expanded", String(open));
          for (
            let n = li.nextElementSibling as HTMLElement | null;
            n?.dataset.folded !== undefined;
            n = n.nextElementSibling as HTMLElement | null
          ) {
            n.hidden = !open;
          }
        });
      } else if (cue) {
        const code = li.querySelector("code")!;
        const go = () => seek(cue.from + 0.002);
        li.dataset.goes = "";
        code.tabIndex = 0;
        code.setAttribute("role", "button");
        code.title = "Show this moment";
        code.addEventListener("click", go);
        code.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            go();
          }
        });
      }
    }
  }
  /** The lines of a cue: its own, else the nearest above it that is shown. */
  lines(path: string) {
    for (let p = path; p; p = p.slice(0, Math.max(0, p.lastIndexOf(".")))) {
      const own = this.items.filter(
        (li) => !li.hidden && (li.dataset.path === p || li.dataset.path?.startsWith(`${p}.`)),
      );
      if (own.length) {
        return own;
      }
    }
    return [];
  }
  at(share: number) {
    const cue = this.cues.findLast((c) => share >= c.from && share < c.to) ?? null;
    if (cue === this.now) {
      return;
    }
    this.now = cue;
    this.items.forEach((li) => delete li.dataset.now);
    this.list.toggleAttribute("data-playing", Boolean(cue));
    if (!cue) {
      return;
    }
    const lines = this.lines(cue.path);
    for (const li of lines) {
      li.dataset.now = "";
    }
    this.say.textContent = cue.say;
  }
}

let live: (() => void) | null = null;
/** A step beside its lines: the loop gives the time, or the player once the reader wants to turn the model. */
function step(host: HTMLElement, loop: Loop, told: Told) {
  const picture = host.querySelector(".step-picture")!;
  const turn = host.querySelector<HTMLElementTagNameMap["bk-button"]>(".turn")!;
  let player: AssemblyGuide | null = null;
  let ended = 0;
  const cut = told.whole ? told.whole / told.seconds : 1; // the loop shows the beginning only, the player all of it
  const share = () => (player ? player.share * cut : loop.video.currentTime / told.seconds);
  const marks = new Marks(
    host.querySelector<HTMLElement>(".lines")!,
    host.querySelector<HTMLElement>(".say")!,
    told,
    (at) => {
      if (player) {
        return player.seek(at / cut);
      }
      loop.wanted = false;
      if (!loop.video.getAttribute("src")) {
        loop.video.src = loop.file;
      }
      loop.video.pause();
      loop.video.currentTime = at * told.seconds;
      loop.host.dataset.shown = "";
    },
  );
  const tick = (now: number) => {
    if (!host.isConnected) {
      return;
    }
    if (loop.seen || player) {
      marks.at(player || loop.host.dataset.shown !== undefined ? share() : -1);
    }
    // The player plays a step once; here it begins again after a moment.
    if (player && !calm.matches && player.share >= 1) {
      ended ||= now;
      if (now - ended > 1400) {
        ended = 0;
        player.toggle();
      }
    } else {
      ended = 0;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const back = () => {
    player?.remove();
    player = null;
    loop.off = false;
    loop.host.hidden = false;
    turn.textContent = "Turn it yourself";
    loop.go();
    live = null;
  };
  if (!turn.hasAttribute("href")) {
    turn.addEventListener("click", async () => {
      if (player) {
        return back();
      }
      live?.();
      turn.loading = true;
      await import("../dist/index.js");
      const own = Object.assign(document.createElement("assembly-guide"), {
        src: `${told.guide}/guide.json`,
        bare: true,
        step: told.step,
      });
      picture.insertBefore(own, turn);
      await own.ready();
      turn.loading = false;
      loop.off = true;
      loop.go();
      player = own;
      live = back;
      turn.textContent = "Back to the loop";
    });
  }
}

export async function loops() {
  const all = new Map([...document.querySelectorAll<HTMLElement>(".loop")].map((host) => [host, new Loop(host)]));
  const steps = document.querySelectorAll<HTMLElement>(".step");
  if (!steps.length) {
    return;
  }
  const told: Record<string, Told> = await (await fetch("media/loops.json")).json();
  for (const host of steps) {
    step(host, all.get(host.querySelector<HTMLElement>(".loop")!)!, told[host.dataset.step!]);
  }
}
