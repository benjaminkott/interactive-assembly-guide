/** A first guide from the shapes of the parts alone: an order that can be built, a way in for each part, and plain words. */
import type { Body } from "./bodies.js";
import { Along } from "./ways.js";
import { GuideError, type Guide, type Leg, type Move, type View } from "./format.js";
import { quarterTurn } from "./quarter-turn.js";
import { Order, type Plan, type Unit } from "./order.js";
import { dot, minus, plus, same, shapesOf, times, type Shape, type V } from "./shapes.js";

export interface Draft {
  guide: Guide /** what whoever goes on with it has to know */;
  notes: string[];
}
interface Source {
  title: string;
  model?: string | undefined /** the id of a part with a file of its own, and the file */;
  files: Record<string, string>;
}

/** More than this many things are no guide anybody clicks through. */
const MOST = 1500;

export function draft(bodies: Body[], source: Source): Draft {
  const solid = bodies.filter((b) => b.points.length >= 9);
  if (solid.length < 2) {
    throw new GuideError([
      solid.length
        ? `there is only one part, "${solid[0]!.id}": an order needs the parts one by one`
        : "the files hold no parts with a shape",
    ]);
  }
  if (solid.length > MOST) {
    throw new GuideError([
      `${solid.length} parts are too many for a drafted order, ${MOST} are the limit; --plain writes a guide without one`,
    ]);
  }
  const kept: string[] = [];
  let shapes = shapesOf(solid);
  let order = new Order(shapes);
  // Pieces of one product that cannot be taken apart are the insides of something bought, such as a motor: it stays whole, and so do others like it.
  for (let round = 0; round < 3; round++) {
    const caught = new Set(
      caughtIn(order.plan).flatMap(({ parts, against }) =>
        parts.flatMap((i) => {
          const of = shapes[i]!.body.of;
          return of && against.some((j) => shapes[j]!.body.of === of) ? [setName(of)] : [];
        }),
      ),
    );
    if (!caught.size) {
      break;
    }
    const next = new Map<string, Body[]>();
    for (const { body } of shapes) {
      const key = body.of && caught.has(setName(body.of)) ? `set ${body.of}` : body.id;
      next.set(key, [...(next.get(key) ?? []), body]);
    }
    if (next.size < 2) {
      break;
    }
    kept.push(...caught);
    shapes = shapesOf(
      [...next].map(([key, all]) =>
        key.startsWith("set ")
          ? {
              id: all[0]!.of!,
              parts: all.flatMap((b) => b.parts),
              label: said(setName(all[0]!.of!)),
              points: joined(all.map((b) => b.points)),
            }
          : all[0]!,
      ),
    );
    order = new Order(shapes);
  }
  const names = namesOf(shapes);
  const writer = new Writer(shapes, order, names);
  writer.write(order.plan, true);
  const parts: NonNullable<Guide["parts"]> = {};
  shapes.forEach((s, i) => {
    const bought = s.kind !== "part" && { kind: "bought" as const };
    for (const id of s.body.parts) {
      const file = source.files[id];
      const own = {
        ...(names[i] !== id && s.body.parts.length === 1 && { name: names[i]! }),
        ...(file && { file }),
        ...bought,
      };
      if (Object.keys(own).length) {
        parts[id] = own;
      }
    }
  });
  // At the end each part comes from where its first move began. What the others go on does not move by itself then.
  for (const [id, way] of writer.rest) {
    parts[id] = { ...parts[id], explode: way };
  }
  const guide: Guide = {
    format: "assembly-guide",
    version: 1,
    title: source.title,
    ...(source.model && { model: source.model }),
    ...(Object.keys(parts).length && { parts }),
    ...(Object.keys(writer.groups).length && { groups: writer.groups }),
    steps: writer.steps,
  };
  const by = (what: "screw" | "nut" | "washer" | "pin", how: "name" | "shape") => [
    ...new Set(shapes.flatMap((s, i) => (s.kind === what && s.by === how ? [names[i]!] : []))),
  ];
  const notes = [`${shapes.length} parts in ${writer.steps.length} steps, beginning with "${names[order.plan.base]}"`];
  for (const how of ["name", "shape"] as const) {
    const found = by("screw", how);
    if (found.length) {
      notes.push(`taken for screws by their ${how}: ${found.join(", ")}`);
    }
  }
  if (kept.length) {
    notes.push(`kept whole, as its pieces do not come apart: ${kept.map(said).join(", ")}`);
  }
  if (writer.tight.length) {
    notes.push(`! these squeeze past something, as a part that clicks in does: ${list([...new Set(writer.tight)])}`);
  }
  notes.push(...writer.turns);
  for (const { unit, against, step, id } of writer.stuck) {
    notes.push(`! no way out was found for "${unit}": it is shown going through ${against}`);
    notes.push(
      `Step ${step}: check the order or split the move for "${id}" into legs, for example to insert it and then turn it.`,
    );
  }
  return { guide, notes };
}

const setName = (of: string) => of.replace(/-set(-\d+)?$/, "");
const joined = (all: Float32Array[]) => {
  const out = new Float32Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const caughtIn = (plan: Plan): Unit[] =>
  plan.batches.flat().flatMap((u) => [...(u.way === "stuck" ? [u] : []), ...(u.inner ? caughtIn(u.inner) : [])]);
const list = (all: string[], most = 99): string => {
  const own = all.length > most ? [...all.slice(0, most - 1), `${all.length - most + 1} more`] : all;
  return own.length < 2 ? own.join("") : `${own.slice(0, -1).join(", ")} and ${own.at(-1)}`;
};
/** A name in the middle of a sentence, where it is a plain word and no title. */
const small = (s: string) => (/^\p{Lu}\p{Ll}+(?!\p{L})[^\p{Lu}]*$/u.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s);
const said = (id: string) => {
  const s = /[ ,]/.test(id)
    ? id
    : id
        .replace(/\/+$/, "")
        .replace(/.*\//s, "")
        .replace(/[-_]+/g, " ")
        .replace(/(\p{Ll})(\p{Lu}\p{Ll})/gu, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`)
        .trim();
  return s[0] ? s[0].toUpperCase() + s.slice(1) : id;
};

/** What the reader calls the parts. Copies of one shape have one name, so that the list counts them. */
function namesOf(shapes: Shape[]): string[] {
  const own = shapes.map((s) => said(s.body.label ?? s.body.id));
  const out: (string | undefined)[] = shapes.map(() => undefined);
  shapes.forEach((s, i) => {
    if (out[i]) {
      return;
    }
    const all = shapes.flatMap((o, j) => (j >= i && !out[j] && same(s, o) ? [j] : []));
    if (all.length === 1) {
      out[i] = own[i]!;
      return;
    }
    // The words they have in common, from the front: "Dowel front left", "Dowel back left".
    const byFirst = new Map<string, number[]>();
    for (const j of all) {
      const word = own[j]!.split(/[ ,]+/)[0]!.replace(/\d+$/, "").toLowerCase() || own[j]!;
      byFirst.set(word, [...(byFirst.get(word) ?? []), j]);
    }
    for (const group of byFirst.values()) {
      const words = group.map((j) => own[j]!.split(" "));
      let n = 0;
      while (words.every((w) => w[n] !== undefined && w[n] === words[0]![n])) {
        n++;
      }
      const common = words[0]!
        .slice(0, n)
        .join(" ")
        .replace(/[\s,]+$/, "");
      for (const j of group) {
        out[j] = group.length === 1 ? own[j]! : common || own[j]!.replace(/[\s,]*\d+$/, "") || own[j]!;
      }
    }
  });
  // Two different shapes under one name keep what tells them apart.
  shapes.forEach((s, i) => {
    if (own[i] !== out[i] && shapes.some((o, j) => j !== i && out[j] === out[i] && !same(s, o))) {
      const mine = shapes.flatMap((o, j) => (same(s, o) ? [j] : []));
      if (mine.length === 1) {
        out[i] = own[i]!;
      }
    }
  });
  // A screw's whole norm is no name for a reader, as long as what is left still tells it from the others.
  const all = out as string[];
  const brief = all.map((x) =>
    x.length > 40
      ? x
          .slice(0, 41)
          .replace(/\s+\S*$/, "")
          .replace(/[\s,;:–-]+$/, "")
      : x,
  );
  return all.map((x, i) => (all.some((y, j) => y !== x && brief[j] === brief[i]) ? x : brief[i]!));
}

const SIDE: [V, string][] = [
  [[0, 0, 1], "from above"],
  [[0, 0, -1], "from below"],
  [[0, -1, 0], "from the front"],
  [[0, 1, 0], "from behind"],
  [[1, 0, 0], "from the right"],
  [[-1, 0, 0], "from the left"],
];
const from = (d: V) => {
  const [side, word] = SIDE.reduce((a, b) => (dot(b[0], d) > dot(a[0], d) ? b : a));
  return dot(side, d) > 0.97 ? word : `at a slant, ${word}`;
};
const neat = (x: number) => {
  const k = Math.abs(x) < 10 ? 100 : 10;
  return Math.round(x * k) / k + 0;
};
const vector = (v: V): V => v.map(neat) as V;
const VIEWS: View[] = [32, -32, 148, -148].flatMap((turn) => [
  { turn, tilt: 20 },
  { turn, tilt: -25 },
]);
const START = VIEWS[0]!;
const eye = ({ turn, tilt }: View): V => {
  const a = (turn * Math.PI) / 180;
  const e = (tilt * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)];
};

class Writer {
  readonly steps: Guide["steps"] = [];
  readonly groups: NonNullable<Guide["groups"]> = {};
  readonly tight: string[] = [];
  readonly turns: string[] = [];
  // Bound the extra sampling work across all blocked steps in a large draft.
  private turnBudget = 300_000;
  readonly stuck: { unit: string; against: string; step: number; id: string }[] = [];
  /** For parts that others are built on: where they are when the parts come together at the end. */
  readonly rest = new Map<string, V>();
  private view = START;
  private close = false;
  private ids = new Map<string, string>();
  private used: Set<string>;
  private eyes: Along[];
  constructor(
    private shapes: Shape[],
    private order: Order,
    private names: string[],
  ) {
    this.used = new Set(shapes.flatMap((s) => [s.body.id, ...s.body.parts]));
    this.eyes = VIEWS.map((v) => new Along(shapes, eye(v), 0.01));
    for (const s of shapes) {
      if (s.body.parts.length > 1) {
        this.groups[s.body.id] = {
          ...(names[shapes.indexOf(s)] !== s.body.id && { name: names[shapes.indexOf(s)]! }),
          parts: s.body.parts,
        };
      }
    }
  }

  /** The steps of a plan. Those of a subassembly show nothing but itself. */
  write(plan: Plan, whole: boolean): void {
    const there = [plan.base];
    let first = true;
    for (const batch of plan.batches) {
      for (const u of batch) {
        if (u.inner) {
          this.write(u.inner, false);
          this.group(u);
        }
      }
      const own = batch.flatMap((u) => u.parts);
      const step = this.step(batch, there, first ? plan.base : null);
      if (first || !whole) {
        step.show = [...there, ...own].map((i) => this.shapes[i]!.body.id);
      }
      this.steps.push(step);
      there.push(...own);
      first = false;
    }
  }
  private id(u: Unit): string {
    return u.inner ? this.ids.get(String(u.parts))! : this.shapes[u.parts[0]!]!.body.id;
  }
  private group(u: Unit): void {
    const base = u.inner!.base;
    let id = `${this.shapes[base]!.body.id} with its parts`;
    for (let n = 2; this.used.has(id); n++) {
      id = `${this.shapes[base]!.body.id} with its parts ${n}`;
    }
    this.used.add(id);
    this.ids.set(String(u.parts), id);
    this.groups[id] = {
      name: `${this.names[base]} with its parts`,
      parts: u.parts.map((i) => this.shapes[i]!.body.id),
    };
  }
  private name(u: Unit): string {
    return u.inner ? `${this.names[u.inner.base]} with its parts` : this.names[u.parts[0]!]!;
  }

  /** What the others go on is pushed in along the floor first, from a side where none of them waits; from above if they wait all round. */
  private setDown(i: number, batch: Unit[]): Move {
    const level = SIDE.slice(2).map(([d]) => d);
    const met = (d: V) => Math.max(...batch.map((u) => dot(d, u.out)));
    const side = level.reduce((a, b) => (met(b) < met(a) - 0.01 ? b : a));
    const out: V = met(side) < 0.7 ? side : [0, 0, 1];
    const far = Math.max(0.3 * Math.min(this.order.long([i], out), this.order.size / 3), 0.04 * this.order.size);
    for (const id of this.shapes[i]!.body.parts) {
      this.rest.set(id, [0, 0, 0]);
    }
    return { what: this.shapes[i]!.body.id, from: vector(times(out, far)) };
  }

  private tryTurn(u: Unit, there: number[]) {
    if (u.way !== "stuck" || u.inner || u.parts.length !== 1 || u.against.length !== 1 || this.turnBudget <= 0) {
      return null;
    }
    const part = this.shapes[u.parts[0]!]!;
    const others = there.map((j) => this.shapes[j]!);
    this.turnBudget -= [part, ...others].reduce((count, s) => count + s.body.points.length / 9, 0);
    return this.turnBudget < 0 ? null : quarterTurn(part, this.shapes[u.against[0]!]!, others, u.out);
  }

  private step(batch: Unit[], there: number[], start: number | null): Guide["steps"][number] {
    // A nut is turned only onto something round that is there already; else it is laid into its seat.
    const lead = batch[0]!;
    const s = this.shapes[lead.parts[0]!]!;
    const thread =
      s.kind !== "nut" ||
      there.some((j) => {
        const o = this.shapes[j]!;
        return o.axis && Math.abs(dot(o.axis, s.axis!)) > 0.99 && this.order.touches(lead.parts[0]!, j);
      });
    const kind = lead.inner || !thread ? "part" : s.kind;
    const n = batch.length;
    const all = [...new Set(batch.map((u) => this.name(u)))];
    const one = n === 1;
    const the = list(
      all.map((x) => {
        const many = batch.filter((u) => this.name(u) === x).length;
        return many > 1 ? `${many} × ${small(x)}` : `the ${small(x)}`;
      }),
      3,
    );
    // After a sentence about the base, "it" would be the base. Whether that lies on a table or hangs on a wall the shapes do not say.
    const it = start !== null ? the : one ? "it" : "them";
    const turning = kind === "screw" || kind === "nut";
    const turn = one && kind === "part" ? this.tryTurn(lead, there) : null;
    const sides = [...new Set(batch.map((u) => from(u.out)))];
    const way = sides.length > 2 ? "each from its own side" : list(sides);
    // What it comes to lie against, the most important first, unless that is everything there is.
    const against = [
      ...new Set(
        there
          .filter((j) => batch.some((u) => u.parts.some((i) => this.order.touches(i, j))))
          .sort((a, b) => this.shapes[b]!.volume - this.shapes[a]!.volume)
          .map((j) => this.names[j]!),
      ),
    ]
      .filter((x) => !all.includes(x))
      .slice(0, 3)
      .map((x) => `the ${small(x)}`);
    // "Turn the screw in", but "Turn in 2 × screw": a number and a name do not stand well before the last word.
    const put = (verb: string, where: string, what = the) =>
      /^\d/.test(what) ? `${verb} ${where} ${what}` : `${verb} ${what} ${where}`;
    const on = kind === "nut" ? "on" : "in";
    const title = turning
      ? put("Turn", on)
      : kind === "pin"
        ? put("Push", "in")
        : kind === "washer"
          ? put("Put", "on")
          : `Add ${the}`;
    const text = [
      ...(start !== null ? [`Take the ${small(this.names[start]!)}.`] : []),
      turn
        ? `Insert ${it} ${way}, then turn it a quarter turn.`
        : `${turning ? put("Turn", on, it) : put(kind === "pin" ? "Push" : "Bring", "in", it)} ${way}.`,
      ...(against.length && !(start !== null && against.length === 1)
        ? [`${one ? "It goes" : "They go"} against ${list(against)}.`]
        : []),
    ].join(" ");
    const far = this.away(batch);
    const notes: NonNullable<Guide["steps"][number]["notes"]> = [];
    for (const u of batch) {
      if (u.way === "tight") {
        this.tight.push(this.name(u));
      }
      if (turn) {
        this.turns.push(`Step ${this.steps.length + 1}: check the proposed quarter turn for "${this.id(u)}".`);
        notes.push({
          kind: "warning",
          text: "Check the turn direction and clearance on the actual parts before using this draft.",
        });
      } else if (u.way === "stuck") {
        const unit = this.name(u);
        const blockers = list([...new Set(u.against.map((j) => `"${this.names[j]}"`))], 4);
        this.stuck.push({ unit, against: blockers, step: this.steps.length + 1, id: this.id(u) });
        notes.push({
          kind: "warning",
          text: `In this draft, "${unit}" passes through ${blockers}. Check the assembly order and the path before using this step.`,
        });
      }
    }
    const tracks = batch.map((u) => ({
      what: this.id(u),
      ...(turn
        ? {
            legs: [
              { by: vector(times(u.out, -far)), do: "insert" },
              { turn, do: "turn" },
            ],
          }
        : turning
          ? { legs: this.turned(u, far, batch) }
          : { from: vector(times(u.out, far)) }),
    }));
    const [first, ...others] = tracks;
    const move: Move = {
      ...first!,
      ...(others.length === 1 && { with: others }),
      ...(others.length > 1 && {
        again: others.map((t) => ("from" in t && String(t.from) === String((first as typeof t).from) ? t.what : t)),
      }),
      ...(turning && { end: "screw" as const }),
    } as Move;
    const view = this.look(batch, there, far);
    // A subassembly comes to the rest later: what it is built on comes with it from there.
    for (const u of batch) {
      if (u.inner) {
        for (const id of this.shapes[u.inner.base]!.body.parts) {
          this.rest.set(id, vector(times(u.out, far)));
        }
      }
    }
    const moves = start === null ? [move] : [this.setDown(start, batch), move];
    return { title, text, ...(notes.length && { notes }), ...(view && { view }), moves };
  }
  /** Past everything it goes through, and then as far as the eye needs to see it apart. */
  private away(batch: Unit[]): number {
    const u = batch[0]!;
    const long = Math.max(...batch.map((b) => this.order.long(b.parts, b.out)));
    return neat(Math.max(u.far, 0) + Math.max(0.3 * Math.min(long, this.order.size / 3), 0.04 * this.order.size));
  }
  /** A screw comes to its hole and is turned in: clockwise for who looks at its head. */
  private turned(u: Unit, far: number, batch: Unit[]): Leg[] {
    const s = this.shapes[u.parts[0]!]!;
    const deep = neat(
      Math.min(
        0.6 * far,
        Math.max(...batch.map((b) => this.order.long(b.parts, b.out))) * (s.kind === "nut" ? 1.5 : 0.7),
      ),
    );
    const axis = u.out.map((x) => Math.round(x * 1e4) / 1e4 + 0) as V;
    return [
      { by: vector(times(u.out, deep - far)), do: "insert" },
      {
        by: vector(times(u.out, -deep)),
        turn: { axis, degrees: -1080, at: vector(s.centre) },
        do: "turn",
        seconds: 2.5,
      },
    ];
  }

  /** The camera stays as long as the parts are seen on their way; else it goes where they are seen best. */
  private look(batch: Unit[], there: number[], far: number): View | undefined {
    const seen = new Set(there);
    const some = batch.length > 3 ? [batch[0]!, batch[batch.length >> 1]!, batch.at(-1)!] : batch;
    const rated = VIEWS.map((v, k) => {
      const e = eye(v);
      let value = v.tilt < 0 ? -0.2 : 0;
      for (const u of some) {
        const i = u.parts.reduce((a, b) => (this.shapes[b]!.volume > this.shapes[a]!.volume ? b : a));
        const hidden = (at: number) => this.eyes[k]!.look(i, (j) => seen.has(j), 40, times(u.out, at)).hidden;
        const toward = dot(e, u.out);
        value +=
          (1 -
            0.35 * hidden(0) -
            0.65 * hidden(0.5 * far) -
            (Math.abs(toward) > 0.9 ? 0.5 : 0) +
            0.3 * Math.min(0.4, toward)) /
          some.length;
      }
      return { v, value: value + (v === this.view ? 0.4 : v.tilt === this.view.tilt ? 0.03 : 0) };
    });
    const best = rated.reduce((a, b) => (b.value > a.value + 1e-6 ? b : a)).v;
    // Small things in a large product are looked at from nearer, with what is round them.
    const all = [...there, ...batch.flatMap((u) => u.parts)];
    const ball = (parts: number[], out: boolean) => {
      const low: V = [Infinity, Infinity, Infinity];
      const high: V = [-Infinity, -Infinity, -Infinity];
      for (const u of out ? batch : [null]) {
        for (const i of u ? u.parts : parts) {
          for (const m of u ? [0, far] : [0]) {
            const s = this.shapes[i]!;
            const d = u ? times(u.out, m) : ([0, 0, 0] as V);
            plus(s.low, d).forEach((x, k) => {
              low[k] = Math.min(low[k]!, x);
            });
            plus(s.high, d).forEach((x, k) => {
              high[k] = Math.max(high[k]!, x);
            });
          }
        }
      }
      return Math.hypot(...minus(high, low)) / 2;
    };
    const near = ball([], true);
    const whole = Math.max(near, ball(all, false));
    const close = near < 0.28 * whole;
    const changed = best !== this.view || this.close !== close || close;
    this.view = best;
    this.close = close;
    return this.steps.length && changed
      ? {
          ...best,
          ...(close && { on: batch.map((u) => this.id(u)), zoom: neat(Math.max(0.35, (1.6 * near) / whole)) }),
        }
      : !this.steps.length && best !== START
        ? { ...best }
        : undefined;
  }
}

/** The guide as a person would lay it out: one line for each small thing. */
export function written(guide: object, wide = 150): string {
  const flat = (v: unknown): string =>
    Array.isArray(v)
      ? `[${v.map(flat).join(", ")}]`
      : v && typeof v === "object"
        ? Object.keys(v).length
          ? `{ ${Object.entries(v)
              .map(([k, x]) => `${JSON.stringify(k)}: ${flat(x)}`)
              .join(", ")} }`
          : "{}"
        : JSON.stringify(v);
  const lay = (v: unknown, pad: string, used: number): string => {
    if (!v || typeof v !== "object") {
      return JSON.stringify(v);
    }
    const one = flat(v);
    if (pad && one.length + used + pad.length <= wide && !("moves" in v)) {
      return one;
    }
    const deep = `${pad}  `;
    return Array.isArray(v)
      ? `[\n${v.map((x) => deep + lay(x, deep, 0)).join(",\n")}\n${pad}]`
      : `{\n${Object.entries(v)
          .map(([k, x]) => `${deep}${JSON.stringify(k)}: ${lay(x, deep, k.length + 4)}`)
          .join(",\n")}\n${pad}}`;
  };
  return `${lay(guide, "", 0)}\n`;
}
