/**
 * Writes examples/esp32-sensor/esp32-sensor.glb: an ESP32 board and a BME280 sensor in a small printed case, every part a
 * named object in its finished place. Run it with `node scripts/example-wiring.mjs`.
 *
 * Numbers are millimetres as in the guide: x to the right, y to the back, z up. The boards have the measures and the order
 * of pins of real ones: Espressif's ESP32-DevKitC V4 with 2 x 19 pins, and the common BME280 board with four. The cables
 * are not modelled, the guide draws them.
 */
import { writeFileSync } from "node:fs";
import { circle, glb, hole, lathe, loft, placed, prism, v } from "./solids.mjs";

const parts = [];
const add = (name, color, ...points) => parts.push({ name, color, points: points.flat() });
const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const block = (x0, y0, z0, x1, y1, z1, c = 0) => prism(rect(x0, y0, x1, y1), z0, z1, c);
/** A rectangle with round corners, and a slot as a hole's shape round its own middle. */
const rounded = (x0, y0, x1, y1, r, n = 6) =>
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
const slot = (w, h) => rounded(-w / 2, -h / 2, w / 2, h / 2, Math.min(w, h) / 2 - 0.01);

const METAL = "#8f969e";
const GOLD = "#d2ac4e";
const PITCH = 2.54;
const BOARD = 5;
const TOP = BOARD + 1.6;
const FOOT = TOP + 2.5;
const TIP = FOOT + 6; // a board's underside and upper side, the pins' plastic and their ends
/** The height of the middle of the USB socket. */
const USB = TOP + 1.35;
/** Pins that point up, from the first one on: their plastic, and the metal from the solder on the underside to the tip. */
const row = (x, y, dx, dy, n) => {
  const at = Array.from({ length: n }, (_, i) => [x + i * dx, y + i * dy]);
  const low = [Math.min(at[0][0], at[n - 1][0]), Math.min(at[0][1], at[n - 1][1])];
  const high = [Math.max(at[0][0], at[n - 1][0]), Math.max(at[0][1], at[n - 1][1])];
  return {
    plastic: block(low[0] - 1.27, low[1] - 1.27, TOP, high[0] + 1.27, high[1] + 1.27, FOOT, 0.3),
    metal: at.flatMap(([a, b]) => [
      ...prism(rect(a - 0.32, b - 0.32, a + 0.32, b + 0.32), FOOT, TIP, 0.15),
      ...lathe(
        [
          [0, BOARD - 0.9],
          [0.4, BOARD - 0.9],
          [0.9, BOARD],
          [0, BOARD],
        ],
        8,
      ).map((p) => p.clone().add({ x: a, y: b, z: 0 })),
    ]),
  };
};

// ── The ESP32 board: its antenna to the right, its USB socket to the left ─────────────────────────────────────────────

const X = -20;
const FIRST = X + 9 * PITCH;
const SIDE = 12.7;
const back = row(FIRST, SIDE, -PITCH, 0, 19);
const front = row(FIRST, -SIDE, -PITCH, 0, 19);
add("esp32", "#26313f", block(X - 24.1, -13.95, BOARD, X + 24.1, 13.95, TOP));
add("esp32-pin-strips", "#1c1c20", back.plastic, front.plastic);
add("esp32-pins", GOLD, back.metal, front.metal);
add("esp32-module", "#39424e", block(X + 4.8, -9, TOP, X + 30.3, 9, TOP + 0.9));
add("esp32-shield", "#b9bfc6", block(X + 6.2, -8, TOP + 0.9, X + 22.6, 8, TOP + 3.2, 0.4));
/** Turned so that z runs to the left, out of the socket, and x to the back. */
const toTheLeft = (x, points) => placed(points, [x, 0, USB], [-1, 0, 0], [0, 1, 0]);
/** The two rows of twelve contacts of USB-C: they lie on heights from `z0` to `z1` above and below the middle. */
const contacts = (low, high, z0, z1) =>
  Array.from({ length: 12 }, (_, i) => (i - 5.5) * 0.5).flatMap((x) => [
    ...block(x - 0.125, low, z0, x + 0.125, high, z1),
    ...block(x - 0.125, -high, z0, x + 0.125, -low, z1),
  ]);
const FACE = X - 25.1;
add(
  "esp32-usb",
  METAL,
  toTheLeft(X - 19.6, prism(slot(8.71, 2.86), 0, 5.5, 0.08, [hole([0, 0, 5.5], [0, 0, 1], [[slot(8.31, 2.46), 5]])])),
  // the four legs it is soldered on with
  ...[-4.3, 4.3].flatMap((y) => [1, 4].map((x) => block(FACE + x, y - 0.12, TOP, FACE + x + 0.9, y + 0.12, USB))),
);
add(
  "esp32-usb-tongue",
  "#1c1c20",
  toTheLeft(FACE + 5, [
    ...prism(slot(8.29, 2.44), 0, 0.3, 0),
    ...prism(rounded(-3.345, -0.3, 3.345, 0.3, 0.2, 2), 0.3, 4.3, 0.08),
  ]),
);
add("esp32-usb-contacts", GOLD, toTheLeft(FACE + 5, contacts(0.29, 0.35, 0.3, 4)));
add(
  "esp32-buttons",
  "#d9dbdf",
  ...[-7.5, 7.5].flatMap((y) => [
    block(X - 22.5, y - 1.9, TOP, X - 18.7, y + 1.9, TOP + 1.6, 0.2),
    lathe([
      [0, TOP + 1.6],
      [0.9, TOP + 1.6],
      [0.9, TOP + 2.3],
      [0, TOP + 2.3],
    ]).map((p) => p.clone().add({ x: X - 20.6, y, z: 0 })),
  ]),
);
add(
  "esp32-chips",
  "#17171a",
  block(X - 13, -2.5, TOP, X - 8, 2.5, TOP + 0.9),
  block(X - 4, -3.2, TOP, X + 2.4, 0.4, TOP + 1.6, 0.2),
);

// ── The sensor board: its pins to the left ────────────────────────────────────────────────────────────────────────────

const S = 37.5;
const four = row(S, 1.5 * PITCH, 0, -PITCH, 4);
add("bme280", "#7a3f86", prism(rounded(S - 1.8, -5.75, S + 13.2, 5.75, 0.8, 3), BOARD, TOP, 0));
add("bme280-pin-strip", "#1c1c20", four.plastic);
add("bme280-pins", GOLD, four.metal);
add("bme280-chip", "#c3c8ce", block(S + 7.2, -1.25, TOP, S + 9.7, 1.25, TOP + 0.95, 0.15));

// ── The case, printed: a flat base that leaves the pins free while the cables go on, and a hood over all of it ─────────

const IN = { x0: -45.7, x1: 54.3, y: 16.2 };
const WALL = 2;
const ROOF = 37;
const outside = rounded(IN.x0 - WALL, -IN.y - WALL, IN.x1 + WALL, IN.y + WALL, 3);
const middle = (IN.x0 + IN.x1) / 2;
const across = (IN.x1 - IN.x0) / 2;
const inner = [
  [-across, IN.y],
  [-across, -IN.y],
  [across, -IN.y],
  [across, IN.y],
];
add(
  "base",
  "#e8a33d",
  prism(outside, 0, 2, 0.6),
  // rims that hold the hood and the ESP32 board, rails under the board and a stop at each end of it
  ...[-1, 1].map((e) => block(X - 23, Math.min(e * 14.2, e * 16), 2, IN.x1 - 3, Math.max(e * 14.2, e * 16), TOP - 0.4)),
  block(IN.x1 - 1.7, -12, 2, IN.x1 - 0.2, 12, TOP - 0.4),
  ...[X - 21, X + 14].map((x) => block(x, -9.5, 2, x + 3, 9.5, BOARD)),
  block(X + 24.3, -11, 2, X + 26.3, 11, TOP - 0.2),
  // a seat for the sensor with a rim on three sides
  block(S + 1, -4, 2, S + 12, 4, BOARD),
  block(S - 1.8, -7.9, 2, S + 13.4, -5.9, TOP),
  block(S - 1.8, 5.9, 2, S + 13.4, 7.9, TOP),
  block(S - 4, -7.9, 2, S - 2, 7.9, TOP - 0.4),
);

const window = rounded(-6.2, -4.3, 6.2, 4.3, 1.2, 4);
const port = window.map(([a, b]) => v(IN.x0, -a, USB + b));
const vents = [-6, -2, 2, 6].map((y) => [S + 5, y]);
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
  // feet that hold the boards down
  ...[
    [X - 15.5, -6],
    [X - 15.5, 6],
    [S + 11.6, -4],
    [S + 11.6, 4],
  ].map(([x, y]) =>
    prism(
      circle(1.3, 16).map(([a, b]) => [x + a, y + b]),
      TOP + 0.1,
      ROOF,
      0,
    ),
  ),
);

// ── The plug of the USB cable ─────────────────────────────────────────────────────────────────────────────────────────

const PLUG = FACE - 0.4;
/** The grip across, its corners rounded as far as they can be. */
const oval = (x, y) => rounded(-x, -y, x, y, 0.75 * y);
add(
  "usb-plug",
  "#2e2e34",
  // the moulded grip, with a seam behind its front edge
  toTheLeft(
    PLUG,
    loft([
      [oval(4.9, 3.1), 0],
      [oval(5.4, 3.6), 0.4],
      [oval(5.4, 3.6), 1.8],
      [oval(5.15, 3.35), 1.9],
      [oval(5.15, 3.35), 2.3],
      [oval(5.4, 3.6), 2.4],
      [oval(5.4, 3.6), 13.5],
      [oval(5.2, 3.5), 16],
      [oval(4.5, 3.2), 19],
      [oval(3.8, 2.7), 20],
    ]),
  ),
  // the ribs that keep the cable from a kink, and where it begins
  toTheLeft(
    PLUG,
    lathe(
      [
        [0, 19.5],
        ...[0, 1, 2, 3].flatMap((i) => [
          [2.6 - 0.12 * i, 19.5 + 1.6 * i],
          [2.55 - 0.12 * i, 20.7 + 1.6 * i],
          [2, 20.7 + 1.6 * i],
          [2, 21.1 + 1.6 * i],
        ]),
        [1.8, 25.9],
        [1.8, 28],
        [0, 28],
      ],
      24,
    ),
  ),
  // the plastic inside the metal, with the mouth that the tongue of the socket goes into
  toTheLeft(PLUG, prism(slot(7.73, 1.88), -4.3, -0.3, 0, [hole([0, 0, -4.3], [0, 0, -1], [[slot(6.9, 0.95), 3.8]])])),
);
add(
  "usb-plug-shell",
  METAL,
  toTheLeft(PLUG, prism(slot(8.25, 2.4), -5, 0, 0.1, [hole([0, 0, -5], [0, 0, -1], [[slot(7.75, 1.9), 4.7]])])),
);
add("usb-plug-contacts", GOLD, toTheLeft(PLUG, contacts(0.38, 0.48, -4.2, -0.5)));

const file = glb(parts);
writeFileSync(new URL("../examples/esp32-sensor/esp32-sensor.glb", import.meta.url), file);
console.log(`${parts.length} parts, ${Math.round(file.length / 1024)} KB`);
console.log(
  `pins: esp32 back ${[FIRST, SIDE, FOOT]}, front ${[FIRST, -SIDE, FOOT]}, 2.54 to the left; sensor ${[S, 1.5 * PITCH, FOOT]}, 2.54 to the front; USB cable ${[FACE - 28.4, 0, USB]}`,
);
