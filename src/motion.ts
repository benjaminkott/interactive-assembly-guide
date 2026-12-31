/** The guide as numbers, for a program that draws it by itself: where each part and the camera are in every picture. An unseen player plays it, as for a film. docs/motion.md explains the two files. */
import { Box3, Vector3 } from "three";
import type { GuideSource } from "./archive.js";
import type { AssemblyGuide } from "./assembly-guide.js";
import { ADDED, TOGETHER, turnsFrom } from "./ending.js";
import { breathe, everyPage, go, unseen } from "./export.js";
import { ratioOf, scaled, SHAPES, type FilmShape } from "./film-size.js";
import { BENDING, ENDING, say } from "./format.js";
import type { Drawn } from "./drawn-parts.js";
import type { Seen } from "./stage.js";
import type { Run } from "./timeline.js";

export interface MotionOptions {
  /** Pictures a second; 30 if left out. */
  fps?: number;
  /** The shape of the picture that the camera is for; `wide` if left out. */
  shape?: FilmShape;
  width?: number;
  height?: number;
  /** The pages, as for a film; all of them if left out. */
  steps?: number[];
}
/** Numbers in the binary file, from byte `at` on: little-endian, four bytes each. */
export interface Block {
  at: number;
  length: number;
  type: "f32" | "u32" | "i32";
}
/** Something that changes: each value counts from its frame until the next one. */
export interface Keys {
  frames: Block;
  values: Block;
}
export interface MotionPart {
  name: string;
  label: string;
  kind: "part" | "bought" | "context";
  color: string;
  /** Corners, three numbers each, and triangles, three corners each. */
  mesh: { points: Block; triangles: Block };
  /** Twelve numbers a key: the upper three rows of a 4x4 matrix, row by row. */
  matrix: Keys;
  /** One number a key: 0 is hidden, 1 is solid. */
  opacity: Keys;
  /** Only for a part that changes its shape. A value is the number of one of the `shapes`, or -1 for the mesh. */
  shape?: Keys & { count: number; shapes: Block };
}
export interface Moment {
  kind: string;
  start: number;
  end: number;
  what: string;
  parts: string[];
  /** The guide's own word, where it has one. */
  word?: string;
}
/** A label that points at a place of a part. */
export interface MotionMark {
  /** The name in the guide, and the part whose matrix the label follows. */
  on: string;
  part: string;
  /** The place in the finished product, before the matrix. */
  at: [number, number, number];
  text: string;
  start: number;
  end: number;
}
export interface MotionPage {
  page: number;
  kind: "overview" | "chapter" | "step" | "chapter-end" | "finish";
  number: string;
  chapter: number | null;
  title: string;
  text: string;
  notes: { warning: boolean; text: string }[];
  /** The first frame and the last one. */
  start: number;
  end: number;
  /** The picture jumps here; from any other page to the next it flows. */
  cut: boolean;
  /** The names that the guide moves here, and the parts these are. */
  moves: string[];
  parts: string[];
  through: string[];
  moments: Moment[];
  marks: MotionMark[];
}
export interface Motion {
  format: "assembly-guide-motion";
  version: 1;
  title: string;
  text: string;
  language: string;
  choices: string[];
  unit: "mm";
  up: "z";
  fps: number;
  frames: number;
  size: { width: number; height: number };
  binary: string;
  /** Twelve numbers a key: eye, target and up, three each, then the angle and the shift across and up. */
  camera: Keys;
  groups: Record<string, string[]>;
  parts: MotionPart[];
  pages: MotionPage[];
  /** What the guide has and these files have not. */
  missing: ("glue" | "cables" | "cuts")[];
}

/** Seconds that the last picture of a page stands, and that of the first and the last page. */
const HOLD = 0.92;

class Binary {
  private pieces: Uint8Array<ArrayBuffer>[] = [];
  private at = 0;
  add(type: Block["type"], numbers: ArrayLike<number>): Block {
    const own = type === "f32" ? Float32Array : type === "u32" ? Uint32Array : Int32Array;
    const made = own.from(numbers);
    const block = { at: this.at, length: made.length, type };
    this.pieces.push(new Uint8Array(made.buffer));
    this.at += made.byteLength;
    return block;
  }
  get blob(): Blob {
    return new Blob(this.pieces);
  }
}
/** Keeps a row of numbers only where it differs from the last one. */
class Track {
  frames: number[] = [];
  values: number[] = [];
  private last: ArrayLike<number> | null = null;
  constructor(private readonly near = 1e-6) {}
  add(frame: number, now: number[]): void {
    const { last } = this;
    if (last && now.every((x, i) => Math.abs(x - last[i]!) <= this.near)) {
      return;
    }
    this.last = now;
    this.frames.push(frame);
    for (const x of now) {
      this.values.push(x);
    }
  }
  keys(to: Binary, type: Block["type"] = "f32"): Keys {
    return { frames: to.add("u32", this.frames), values: to.add(type, this.values) };
  }
}
const equal = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => {
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i]! - b[i]!) > 1e-4) {
      return false;
    }
  }
  return true;
};
/** What is written down of one part. */
class Followed {
  readonly matrix = new Track();
  readonly opacity = new Track(1e-4);
  readonly shape = new Track();
  readonly shapes: Float32Array[] = [];
  add(frame: number, { mesh, shapes, bent, spread }: Drawn): void {
    const there = mesh.visible ? mesh.material.opacity : 0;
    this.opacity.add(frame, [there]);
    if (!there) {
      return;
    }
    const e = mesh.matrix.elements;
    this.matrix.add(
      frame,
      [0, 1, 2].flatMap((row) => [0, 1, 2, 3].map((column) => e[4 * column + row]!)),
    );
    this.shape.add(frame, [bent || spread ? this.known(shapes[1]!.geometry.getAttribute("position").array) : -1]);
  }
  /** The number of a shape. The latest are the likeliest: a part rests as it was, or goes back the way it came. */
  private known(points: ArrayLike<number>): number {
    const at = this.shapes.findLastIndex((s) => equal(s, points));
    return at < 0 ? this.shapes.push(Float32Array.from(points)) - 1 : at;
  }
}
function cameraOf({ camera, far }: Seen): number[] {
  camera.updateMatrixWorld();
  const axis = (i: number) => new Vector3().setFromMatrixColumn(camera.matrixWorld, i);
  const eye = axis(3);
  const p = camera.projectionMatrix.elements;
  return [
    ...eye.toArray(),
    ...eye.clone().addScaledVector(axis(2), -far).toArray(),
    ...axis(1).toArray(),
    (360 / Math.PI) * Math.atan(1 / p[5]!),
    p[8]! / 2,
    p[9]! / 2,
  ];
}

export async function motion(
  player: AssemblyGuide,
  source: GuideSource,
  { fps = 30, shape = "wide", width, height, steps }: MotionOptions = {},
): Promise<{ motion: Motion; binary: Blob }> {
  const usual = SHAPES[shape];
  const of = scaled(width || height ? { width: width ?? usual.width, height: height ?? usual.height } : usual);
  const scale = ratioOf(of);
  const { covered = { top: 0, right: 0, bottom: 0, left: 0 } } = of;
  const beyond = {
    top: covered.top / scale,
    right: covered.right / scale,
    bottom: covered.bottom / scale,
    left: covered.left / scale,
  };
  // Nothing is drawn, so the canvas is as small as it can be; the camera goes by the page's pixels.
  const size = {
    width: Math.round(of.width / scale - beyond.left - beyond.right),
    height: Math.round(of.height / scale - beyond.top - beyond.bottom),
    ratio: 0.1,
    calm: false,
    beyond,
  };
  return unseen(player, source, { ...size, choices: player.ways.join() }, async (twin) => {
    const { guide, timeline, loaded, stage, groups } = twin.inside;
    const { language } = player;
    const lens = new Track();
    const all = new Map<string, Followed>();
    let seen: Seen | null = null;
    let camera: number[] = [];
    stage.watch = (now) => {
      seen = now;
      camera = cameraOf(now);
    };
    let frame = 0;
    const pages: MotionPage[] = [];
    for (const page of steps ?? everyPage(twin)) {
      await go(twin, page);
      const cut = !pages.length || twin.fading.picture !== null || pages.at(-1)!.page !== page - 1;
      if (cut) {
        twin.settle();
      }
      const start = frame;
      const times: number[] = [];
      for (let moves = true; moves; ) {
        moves = twin.advance(1 / fps);
        lens.add(frame, camera);
        for (const [name, part] of seen!.parts) {
          let own = all.get(name);
          if (!own) {
            all.set(name, (own = new Followed()));
          }
          own.add(frame, part);
        }
        times.push(twin.seconds);
        frame++;
        await breathe();
      }
      const mark = twin.markOf(page);
      frame += Math.round((page && !mark ? HOLD : 2 * HOLD) * fps);
      const plan = page ? timeline.steps[page - 1]! : null;
      const finish = page > twin.count;
      const { number, chapter } = twin.placed(page);
      const { title, text, notes } = twin.about(page);
      const at = (time: number) => {
        const i = times.findIndex((t) => t >= time - 1e-6);
        return start + (i < 0 ? times.length - 1 : i);
      };
      const ran = plan?.runs.flatMap((run) => run.ways.map((w) => w.what)) ?? [];
      const step = guide.steps[page - 1];
      const members = (names: string[]) => [...new Set(names.flatMap((n) => timeline.members(n)))];
      pages.push({
        page,
        kind: !page ? "overview" : finish ? "finish" : mark ? (mark === "end" ? "chapter-end" : "chapter") : "step",
        number,
        chapter,
        title,
        text,
        notes,
        start,
        end: frame - 1,
        cut,
        moves: [...new Set(ran)],
        parts: members(ran),
        through: members((finish ? guide.finish?.through : step?.through) ?? []),
        moments: (finish
          ? [
              { kind: "together", from: TOGETHER, to: TOGETHER },
              ...(timeline.end!.added.size
                ? [{ kind: "added", from: ADDED.from, to: ADDED.from + ADDED.each, parts: [...timeline.end!.added] }]
                : []),
              { kind: "round", from: turnsFrom(timeline.end!.added.size > 0), to: plan!.length },
            ]
          : (plan?.runs ?? []).flatMap((run) => momentsOf(run, language))
        )
          .map(({ from, to, ...m }: Told) => ({
            what: "",
            parts: members(m.what ? [m.what] : []),
            ...m,
            start: at(from),
            end: at(to),
          }))
          .sort((a, b) => a.start - b.start),
        // The player shows them as long as the step is there.
        marks: (step?.marks ?? []).flatMap((m): MotionMark[] => {
          const own = timeline.members(m.on).filter((n) => plan!.visible.has(n));
          const part = own[0];
          if (part === undefined) {
            return [];
          }
          const middle = () =>
            own.reduce((box, n) => box.union(seen!.parts.get(n)!.box), new Box3()).getCenter(new Vector3());
          const place = m.at ? new Vector3(...m.at) : middle();
          return [{ on: m.on, part, at: place.toArray(), text: say(m.text, language), start, end: frame - 1 }];
        }),
      });
    }
    const binary = new Binary();
    const parts = [...all].flatMap(([name, own]): MotionPart[] => {
      // What no picture shows is left out, such as the parts of a way that is not taken.
      if (!own.matrix.frames.length) {
        return [];
      }
      const said = guide.parts?.[name];
      const [, hull] = seen!.parts.get(name)!.shapes;
      return [
        {
          name,
          label: say(said?.name, language) || name,
          kind: said?.kind ?? "part",
          color: said?.color ?? loaded.get(name)!.color,
          mesh: {
            points: binary.add("f32", hull!.points),
            triangles: binary.add("u32", hull!.geometry.index!.array),
          },
          matrix: own.matrix.keys(binary),
          opacity: own.opacity.keys(binary),
          ...(own.shapes.length && {
            shape: {
              ...own.shape.keys(binary, "i32"),
              count: own.shapes.length,
              shapes: binary.add("f32", joined(own.shapes)),
            },
          }),
        },
      ];
    });
    const runs = pages.flatMap(({ page }) => (page ? timeline.steps[page - 1]!.runs : []));
    const missing: Motion["missing"] = [
      ...(runs.some((r) => r.glue) ? (["glue"] as const) : []),
      ...(timeline.fixed.length || timeline.steps.some((s) => s.runs.some((r) => r.wiring))
        ? (["cables"] as const)
        : []),
      ...(runs.some((r) => r.cut) ? (["cuts"] as const) : []),
    ];
    return {
      motion: {
        format: "assembly-guide-motion",
        version: 1,
        title: say(guide.title, language),
        text: say(guide.intro, language),
        language,
        choices: player.ways,
        unit: "mm",
        up: "z",
        fps,
        frames: frame,
        size: { width: of.width, height: of.height },
        binary: "motion.bin",
        camera: lens.keys(binary),
        groups,
        parts,
        pages,
        missing,
      },
      binary: binary.blob,
    };
  });
}
interface Told {
  kind: string;
  from: number;
  to: number;
  what?: string;
  parts?: string[];
  word?: string;
}
/** What a movement does, and when: its glue or its cut, each stretch of its way, and how it ends. Times are seconds of the page. */
function momentsOf(run: Run, language: string): Told[] {
  const what = run.move.what ?? "";
  if (run.wiring) {
    return [{ kind: "cable", from: run.from, to: run.to }];
  }
  /** One of the player's own words is the kind; a text of the guide goes beside it. */
  const told = (word: unknown, own: readonly string[], other: string) =>
    typeof word === "string" && own.includes(word)
      ? { kind: word }
      : { kind: other, ...(word ? { word: say(word as string, language) } : {}) };
  const { end } = run.move;
  return [
    ...(run.glue ? [{ kind: "apply-glue", ...run.glue, what }] : []),
    ...(run.cut ? [{ kind: "cut", ...run.cut, what }] : []),
    ...run.ways[0]!.stretches.map((s) => ({
      ...told(s.do, BENDING, s.bends ? "bend" : "move"),
      from: run.from + s.from,
      to: run.from + s.to,
      what,
    })),
    { ...told(end, ENDING, "in-place"), from: run.to, to: run.to, what },
  ];
}
function joined(all: Float32Array[]): Float32Array {
  const out = new Float32Array(all.reduce((sum, a) => sum + a.length, 0));
  let at = 0;
  for (const a of all) {
    out.set(a, at);
    at += a.length;
  }
  return out;
}
