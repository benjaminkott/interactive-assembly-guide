/** A QR code (ISO/IEC 18004) for an address: bytes, error correction M, which still reads with 15 % of it spoilt. */

// Per version 1 to 40 at level M: the check bytes of each block, and the number of blocks.
const CHECKS = [
  10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28,
  28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
];
const BLOCKS = [
  1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35,
  37, 38, 40, 43, 45, 47, 49,
];
const MASKS: ((x: number, y: number) => number)[] = [
  (x, y) => (x + y) % 2,
  (_, y) => y % 2,
  (x) => x % 3,
  (x, y) => (x + y) % 3,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3),
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
];

/** Product in GF(256) with the polynomial of QR codes. */
const times = (a: number, b: number) => {
  let out = 0;
  for (let i = 7; i >= 0; i--) {
    out = (out << 1) ^ ((out >> 7) * 0x11d) ^ (((b >> i) & 1) * a);
  }
  return out;
};
/** The Reed-Solomon check bytes of one block. */
function check(data: number[], n: number): number[] {
  const by = Array<number>(n).fill(0);
  by[n - 1] = 1;
  let root = 1;
  for (let i = 0; i < n; i++, root = times(root, 2)) {
    for (let j = 0; j < n; j++) {
      by[j] = times(by[j]!, root) ^ (by[j + 1] ?? 0);
    }
  }
  const rest = Array<number>(n).fill(0);
  for (const b of data) {
    const f = b ^ rest.shift()!;
    rest.push(0);
    by.forEach((c, i) => {
      rest[i]! ^= times(c, f);
    });
  }
  return rest;
}
const bytesIn = (v: number) => {
  let bits = (16 * v + 128) * v + 64;
  if (v > 1) {
    const a = Math.floor(v / 7) + 2;
    bits -= (25 * a - 10) * a - 55;
  }
  return Math.floor((v > 6 ? bits - 36 : bits) / 8);
};
/** The text as the code's bytes, data and check bytes of the blocks interleaved. */
function codewords(text: string): { version: number; all: number[] } {
  const data = new TextEncoder().encode(text);
  let version = 1;
  let room = 0;
  for (; version <= 40; version++) {
    room = bytesIn(version) - CHECKS[version - 1]! * BLOCKS[version - 1]!;
    if (data.length + (version < 10 ? 2 : 3) <= room) {
      break;
    }
  }
  if (version > 40) {
    throw new RangeError(`too long for a QR code: ${data.length} bytes, at most 2331`);
  }
  const bits: number[] = [];
  const put = (value: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) {
      bits.push((value >>> i) & 1);
    }
  };
  put(4, 4);
  put(data.length, version < 10 ? 8 : 16);
  for (const b of data) {
    put(b, 8);
  }
  put(0, Math.min(4, room * 8 - bits.length));
  while (bits.length % 8) {
    bits.push(0);
  }
  const bytes = Array.from({ length: bits.length / 8 }, (_, i) =>
    bits.slice(i * 8, i * 8 + 8).reduce((a, b) => a * 2 + b, 0),
  );
  for (let i = 0; bytes.length < room; i++) {
    bytes.push(i % 2 ? 0x11 : 0xec);
  }
  const n = BLOCKS[version - 1]!;
  const short = Math.floor(room / n);
  const longer = room % n;
  const blocks: number[][] = [];
  for (let i = 0, at = 0; i < n; i++) {
    const length = short + (i < n - longer ? 0 : 1);
    blocks.push(bytes.slice(at, (at += length)));
  }
  const checks = blocks.map((b) => check(b, CHECKS[version - 1]!));
  const all: number[] = [];
  for (const part of [blocks, checks]) {
    for (let i = 0; i < part.at(-1)!.length; i++) {
      for (const b of part) {
        if (i < b.length) {
          all.push(b[i]!);
        }
      }
    }
  }
  return { version, all };
}
/** How badly a mask reads: long runs, blocks of one color, what looks like a finder, and more dark than light or less. */
function penalty(dark: boolean[][]): number {
  const n = dark.length;
  const lines = [...dark, ...dark.map((_, x) => dark.map((row) => row[x]!))].map((l) => l.map(Number).join(""));
  let sum = 0;
  for (const l of lines) {
    sum +=
      (l.match(/0{5,}|1{5,}/g) ?? []).reduce((a, r) => a + r.length - 2, 0) +
      40 * (l.match(/(?=10111010000|00001011101)/g)?.length ?? 0);
  }
  for (let y = 1; y < n; y++) {
    for (let x = 1; x < n; x++) {
      if (dark[y]![x] === dark[y - 1]![x] && dark[y]![x] === dark[y]![x - 1] && dark[y]![x] === dark[y - 1]![x - 1]) {
        sum += 3;
      }
    }
  }
  return sum + 10 * Math.floor(Math.abs((dark.flat().filter(Boolean).length * 20) / (n * n) - 10));
}

/** The code's modules, row by row, true where dark; without the quiet zone of 4 around it. */
export function qr(text: string): boolean[][] {
  const { version, all } = codewords(text);
  const size = version * 4 + 17;
  const dark = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const fixed = dark.map((r) => r.slice());
  const set = (x: number, y: number, on: boolean) => {
    dark[y]![x] = on;
    fixed[y]![x] = true;
  };
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ] as const) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        const far = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) {
          set(x, y, far !== 2 && far !== 4);
        }
      }
    }
  }
  if (version > 1) {
    const count = Math.floor(version / 7) + 2;
    const gap = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
    const at = [6];
    for (let p = size - 7; at.length < count; p -= gap) {
      at.splice(1, 0, p);
    }
    at.forEach((cx, i) =>
      at.forEach((cy, j) => {
        if ((i === 0 && (j === 0 || j === count - 1)) || (i === count - 1 && j === 0)) {
          return;
        }
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      }),
    );
  }
  /** The mask's number beside the finders, twice, with its own check bits. */
  const format = (mask: number) => {
    let rest = mask;
    for (let i = 0; i < 10; i++) {
      rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    }
    const bits = ((mask << 10) | rest) ^ 0x5412;
    const bit = (i: number) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i < 6; i++) {
      set(8, i, bit(i));
    }
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) {
      set(14 - i, 8, bit(i));
    }
    for (let i = 0; i < 8; i++) {
      set(size - 1 - i, 8, bit(i));
    }
    for (let i = 8; i < 15; i++) {
      set(8, size - 15 + i, bit(i));
    }
    set(8, size - 8, true);
  };
  format(0);
  if (version > 6) {
    let rest = version;
    for (let i = 0; i < 12; i++) {
      rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    }
    const bits = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const on = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, on);
      set(b, a, on);
    }
  }
  // The bytes go in two columns at a time, from the right, up and down in turn.
  for (let right = size - 1, i = 0; right > 0; right -= 2) {
    if (right === 6) {
      right = 5;
    }
    for (let row = 0; row < size; row++) {
      for (const x of [right, right - 1]) {
        const y = (right + 1) & 2 ? row : size - 1 - row;
        if (!fixed[y]![x] && i < all.length * 8) {
          dark[y]![x] = ((all[i >>> 3]! >>> (7 - (i & 7))) & 1) === 1;
          i++;
        }
      }
    }
  }
  const flip = (m: number) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!fixed[y]![x] && MASKS[m]!(x, y) === 0) {
          dark[y]![x] = !dark[y]![x];
        }
      }
    }
  };
  let best = 0;
  let least = Infinity;
  for (let m = 0; m < 8; m++) {
    flip(m);
    format(m);
    const p = penalty(dark);
    if (p < least) {
      least = p;
      best = m;
    }
    flip(m);
  }
  flip(best);
  format(best);
  return dark;
}

/** The code as an SVG with its quiet zone, `size` millimetres wide; a long address gets a larger one, so its modules stay readable. */
export function qrSvg(text: string): { svg: string; size: number } {
  const dark = qr(text);
  const n = dark.length + 8;
  const size = Math.round(Math.max(28, n * 0.42));
  const path = dark.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x + 4} ${y + 4}h1v1h-1z`] : []))).join("");
  return {
    svg: `<svg viewBox="0 0 ${n} ${n}" width="${size}mm" height="${size}mm" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`,
    size,
  };
}
