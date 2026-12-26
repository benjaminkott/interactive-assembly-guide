/** Cables: the pins they join, the way they take, and what they are called. Worked out from the guide alone; how one is drawn stands in wire-look.ts. */
import { MathUtils, type Matrix4, Vector3 } from "three";
import type { Guide, Wire } from "./format.js";
import { rowOf, wiresOf } from "./pins.js";
import { Problem, type Path } from "./problem.js";
import { placeOf } from "./variant.js";

/** What a pin is to a cable: metal its plug goes over, a hole its plug goes into, a place for a bare end, or a modelled plug it comes out of. */
export type Kind = "pin" | "socket" | "bare" | "fixed";
/** A place a cable ends at, as it is in the finished product. `part` is null for a place that belongs to none. `row` is the way to the next pin. */
export interface Pin {
  part: string | null;
  name: string;
  kind: Kind;
  at: Vector3;
  out: Vector3;
  row: Vector3 | null /** its neighbours, itself among them */;
  among: { name: string; at: Vector3 }[];
  key: string;
}
export interface Cable {
  wire: Wire;
  a: Pin;
  b: Pin;
  via: Vector3[];
  thick: number;
  color: string;
}
/** One end as it stands now: where the cable leaves, and which way. */
export interface End {
  at: Vector3;
  out: Vector3;
}

/** The colours of cables, as they are drawn. Their words are the player's. */
export const COLORS: Record<Wire["color"], string> = {
  black: "#26262b",
  brown: "#7a4a26",
  red: "#d3222a",
  orange: "#f07f13",
  yellow: "#f4cf1b",
  green: "#1f9d4d",
  blue: "#2463d1",
  violet: "#8344b8",
  grey: "#8b9098",
  white: "#f6f6f2",
};
/** A jumper's housing: how long and how wide it is, and how far the metal stands out of it that goes into a socket. */
export const HOUSING = { long: 14, wide: 2.5, metal: 6 };
const THICK = 1.4;

/** Finds a pin by "part.name". Names may have dots of their own, so the part is looked for first. */
export function pinOf(guide: Guide, ref: string): Pin | null {
  const found = rowOf(guide, ref);
  if (!found) {
    return null;
  }
  const { part, row, i } = found;
  const by = row.by ? new Vector3(...row.by) : null;
  const at = (k: number) => new Vector3(...row.at).addScaledVector(by ?? new Vector3(), k);
  return {
    part,
    name: row.names[i]!,
    kind: row.kind ?? "pin",
    at: at(i),
    out: new Vector3(...(row.out ?? [0, 0, 1])).normalize(),
    row: by,
    among: row.names.map((n, k) => ({ name: n, at: at(k) })),
    key: ref,
  };
}
function end(guide: Guide, to: Wire["from"]): Pin {
  if (typeof to === "string") {
    const pin = pinOf(guide, to);
    if (pin) {
      return pin;
    }
    throw new Error(`no pin ${to}`);
  }
  const at = new Vector3(...(to as [number, number, number]));
  return {
    part: null,
    name: "",
    kind: "fixed",
    at,
    out: new Vector3(),
    row: null,
    among: [],
    key: at.toArray().join(),
  };
}
/** A cable with its pins; the guide has been checked for them. A free end looks towards where the cable comes from. */
export function cableOf(guide: Guide, wire: Wire): Cable {
  const a = end(guide, wire.from);
  const b = end(guide, wire.to);
  const via = (wire.via ?? []).map((p) => new Vector3(...p));
  for (const [own, next] of [
    [a, via[0] ?? b.at],
    [b, via.at(-1) ?? a.at],
  ] as const) {
    if (!own.part) {
      own.out.copy(next).sub(own.at).setZ(0);
      if (own.out.lengthSq() < 1e-6) {
        own.out.set(0, 0, 1);
      }
      own.out.normalize();
    }
  }
  return { wire, a, b, via, thick: wire.thick ?? THICK, color: COLORS[wire.color] };
}
/** How far from its pin a cable comes out of its own plug. */
export const housing = (pin: Pin): number => (pin.kind === "pin" || pin.kind === "socket" ? HOUSING.long : 0);
/** A pin's place and direction when its part stands so. */
export const stood = (pin: Pin, stand: Matrix4 | undefined): End =>
  stand
    ? { at: pin.at.clone().applyMatrix4(stand), out: pin.out.clone().transformDirection(stand) }
    : { at: pin.at.clone(), out: pin.out.clone() };

/** How a cable bends: how stiffly it leaves its ends, how far its middle is lifted, and how far it is pushed aside, all as shares of the way. */
export interface Shape {
  stiff: number;
  lift: number;
  aside: number;
}
/** The shapes to try, the plainest first. */
export const SHAPES: Shape[] = [0, 0.18, 0.4]
  .flatMap((lift) => [0.34, 0.55, 0.9].flatMap((stiff) => [0, 0.35, -0.35].map((aside) => ({ stiff, lift, aside }))))
  .sort((p, q) => p.lift + Math.abs(p.aside) + p.stiff - q.lift - Math.abs(q.aside) - q.stiff);
const POINTS = 40;

/**
 * The points of a soft cable from `a` to `b`, the ends where it leaves its plugs. It goes straight out of both, sags a
 * little where it lies level, and runs through `via`. With `length` it bows until it is as long.
 */
export function curve(a: End, b: End, via: Vector3[], shape: Shape, length?: number): Vector3[] {
  const way = drawn(a, b, via, shape);
  if (length === undefined || via.length || long(way) >= length) {
    return way;
  }
  // The longer it is, the farther it bows: the size of the bow is looked for.
  let low = 0;
  let high = 1;
  const bowed = (k: number) => drawn(a, b, via, { ...shape, stiff: shape.stiff + k });
  while (long(bowed(high)) < length && high < 64) {
    high *= 2;
  }
  for (let i = 0; i < 18; i++) {
    const k = (low + high) / 2;
    if (long(bowed(k)) < length) {
      low = k;
    } else {
      high = k;
    }
  }
  return bowed(low);
}
export const long = (points: Vector3[]): number =>
  points.reduce((s, p, i) => (i ? s + p.distanceTo(points[i - 1]!) : 0), 0);

function drawn(a: End, b: End, via: Vector3[], { stiff, lift, aside }: Shape): Vector3[] {
  const far = a.at.distanceTo(b.at);
  const across = b.at
    .clone()
    .sub(a.at)
    .cross(new Vector3(0, 0, 1));
  if (across.lengthSq() > 1e-9) {
    across.normalize();
  }
  const nodes = [a.at, ...via, b.at];
  const ways = nodes.map((_, i) =>
    i === 0
      ? a.out.clone()
      : i === nodes.length - 1
        ? b.out.clone().negate()
        : nodes[i + 1]!.clone()
            .sub(nodes[i - 1]!)
            .normalize(),
  );
  // Level ends sag by their own weight; what leaves its plug upwards comes over in a bow.
  const sag = 0.12 * far * Math.max(0, 1 - Math.abs(a.out.z)) * Math.max(0, 1 - Math.abs(b.out.z));
  const out: Vector3[] = [];
  const each = Math.max(12, Math.ceil(POINTS / (nodes.length - 1)));
  for (let i = 0; i < nodes.length - 1; i++) {
    const p = nodes[i]!;
    const q = nodes[i + 1]!;
    const d = p.distanceTo(q);
    const pull = Math.max(d * stiff, Math.min(4, d));
    const c = p.clone().addScaledVector(ways[i]!, pull);
    const e = q.clone().addScaledVector(ways[i + 1]!, -pull);
    for (let k = i ? 1 : 0; k <= each; k++) {
      const t = k / each;
      const s = 1 - t;
      out.push(
        p
          .clone()
          .multiplyScalar(s ** 3)
          .addScaledVector(c, 3 * s * s * t)
          .addScaledVector(e, 3 * s * t * t)
          .addScaledVector(q, t ** 3),
      );
    }
  }
  const n = out.length - 1;
  if (!via.length) {
    for (const [i, p] of out.entries()) {
      const bump = Math.sin((Math.PI * i) / n) ** 2;
      p.z += bump * (lift * far - sag);
      p.addScaledVector(across, bump * aside * far);
    }
  }
  return out;
}

/** The least a cable has to be long: straight from plug to plug through its points, with its own plugs. */
export function least({ a, b, via }: Cable): number {
  return (
    long([a.at.clone().addScaledVector(a.out, housing(a)), ...via, b.at.clone().addScaledVector(b.out, housing(b))]) +
    housing(a) +
    housing(b)
  );
}

/** When what happens to a cable that is put on: from its move's beginning, as shares of the whole. */
export interface Phases {
  first: [number, number];
  run: [number, number];
  second: [number, number];
}
const HAND = 1.7;
/** Where both ends are, `share` of its way through its move: the first plug goes on, the hand carries the other end over, that one goes on. An end that is fixed to its plug is there from the beginning. */
export function hands(
  cable: Cable,
  ends: [End, End],
  share: number,
  phases: Phases,
): { ends: [End, End]; near: [number, number] } {
  const part = ([from, to]: [number, number]) => MathUtils.smootherstep(share, from, to);
  const off = (pin: Pin) => HAND * Math.max(housing(pin), 9) * 0.75;
  const [a, b] = ends;
  const one = cable.a.kind === "fixed" ? 1 : part(phases.first);
  const two = cable.b.kind === "fixed" ? 1 : part(phases.second);
  const carried = part(phases.run);
  const start = a.at.clone().addScaledVector(a.out, off(cable.a) * (1 - one));
  const over = b.at.clone().addScaledVector(b.out, off(cable.b));
  // Until it is carried over, the other end hangs from the hand near the first.
  const towards = b.at.clone().sub(a.at);
  const wait = a.at
    .clone()
    .addScaledVector(a.out, housing(cable.a) + 2)
    .addScaledVector(towards, 0.42);
  const at = wait.lerp(over, carried);
  if (carried === 1) {
    at.copy(b.at).addScaledVector(b.out, off(cable.b) * (1 - two));
  } else {
    at.addScaledVector(new Vector3(0, 0, 1), 0.16 * towards.length() * Math.sin(Math.PI * carried));
  }
  return {
    ends: [
      { at: start, out: a.out.clone() },
      { at, out: b.out.clone() },
    ],
    near: [one, two],
  };
}

/** What a guide with valid pins may still have wrong about its cables. Whether the circuit works is not looked at. */
export function doubts(guide: Guide): Problem[] {
  const out: Problem[] = [];
  const say = (path: Path, message: string) => out.push(new Problem(path, message, "look"));
  const { fixed, put } = wiresOf(guide);
  const taken = new Map<string, string>();
  const all = [
    ...fixed.map((wire, i) => ({ wire, where: placeOf(guide, ["wires", i]) })),
    ...put.map(({ wire, path }) => ({ wire, where: placeOf(guide, path) })),
  ];
  for (const { wire, where } of all) {
    const cable = cableOf(guide, wire);
    const { a, b } = cable;
    const round = (n: number) => Math.round(n * 10) / 10;
    if (a.key === b.key) {
      say(where, `both ends are at ${a.key}`);
    }
    for (const pin of new Set([a.key, b.key])) {
      const own = pin === a.key ? a : b;
      if (!own.part) {
        continue;
      }
      const was = taken.get(pin);
      // Only a plug takes the pin for itself: bare ends share a terminal, and fixed wires are there from the beginning.
      if (was && (own.kind === "pin" || own.kind === "socket")) {
        say(where, `${pin} has a wire already, from ${was}; one plug fits on a pin`);
      } else {
        taken.set(pin, where.join("."));
      }
    }
    if (wire.length !== undefined && wire.via?.length) {
      say(where, `"length" has no effect with "via": the picture follows the points; remove one of the two`);
    }
    if (wire.length !== undefined && wire.length < least(cable)) {
      say(where, `the wire is ${round(wire.length)} long, its way at least ${round(least(cable))}`);
    }
  }
  return out;
}
