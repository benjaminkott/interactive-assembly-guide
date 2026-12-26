/**
 * Draws the pictures of a print file's guide from the file alone, the way Bambu Studio's source loads and lays them out:
 *   node scripts/bambu-preview.ts <file.3mf> <folder> [width]x[height] ...
 * One sheet a step and window size, panels included, and a line for every label that lies on what it is about or under a
 * panel. It stands in for Bambu Studio, it does not run it.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { deflateSync, crc32 } from "node:zlib";
import { strFromU8, unzipSync } from "fflate";
import { chromium } from "@playwright/test";

type Rgba = [r: number, g: number, b: number, a: number];
type Pair = [x: number, y: number];
/** A volume of an object, as a note names it: its object and its place in it. */
type Bound = [object: number, volume: number][];
/** What is read of the files that src/bambu.ts writes. */
interface Keyframe {
  name: string;
  camera_zoom: number;
  view_matrix: number[];
  volume_transformations: { object_id: number; volume_idx: number; transformation: number[] }[];
  assembly_note: {
    arrow_svgs: {
      svg_name: keyof typeof SIGNS;
      color: Rgba;
      label_size: Pair;
      rays: { bound_volumes: Bound; arrow_start_offset: Pair; arrow_end_offset: Pair }[];
    }[];
    plain_arrows: { bound_volumes: Bound; color: Rgba; arrow_start_offset: Pair; arrow_end_offset: Pair }[];
    circle_notes: { bound_volumes: Bound; color: Rgba; pos_offset: Pair; size: Pair }[];
    text_labels: {
      bound_volumes: Bound;
      color: Rgba;
      background_color: Rgba;
      pos_offset: Pair;
      size: Pair;
      text: string;
    }[];
  };
}
interface AssemblySteps {
  camera_ref_viewport_w: number;
  camera_ref_viewport_h: number;
  items: { step: number; name: string; children: { object_idx: number }[]; keyframes: Keyframe[] }[];
}

const [file, folder, ...sizes] = process.argv.slice(2);
const files = unzipSync(readFileSync(file));
const text = (n: string) => strFromU8(files[n]);
const settings = text("Metadata/model_settings.config");
const model: { nodes: { nodes: { volume: string }[] }[] } = JSON.parse(text("Metadata/assembly_model.json"));
const guide: AssemblySteps = JSON.parse(text("Metadata/assembly_step.json"));
const project: { filament_colour: string[] } = JSON.parse(text("Metadata/project_settings.config"));
const meshes = new Map(
  Object.keys(files)
    .filter((n) => /Objects\/.*\.model$/.test(n))
    .flatMap((n) =>
      [...text(n).matchAll(/<object(?=\s)[^>]*?\sid="(\d+)"[\s\S]*?<\/object>/g)].map((m): [string, string] => [
        m[1],
        m[0],
      ]),
    ),
);
const at = (t: string, k: string) => Number(new RegExp(`\\s${k}="([^"]*)"`).exec(t)![1]);
const volumes = model.nodes.map((n) =>
  n.nodes.map((leaf) => {
    const part = new RegExp(`<part id="(\\d+)"[^>]*uuid="${leaf.volume}"[\\s\\S]*?</part>`).exec(settings)!;
    const xml = meshes.get(part[1])!;
    const own = settings.slice(settings.lastIndexOf("<object ", part.index), part.index);
    const extruder = /key="extruder" value="(\d+)"/;
    const p = [...xml.matchAll(/<vertex\s[^>]*?\/>/g)].map(([v]) => [at(v, "x"), at(v, "y"), at(v, "z")]);
    const low = [0, 1, 2].map((i) => p.reduce((a, q) => Math.min(a, q[i]), Infinity));
    const high = [0, 1, 2].map((i) => p.reduce((a, q) => Math.max(a, q[i]), -Infinity));
    const mid = low.map((x, i) => (x + high[i]) / 2);
    const slot = Number((extruder.exec(part[0]) ?? extruder.exec(own))?.[1] ?? 1);
    const hex = project.filament_colour[slot - 1].slice(1);
    return {
      points: p.map((q) => q.map((x, i) => x - mid[i])),
      half: high.map((x, i) => x - mid[i]),
      faces: [...xml.matchAll(/<triangle\s[^>]*?\/>/g)].map(([t]) => [at(t, "v1"), at(t, "v2"), at(t, "v3")]),
      colour: [0, 2, 4].map((i) => 25 + 0.9 * parseInt(hex.slice(i, i + 2), 16)),
    };
  }),
);
const put = (m: number[], v: number[]) =>
  [0, 4, 8].map((r) => m[r] * v[0] + m[r + 1] * v[1] + m[r + 2] * v[2] + m[r + 3]);

function png(w: number, h: number, pixels: Buffer) {
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) {
    pixels.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const chunk = (t: string, d: Buffer) => {
    const b = Buffer.alloc(d.length + 12);
    b.writeUInt32BE(d.length);
    b.write(t, 4);
    d.copy(b, 8);
    b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w);
  head.writeUInt32BE(h, 4);
  head.set([8, 2], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(raw, { level: 1 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
/** The picture at half the window's size, and which pixels a volume covers. */
function draw(k: Keyframe, W: number, H: number, zoom: number) {
  const w = W >> 1;
  const h = H >> 1;
  const pixels = Buffer.alloc(w * h * 3, 230);
  const deep = new Float32Array(w * h).fill(-1e9);
  const whose = new Int32Array(w * h).fill(-1);
  k.volume_transformations.forEach((vt, n) => {
    const v = volumes[vt.object_id][vt.volume_idx];
    const seen = v.points.map((p) => {
      const q = put(k.view_matrix, put(vt.transformation, p));
      return [w / 2 + (q[0] * zoom) / 2, h / 2 - (q[1] * zoom) / 2, (q[2] * zoom) / 2];
    });
    for (const f of v.faces) {
      const [a, b, c] = f.map((i) => seen[i]);
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (area >= -1e-9) {
        continue;
      }
      const u = [b[0] - a[0], a[1] - b[1], b[2] - a[2]];
      const s = [c[0] - a[0], a[1] - c[1], c[2] - a[2]];
      const nx = u[1] * s[2] - u[2] * s[1];
      const ny = u[2] * s[0] - u[0] * s[2];
      const nz = u[0] * s[1] - u[1] * s[0];
      const light = 0.4 + 0.6 * Math.max(0, (nz * 0.8 + ny * 0.5 - nx * 0.3) / Math.hypot(nx, ny, nz));
      for (
        let y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1])));
        y <= Math.min(h - 1, Math.max(a[1], b[1], c[1]));
        y++
      ) {
        for (
          let x = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0])));
          x <= Math.min(w - 1, Math.max(a[0], b[0], c[0]));
          x++
        ) {
          const e = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area;
          const g = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area;
          if (e < 0 || g < 0 || e + g > 1) {
            continue;
          }
          const d = e * a[2] + g * b[2] + (1 - e - g) * c[2];
          const i = y * w + x;
          if (d <= deep[i]) {
            continue;
          }
          deep[i] = d;
          whose[i] = n;
          for (let j = 0; j < 3; j++) {
            pixels[3 * i + j] = v.colour[j] * light;
          }
        }
      }
    }
  });
  return { image: `data:image/png;base64,${png(w, h, pixels).toString("base64")}`, whose, w, h };
}
const rgba = (c: Rgba) => `rgba(${c[0]},${c[1]},${c[2]},${c[3] / 255})`;
const safe = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const SIGNS = { glue: "Glue", clip: "Clip", screw: "Screw" };
/** Bambu Studio's panels at a screen scale of 1. */
const panels = (W: number) => ({ left: 12 + 384, right: W - 12 - 20 - Math.max(260, Math.min(300, W * 0.2)) });

mkdirSync(folder, { recursive: true });
const browser = await chromium.launch();
let bad = 0;
let count = 0;
try {
  const page = await browser.newPage();
  for (const size of sizes.length ? sizes : ["1600x1000"]) {
    const [W, H] = size.split("x").map(Number);
    const scale = Math.min(W / guide.camera_ref_viewport_w, H / guide.camera_ref_viewport_h);
    const free = panels(W);
    for (const step of guide.items) {
      const shown = new Set(step.children.map((c) => c.object_idx));
      for (const k of step.keyframes) {
        k.volume_transformations = k.volume_transformations.filter((v) => shown.has(v.object_id)); // the others are drawn see-through
      }
      const cells = step.keyframes.map((k, fi) => {
        const zoom = k.camera_zoom * scale;
        const { image, whose, w, h } = draw(k, W, H, zoom);
        const note = k.assembly_note;
        const spot = (p: number[]): Pair => {
          const q = put(k.view_matrix, p);
          return [W / 2 + q[0] * zoom, H / 2 - q[1] * zoom];
        };
        const middle = (keys: Bound) => {
          const all = k.volume_transformations
            .filter((v) => !keys.length || keys.some((b) => b[0] === v.object_id && b[1] === v.volume_idx))
            .flatMap((v) => {
              const c = volumes[v.object_id][v.volume_idx].half;
              return Array.from({ length: 8 }, (_, i) =>
                put(
                  v.transformation,
                  c.map((x, j) => ((i >> j) & 1 ? x : -x)),
                ),
              );
            });
          return spot(
            [0, 1, 2].map((i) => (Math.min(...all.map((p) => p[i])) + Math.max(...all.map((p) => p[i]))) / 2),
          );
        };
        const add = (a: Pair, b: Pair): Pair => [a[0] + b[0], a[1] + b[1]];
        let over = "";
        const what: [name: string, x: number, y: number, w: number, h: number][] = [];
        for (const a of note.arrow_svgs) {
          const ends = a.rays.map((r) => add(middle(r.bound_volumes), r.arrow_start_offset));
          const c = add(ends[0], a.rays[0].arrow_end_offset);
          const [sw, sh] = a.label_size;
          for (const e of ends) {
            over += `<line x1="${e[0]}" y1="${e[1]}" x2="${c[0]}" y2="${c[1]}" stroke="${rgba(a.color)}" stroke-width="2"/>`;
          }
          over += `<rect x="${c[0] - sw / 2}" y="${c[1] - sh / 2}" width="${sw}" height="${sh}" rx="6" fill="#fff" stroke="#b2b2b2"/><text x="${c[0]}" y="${c[1] + 5}" text-anchor="middle" font-size="15" font-weight="700" fill="#222">${SIGNS[a.svg_name]}</text>`;
          what.push(["sign", c[0] - sw / 2, c[1] - sh / 2, sw, sh]);
        }
        for (const a of note.plain_arrows) {
          const tip = add(middle(a.bound_volumes), a.arrow_start_offset);
          const tail = add(tip, a.arrow_end_offset);
          const l = Math.hypot(...a.arrow_end_offset);
          const d = a.arrow_end_offset.map((x) => x / l);
          const b = add(tip, [d[0] * 19.4, d[1] * 19.4]);
          over += `<line x1="${tip[0]}" y1="${tip[1]}" x2="${tail[0]}" y2="${tail[1]}" stroke="${rgba(a.color)}" stroke-width="2"/><path d="M${tip} L${b[0] - 6 * d[1]},${b[1] + 6 * d[0]} L${b[0] + 6 * d[1]},${b[1] - 6 * d[0]}Z" fill="${rgba(a.color)}"/>`;
        }
        for (const c of note.circle_notes) {
          const p = add(middle(c.bound_volumes), c.pos_offset);
          over += `<ellipse cx="${p[0] + c.size[0] / 2}" cy="${p[1] + c.size[1] / 2}" rx="${c.size[0] / 2}" ry="${c.size[1] / 2}" fill="none" stroke="${rgba(c.color)}" stroke-width="2"/>`;
        }
        for (const t of note.text_labels.filter((l) => l.text)) {
          const p = add(middle(t.bound_volumes), t.pos_offset);
          const lines = t.text.split("\n");
          over += `<rect x="${p[0]}" y="${p[1]}" width="${t.size[0]}" height="${t.size[1]}" rx="4" fill="${rgba(t.background_color)}"/>${lines.map((l, i) => `<text x="${p[0] + 14}" y="${p[1] + 25 + 18 * i}" font-size="13" fill="${rgba(t.color)}">${safe(l)}</text>`).join("")}`;
          what.push([t.text.slice(0, 40).replace(/\n/g, " "), ...p, ...t.size]);
        }
        const said = `${size} step ${step.step} frame ${fi + 1}`;
        for (const [name, x, y, sw, sh] of what) {
          count++;
          let on = 0;
          for (let j = Math.max(0, y >> 1); j < Math.min(h, (y + sh) / 2); j++) {
            for (let i = Math.max(0, x >> 1); i < Math.min(w, (x + sw) / 2); i++) {
              if (whose[j * w + i] >= 0) {
                on++;
              }
            }
          }
          const share = (4 * on) / (sw * sh);
          const out = Math.max(free.left - x, x + sw - free.right, -y, y + sh - H);
          if (share > 0.02 || out > 1) {
            bad++;
            console.log(
              `${said}: "${name}" ${share > 0.02 ? `lies ${Math.round(share * 100)} % on the product ` : ""}${out > 1 ? `is ${Math.round(out)} px under a panel or outside` : ""}`,
            );
          }
        }
        what.forEach((a, i) =>
          what.slice(i + 1).forEach((b) => {
            const x = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
            const y = Math.min(a[2] + a[4], b[2] + b[4]) - Math.max(a[2], b[2]);
            if (x > 1 && y > 1) {
              bad++;
              console.log(`${said}: "${a[0]}" and "${b[0]}" overlap`);
            }
          }),
        );
        return `<figure><svg viewBox="0 0 ${W} ${H}" width="800"><image href="${image}" width="${W}" height="${H}"/>${over}<g fill="#fff" stroke="#ddd"><rect x="12" y="14" width="${free.left - 12}" height="${H * 0.7}"/><rect x="${free.right}" y="14" width="${W - 12 - free.right}" height="${H * 0.7}"/></g></svg><figcaption>${fi + 1}. ${k.name}</figcaption></figure>`;
      });
      await page.setViewportSize({ width: 1640, height: 600 });
      await page.setContent(
        `<style>body{margin:10px;font:14px "Open Sans",sans-serif;background:#fff}main{display:grid;grid-template-columns:800px 800px;gap:10px}figure{margin:0}svg{display:block;border:1px solid #bbb}h1{font-size:18px;margin:0 0 8px}</style><h1>Step ${step.step}: ${safe(step.name)} (window ${size})</h1><main>${cells.join("")}</main>`,
      );
      const out = join(folder, `${basename(file, ".3mf")}-${size}-step-${step.step}.png`);
      await page.screenshot({ path: out, fullPage: true });
    }
  }
} finally {
  await browser.close();
}
console.log(`${count} labels and signs drawn, ${bad} remarks`);
