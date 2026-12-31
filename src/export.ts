/** The guide where no player runs, made in the reader's own browser: a sheet to print and a film. A second player, unseen, draws the pictures. */
import type { AssemblyGuide, Joined, Row } from "./assembly-guide.js";
import type { GuideSource } from "./archive.js";
import { drawnBar, lines, type BarColors, type DrawnBar, type Page as BarPage } from "./drawn-bar.js";
import { GATHER, TOGETHER, LIT } from "./ending.js";
import { APART, brandLine, brandTop, FADE, heading, TURNS, type Ink } from "./film-opening.js";
import { ratioOf, scaled, SHAPES, type Edges, type FilmShape, type FilmSize } from "./film-size.js";
import { paper, type Paper, type PaperChapter, type PaperPage, type PaperStep, type PaperWay } from "./paper.js";
import { letter as capital, pickOne } from "./choices.js";
import { qrSvg } from "./qr.js";
import { TICK_ICON } from "./title-bar.js";
import { fill, size, words } from "./words.js";

export interface FilmOptions {
  /** mp4 if left out */
  format?: "mp4" | "webm";
  /** One of the usual sizes, by its name; `wide` if left out. `tall` keeps clear of what the apps cover. */
  shape?: FilmShape;
  /** Its own size instead. */
  width?: number;
  height?: number;
  /** Makes it with 720 pixels on the shorter side where this browser cannot encode more. */
  smaller?: boolean;
  /** The title bar; true if left out. */
  bar?: boolean;
  /** Shows the finished product with the guide's name first, where the film begins with the overview; true if left out. */
  opening?: boolean;
  /** "Powered by" and the name of this tool, in the opening and on the last page; true if left out. */
  brand?: boolean;
  /** The pages to film, with the ways the reader has taken: 0 for the overview, one more than there are steps for the end; all of them if left out. */
  steps?: number[];
  /** Is told how far it is, from 0 to 1. */
  progress?: (share: number) => void;
  signal?: AbortSignal;
}

/** A player of its own beside `player`, with its look on white paper, that nobody sees and that moves only when it is told to. */
export async function unseen<T>(
  player: AssemblyGuide,
  source: GuideSource,
  size: {
    width: number;
    height: number;
    ratio: number;
    calm: boolean;
    choices?: string;
    everyWay?: boolean;
    beyond?: Edges;
    foot?: number;
  },
  work: (twin: AssemblyGuide) => Promise<T>,
): Promise<T> {
  const host = document.createElement("div");
  const twin = document.createElement("assembly-guide");
  Object.assign(host.style, {
    position: "fixed",
    left: "0",
    top: "0",
    width: `${size.width}px`,
    height: `${size.height}px`,
    opacity: "0",
    pointerEvents: "none",
    zIndex: "-1",
  });
  host.inert = true;
  host.dataset.theme = "light";
  host.dataset.bkScope = "";
  host.setAttribute("aria-hidden", "true");
  host.addEventListener("step", (e) => e.stopPropagation());
  twin.style.minHeight = "0";
  twin.style.setProperty("--assembly-guide-stage-bg", "transparent");
  Object.assign(twin, {
    bare: true,
    lang: player.language,
    calm: size.calm,
    ratio: size.ratio,
    beyond: size.beyond ?? null,
    foot: size.foot ?? 0,
    still: size.calm,
    choices: size.choices ?? null,
    everyWay: size.everyWay ?? false,
    source,
  });
  host.append(twin);
  player.after(host);
  try {
    await twin.ready();
    return await work(twin);
  } finally {
    host.remove();
  }
}

/** Lets the page live between two pictures. A timer would nearly stop while the tab is in the background. */
export const breathe = () =>
  new Promise<void>((done) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      done();
    };
    c.port2.postMessage(null);
  });

type Pen = CanvasRenderingContext2D;
const PAPER_WHITE = "#fff";
/** What the twin shows now, with the words and arrows that lie over its picture, `left` and `top` pixels from the canvas's edges. */
function paint(twin: AssemblyGuide, pen: Pen, scale: number, ground = PAPER_WHITE, left = 0, top = 0): void {
  const stage = twin.renderRoot.querySelector<HTMLElement>(".stage")!;
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  const { beyond } = twin;
  const over = beyond ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const all = [-over.left, -over.top, width + over.left + over.right, height + over.top + over.bottom] as const;
  pen.setTransform(scale, 0, 0, scale, left, top);
  pen.fillStyle = ground;
  pen.fillRect(...all);
  const { picture, old, now } = twin.fading;
  pen.save();
  if (picture) {
    pen.globalAlpha = old;
    pen.drawImage(picture, ...all);
  }
  pen.globalAlpha = now;
  pen.drawImage(twin.picture(), ...all);
  const label = (el: HTMLElement, x: number, y: number) => {
    const css = getComputedStyle(el);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const edge = parseFloat(css.borderLeftWidth) || 0;
    const pad = parseFloat(css.paddingLeft) + edge / 2;
    const step = parseFloat(css.lineHeight) || parseFloat(css.fontSize) * 1.4;
    pen.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    pen.fillStyle = css.backgroundColor;
    pen.save();
    if (css.boxShadow !== "none") {
      Object.assign(pen, { shadowColor: "rgb(0 0 0/.25)", shadowBlur: 8 * scale, shadowOffsetY: 2 * scale });
    }
    pen.beginPath();
    pen.roundRect(x, y, w, h, Math.min(parseFloat(css.borderTopLeftRadius) || 0, h / 2));
    pen.fill();
    pen.restore();
    if (edge) {
      pen.save();
      pen.beginPath();
      pen.roundRect(x, y, w, h, Math.min(parseFloat(css.borderTopLeftRadius) || 0, h / 2));
      pen.strokeStyle = "#fff";
      pen.lineWidth = 4;
      pen.stroke();
      pen.fill();
      pen.clip();
      pen.fillStyle = css.borderLeftColor;
      pen.fillRect(x, y, edge, h);
      pen.restore();
    } // a pin's name with the colour of its cable
    const text = el.textContent!.trim();
    const all = css.whiteSpace === "nowrap" ? [text] : lines(pen, text, w - 2 * pad);
    pen.fillStyle = css.color;
    pen.textBaseline = "middle";
    all.forEach((t, i) => pen.fillText(t, x + pad + edge / 2, y + h / 2 + (i - (all.length - 1) / 2) * step));
  };
  for (const path of stage.querySelectorAll<SVGPathElement>(".arrows path")) {
    const css = getComputedStyle(path);
    Object.assign(pen, {
      strokeStyle: css.stroke,
      lineWidth: parseFloat(css.strokeWidth),
      lineJoin: "round",
      lineCap: "round",
    });
    pen.stroke(new Path2D(path.getAttribute("d") ?? ""));
  }
  pen.lineCap = "butt";
  for (const mark of stage.querySelectorAll<HTMLElement>(".mark.on")) {
    const word = mark.firstElementChild as HTMLElement;
    const x = mark.offsetLeft;
    const y = mark.offsetTop;
    const ink = getComputedStyle(word).backgroundColor;
    const [toX, toY] = mark.dataset.to!.split(" ").map(Number);
    pen.strokeStyle = ink;
    pen.lineWidth = 1.5;
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(x + toX!, y + toY!);
    pen.stroke();
    pen.beginPath();
    pen.arc(x, y, 6.5, 0, 7);
    pen.fillStyle = "#fff";
    pen.fill();
    pen.beginPath();
    pen.arc(x, y, 4.5, 0, 7);
    pen.fillStyle = ink;
    pen.fill();
    label(word, x + word.offsetLeft, y + word.offsetTop);
  }
  for (const el of stage.querySelectorAll<HTMLElement>(".pin.on,.badge.on,.doing.on,.tally.on")) {
    label(el, el.offsetLeft - (el.classList.contains("tally") ? el.offsetWidth / 2 : 0), el.offsetTop);
  }
  pen.restore();
}
const canvas = (width: number, height: number) => {
  const el = Object.assign(document.createElement("canvas"), { width, height });
  const pen = el.getContext("2d", { willReadFrequently: true });
  if (!pen) {
    throw new Error("no canvas");
  }
  return { el, pen };
};
const copied = (from: HTMLCanvasElement) => {
  const { el, pen } = canvas(from.width, from.height);
  pen.drawImage(from, 0, 0);
  return el;
};
/** Lays a picture over what is drawn, pixel on pixel; seen through where `there` is less than 1. */
const over = (pen: Pen, picture: HTMLCanvasElement, there: number) => {
  pen.save();
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.globalAlpha = Math.max(0, there);
  pen.drawImage(picture, 0, 0);
  pen.restore();
};
export const go = async (twin: AssemblyGuide, step: number) => {
  twin.step = step;
  await twin.updateComplete;
};

/** The colours of the player's title bar, as the twin has them. */
function barColors(twin: AssemblyGuide): BarColors {
  const own = (token: string) => twin.color(`--bk-${token}`);
  return {
    ground: PAPER_WHITE,
    ink: own("text-heading"),
    pill: own("accent-solid"),
    onPill: own("on-accent"),
    done: `color-mix(in srgb, ${own("accent-solid")} 45%, white)`,
    now: own("accent-solid"),
    next: own("track"),
  };
}
/** What the bar says of a page. The first has the name of the whole. */
const barPage = (twin: AssemblyGuide, page: number): BarPage => {
  const { number, count, title, above, stops } = twin.top(page);
  return { number, count, stops, title: page ? title : twin.about(page).title, ...(above && { above: above.text }) };
};
/** The title bar for pictures of this size, with room for the longest title of the pages that are drawn. */
function barFor(
  twin: AssemblyGuide,
  pen: Pen,
  width: number,
  height: number,
  pages: number[],
  { left, right, top } = { left: 0, right: 0, top: 0 },
): DrawnBar {
  const own = pages.map((page) => barPage(twin, page));
  const family = getComputedStyle(twin).fontFamily;
  const colors = barColors(twin);
  const bar = (unit: number) => drawnBar(pen, own, { width, unit, family, colors, left, top });
  // Very long titles in a small picture are written smaller, so that the model keeps most of the room.
  let unit = Math.min(left + width + right, height) / 100;
  let made = bar(unit);
  while (made.height - top > height * 0.35 && unit > 1) {
    unit *= 0.9;
    made = bar(unit);
  }
  return made;
}

/** How a picture for paper is taken. */
const SHOT = { width: 560, height: 420, ratio: 2, calm: true };
/** Draws the given moments of a page one after the other, each with its words and arrows. */
async function moments(twin: AssemblyGuide, shares: number[], pen: Pen, taken: (i: number) => void): Promise<void> {
  for (const [i, share] of shares.entries()) {
    twin.seek(share);
    twin.advance(0);
    paint(twin, pen, SHOT.ratio);
    taken(i);
    await breathe();
  }
}
const columns = (count: number) => (count === 4 ? 2 : Math.min(3, count));
const letter = (i: number) => String.fromCharCode(97 + i);

type Page = ReturnType<AssemblyGuide["about"]>;
export const everyPage = (twin: AssemblyGuide) => Array.from({ length: twin.count + 2 }, (_, i) => i);

/** Pixels between the pictures of a page that stand side by side, and how large each is beside others. */
const SEAM = 12;
const BESIDE = 0.7;
/** The moments of a page in one picture, side by side under the title bar. `one` is the canvas they are drawn on first. */
async function together(
  twin: AssemblyGuide,
  step: number,
  { shares }: Page,
  one: ReturnType<typeof canvas>,
): Promise<HTMLCanvasElement> {
  const page = barPage(twin, step);
  const across = columns(shares.length);
  const down = Math.ceil(shares.length / across);
  const size = across > 1 ? BESIDE : 1;
  const w = Math.round(one.el.width * size);
  const h = Math.round(one.el.height * size);
  const width = across * (w + SEAM) - SEAM;
  // Every picture is shown as wide as the page it is on, so the bar's sizes go by the width.
  const look = { width, unit: width / 170, family: getComputedStyle(twin).fontFamily, colors: barColors(twin) };
  const bar = drawnBar(one.pen, [page], look);
  const { el, pen } = canvas(width, bar.height + down * (h + SEAM) - SEAM);

  pen.fillStyle = "#e4e4ea";
  pen.fillRect(0, 0, el.width, el.height);
  bar.paint(pen, page);
  const cell = (i: number) => {
    const x = (i % across) * (w + SEAM);
    const y = bar.height + Math.floor(i / across) * (h + SEAM);
    pen.fillStyle = PAPER_WHITE;
    pen.fillRect(x, y, w, h);
    return { x, y };
  };
  await moments(twin, shares, one.pen, (i) => {
    const { x, y } = cell(i);
    pen.drawImage(one.el, x, y, w, h);
    if (shares.length === 1) {
      return;
    }
    Object.assign(pen, { font: `600 28px ${look.family}`, fillStyle: "#5c5c66", textBaseline: "top" });
    pen.fillText(letter(i), x + 16, y + 12);
  });
  // Cells that the last row does not fill are paper too.
  for (let i = shares.length; i < across * down; i++) {
    cell(i);
  }
  return el;
}

/** Paper is for every reader: the parts of all ways lie on its first page. */
const everyWay = { ...SHOT, everyWay: true };
/** What the sheet says; with `pictures`, one picture for each page, the sheet's pictures of the page side by side. */
export function pages(
  player: AssemblyGuide,
  source: GuideSource,
  pictures: boolean,
  chapter: number | null = null,
): Promise<Paper<string | null>> {
  return unseen(player, source, everyWay, (twin) => {
    const one = canvas(SHOT.width * SHOT.ratio, SHOT.height * SHOT.ratio);
    return paper(
      twin,
      source.guide,
      async (step, about) => (pictures ? (await together(twin, step, about, one)).toDataURL("image/jpeg", 0.88) : null),
      chapter,
    );
  });
}

const PAPER = `@page{size:A4;margin:14mm 13mm 16mm;@bottom-right{content:counter(page) " / " counter(pages);font:8pt system-ui,sans-serif;color:#777}}*{box-sizing:border-box}body{margin:0 auto;max-width:184mm;font:10.5pt/1.45 var(--font,system-ui),sans-serif;color:#1b1b1f;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{font-size:25pt;line-height:1.15;margin:0 0 2mm}h2{font-size:14pt;line-height:1.25;margin:0}h3{font-size:10pt;margin:5mm 0 1.5mm;color:#5c5c66;break-after:avoid}p{margin:0;white-space:pre-line}img{display:block;width:100%}
.whole{break-after:page}.whole .shots{width:125mm;margin:3mm auto 0}.whole figure{border:0}.lists{columns:2;column-gap:10mm;margin-top:6mm}.lists h3:first-child{margin-top:0}
ul{list-style:none;margin:0;padding:0}li{display:flex;align-items:center;gap:2.5mm;padding:1mm 0;break-inside:avoid}li b{margin-left:auto;font-weight:600}
.box{width:4mm;height:4mm;border:.35mm solid #777;border-radius:.8mm;flex:none}img.part{width:12mm;height:12mm;border-radius:1.5mm;background:#ececef;flex:none}.parts{display:flex;flex-wrap:wrap;gap:2mm 5mm;margin-top:2mm}.parts li{padding:0}
section{break-inside:avoid;border-top:.3mm solid #d5d5db;padding:5mm 0 6mm}.head{display:grid;grid-template-columns:auto 1fr;column-gap:4mm;align-items:start}.head p{margin-top:1mm}
.number{display:flex;justify-content:center;align-items:center;gap:.28em;box-sizing:border-box;height:6.2mm;min-width:calc(var(--digits)*2ch + 2.7em);padding:0 .78em;border-radius:9em;background:var(--accent);color:var(--on-accent);font-size:12pt;font-weight:500;font-variant-numeric:tabular-nums lining-nums;line-height:1;white-space:nowrap}
.number b{font-weight:700}.number i{font-style:normal;opacity:.7}
.note{margin-top:1.5mm;padding-left:3mm;border-left:.8mm solid #9a9aa5}.note.warning{border-color:#d97706}
.shots{display:grid;gap:3mm;margin-top:3mm}figure{margin:0;position:relative;border:.25mm solid #e4e4ea;border-radius:2mm;overflow:hidden}.wiring{border-collapse:collapse;margin-top:2mm;break-inside:avoid}.wiring th{text-align:left;font-weight:500;font-size:8.5pt;color:#5c5c66}.wiring :is(th,td){padding:.6mm 4mm .6mm 0;border-bottom:.2mm solid #d5d5db}.wiring td:last-child{white-space:nowrap;padding-right:0}.wiring i,.cable{display:inline-block;width:7mm;height:2mm;border-radius:1mm;border:.2mm solid #555;margin-right:1.5mm}.cable{width:12mm;margin:0;flex:none}
.tag{display:inline-block;margin-left:2mm;padding:0 1.5mm;border:.3mm solid #b9b9c2;border-radius:1mm;font-size:9pt;font-weight:600;line-height:1.5;color:#5c5c66;vertical-align:.4mm}.tick svg{width:1.1em;height:1.1em;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.pick{margin-top:2.5mm;break-inside:avoid}.pick>p{font-weight:600}.pick>div{display:grid;grid-template-columns:1fr 1fr;gap:2mm 10mm;margin-top:1mm}.pick li{padding:.6mm 0}
.name{display:flex;align-items:center;gap:2.5mm;font-size:12pt;font-weight:600;line-height:1.25;break-after:avoid}.pick .name{font-size:10.5pt}.letter{flex:none;display:grid;place-items:center;box-sizing:border-box;width:7mm;height:7mm;border:.5mm solid var(--accent);border-radius:50%;color:var(--accent);font-weight:700;font-size:11pt;line-height:1}.pick .letter{width:5.5mm;height:5.5mm;font-size:9pt;border-width:.35mm}
.long{break-inside:auto}.long .head{break-after:avoid}.ways{margin-top:4mm}.way+.way{margin-top:6mm}.name,.way>p{break-inside:avoid;break-after:avoid}.ways.two{display:grid;grid-template-columns:1fr 1fr}.two .way{padding-right:5mm}.two .way+.way{margin:0;padding:0 0 0 5mm;border-left:.3mm solid #d5d5db}.ways .shots{gap:2mm}.ways:not(.two) figure:only-child{width:90mm}.two figure{border:0;border-radius:0}.two figure span{left:0;top:0}.last{width:140mm;margin:0 auto}.last figure{border:0}
.sub{margin-top:3mm;break-inside:avoid}.sub h4{margin:0;font-size:11pt;line-height:1.3}.sub h4 b{margin-right:1.5mm;color:var(--accent)}.way>p,.sub>p{margin-top:.8mm}.two .parts{gap:1mm 4mm}.two img.part{width:9mm;height:9mm}
.chapter{break-before:page}.chapter.alone{break-before:auto}.top{display:flex;justify-content:space-between;align-items:flex-start;gap:6mm}.over{margin-bottom:1mm;color:#5c5c66}.lay{display:grid;grid-template-columns:1fr 62mm;gap:6mm;align-items:start;margin-top:3mm}.lay figure{border:0}.lay h3:first-child{margin-top:0}.builds{border-radius:2mm;background:#ececef}.chapter .lists,.picks{margin:0 0 6mm}
.contents{margin:0;padding:0}.contents li{padding:0;border-bottom:.2mm solid #e4e4ea}.contents a{flex:1;display:flex;align-items:center;gap:3mm;padding:1mm 0;color:inherit;text-decoration:none}.contents .tag{margin-left:0}.contents small{margin-left:auto;font-size:9pt;color:#5c5c66}.contents i{min-width:7mm;text-align:right;font-style:normal;font-weight:600}.contents i:empty{display:none}
figure span{position:absolute;left:2mm;top:1.5mm;font-weight:600;color:#5c5c66}`;
const safe = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** The step's number as in the player; it is read out as "3 / 6". */
const numbered = (number: string | number, count: number) =>
  `<div class="number"><b>${number}</b><i>/</i><span>${count}</span></div>`;
type Look = (r: Row) => string;
/** The cables as a table: which pin to which, and the colour as a word. */
const wiring = (all: Joined[], w: ReturnType<typeof words>, heading = false) =>
  all.length
    ? `${heading ? `<h3>${w.wiring}</h3>` : ""}<table class="wiring"><tr><th>${w.from}</th><th>${w.to}</th><th>${w.color}</th></tr>${all.map((j) => `<tr><td>${safe(j.from)}</td><td>${safe(j.to)}</td><td><i style="background:${j.hex}"></i>${safe(j.color)}</td></tr>`).join("")}</table>`
    : "";
const rows = (all: Row[], look: Look) =>
  `<ul>${all.map((r) => `<li><span class="box"></span>${look(r)}${safe(r.name)}${r.count > 1 ? `<b>× ${r.count}</b>` : ""}</li>`).join("")}</ul>`;

/** The code that opens the guide on a phone, with its line; nothing without an address of the web. */
function code(link: string | null, line: string): string {
  if (!link || !URL.canParse(link, document.baseURI)) {
    return "";
  }
  const url = new URL(link, document.baseURI);
  if (!/^https?:$/.test(url.protocol)) {
    return "";
  }
  const { svg, size } = qrSvg(url.href);
  return `<a class="scan" href="${safe(url.href)}" style="flex:none;width:${Math.max(size, 34)}mm;text-align:center;text-decoration:none;color:#5c5c66;font-size:8.5pt;line-height:1.3">${svg.replace("<svg ", '<svg style="display:block;margin:0 auto 1mm" ')}${safe(line)}</a>`;
}

/** The pictures of a page as they are drawn, one for each moment. Beside another way there is less room: what is white around the product goes. */
async function shots(
  twin: AssemblyGuide,
  shares: number[],
  one: ReturnType<typeof canvas>,
  close: boolean,
): Promise<string[]> {
  const all: ReturnType<typeof canvas>[] = [];
  await moments(twin, shares, one.pen, () => {
    const own = canvas(one.el.width, one.el.height);
    own.pen.drawImage(one.el, 0, 0);
    all.push(own);
  });
  const jpeg = (el: HTMLCanvasElement) => el.toDataURL("image/jpeg", 0.88);
  if (!close) {
    return all.map(({ el }) => jpeg(el));
  }
  const { width, height } = one.el;
  const step = 4;
  const white = 236;
  let left = width;
  let right = 0;
  let top = height;
  let bottom = 0;
  for (const { pen } of all) {
    const { data } = pen.getImageData(0, 0, width, height);
    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        if (data[4 * (y * width + x) + 1]! < white) {
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
      }
    }
  }
  if (left >= right || top >= bottom) {
    return all.map(({ el }) => jpeg(el));
  }
  const edge = 24;
  const x = Math.max(0, left - edge);
  const y = Math.max(0, top - edge);
  const w = Math.min(width, right + edge) - x;
  const h = Math.min(height, bottom + edge) - y;
  return all.map(({ el }) => {
    const cut = canvas(w, h);
    cut.pen.drawImage(el, -x, -y);
    return jpeg(cut.el);
  });
}

/** The address of a chapter in a guide at this address. */
const toChapter = (link: string | null, no: number) => {
  if (!link || !URL.canParse(link, document.baseURI)) {
    return null;
  }
  const url = new URL(link, document.baseURI);
  url.hash = `chapter-${no}`;
  return url.href;
};
/** A text in the quotes of a style sheet. */
const quoted = (s: string) => `"${s.replace(/["\\<\n]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`;

/** A page to print: everything to lay out, then the steps, each with a picture where a move begins, its arrow, and one of the end. */
export function sheet(player: AssemblyGuide, source: GuideSource, alone: number | null = null): Promise<string> {
  const w = words(player.language);
  return unseen(player, source, everyWay, async (twin) => {
    const one = canvas(SHOT.width * SHOT.ratio, SHOT.height * SHOT.ratio);
    const drawn = new Map<string, string>();
    const portrait = (id: string) => {
      if (!drawn.has(id)) {
        drawn.set(id, twin.portrait(id, 160));
      }
      return `<img class="part" src="${drawn.get(id)}" alt="">`;
    };
    const look: Look = ({ ids: [id], color }) =>
      id !== undefined ? portrait(id) : color ? `<i class="cable" style="background:${color}"></i>` : "";
    // The small pictures of a page's parts are taken while the player has them, before it goes on to other ways.
    const guide = await paper(
      twin,
      source.guide,
      async (step, about, beside) => {
        if (!step) {
          for (const way of twin.asked().flatMap((c) => c.ways)) {
            way.parts.forEach((p) => portrait(p.id));
          }
        }
        const chapter = twin.markOf(step) === "start" ? twin.chapter : null;
        if (chapter !== null) {
          for (const way of twin.asked(chapter - 1).flatMap((c) => c.ways)) {
            way.parts.forEach((p) => portrait(p.id));
          }
        }
        about.parts.forEach(look);
        return shots(twin, about.shares, one, beside);
      },
      alone,
    );
    type Told = PaperPage<string[]>;
    type Chapter = PaperChapter<string[]>;
    const { whole, end, chapters } = guide;

    const pictures = ({ pictures: all, wiring: cables }: Told, narrow = false) => {
      const across = cables.length || narrow ? Math.min(2, all.length) : columns(all.length);
      return `<div class="shots" style="grid-template-columns:repeat(${across},1fr)${all.length === 4 && !cables.length && !narrow ? ";max-width:130mm" : ""}">${all.map((src, i) => `<figure><img src="${src}" alt="">${all.length > 1 ? `<span>${letter(i)}</span>` : ""}</figure>`).join("")}</div>`;
    };
    const text = (s: string) => (s ? `<p>${safe(s)}</p>` : "");
    const told = (s: Told) =>
      [
        text(s.text),
        s.parts.length
          ? `<ul class="parts" aria-label="${safe(w.sheetParts)}">${s.parts.map((r) => `<li>${look(r)}${safe(r.name)}${r.count > 1 ? ` × ${r.count}` : ""}</li>`).join("")}</ul>`
          : "",
        ...s.notes.map((n) => `<p class="note ${n.warning ? "warning" : ""}">${safe(n.text)}</p>`),
        wiring(s.wiring, w),
      ].join("");
    const section = (number: string, head: string, below: string, kind = "") =>
      `<section${kind}><div class="head">${number}<div>${head}</div></div>${below}</section>`;
    const tag = (s: string) => `<span class="tag">${safe(s)}</span>`;
    const only = (s: Told) => (s.only.length ? ` ${tag(fill(w.onlyWith, s.only.join(", ")))}` : "");
    const name = (letter: string, title: string) =>
      `<div class="name"><span class="letter">${letter}</span>${safe(title)}</div>`;

    /** What is to choose, with what each way needs. */
    const chosen = (choices: typeof guide.choices) =>
      choices
        .map(
          (c) =>
            `<div class="pick"><p>${safe(c.title)}${c.yesNo ? ` ${tag(w.optional)}` : ""}</p><div>${c.ways
              .filter((way) => !way.out || way.parts.length || way.supplies.length)
              .map(
                (way, i, own) =>
                  `<div>${own.length === 1 && c.yesNo ? "" : name(capital(i), way.out ? fill(w.without, c.ways[0]!.title) : way.title)}${rows(
                    [
                      ...way.parts.map((p) => ({ name: p.name, ids: [p.id], count: 1 })),
                      ...way.supplies.map((s) => ({ name: s, ids: [], count: 1 })),
                    ],
                    look,
                  )}</div>`,
              )
              .join("")}</div></div>`,
        )
        .join("");
    const picks = chosen(guide.choices);
    const top = `<h1>${safe(whole.title)}</h1><p>${safe(whole.text)}</p>`;
    const scan = code(player.link, w.scan);
    const optional = (c: Chapter) => `${c.optional ? tag(w.optional) : ""}${only(c)}`;
    /** The page numbers are written in by whoever knows them, see `publish.ts`. */
    const contents = chapters.length
      ? `<h3>${w.chapters}</h3><ul class="contents">${chapters.map((c) => `<li><a href="#chapter-${c.no}"><img class="part" src="${c.builds}" alt=""><b style="margin:0">${c.no} ${safe(c.title)}</b>${optional(c)}<small>${safe(size({ steps: c.places.length, parts: c.brings }, w))}</small><i data-page="chapter-${c.no}"></i></a></li>`).join("")}</ul>`
      : "";
    const parts =
      alone !== null
        ? []
        : [
            `<div class="whole">${scan ? `<div class="top"><div>${top}</div>${scan}</div>` : top}${pictures(whole)}${contents}<div class="lists"><h3>${w.all}</h3>${rows(whole.parts, look)}${whole.supplies.length ? `<h3>${w.supplies}</h3>${rows(whole.supplies, look)}` : ""}${wiring(whole.wiring, w, true)}</div>${picks ? `<h3>${w.yours}</h3>${picks}` : ""}</div>`,
          ];

    const wayOf = (way: PaperWay<string[]>, narrow: boolean) =>
      `<div class="way">${name(way.letter, way.title)}${text(way.text)}${
        way.steps
          .map(
            (s: PaperStep<string[]>) =>
              `<div class="sub"><h4>${way.steps.length > 1 ? `<b>${s.number}</b>` : ""}${safe(s.title)}${only(s)}</h4>${told(s)}${pictures(s, narrow)}</div>`,
          )
          .join("") || text(w.noStep)
      }</div>`;
    const steps = (places: typeof guide.places) =>
      places.forEach((place, i) => {
        const count = places.length;
        if ("steps" in place) {
          for (const s of place.steps) {
            parts.push(
              section(
                numbered(s.number, count),
                `<h2>${safe(s.title)}${place.optional ? tag(w.optional) : ""}${only(s)}</h2>${told(s)}`,
                pictures(s),
              ),
            );
          }
        } else {
          parts.push(
            section(
              numbered(place.no, count),
              `<h2>${safe(place.title)}</h2>${text(place.text)}<p>${pickOne(place.ways, places[i + 1]?.no ?? null, w, (s) => `<b>${s}</b>`)}</p>`,
              `<div class="ways ${place.beside ? "two" : ""}">${place.ways.map((way) => wayOf(way, place.beside)).join("")}</div>`,
              place.beside ? "" : ` class="long"`,
            ),
          );
        }
      });
    steps(guide.places);
    for (const c of chapters) {
      const scan = code(toChapter(player.link, c.no), w.scan);
      const head = `<div><p class="over">${alone === null ? "" : `${safe(whole.title)} · `}${fill(w.chapterOf, c.no, guide.count)} ${optional(c)}</p><h1>${safe(c.title)}</h1>${text(c.text)}</div>`;
      parts.push(
        `<div class="chapter${alone === null ? "" : " alone"}" id="chapter-${c.no}" style="page:chapter-${c.no}"><div class="top">${head}${scan}</div><div class="lay">${pictures(c)}<div><h3>${w.youBuild}</h3><img class="builds" src="${c.builds}" alt=""></div></div>${c.parts.length ? `<h3>${w.chapterParts}</h3><div class="lists">${rows(c.parts, look)}</div>` : ""}${c.choices.length ? `<h3>${w.yours}</h3><div class="picks">${chosen(c.choices)}</div>` : ""}`,
      );
      steps(c.places);
      parts.push("</div>");
    }
    const running = chapters
      .map(
        (c) =>
          `@page chapter-${c.no}{@top-left{content:${quoted(`${fill(w.chapter, c.no)} · ${c.title}`)};font:8pt system-ui,sans-serif;color:#777}}`,
      )
      .join("");
    if (alone === null) {
      parts.push(
        section(
          `<div class="number tick"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="${TICK_ICON}"/></svg></div>`,
          `<h2>${safe(end.title)}</h2>${text(end.text)}`,
          `<div class="last">${pictures(end)}</div>`,
        ),
      );
    }

    const all = [guide.places, ...chapters.map((c) => c.places)];
    const widest = Math.max(
      ...all.map((places) => String(places.length).length),
      ...all
        .flat()
        .flatMap((place) =>
          "steps" in place ? place.steps.map((s) => s.number.length - (s.number.includes(".") ? 0.5 : 0)) : [],
        ),
    );
    return `<!doctype html><html lang="${safe(player.language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe([whole.title, ...(alone === null ? [] : chapters.map((c) => c.title))].join(": "))}</title><style>:root{--accent:${twin.color("--bk-accent-solid")};--on-accent:${twin.color("--bk-on-accent")};--digits:${widest}}${PAPER}${running}</style></head><body>${parts.join("\n")}</body></html>\n`;
  });
}

/** Opens the browser's print dialog with a page; it prints it or saves it as a PDF. */
export async function print(page: string): Promise<void> {
  const frame = document.createElement("iframe");
  Object.assign(frame.style, { position: "fixed", width: "0", height: "0", border: "0", visibility: "hidden" });
  frame.srcdoc = page;
  await new Promise((done) => {
    frame.addEventListener("load", done, { once: true });
    document.body.append(frame);
  });
  const view = frame.contentWindow!;
  view.addEventListener("afterprint", () => frame.remove(), { once: true });
  view.focus();
  view.print();
}

const FPS = 25;
/** How many pictures the last one of a page stands for. */
const HOLD = 23;
/** From 0 at `from` to 1 after `lasts`, gently. */
const eased = (time: number, from: number, lasts: number) => {
  const x = Math.min(1, Math.max(0, (time - from) / lasts));
  return x * x * (3 - 2 * x);
};
/** The finished product, before anything is added to it, and the moment when all its parts lie on the table. */
const FINISHED_AT = TOGETHER + LIT;
/** What is seen at a moment of the opening. The way back to the table is the way the parts come at the end. */
const openingAt = (time: number) => {
  const apart = Math.max(0, (time - TURNS) / APART);
  return {
    time: apart ? TOGETHER + (GATHER.from - TOGETHER) * Math.min(1, apart) : FINISHED_AT,
    turn: (2 * time) / TURNS - 1,
    away: eased(time, TURNS, APART),
    cables: 1 - eased(time, TURNS - FADE, FADE),
    words: 1 - eased(time, TURNS - FADE / 2, FADE),
    brand: eased(time, 0.2, FADE) * (1 - eased(time, TURNS - FADE / 2, FADE)),
    bar: eased(time, TURNS + APART - FADE, FADE),
  };
};
/** Every picture is drawn for its own moment, so the film runs evenly however slow the computer is. */
export async function film(
  player: AssemblyGuide,
  source: GuideSource,
  {
    format = "mp4",
    shape = "wide",
    width,
    height,
    smaller,
    bar: titled = true,
    opening = true,
    brand: branded = true,
    steps,
    progress,
    signal,
  }: FilmOptions = {},
): Promise<Blob> {
  const { BufferTarget, CanvasSource, getFirstEncodableVideoCodec, Mp4OutputFormat, Output, WebMOutputFormat } =
    await import("mediabunny");
  const encoder = async (of: FilmSize) => {
    const { width, height } = of;
    const bitrate = Math.round(width * height * 4.5);
    const codecs = format === "webm" ? (["vp9", "av1", "vp8"] as const) : (["avc", "vp9", "av1"] as const);
    const codec = await getFirstEncodableVideoCodec([...codecs], { width, height, bitrate });
    return codec && { of, codec, bitrate };
  };
  const own = SHAPES[shape];
  const asked = scaled(width || height ? { width: width ?? own.width, height: height ?? own.height } : own);
  const ratio = ratioOf(asked);
  const found = (await encoder(asked)) ?? (smaller && ratio > 1 ? await encoder(scaled(asked, 1 / ratio)) : null);
  if (!found) {
    throw new Error(words(player.language).noFilm);
  }
  const { of, codec, bitrate } = found;
  const { covered = { top: 0, right: 0, bottom: 0, left: 0 } } = of;
  const scale = ratioOf(of);
  /** Pixels of the page that fill as many of the film; the canvas cuts off what is left of the last one. */
  const laid = (pixels: number) => Math.ceil(pixels / scale - 1e-6);
  const beyond = {
    top: laid(covered.top),
    right: laid(covered.right),
    bottom: laid(covered.bottom),
    left: laid(covered.left),
  };
  const wide = of.width - covered.left - covered.right;
  const picture = { ...of, covered };
  const w = words(player.language);
  /** The model stays above the brand line; without one it has that room too. */
  const strip = branded ? brandTop(picture) : of.height - covered.bottom;
  const foot = laid(of.height - covered.bottom - strip);
  const size = { width: laid(wide), height: laid(of.height), ratio: scale, calm: false, beyond, foot };
  return unseen(player, source, { ...size, choices: player.ways.join() }, async (twin) => {
    const { el, pen } = canvas(of.width, of.height);
    const target = new BufferTarget();
    const container = format === "webm" ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: "in-memory" });
    const output = new Output({ format: container, target });
    const video = new CanvasSource(el, { codec, bitrate, keyFrameInterval: 2 });
    output.addVideoTrack(video, { frameRate: FPS });
    await output.start();
    const pages = steps ?? everyPage(twin);
    const bar = titled ? barFor(twin, pen, wide, of.height, pages, covered) : null;
    const ground = twin.color("--bk-layer-sunken-bg");
    const top = bar?.height ?? covered.top;
    // The picture goes on under the title bar, which is not there yet in the opening. Whole pixels keep it sharp.
    beyond.top = laid(top);
    while (Math.abs(((beyond.top * scale) % 1) - 0.5) < 0.499 && beyond.top * scale < top + 20) {
      beyond.top++;
    }
    twin.parentElement!.style.height = `${laid(of.height - covered.bottom - top)}px`;
    twin.resized();
    let count = 0;
    const add = () => video.add(count++ / FPS, 1 / FPS);
    const ink: Ink = {
      family: getComputedStyle(twin).fontFamily,
      strong: twin.color("--bk-text-heading"),
      muted: twin.color("--bk-text-muted"),
    };
    const brand = branded ? brandLine(picture, ink, w.poweredBy) : null;
    const opens = opening && pages[0] === 0;
    const parts = pages.length + Number(opens);
    /** The last picture of the opening. The first page comes out of it, should anything differ. */
    let before: HTMLCanvasElement | null = null;
    const open = async () => {
      await go(twin, twin.count + 1);
      twin.settle();
      const name = heading(pen, picture, ink, {
        title: twin.about(0).title,
        count: twin.steps === 1 ? w.oneStep : fill(w.someSteps, twin.steps),
        below: strip,
      });
      const room = {
        left: (name.room.left - covered.left) / scale,
        top: (name.room.top - top) / scale,
        right: (name.room.right - covered.left) / scale,
        bottom: (name.room.bottom - top) / scale,
      };
      const first = bar && canvas(of.width, top);
      if (first) {
        bar.paint(first.pen, barPage(twin, 0));
      }
      const all = Math.round((TURNS + APART) * FPS);
      for (let i = 0; i <= all; i++) {
        signal?.throwIfAborted();
        const now = openingAt(i / FPS);
        twin.opening(now.time, { room, beside: name.beside, turn: now.turn, away: now.away, cables: now.cables });
        paint(twin, pen, scale, ground, covered.left, top);
        name.paint(pen, now.words);
        brand?.paint(pen, now.brand);
        if (first) {
          over(pen, first.el, now.bar);
        }
        await add();
        await breathe();
        progress?.(i / all / parts);
      }
      before = copied(el);
    };
    try {
      if (opens) {
        await open();
      }
      for (const [i, step] of pages.entries()) {
        await go(twin, step);
        if (!i) {
          twin.settle(); // the film begins with its own first page, not on the way to it
        }
        const own = barPage(twin, step);
        let moves = true;
        while (moves) {
          signal?.throwIfAborted();
          moves = twin.advance(1 / FPS);
          paint(twin, pen, scale, ground, covered.left, top);
          bar?.paint(pen, own);
          if (step > twin.count) {
            brand?.paint(pen, eased(twin.seconds, TOGETHER, FADE));
          }
          const now = before && copied(el);
          // The last picture stands for a moment: it is written again and again, for the apps want the same time for each.
          const times = moves ? 1 : step && !twin.markOf(step) ? HOLD : 2 * HOLD;
          for (let k = 0; k < times; k++) {
            if (now) {
              over(pen, now, 1);
              over(pen, before!, 1 - (k + 1) / (FADE * FPS));
            }
            await add();
          }
          before = null;
          await breathe();
          progress?.((i + Number(opens) + twin.share) / parts);
        }
      }
      await output.finalize();
      progress?.(1);
      return new Blob([target.buffer!], { type: format === "webm" ? "video/webm" : "video/mp4" });
    } catch (e) {
      await output.cancel().catch(() => {});
      throw e;
    }
  });
}
