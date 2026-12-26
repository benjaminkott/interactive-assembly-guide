/**
 * Writes examples/esp32-sensor/esp32-sensor.glb: an ESP32 board and a BME280 sensor in a small printed case, every part a
 * named object in its finished place. Run it with `node scripts/example-wiring.ts`.
 *
 * Numbers are millimetres as in the guide: x to the right, y to the back, z up. The boards and the plug come from
 * scripts/hardware, so build first. The boards are sold with loose strips of pins: here they are soldered in from above, so
 * that the cables go on from above. The cables are not modelled, the guide draws them.
 */
import { writeFileSync } from "node:fs";
import { hardware } from "./hardware.ts";
import { glb, hole, type Mesh, type Outline, type Part, type Piece, type Point, prism, rect, v } from "./solids.ts";

const parts: Part[] = [];
const add = (name: string, color: string, ...points: Mesh[]) => parts.push({ name, color, points: points.flat() });
const block = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c = 0) =>
  prism(rect(x0, y0, x1, y1), z0, z1, c);
/** A rectangle with round corners, and a slot as a hole's shape round its own middle. */
const rounded = (x0: number, y0: number, x1: number, y1: number, r: number, n = 6): Outline =>
  [
    [x1 - r, y1 - r, 0],
    [x0 + r, y1 - r, 1],
    [x0 + r, y0 + r, 2],
    [x1 - r, y0 + r, 3],
  ].flatMap(([x, y, q]) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = ((q + i / n) * Math.PI) / 2;
      return [x + r * Math.cos(a), y + r * Math.sin(a)];
    }),
  );
const slot = (w: number, h: number) => rounded(-w / 2, -h / 2, w / 2, h / 2, Math.min(w, h) / 2 - 0.01);

/** The heights of a board: its underside, its upper side, and the plastic of the pins on it. */
const BOARD = 5;
const TOP = BOARD + 1.6;
const FOOT = TOP + 2.5;
const PITCH = 2.54;

/** The files of a board, each with its underside at z = 0 and the edge at x = 0. */
const colors = async (file: string, names: string[]) =>
  (await Promise.all(names.map((n) => hardware(`${file}-${n}`)))).flat();
/** The strips come with their pins down: turned over, they stand on the board and their solder is below it. */
const over = (x: number, y = 0): Omit<Piece, "points"> => ({ at: [x, y, TOP], axis: [0, 0, -1], x: [1, 0, 0] });
const pin = await hardware("header-pin-soldered");
const DARK = "#0f0f11";
const PINS = "#c9c6be";
const SOLDER = "#d5d8db";
const CHIPS = "#27282c";
const CERAMIC = "#a58566";
const STEEL = "#b4bac0";
const GOLD = "#e0b040";

// ── The ESP32 board: its antenna to the right, its USB socket to the left ─────────────────────────────────────────────

const ESP = "esp32-board-30-pins";
const LEFT = -43.6;
const RIGHT = LEFT + 51.6;
const FIRST = LEFT + 10.6;
const SIDE = 12.7;
/** Where the socket begins, and the height of its middle. */
const FACE = LEFT - 1.5;
const USB = TOP + 1.74;
for (const [name, color, ...files] of [
  ["esp32", "#17181b", "board"],
  ["esp32-module", "#1f2126", "module"],
  ["esp32-antenna", "#3c3f47", "antenna"],
  ["esp32-shield", "#a9a6a3", "can"],
  ["esp32-usb", STEEL, "shell"],
  ["esp32-usb-tongue", "#1f1f22", "insulator"],
  ["esp32-usb-contacts", GOLD, "contacts"],
  ["esp32-buttons", "#cfc6bc", "buttons"],
  ["esp32-chips", CHIPS, "chips", "caps"],
  ["esp32-solder", SOLDER, "solder", "leds"],
  ["esp32-capacitors", CERAMIC, "capacitors"],
  ["esp32-tantalum", "#e9a820", "tantalum"],
]) {
  parts.push({ name, color, points: await colors(ESP, files), at: [LEFT, 0, BOARD] });
}
parts.push({ name: "esp32-pin-strips", color: DARK, points: await colors(ESP, ["header"]), ...over(LEFT) });
const thirty = [SIDE, -SIDE].flatMap((y) => Array.from({ length: 15 }, (_, i) => over(FIRST + i * PITCH, y)));
parts.push({ name: "esp32-pins", color: PINS, pieces: thirty.map((at) => ({ points: pin, ...at })) });

// ── The sensor board: its pins to the left ────────────────────────────────────────────────────────────────────────────

const BME = "bme280-sensor-board-4-pins";
const SENSOR = 39.3;
for (const [name, color, file] of [
  ["bme280", "#78298a", "board"],
  ["bme280-plating", "#d8c27a", "plating"],
  ["bme280-chip", "#bebbb0", "sensor"],
  ["bme280-solder", SOLDER, "solder"],
  ["bme280-chips", CHIPS, "chips"],
  ["bme280-capacitors", CERAMIC, "capacitors"],
]) {
  parts.push({ name, color, points: await colors(BME, [file]), at: [SENSOR, 0, BOARD] });
}
parts.push({ name: "bme280-pin-strip", color: DARK, points: await colors(BME, ["header"]), ...over(SENSOR) });
const four = [1.5, 0.5, -0.5, -1.5].map((i) => over(SENSOR + 1.4, i * PITCH));
parts.push({ name: "bme280-pins", color: PINS, pieces: four.map((at) => ({ points: pin, ...at })) });

// ── The case, printed: a flat base that leaves the pins free while the cables go on, and a hood over all of it ─────────

const IN = { x0: -45.7, x1: 54.3, y: 16.2 };
const WALL = 2;
const ROOF = 37;
const outside = rounded(IN.x0 - WALL, -IN.y - WALL, IN.x1 + WALL, IN.y + WALL, 3);
const middle = (IN.x0 + IN.x1) / 2;
const across = (IN.x1 - IN.x0) / 2;
const inner: Outline = [
  [-across, IN.y],
  [-across, -IN.y],
  [across, -IN.y],
  [across, IN.y],
];
add(
  "base",
  "#e8a33d",
  prism(outside, 0, 2, 0.6),
  // rims that hold the hood and the ESP32 board, with ledges under it that leave the solder of its pins free
  ...[-1, 1].map((e) =>
    block(LEFT + 0.5, Math.min(e * 14.55, e * 16), 2, IN.x1 - 3, Math.max(e * 14.55, e * 16), TOP - 0.4),
  ),
  ...[LEFT + 9, RIGHT - 9].map((x) => block(x - 1.5, -11.3, 2, x + 1.5, 11.3, BOARD)),
  // stops at both ends of it, with room for the plug between the two on the left
  ...[-1, 1].map((e) => block(LEFT - 1.8, Math.min(e * 8, e * 16), 2, LEFT - 0.3, Math.max(e * 8, e * 16), TOP - 0.4)),
  block(RIGHT + 0.3, -11, 2, RIGHT + 2.3, 11, TOP - 0.4),
  // a frame around the sensor, with a ledge along three edges: below the board are solder and small parts
  block(SENSOR - 2.3, -7.6, 2, SENSOR - 0.3, 7.6, TOP - 0.4),
  block(IN.x1 - 1.7, -12, 2, IN.x1 - 0.2, 12, TOP - 0.4),
  ...[-1, 1].flatMap((e) => [
    block(SENSOR - 0.4, Math.min(e * 5.55, e * 7.6), 2, IN.x1 - 1.6, Math.max(e * 5.55, e * 7.6), TOP - 0.4),
    block(SENSOR - 0.4, Math.min(e * 4.75, e * 5.6), 2, SENSOR + 12.4, Math.max(e * 4.75, e * 5.6), BOARD),
  ]),
  block(SENSOR + 12.2, -5.6, 2, IN.x1 - 1.6, 5.6, BOARD - 0.05),
);

const window = rounded(-6.2, -4.3, 6.2, 4.3, 1.2, 4);
const port = window.map(([a, b]) => v(IN.x0, -a, USB + b));
const vents = [-6, -2, 2, 6].map((y): Point => [SENSOR + 5, y]);
add(
  "hood",
  "#f0b65c",
  prism(outside, 2, ROOF, 0, [
    { ...hole([middle, 0, 2], [0, 0, -1], [[inner, ROOF - 2]], true), port: { edge: 0, ring: port } },
    hole([middle, 0, ROOF], [0, 0, 1], [[inner, 0]], true),
    hole([IN.x0 - WALL, 0, USB], [-1, 0, 0], [[window, WALL]], true),
  ]),
  prism(
    outside,
    ROOF,
    ROOF + 2,
    0.7,
    vents.flatMap((at) => [
      hole([...at, ROOF + 2], [0, 0, 1], [[slot(16, 1.8), 2]], true),
      hole([...at, ROOF], [0, 0, -1], [[slot(16, 1.8), 0]], true),
    ]),
  ),
  // feet that hold the boards down: on the corners beside the socket, and beside the sensor's pins
  ...[-1, 1].flatMap((e) => [
    prism(rounded(LEFT + 0.3, e * 12.15 - 2, LEFT + 4.3, e * 12.15 + 2, 1), TOP + 0.1, ROOF, 0),
    prism(rounded(SENSOR + 4.4, e * 4 - 1.1, SENSOR + 6.6, e * 4 + 1.1, 1), TOP + 0.1, ROOF, 0),
  ]),
);

// ── The plug of the USB cable ─────────────────────────────────────────────────────────────────────────────────────────

const PLUG = "usb-c-plug-straight-with-cable";
/** Fully home its shell is 6.2 deep in the socket. The z of its files runs out of the socket, to the left. */
const TIP = FACE + 6.2;
const out: Omit<Piece, "points"> = { at: [TIP, 0, USB], axis: [-1, 0, 0], x: [0, 1, 0] };
/** Only the beginning of the cable is modelled: from here on the guide draws it. */
const END = 42;
const cable = (await hardware(`${PLUG}-cable`)).map((p) => v(p.x, p.y, Math.min(p.z, END)));
parts.push({ name: "usb-plug", color: "#3a3a3e", points: [...(await hardware(`${PLUG}-grip`)), ...cable], ...out });
parts.push({ name: "usb-plug-shell", color: STEEL, points: await hardware(`${PLUG}-shell`), ...out });
parts.push({ name: "usb-plug-contacts", color: GOLD, points: await hardware(`${PLUG}-contacts`), ...out });

const file = glb(parts);
writeFileSync(new URL("../examples/esp32-sensor/esp32-sensor.glb", import.meta.url), file);
const triangles = parts.flatMap((p) => p.pieces ?? p).reduce((n, p) => n + p.points.length / 3, 0);
console.log(`${parts.length} parts, ${triangles} triangles, ${Math.round(file.length / 1024)} KB`);
console.log(
  `pins: esp32 ${[FIRST, SIDE, FOOT]} and ${[FIRST, -SIDE, FOOT]}, ${PITCH} to the right; sensor ${[SENSOR + 1.4, 1.5 * PITCH, FOOT]}, ${PITCH} to the front; USB cable ${[TIP - END, 0, USB]}`,
);
