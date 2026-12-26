/** What is written over the picture: arrows, the word for what the hands do, how it ends, labels and the names of pins. The player and the editor both show it. */
import { resolveColor } from "@bk2k/ui/kit.js";
import { css, html, nothing, type TemplateResult } from "lit";
import { drawn, LINE, sizeIn } from "./arrow.js";
import { beside, labelled, type Kept, type Rect, type Size } from "./beside.js";
import { BENDING, say, type GuideText } from "./format.js";
import { placeNames } from "./pin-names.js";
import type { Overlay } from "./stage.js";
import { angle, TURN } from "./timeline.js";
import { fill, lasting, words } from "./words.js";

export const overStyles = css`
.arrows{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1}.arrows path{fill:none;stroke:var(--bk-accent-solid);stroke-linejoin:round;stroke-linecap:round}.arrows .rim{stroke:#fff}
.badge,.doing,.mark,.tip{position:absolute;pointer-events:none}
.badge,.doing{padding:var(--bk-space-1) var(--bk-space-3);border-radius:var(--bk-radius-chip,var(--bk-radius-md));font-weight:var(--bk-weight-semibold);white-space:nowrap;opacity:0;z-index:2}.badge.on,.doing.on{opacity:1}
.badge{font-size:var(--bk-text-lg);background:var(--bk-accent-solid);color:var(--bk-on-accent);scale:.6;box-shadow:var(--bk-elev-2);transition:opacity var(--bk-duration),scale var(--bk-duration-slow) cubic-bezier(.3,1.8,.5,1)}.badge.on{scale:1}.badge.glue{background:var(--bk-info-solid);color:var(--bk-on-info)}
.doing{font-size:var(--bk-text-md);background:var(--bk-layer-overlay-bg);color:var(--bk-text);box-shadow:var(--bk-layer-overlay-shadow);transition:opacity var(--bk-duration)}.doing.turning{font-size:var(--bk-text-lg);background:var(--bk-accent-solid);color:var(--bk-on-accent)}
.tally{position:absolute;left:50%;translate:-50%;bottom:max(var(--room-below,0px),var(--bk-space-5));pointer-events:none;padding:var(--bk-space-1) var(--bk-space-4);border-radius:var(--bk-radius-full);background:var(--bk-text);color:var(--bk-surface);font-size:var(--bk-type-h3);line-height:1.3;font-weight:var(--bk-weight-semibold);font-variant-numeric:tabular-nums;white-space:nowrap;opacity:0;z-index:2;transition:opacity var(--bk-duration)}.tally.on{opacity:1}
.mark{width:0;height:0;z-index:1;visibility:hidden}.mark.on{visibility:visible}.mark::before{content:"";position:absolute;width:9px;height:9px;margin:-4.5px;border-radius:50%;background:var(--bk-text);box-shadow:0 0 0 2px var(--bk-surface)}
.mark::after{content:"";position:absolute;left:0;bottom:0;width:var(--long);height:1.5px;background:var(--bk-text);transform-origin:0 100%;rotate:var(--turn)}.mark span{position:absolute;left:0;top:0;box-sizing:border-box;width:max-content;max-width:min(190px,var(--most,190px))}
.mark span,.tip{background:var(--bk-text);color:var(--bk-surface);font-size:var(--bk-text-sm);line-height:var(--bk-line-height-tight);padding:var(--bk-space-1) var(--bk-space-2);border-radius:var(--bk-radius-sm)}
/* A word that is wider than the picture has more lines. */
.badge.wide,.doing.wide{box-sizing:border-box;width:var(--most);white-space:normal;text-wrap:balance}
.pin{position:absolute;display:none;pointer-events:none;z-index:2;padding:1px var(--bk-space-2);border-radius:var(--bk-radius-sm);background:var(--bk-accent-solid);color:var(--bk-on-accent);border-inline-start:5px solid var(--cable);box-shadow:0 0 0 2px #fff,var(--bk-elev-2);font-size:var(--bk-text-lg);font-weight:var(--bk-weight-semibold);line-height:1.35;white-space:nowrap}.pin.on{display:block}
`;
/** The elements it is written into, for a box that lies over the picture; `marks` are the texts of the step's labels. */
export const written = (marks: string[] = []): TemplateResult =>
  html`<svg class="arrows" aria-hidden="true"><path class="rim"></path><path></path></svg><svg class="arrows leads" aria-hidden="true"><path class="rim"></path><path></path></svg><div class="pins" aria-hidden="true"></div><div class="badge" aria-hidden="true"></div><div class="doing" aria-hidden="true"></div><div class="tally" aria-hidden="true"></div>${marks.length ? marks.map((m) => html`<div class="mark"><span>${m}</span></div>`) : nothing}`;

const bounds = (all: { x: number; y: number }[]): Rect => ({
  left: Math.min(...all.map((p) => p.x)),
  top: Math.min(...all.map((p) => p.y)),
  right: Math.max(...all.map((p) => p.x)),
  bottom: Math.max(...all.map((p) => p.y)),
});
const around = (p: { x: number; y: number }, view: { width: number; height: number }): Rect => ({
  left: p.x * view.width - 14,
  top: p.y * view.height - 14,
  right: p.x * view.width + 14,
  bottom: p.y * view.height + 14,
});
/** A colour of the page for the drawing. three.js reads no oklch(): a canvas turns every colour into red, green and blue. */
export function hexOf(el: Element, token: string): string {
  const ctx = new OffscreenCanvas(1, 1).getContext("2d")!;
  ctx.fillStyle = resolveColor(el, token);
  ctx.fillRect(0, 0, 1, 1);
  return `#${[...ctx.getImageData(0, 0, 1, 1).data]
    .slice(0, 3)
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("")}`;
}

/** The same text written again would have the page laid out anew. */
const tellIn = (el: HTMLElement, text: string): void => {
  if (el.textContent !== text) {
    el.textContent = text;
  }
};

interface Told {
  language: string;
  /** A picture for paper: equal parts are counted, and not one after the other. */
  still?: boolean;
}

export class Over {
  /** Writes it anew. `host` holds the picture, and what `written` gave lies in it. */
  write(host: HTMLElement, { glue, cut, end, doing, round, arrows, marks, still, wires }: Overlay, told: Told): void {
    const w = words(told.language);
    const own = (t: GuideText | undefined): string => say(t, told.language);
    const put = (el: HTMLElement | null, at: { x: number; y: number } | null) => {
      if (!el) {
        return;
      }
      el.classList.toggle("on", Boolean(at));
      if (at) {
        el.style.left = `${at.x * 100}%`;
        el.style.top = `${at.y * 100}%`;
      }
    };
    const badge = host.querySelector<HTMLElement>(".badge");
    const hint = host.querySelector<HTMLElement>(".doing");
    if (badge && end) {
      const e = end.run.move.end!;
      const { glue } = end.run.move;
      tellIn(
        badge,
        end.run.glue
          ? glue?.hold
            ? fill(w.holdFor, lasting(glue.hold, told.language))
            : w.pressOn
          : e === "click" || e === "glue" || e === "screw"
            ? w[e]
            : own(e),
      );
      badge.classList.toggle("glue", e === "glue");
    }
    const tally = host.querySelector<HTMLElement>(".tally");
    if (tally) {
      tally.classList.toggle("on", Boolean(round));
      if (round) {
        tellIn(tally, told.still ? `${round.of} ×` : `${round.now} / ${round.of}`);
      }
    }
    if (hint) {
      hint.classList.toggle("glue", Boolean(glue));
    }
    const plug = glue || cut ? null : wires.plug;
    const hinted = glue ?? cut ?? doing ?? (plug && { rooms: [[bounds(plug.corners)]], tips: [] });
    if (hint && plug && !doing) {
      tellIn(hint, plug.bare ? w.insert : w.plugIn);
      hint.classList.remove("turning");
    }
    if (hint && glue) {
      tellIn(
        hint,
        glue.kind === "area"
          ? w.glueArea
          : glue.kind === "line"
            ? w.glueLine
            : glue.count === 1
              ? w.glueDrop
              : fill(w.glueDrops, glue.count),
      );
      hint.classList.remove("turning");
    } else if (hint && cut) {
      tellIn(hint, w.cut);
      hint.classList.remove("turning");
    } else if (hint && doing) {
      const d = doing.stretch.do!;
      const turn = Math.abs(angle(doing.stretch));
      const word = typeof d === "string" && (BENDING as readonly string[]).includes(d) ? w[d as "push"] : own(d);
      tellIn(
        hint,
        `${doing.round ? (doing.round > 0 ? "↻ " : "↺ ") : ""}${word}${d === "turn" && turn && turn < 360 ? ` ${Math.round(turn)}°` : ""}`,
      );
      hint.classList.toggle("turning", turn >= TURN);
    }
    const high = (part: string) => host.querySelector<HTMLElement>(`.kept > .${part}`)?.offsetHeight ?? 0;
    const view = {
      width: host.clientWidth,
      height: host.clientHeight,
      top: high("room-top"),
      bottom: high("room-low"),
    };
    const pixels = (m: Rect[]) =>
      m.map((r) => ({
        left: r.left * view.width,
        top: r.top * view.height,
        right: r.right * view.width,
        bottom: r.bottom * view.height,
      }));
    const full = pixels([...still, ...(doing?.rooms[0] ?? []), ...(end?.rooms[0] ?? [])]);
    const labels: Rect[] = [];
    const shafts = arrows.flat().map(({ x, y }) => ({ x: x * view.width, y: y * view.height }));
    host.querySelectorAll<HTMLElement>(".mark").forEach((el, i) => {
      const at = marks[i] ?? null;
      put(el, at);
      const box = el.firstElementChild as HTMLElement | null;
      if (!at || !box) {
        return;
      }
      const p = { x: at.x * view.width, y: at.y * view.height };
      el.style.setProperty("--most", `${view.width - 8}px`);
      const size = this.sizeOf(box, view.width);
      const key = `mark ${i} ${box.textContent}`;
      const { x, y, to } = labelled(p, size, labels, full, view, this.last(key), shafts);
      labels.push({ left: p.x + x, top: p.y + y, right: p.x + x + size.width, bottom: p.y + y + size.height });
      box.style.left = `${x}px`;
      box.style.top = `${y}px`;
      el.dataset.to = `${to.x} ${to.y}`;
      el.style.setProperty("--long", `${Math.hypot(to.x, to.y)}px`);
      el.style.setProperty("--turn", `${Math.atan2(to.y, to.x)}rad`);
    });
    const near = host.getBoundingClientRect();
    const taken = [...host.querySelectorAll(".room-top,.room-low,.tally.on,.mark.on span")].map((e) => {
      const r = e.getBoundingClientRect();
      return {
        left: r.left - near.left,
        top: r.top - near.top,
        right: r.right - near.left,
        bottom: r.bottom - near.top,
      };
    });
    const set = (
      el: HTMLElement | null,
      rooms: Rect[][] | undefined,
      tips: { x: number; y: number }[] = [],
      about: object | null = null,
    ) => {
      if (!el) {
        return;
      }
      el.classList.toggle("on", Boolean(rooms));
      if (!rooms) {
        return;
      }
      const most = view.width - 20;
      el.style.setProperty("--most", `${most}px`);
      const size = this.sizeOf(el, view.width, most);
      const at = beside(
        size,
        rooms.map(pixels),
        taken,
        view,
        pixels(still),
        this.last(el === badge ? "badge" : "doing", about, `${el.textContent} ${view.width} ${view.height}`),
        tips.map(({ x, y }) => ({
          left: x * view.width - 18,
          top: y * view.height - 18,
          right: x * view.width + 18,
          bottom: y * view.height + 18,
        })),
      );
      taken.push({ ...at });
      el.style.left = `${at.left}px`;
      el.style.top = `${at.top}px`;
    };
    const size = sizeIn(view.width, view.height);
    const d = arrows
      .map((points) =>
        drawn(
          points.map((p) => ({ x: p.x * view.width, y: p.y * view.height })),
          size,
        ),
      )
      .join("");
    for (const p of host.querySelectorAll<SVGPathElement>(".arrows:not(.leads) path")) {
      p.setAttribute("d", d);
      p.style.strokeWidth = `${(p.classList.contains("rim") ? LINE + 4 : LINE) * size}px`;
    }
    this.tell(host, wires, view, taken, size);
    for (const p of wires.pins) {
      taken.push(around(p.at, view));
    }
    for (const e of host.querySelectorAll(".pin.on")) {
      const r = e.getBoundingClientRect();
      taken.push({
        left: r.left - near.left,
        top: r.top - near.top,
        right: r.right - near.left,
        bottom: r.bottom - near.top,
      });
    }
    set(badge, end?.rooms, end?.tips, end?.run);
    set(
      hint,
      hinted?.rooms,
      [...(hinted?.tips ?? []), ...(plug ? arrows.flat() : [])],
      glue || cut || !doing ? null : doing.stretch,
    );
  }

  /** How large each word is, as long as nothing changes it: to ask the page for it has all of it laid out. */
  private sizes = new Map<string, Size & { wide: boolean }>();
  private keys = new WeakMap<Element, string>();
  /** Another font, or another size of it, is seen only by the word itself. */
  private grown = new ResizeObserver((all) => {
    for (const { target } of all) {
      const old = this.sizes.get(this.keys.get(target)!);
      const { offsetWidth: w, offsetHeight: h } = target as HTMLElement;
      if (old && w && (Math.abs(w - old.width) > 1 || Math.abs(h - old.height) > 1)) {
        this.sizes.clear();
      }
    }
  });
  /** A word that is wider than `most` gets more lines. */
  private sizeOf(el: HTMLElement, width: number, most = Infinity): Size {
    const key = `${el.className.replace(/ (on|wide)\b/g, "")} ${width} ${el.textContent}`;
    if (!this.keys.has(el)) {
      this.grown.observe(el);
    }
    this.keys.set(el, key);
    let own = this.sizes.get(key);
    if (!own) {
      el.classList.remove("wide");
      const wide = el.offsetWidth > most;
      el.classList.toggle("wide", wide);
      own = { width: el.offsetWidth, height: el.offsetHeight, wide };
      if (own.width) {
        this.sizes.set(key, own);
      }
    }
    el.classList.toggle("wide", own.wide);
    return own;
  }
  private stood = new Map<string, number>();
  private had = new Map<string, { about: object | null; text: string; kept: Partial<Kept> & { side?: number } }>();
  /** Where a word was in the last picture, as long as it says the same about the same: it does not jump while the step plays. */
  private last(key: string, about: object | null = null, text = ""): Partial<Kept> & { side?: number } {
    const old = this.had.get(key);
    if (old && old.about === about && old.text === text) {
      return old.kept;
    }
    const kept = {};
    this.had.set(key, { about, text, kept });
    return kept;
  }
  /** The names of the pins that are told about, each with a line to its pin and a ring where its plug is still to come. */
  private tell(
    host: HTMLElement,
    { pins, ways }: Overlay["wires"],
    view: { width: number; height: number },
    taken: Rect[],
    size: number,
  ): void {
    const layer = host.querySelector(".pins")!;
    while (layer.children.length < pins.length) {
      layer.append(Object.assign(document.createElement("div"), { className: "pin" }));
    }
    const els = [...layer.children] as HTMLElement[];
    els.forEach((el, i) => {
      const p = pins[i];
      el.classList.toggle("on", Boolean(p));
      if (p) {
        tellIn(el, p.name);
        el.style.setProperty("--cable", p.color);
      }
    });
    if (!pins.length) {
      this.stood.clear();
    }
    const sizes = pins.map((_, i) => this.sizeOf(els[i]!, view.width));
    const px = (p: { x: number; y: number }) => ({ x: p.x * view.width, y: p.y * view.height });
    const at = placeNames(
      pins.map((p, i) => ({
        key: p.key,
        at: px(p.at),
        size: sizes[i]!,
      })),
      ways.map((w) => w.map(px)),
      taken,
      view,
      this.stood,
      size,
    );
    const n = (x: number) => x.toFixed(1);
    const d = pins
      .map((p, i) => {
        const a = px(p.at);
        const b = at.get(p.key)!;
        const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const r = (p.open ? 8 : 3) * size;
        const x = (b.x - a.x) / long;
        const y = (b.y - a.y) / long;
        els[i]!.style.left = `${b.x - sizes[i]!.width / 2}px`;
        els[i]!.style.top = `${b.y - sizes[i]!.height / 2}px`;
        return `M${n(a.x + r)} ${n(a.y)}A${n(r)} ${n(r)} 0 1 1 ${n(a.x - r)} ${n(a.y)}A${n(r)} ${n(r)} 0 1 1 ${n(a.x + r)} ${n(a.y)}M${n(a.x + x * r)} ${n(a.y + y * r)}L${n(b.x)} ${n(b.y)}`;
      })
      .join("");
    for (const p of host.querySelectorAll<SVGPathElement>(".leads path")) {
      p.setAttribute("d", d);
      p.style.strokeWidth = `${(p.classList.contains("rim") ? 6 : 2.5) * size}px`;
    }
  }
}
