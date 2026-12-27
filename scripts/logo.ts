/** Makes the files of the logo from site/brand/source.svg: logo.svg, the two wordmarks, src/wordmark.ts, and the icons of the site. */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
/** The three paths of the mark, light, shadow and dark, on each ground. site/bk.css has the first two as well. */
const COLOURS = {
  light: ["#3b3f45", "#f4511e", "#17191c"],
  dark: ["#e9eaec", "#ff6a3a", "#9a9ea5"],
  tile: ["#ffffff", "#ff6a3a", "#a9adb4"],
};
const TILE = "#1f2226";

const source = readFileSync("site/brand/source.svg", "utf8");
const paths = ["light", "shadow", "dark"].map((id) => new RegExp(`<path id="${id}" d="([^"]+)"`).exec(source)![1]);
const mark = (colours: string[]) =>
  paths.map((d, i) => `<path fill-rule="evenodd" fill="${colours[i]}" d="${d}"/>`).join("");
/** The app icons keep their tile. */
const icon = (radius: number, scale: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="${radius}" fill="${TILE}"/><g transform="translate(${+(12 - 12 * scale).toFixed(2)} ${+(12 - 12 * scale).toFixed(2)}) scale(${scale})">${mark(COLOURS.tile)}</g></svg>`;

const logo = icon(5.5, 0.7);
// Let the browser tab show through the gaps in the mark.
const darkTab = COLOURS.dark.map((colour, i) => `path:nth-of-type(${i + 1}){fill:${colour}}`).join("");
const tab = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><style>@media(prefers-color-scheme:dark){${darkTab}}</style>${mark(COLOURS.light)}</svg>`;
const square = icon(0, 0.7);
writeFileSync("logo.svg", `${logo}\n`);
writeFileSync("site/public/favicon.svg", `${tab}\n`);
// The name in a wordmark is outlines: only the mark before it is drawn anew.
for (const ground of ["light", "dark"] as const) {
  const file = `site/brand/wordmark-${ground}.svg`;
  writeFileSync(file, readFileSync(file, "utf8").replace(/<g>.*?<\/g>/s, `<g>${mark(COLOURS[ground])}</g>`));
}
// A film has the name drawn into it, in the reader's browser: the package brings its outlines along.
const wordmark = readFileSync("site/brand/wordmark-light.svg", "utf8");
const [, width, height] = /viewBox="0 0 (\d+) (\d+)"/.exec(wordmark)!;
const shapes = [...wordmark.matchAll(/<path (?:fill-rule="(evenodd)" )?fill="([^"]+)" d="([^"]+)"/g)];
writeFileSync(
  "src/wordmark.ts",
  `/** The name with its mark, as in site/brand/wordmark-light.svg. Made by scripts/logo.ts. */
export const WORDMARK = {
  width: ${width},
  height: ${height},
  /** What the letters stand on. */
  baseline: 17.82,
  /** The lower edge of the mark. */
  bottom: 22.5,
  shapes: [
${shapes.map(([, rule = "nonzero", fill, d]) => `    {\n      rule: "${rule}" as const,\n      fill: "${fill}",\n      d: "${d}",\n    },`).join("\n")}
  ],
};
`,
);

const browser = await chromium.launch({ channel: "chrome" }).catch(() => chromium.launch());
const page = await browser.newPage();
const png = async (svg: string, size: number) => {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  return page.screenshot({ omitBackground: true });
};
for (const [file, svg, size] of [
  ["apple-touch-icon", square, 180],
  ["icon-192", logo, 192],
  ["icon-512", logo, 512],
  ["icon-maskable-512", square, 512],
] as const) {
  writeFileSync(`site/public/${file}.png`, await png(svg, size));
}
// An .ico file: a head, an entry of 16 bytes for each picture, then the pictures.
const sizes = [16, 32, 48];
const pictures: Buffer[] = [];
for (const size of sizes) {
  pictures.push(await png(tab, size));
}
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
sizes.forEach((size, i) => {
  const at = 6 + 16 * i;
  head[at] = head[at + 1] = size;
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(pictures[i].length, at + 8);
  head.writeUInt32LE(head.length + pictures.slice(0, i).reduce((sum, p) => sum + p.length, 0), at + 12);
});
writeFileSync("site/public/favicon.ico", Buffer.concat([head, ...pictures]));
await browser.close();
