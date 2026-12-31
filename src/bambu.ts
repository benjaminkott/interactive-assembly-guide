/**
 * Writes a guide into a print file as Bambu Studio's own assembly guide: Metadata/assembly_model.json, the product
 * from the file's printed parts, and Metadata/assembly_step.json, the steps. The plates stay as they are.
 *
 * Bambu Studio has only what is on the plates and only moves it as a whole. What is bought or not the product's is left to
 * the words, and a part that bends is seen flat in its own step and not after it.
 */
import { modelsIn, unzip } from "./archive.js";
import { strFromU8, strToU8, zipSync, type Zippable } from "fflate";
import { Box3, BufferAttribute, MathUtils, Matrix4, Quaternion, Ray, Vector3 } from "three";
import { range, type Bends, type Bent } from "./bend.js";
import {
  MIDDLE,
  WINDOW,
  even,
  notes,
  outline,
  type Going,
  type Happening,
  type Seen,
  type Sign,
} from "./bambu-notes.js";
import { GuideError, partNames, Problem, say, unknownNames, type Guide, type View } from "./format.js";
import { matches, partsOf } from "./variant.js";
import { chaptersOf, chosen, letter, namesOf, paged, picksOf, placesOf, plan } from "./choices.js";
import { needed } from "./paper.js";
import { answersOf, inStep, supplyKey } from "./when.js";
import { TURN, Timeline, angle, axisOf, turns, type Mark, type Run, type StepPlan, type Stretch } from "./timeline.js";
import { lift } from "./lift.js";
import { joined, wiresOf } from "./pins.js";
import { attribute, meshOf, objectsOf, shapesIn, transformOf, type Shape, type Triangle } from "./threemf.js";
import { fill, words } from "./words.js";

export { plain3mf } from "./load.js";

/** A closed body: what can lie on a plate alone. */
interface Piece extends Shape {
  volume: number;
  area: number;
  centre: Vector3;
  spread: number;
  hits: (p: Vector3, tolerance: number) => boolean;
}
/** `local` puts a volume into its object; its shape is as the file has it, its pieces are as the object has them. */
interface Volume {
  local: Matrix4;
  id: number;
  path: string;
  xml: string;
  settings: string;
  shape: Shape;
  pieces: Piece[];
}
interface Printed {
  id: string;
  name: string;
  volumes: Volume[];
}
interface Target {
  part: string /** the printed object it has to be, as a pattern */;
  print?: string | undefined;
  piece: Piece;
  tolerance: number;
  taken: boolean;
}
interface Found {
  target: Target;
  pose: Matrix4;
}
interface Placed {
  part: string;
  name: string /** the volume in the file; a copy of a part has the one of the first */;
  uuid: string /** the object it is printed in */;
  object: string;
  middle: Vector3;
  pose: Matrix4;
  shape: Shape;
}

const STEPS = "Metadata/assembly_step.json";
const MODEL = "Metadata/assembly_model.json";
const SETTINGS = "Metadata/model_settings.config";
const ROOT = "3D/3dmodel.model";
/** The window the cameras are set for; Bambu Studio scales them to its own. */
const { width: WIDTH, height: HEIGHT } = WINDOW;
const ROOM = { width: 600, height: 480 };
const FAR = 1000;
/** How far a printed part may be off the finished one, mm; a part flattened from its bent shape is less exact. */
const EXACT = 0.05;
const FLATTENED = 1.5;

const uuid = () => globalThis.crypto.randomUUID();
const unescapeXml = (s: string) =>
  s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e: string) => ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" })[e]!);
/** The bodies of a mesh. A copy that is moved keeps the bodies its original has. */
function piecesOf(shape: Shape): Piece[] {
  const same = new Map<string, number>();
  const id = shape.points.map((p) => {
    const key = p
      .toArray()
      .map((x) => Math.round(x * 1e4))
      .join();
    let i = same.get(key);
    if (i === undefined) {
      same.set(key, (i = same.size));
    }
    return i;
  });
  const up = Array.from({ length: same.size }, (_, i) => i);
  const top = (i: number): number => {
    while (up[i] !== i) {
      i = up[i] = up[up[i]!]!;
    }
    return i;
  };
  for (const [a, b, c] of shape.faces) {
    up[top(id[a]!)] = top(id[b]!);
    up[top(id[b]!)] = top(id[c]!);
  }
  const out = new Map<number, Shape & { own: Map<number, number> }>();
  shape.faces.forEach((face, i) => {
    const root = top(id[face[0]]!);
    let s = out.get(root);
    if (!s) {
      out.set(root, (s = { points: [], faces: [], raw: [], own: new Map() }));
    }
    const { own, points } = s;
    s.faces.push(
      face.map((v) => {
        let k = own.get(v);
        if (k === undefined) {
          own.set(v, (k = points.push(shape.points[v]!) - 1));
        }
        return k;
      }) as Triangle,
    );
    s.raw.push(shape.raw[i] ?? "");
  });
  return [...out.values()].map(({ points, faces, raw }) => measured({ points, faces, raw }));
}

function measured(shape: Shape): Piece {
  const centre = new Vector3();
  const at = shape.points[0]!;
  const u = new Vector3();
  const v = new Vector3();
  const w = new Vector3();
  const n = new Vector3();
  let volume = 0;
  let spread = 0;
  let area = 0;
  for (const [a, b, c] of shape.faces) {
    u.subVectors(shape.points[a]!, at);
    v.subVectors(shape.points[b]!, at);
    w.subVectors(shape.points[c]!, at);
    const own = u.dot(n.crossVectors(v, w)) / 6;
    volume += own;
    centre.addScaledVector(n.copy(u).add(v).add(w), own / 4);
    area += n.crossVectors(v.clone().sub(u), w.clone().sub(u)).length() / 2;
    spread += (own / 10) * (u.lengthSq() + v.lengthSq() + w.lengthSq() + u.dot(v) + v.dot(w) + w.dot(u));
  }
  if (Math.abs(volume) > 1e-6) {
    centre.divideScalar(volume);
    spread = Math.sqrt(Math.max(0, spread / volume - centre.lengthSq()));
    centre.add(at);
  }
  let hits: Piece["hits"] | undefined;
  return {
    ...shape,
    volume: Math.abs(volume),
    area,
    centre,
    spread,
    hits: (p, tolerance) => (hits ??= surface(shape))(p, tolerance),
  };
}

/** Is a point on the surface? Two exports do not cut a face into the same triangles, so corners alone do not tell. */
function surface({ points, faces }: Shape): Piece["hits"] {
  const all = new Vector3(-Infinity, -Infinity, -Infinity);
  const least = new Vector3(Infinity, Infinity, Infinity);
  for (const p of points) {
    all.max(p);
    least.min(p);
  }
  const cell = Math.max(2, Math.max(...all.clone().sub(least).toArray()) / 40);
  const grid = new Map<number, number[]>();
  const key = (x: number, y: number, z: number) => (x + 1024) * 4194304 + (y + 1024) * 2048 + z + 1024;
  const boxes = faces.map((f) => {
    const [a, b, c] = f.map((i) => points[i]!) as [Vector3, Vector3, Vector3];
    return { low: a.clone().min(b).min(c), high: a.clone().max(b).max(c) };
  });
  const into = (x: number, k: "x" | "y" | "z") => Math.floor((x - least[k]) / cell);
  boxes.forEach(({ low, high }, i) => {
    for (let x = into(low.x - 1, "x"); x <= into(high.x + 1, "x"); x++) {
      for (let y = into(low.y - 1, "y"); y <= into(high.y + 1, "y"); y++) {
        for (let z = into(low.z - 1, "z"); z <= into(high.z + 1, "z"); z++) {
          const k = key(x, y, z);
          const at = grid.get(k);
          if (at) {
            at.push(i);
          } else {
            grid.set(k, [i]);
          }
        }
      }
    }
  });
  const u = new Vector3();
  const v = new Vector3();
  const w = new Vector3();
  const q = new Vector3();
  const edge = (p: Vector3, a: Vector3, b: Vector3) => {
    u.subVectors(b, a);
    const t = MathUtils.clamp(w.subVectors(p, a).dot(u) / (u.lengthSq() || 1), 0, 1);
    return q.copy(a).addScaledVector(u, t).distanceTo(p);
  };
  const off = (p: Vector3, [i, j, k]: Triangle) => {
    const a = points[i]!;
    const b = points[j]!;
    const c = points[k]!;
    u.subVectors(b, a);
    v.subVectors(c, a);
    w.subVectors(p, a);
    const uu = u.lengthSq();
    const uv = u.dot(v);
    const vv = v.lengthSq();
    const wu = w.dot(u);
    const wv = w.dot(v);
    const d = uu * vv - uv * uv;
    const s = (vv * wu - uv * wv) / d;
    const t = (uu * wv - uv * wu) / d;
    return d > 1e-12 && s >= 0 && t >= 0 && s + t <= 1
      ? w.addScaledVector(u, -s).addScaledVector(v, -t).length()
      : Math.min(edge(p, a, b), edge(p, b, c), edge(p, c, a));
  };
  return (p, tolerance) =>
    (grid.get(key(into(p.x, "x"), into(p.y, "y"), into(p.z, "z"))) ?? []).some((i) => off(p, faces[i]!) <= tolerance);
}

const alike = (a: Piece, b: Piece, tolerance: number) =>
  Math.abs(a.volume - b.volume) <= Math.min(a.volume * 0.08, a.area * 0.02 + (tolerance > EXACT ? a.volume : 0)) &&
  Math.abs(a.spread - b.spread) <= tolerance;
const some = <T>(all: T[], count: number): T[] =>
  all.length <= count ? all : Array.from({ length: count }, (_, i) => all[Math.floor((i * all.length) / count)]!);
const SQUARE: Quaternion[] = [0, 1, 2, 3].flatMap((i) =>
  [
    [0, 0],
    [90, 0],
    [180, 0],
    [270, 0],
    [0, 90],
    [0, -90],
  ].map(([x, y]) =>
    new Quaternion()
      .setFromAxisAngle(new Vector3(0, 0, 1), (i * Math.PI) / 2)
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), MathUtils.degToRad(x!)))
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), MathUtils.degToRad(y!))),
  ),
);

/** Every way to lay a printed piece on a finished one. The two corners that fix a turn are corners of the hull, which every export has. */
function fits(from: Piece, to: Piece, tolerance: number): Matrix4[] {
  if (!alike(from, to, tolerance)) {
    return [];
  }
  const own = from.points.map((p) => p.clone().sub(from.centre));
  const a = own.reduce((m, p) => (p.lengthSq() > m.lengthSq() ? p : m));
  const cross = new Vector3();
  const across = (p: Vector3) => cross.crossVectors(a, p).lengthSq();
  const b = own.reduce((m, p) => (across(p) > across(m) ? p : m));
  const theirs = [
    ...new Map(
      to.points.map((p) => [
        p
          .toArray()
          .map((x) => x.toFixed(3))
          .join(),
        p.clone().sub(to.centre),
      ]),
    ).values(),
  ];
  const la = a.length();
  const lb = b.length();
  const dot = a.dot(b);
  const frame = (p: Vector3, q: Vector3) => {
    const x = p.clone().normalize();
    const z = x.clone().cross(q).normalize();
    return new Matrix4().makeBasis(x, z.clone().cross(x), z);
  };
  const back = frame(a, b).transpose();
  const sample = some(own, 60);
  const out: { turn: Quaternion; pose: Matrix4 }[] = [];
  const seconds = theirs.filter((p) => Math.abs(p.length() - lb) <= tolerance);
  const slack = 0.01 + tolerance / la;
  for (const p of theirs) {
    if (Math.abs(p.length() - la) <= tolerance) {
      for (const q of seconds) {
        if (Math.abs(p.dot(q) - dot) > tolerance * (la + lb)) {
          continue;
        }
        let turn = new Quaternion().setFromRotationMatrix(frame(p, q).multiply(back));
        const square = SQUARE.find((s) => s.angleTo(turn) < slack);
        if (square) {
          turn = square;
        }
        if (out.some((o) => o.turn.angleTo(turn) < slack)) {
          continue;
        }
        const pose = new Matrix4()
          .makeRotationFromQuaternion(turn)
          .setPosition(to.centre)
          .multiply(new Matrix4().makeTranslation(from.centre.clone().negate()));
        if (sample.every((s) => to.hits(s.clone().applyQuaternion(turn).add(to.centre), tolerance))) {
          out.push({ turn, pose });
        }
        if (out.length >= 48) {
          break;
        }
      }
    }
  }
  const still = new Quaternion();
  return out.sort((x, y) => x.turn.angleTo(still) - y.turn.angleTo(still)).map((o) => o.pose);
}

/** Where every body of a printed object ends up, or null when the product does not have them all. */
function place(printed: Printed, all: Target[]): Map<Piece, Found> | null {
  const targets = [...all.filter((t) => t.print && matches(t.print, printed.name)), ...all.filter((t) => !t.print)]; // of equal bodies the one that asks for this object
  const out = new Map<Piece, Found>();
  const rest = printed.volumes.flatMap((v) => v.pieces).sort((a, b) => b.volume - a.volume);
  const free = (used: Set<Target>) => targets.filter((t) => !t.taken && !used.has(t));
  const used = new Set<Target>();
  const largest = rest[0]!.volume;
  while (rest.length) {
    const first = rest[0]!;
    const exact = first.volume < 0.2 * largest; // a small body alone fits a bent part everywhere: it has to be the very shape
    let best: { all: Map<Piece, Found>; off: number } | null = null;
    // A round body fits every way round: then the next one, with corners, finds the turn.
    search: for (const seed of rest.slice(0, 4)) {
      for (const target of free(used)) {
        if (!exact || target.tolerance === EXACT) {
          for (const pose of fits(seed, target.piece, target.tolerance)) {
            const now = new Map<Piece, Found>([[seed, { target, pose }]]);
            const mine = new Set([...used, target]);
            let off = 0;
            for (const other of rest) {
              if (other !== seed) {
                const at = other.centre.clone().applyMatrix4(pose);
                const hit = free(mine).find((t) => {
                  const near = Math.max(t.tolerance, target.tolerance);
                  return (
                    at.distanceTo(t.piece.centre) <= near &&
                    alike(other, t.piece, near) &&
                    some(other.points, 24).every((p) => t.piece.hits(p.clone().applyMatrix4(pose), near))
                  );
                });
                if (hit) {
                  now.set(other, { target: hit, pose });
                  mine.add(hit);
                  off += at.distanceTo(hit.piece.centre);
                }
              }
            }
            if (
              now.has(first) &&
              (!best || now.size > best.all.size || (now.size === best.all.size && off < best.off - 1e-3))
            ) {
              best = { all: now, off };
            }
            if (best?.all.size === rest.length && target.tolerance === EXACT) {
              break search;
            }
          }
        }
      }
    }
    if (!best) {
      return null;
    }
    for (const [piece, found] of best.all) {
      out.set(piece, found);
      used.add(found.target);
      rest.splice(rest.indexOf(piece), 1);
    }
  }
  return out;
}

function printedObjects(files: Record<string, Uint8Array>): Printed[] {
  const root = strFromU8(files[ROOT]!);
  const settings = strFromU8(files[SETTINGS]!);
  const docs = new Map<string, ReturnType<typeof objectsOf>>();
  const doc = (path: string) => {
    let d = docs.get(path);
    if (!d) {
      docs.set(path, (d = objectsOf(strFromU8(files[path]!))));
    }
    return d;
  };
  return objectsOf(root).flatMap(({ xml, head }) => {
    const id = attribute(head, "id")!;
    const own = new RegExp(`<object id="${id}">[\\s\\S]*?</object>`).exec(settings)?.[0] ?? "";
    const volumes = [...xml.matchAll(/<component\s[^>]*?\/>/g)].flatMap(([c]): Volume[] => {
      const path = attribute(c, "p:path")?.replace(/^\//, "");
      const part = attribute(c, "objectid")!;
      const mesh = path && files[path] ? doc(path).find((o) => attribute(o.head, "id") === part)?.xml : undefined;
      const set = new RegExp(`<part id="${part}"[\\s\\S]*?</part>`).exec(own)?.[0];
      if (!path || !mesh || !set) {
        return [];
      }
      const shape = meshOf(mesh);
      const local = transformOf(c);
      return shape.faces.length
        ? [
            {
              local,
              id: Number(part),
              path,
              xml: mesh,
              settings: set,
              shape,
              pieces: piecesOf({ ...shape, points: shape.points.map((p) => p.clone().applyMatrix4(local)) }),
            },
          ]
        : [];
    });
    const name = unescapeXml(
      /<metadata key="name" value="([^"]*)"/.exec(own.split("<part ")[0]!)?.[1] ?? `object ${id}`,
    );
    return /<component\s/.test(xml) || volumes.length ? [{ id, name, volumes }] : [];
  });
}

/** The finished parts of the guide, by their names in it: all of its model, and what it takes out of other files. */
function finished(guide: Guide, model: Uint8Array, others: Record<string, Uint8Array>): Map<string, Shape> {
  const own = shapesIn(modelsIn(model));
  const parts = partNames(guide, own.keys());
  const all = new Map([...own].filter(([name]) => parts.has(name)));
  const read = new Map<string, Map<string, Shape>>();
  for (const [id, p] of Object.entries(guide.parts ?? {})) {
    if (p.file && !others[p.file]) {
      throw new GuideError([new Problem(["parts", id], `${p.file} is not there`, "file")]);
    }
    if (p.file && !read.has(p.file)) {
      read.set(p.file, shapesIn(modelsIn(others[p.file]!)));
    }
    const file = p.file ? read.get(p.file)! : own;
    const from = p.object ? file.get(p.object) : p.file ? [...file.values()][0] : undefined;
    if (from) {
      all.set(id, from);
    } else if (p.file || p.object) {
      all.delete(id);
    }
  }
  return all;
}

/** A bent part in one of its shapes. */
function shaped(shape: Shape, bent: Bent): Vector3[] {
  const flat = Float32Array.from(shape.points.flatMap((p) => p.toArray()));
  const own = bent.bend.coords(new BufferAttribute(flat, 3));
  const to = new Float32Array(flat.length);
  bent.bend.apply(bent, own, range(own), to);
  return shape.points.map((_, i) => new Vector3().fromArray(to, 3 * i));
}
const at = (bend: Bends, i: number): Bent => ({ bend, a: bend.shapes[i]!, b: bend.shapes[i]!, k: 0 });

/** The moments of a step worth a frame: its beginning, every turn of the camera and every stop or corner of what moves. A turn is cut so that the short way round is the right one. */
function moments(timeline: Timeline, plan: StepPlan): number[] {
  const out = [0, ...plan.cues.map((c) => c.from).filter((t) => t > 0)];
  for (const run of plan.runs) {
    for (const way of run.ways) {
      for (const s of way.stretches) {
        const time = (x: number) => run.from + s.from + (s.to - s.from) * x;
        if (s.pieces) {
          // About several axes each piece is cut for itself, and every corner is a frame.
          s.pieces.forEach((piece, i) => {
            const n = Math.ceil(Math.max(Math.abs(turns(piece)), 1) / 120);
            for (let k = 1; k <= n; k++) {
              out.push(run.from + timeline.reaches(s, i, k / n));
            }
          });
          continue;
        }
        const turn = Math.abs(s.places.at(-1)!.degrees - s.places[0]!.degrees);
        const parts = Math.ceil(Math.max(turn, 1) / 120);
        for (let i = 1; i <= parts; i++) {
          out.push(time(i / parts));
        }
        const seen =
          s.places.length > 2
            ? Array.from({ length: 201 }, (_, i) => ({
                time: time(i / 200),
                place: timeline.along(way, s.from + ((s.to - s.from) * i) / 200),
              }))
            : [];
        let from = 0;
        for (const corner of s.places.slice(1, -1)) {
          let near = from;
          for (let i = from; i < seen.length; i++) {
            const off = (k: number) =>
              seen[k]!.place.move.distanceTo(corner.move) + Math.abs(seen[k]!.place.degrees - corner.degrees);
            if (off(i) < off(near) - 1e-6) {
              near = i;
            } else if (off(i) > off(near) + 1) {
              break;
            }
          }
          out.push(seen[near]!.time);
          from = near;
        }
      }
    }
  }
  return out.sort((a, b) => a - b).filter((t, i, all) => !i || t - all[i - 1]! > 1e-3);
}

const flatMatrix = (m: Matrix4): number[] =>
  m
    .clone()
    .transpose()
    .elements.map((x) => Number(x.toFixed(9)) + 0);
const STILL = flatMatrix(new Matrix4());

function camera(view: View, points: Vector3[]) {
  const a = MathUtils.degToRad(view.turn);
  const e = MathUtils.degToRad(MathUtils.clamp(view.tilt, -89, 89));
  const z = new Vector3(Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e));
  const x = new Vector3(0, 0, 1).cross(z).normalize();
  const y = z.clone().cross(x);
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = low.clone().negate();
  for (const p of points) {
    const q = new Vector3(p.dot(x), p.dot(y), p.dot(z));
    low.min(q);
    high.max(q);
  }
  const mid = low.clone().add(high).multiplyScalar(0.5);
  const size = high.clone().sub(low);
  const zoom = Math.min(ROOM.width / Math.max(size.x, 1), ROOM.height / Math.max(size.y, 1)) * (view.zoom ?? 1);
  const near = FAR / 2;
  const far = FAR * 1.5;
  const turn = new Matrix4().makeBasis(x, y, z).transpose();
  const target = x
    .clone()
    .multiplyScalar(mid.x - (MIDDLE.x - WIDTH / 2) / zoom)
    .addScaledVector(y, mid.y)
    .addScaledVector(z, mid.z);
  return {
    towards: z,
    matrix: {
      view_matrix: flatMatrix(
        new Matrix4().makeTranslation((MIDDLE.x - WIDTH / 2) / zoom - mid.x, -mid.y, -mid.z - FAR).multiply(turn),
      ),
      projection_matrix: [
        (2 * zoom) / WIDTH,
        0,
        0,
        0,
        0,
        (2 * zoom) / HEIGHT,
        0,
        0,
        0,
        0,
        -2 / (far - near),
        -(far + near) / (far - near),
        0,
        0,
        0,
        1,
      ],
      camera_target: target.toArray(),
      camera_zoom: zoom,
    },
    screen: (p: Vector3) => ({ x: MIDDLE.x + (p.dot(x) - mid.x) * zoom, y: MIDDLE.y - (p.dot(y) - mid.y) * zoom }),
  };
}

interface Told {
  step: Guide["steps"][number];
  title: string;
  place: number;
  timeline: Timeline;
  index: number;
  cables: ReturnType<typeof wiresOf>["put"];
  /** The ways its picture is drawn with. */
  picks: string[];
}
/** The parts that the steps of a guide show or move. */
const usedIn = (guide: Guide): Set<string> => new Set(partsOf(guide, guide.steps.flatMap(inStep)));
/** Which parts there are for each set of answers; none where the answers leave no step. */
function partsWith(guide: Guide): (picks: string[]) => ReadonlySet<string> {
  const places = placesOf(guide);
  const known = new Map<string, ReadonlySet<string>>();
  return (picks) => {
    const key = JSON.stringify(picks);
    let own = known.get(key);
    if (!own) {
      try {
        own = usedIn(chosen(guide, picks, places).guide);
      } catch (e) {
        if (!(e instanceof GuideError)) {
          throw e;
        }
        own = new Set();
      }
      known.set(key, own);
    }
    return own;
  };
}
/** The choices with the titles of their ways, "leave it out" among them. */
const titlesOf = (guide: Guide, language: string) =>
  (guide.choices ?? []).map((choice) => ({
    ways: [
      ...choice.ways.map((way) => ({ title: say(way.title, language), out: false })),
      ...(choice.ways.length === 1 ? [{ title: "", out: true }] : []),
    ],
  }));
/**
 * Bambu Studio has nothing to choose: the steps of all ways follow each other, each on the product as that way has it, and
 * say which way they are for: "3 A (Screws): Drive them in". Nor has it chapters: a step has both numbers, and the first one
 * the name of the chapter too: "2.1 The boat: Put the cabin on the hull".
 */
function everyStep(guide: Guide, language: string, timelineOf: (guide: Guide, marks: Mark[]) => Timeline): Told[] {
  const places = placesOf(guide);
  const chapters = chaptersOf(guide);
  const choices = guide.choices ?? [];
  const w = words(language);
  const shown = titlesOf(guide, language);
  const all = plan(guide).flatMap(({ picks, steps }) => {
    const { guide: own, marks, from } = paged(chosen(guide, picks, places), guide, places);
    const timeline = timelineOf(own, marks);
    const cables = wiresOf(own).put;
    return steps.map((drawn) => {
      const index = from.indexOf(drawn.step);
      const step = own.steps[index]!;
      const title = say(step.title, language);
      const { no, nr, chapter, choice } = drawn.place;
      const ways = choice === null ? [] : choices[choice]!.ways;
      const way = ways[drawn.way] ? say(ways[drawn.way]!.title, language) : w.leaveOut;
      const part = chapter === null ? null : chapters[chapter]!;
      const number = part ? `${chapter! + 1}.${nr} ` : "";
      const begins = part?.steps[0] === drawn.step ? `${say(part.title, language)}: ` : "";
      const named = !ways.length
        ? `${number}${begins}${title}`
        : ways.length === 1 && !drawn.way
          ? `${number}${begins}${fill(w.optionalPart, title)}`
          : `${number || `${nr} `}${letter(drawn.way)} (${way}): ${begins}${title}`;
      const only = needed(drawn.needs, shown, w);
      return {
        drawn,
        told: {
          step,
          title: only.length ? `${named} (${fill(w.onlyWith, only.join(", "))})` : named,
          place: no,
          timeline,
          index,
          cables,
          picks,
        },
      };
    });
  });
  return all
    .sort((a, b) => a.drawn.place.no - b.drawn.place.no || a.drawn.way - b.drawn.way || a.drawn.step - b.drawn.step)
    .map(({ told }) => told);
}

/** Marks a file whose plates do not hold the product the guide is about. */
export class NotThisProduct extends GuideError {}

export interface BambuGuide {
  file: Uint8Array /** parts in the pictures */;
  parts: string[] /** bent parts, seen flat in their own step only */;
  flat: string[] /** objects on the plates that are in no step: Bambu Studio lists them as "Unassembled" */;
  left: string[] /** objects the product has more often than the plates, and how many it needs of each */;
  copies: { name: string; count: number }[];
  steps: number;
  frames: number /** cables, which no picture shows: their steps say in words what goes where */;
  wires: number;
}

/**
 * `print` is the .3mf with the plates, saved by Bambu Studio; `model` the assembled product with the guide's part names,
 * in the same size; `others` the files that single parts of the guide name. Throws NotThisProduct when the model lacks a part of the guide, or a printed one is on no plate.
 */
export function bambuGuide(
  print: Uint8Array,
  guide: Guide,
  model: Uint8Array,
  language = "en",
  others: Record<string, Uint8Array> = {},
): BambuGuide {
  const files = unzip(print);
  if (!files[ROOT] || !files[SETTINGS]) {
    throw new GuideError(["the print file is no project of Bambu Studio"]);
  }
  if (guide.up === "y" || Object.values(guide.parts ?? {}).some((p) => p.file && !/\.3mf$/i.test(p.file))) {
    throw new GuideError(["a guide for Bambu Studio has .3mf model files with z up"]);
  }
  const shapes = finished(guide, model, others);
  const names = new Set([...shapes.keys(), ...Object.keys(guide.parts ?? {})]);
  const missing = [
    ...Object.entries(guide.parts ?? {})
      .filter(([n, p]) => !p.box && !shapes.has(n))
      .map(([n]) => new Problem([], `the product has no "${n}"`, "file")),
    ...unknownNames(guide, shapes.keys()),
  ];
  if (missing.length) {
    throw new NotThisProduct(missing);
  }
  const everything = [...shapes.values()].flatMap((s) => s.points);
  const high = everything.reduce((m, p) => m.max(p), new Vector3(-Infinity, -Infinity, -Infinity));
  const low = everything.reduce((m, p) => m.min(p), new Vector3(Infinity, Infinity, Infinity));
  // Bambu Studio goes straight from one frame to the next, so the frames are the very corners.
  const size = high.distanceTo(low) / 2;
  const corners = new Map<string, number[]>();
  const cornersOf = (name: string) => {
    const own = corners.get(name) ?? (shapes.get(name)?.points ?? []).flatMap((p) => p.toArray());
    corners.set(name, own);
    return own;
  };
  const timed = (own: Guide, marks: Mark[] = []) => {
    const timeline = new Timeline(own, names, size, false, marks);
    timeline.sharp = true;
    lift(timeline, size, cornersOf);
    return timeline;
  };
  const whole = timed(guide);
  const steps = everyStep(guide, language, timed);
  const plans = steps.map(({ timeline, index }) => timeline.steps[index]!);
  const told = new Set(plans.flatMap((s) => [...s.visible]));
  // Waste is on no plate. A line under the picture names its sheet.
  const made = [...shapes.keys()].filter(
    (n) => told.has(n) && !whole.wasted.has(n) && (guide.parts?.[n]?.kind ?? "part") === "part",
  );

  const bends = new Map<string, Bends>();
  for (const step of plans) {
    for (const run of step.runs) {
      for (const way of run.ways) {
        const b = way.stretches[0]!.places[0]!.bent;
        if (b) {
          for (const n of whole.members(way.what)) {
            bends.set(n, b.bend);
          }
        }
      }
    }
  }
  const targets: Target[] = made.flatMap((part) => {
    const own = shapes.get(part)!;
    const bend = bends.get(part);
    const shape = bend ? { ...own, points: shaped(own, at(bend, 0)) } : own;
    return piecesOf(shape).map((piece) => ({
      part,
      print: guide.parts?.[part]?.print,
      piece,
      tolerance: bend ? FLATTENED : EXACT,
      taken: false,
    }));
  });

  // The plates' objects, the largest first; what the product does not have, such as another size of a part, is left out.
  const all = printedObjects(files);
  const objects = all
    .filter((o) => o.volumes.length)
    .sort(
      (a, b) =>
        Math.max(...b.volumes.flatMap((v) => v.pieces.map((p) => p.volume))) -
        Math.max(...a.volumes.flatMap((v) => v.pieces.map((p) => p.volume))),
    );
  const found: { printed: Printed; pieces: Map<Piece, Found> }[] = [];
  for (const printed of objects) {
    const pieces = place(printed, targets);
    if (pieces) {
      for (const f of pieces.values()) {
        f.target.taken = true;
      }
      found.push({ printed, pieces });
    }
  }
  const left = all.filter((o) => !found.some((f) => f.printed === o)).map((o) => o.name);

  // A volume with bodies that go to different places becomes a volume for each place.
  let root = strFromU8(files[ROOT]!);
  let settings = strFromU8(files[SETTINGS]!);
  let id = Math.max(
    ...[...root.matchAll(/<object id="(\d+)"/g), ...settings.matchAll(/<part id="(\d+)"/g)].map((m) => Number(m[1])),
  );
  const placed: Placed[] = [];
  for (const { printed, pieces } of found) {
    for (const volume of printed.volumes) {
      const groups = new Map<string, { part: string; pose: Matrix4; pieces: Piece[] }>();
      for (const piece of volume.pieces) {
        const { target, pose } = pieces.get(piece)!;
        const key = `${target.part}\n${pose.elements.map((x) => x.toFixed(4)).join()}`;
        const g = groups.get(key);
        if (g) {
          g.pieces.push(piece);
        } else {
          groups.set(key, { part: target.part, pose, pieces: [piece] });
        }
      }
      let meshes = "";
      let parts = "";
      let uses = "";
      const use = new RegExp(
        `[ \\t]*<component\\s[^>]*?p:path="/${volume.path}"[^>]*?objectid="${volume.id}"[^>]*?/>|[ \\t]*<component\\s[^>]*?objectid="${volume.id}"[^>]*?p:path="/${volume.path}"[^>]*?/>`,
      ).exec(root)![0];
      [...groups.values()].forEach((g, i) => {
        const own = attribute(volume.settings, "uuid");
        const key = i || !own ? uuid() : own;
        const number = i ? ++id : volume.id;
        const shape = groups.size === 1 ? volume.shape : join(g.pieces, volume.local.clone().invert());
        const label = say(guide.parts?.[g.part]?.name, language) || g.part;
        let set = volume.settings.replace(
          /<part id="\d+"([^>]*)>/,
          (_, rest: string) => `<part id="${number}"${rest.replace(/\suuid="[^"]*"/, "")} uuid="${key}">`,
        );
        if (groups.size > 1) {
          set = set
            .replace(/face_count="\d+"/, `face_count="${shape.faces.length}"`)
            .replace(/(key="source_volume_id" value=")\d+/, `$1${i}`)
            .replace(
              /(key="name" value=")[^"]*/,
              `$1${label.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}`,
            );
          const head = /<object\s[^>]*>/
            .exec(volume.xml)![0]
            .replace(/\sid="\d+"/, ` id="${number}"`)
            .replace(/p:UUID="[^"]*"/, `p:UUID="${uuid()}"`);
          meshes += `${i ? "\n  " : ""}${head}\n   <mesh>\n    <vertices>\n${shape.points.map((p) => `     <vertex x="${p.x}" y="${p.y}" z="${p.z}"/>`).join("\n")}\n    </vertices>\n    <triangles>\n${shape.raw
            .map((t, k) => {
              const [a, b, c] = shape.faces[k]!;
              return `     ${t
                .replace(/\sv1="\d+"/, ` v1="${a}"`)
                .replace(/\sv2="\d+"/, ` v2="${b}"`)
                .replace(/\sv3="\d+"/, ` v3="${c}"`)}`;
            })
            .join("\n")}\n    </triangles>\n   </mesh>\n  </object>`;
          uses += `${i ? "\n" : ""}${use.replace(/objectid="\d+"/, `objectid="${number}"`).replace(/p:UUID="[^"]*"/, `p:UUID="${uuid()}"`)}`;
        }
        parts += `${i ? "\n    " : ""}${set}`;
        const top = shape.points.reduce((m, p) => m.max(p), new Vector3(-Infinity, -Infinity, -Infinity));
        const least = shape.points.reduce((m, p) => m.min(p), new Vector3(Infinity, Infinity, Infinity));
        placed.push({
          part: g.part,
          name: label,
          uuid: key,
          object: printed.name,
          middle: top.add(least).multiplyScalar(0.5),
          pose: g.pose.clone().multiply(volume.local),
          shape,
        });
      });
      settings = settings.replace(volume.settings, () => parts);
      if (groups.size > 1) {
        root = root.replace(use, () => uses);
        files[volume.path] = strToU8(strFromU8(files[volume.path]!).replace(volume.xml, () => meshes));
      }
    }
  }
  files[ROOT] = strToU8(root);
  files[SETTINGS] = strToU8(settings);

  // What the product has more often than the plates is shown by the same volume again: the plates stay as they are.
  const copies = new Map<string, number>();
  for (const first of [...placed]) {
    for (let times = 2; targets.some((t) => !t.taken); times++) {
      const again = place(
        {
          id: "",
          name: first.object,
          volumes: [
            {
              local: new Matrix4(),
              id: 0,
              path: "",
              xml: "",
              settings: "",
              shape: first.shape,
              pieces: piecesOf(first.shape),
            },
          ],
        },
        targets,
      );
      const spots = [...(again?.values() ?? [])];
      if (
        !spots.length ||
        spots.some(
          (s) =>
            s.target.part !== spots[0]!.target.part ||
            s.pose.elements.some((x, i) => Math.abs(x - spots[0]!.pose.elements[i]!) > 1e-4),
        )
      ) {
        break;
      }
      for (const s of spots) {
        s.target.taken = true;
      }
      const {
        target: { part },
        pose,
      } = spots[0]!;
      placed.push({ ...first, part, name: say(guide.parts?.[part]?.name, language) || part, pose });
      copies.set(first.object, Math.max(times, copies.get(first.object) ?? 0));
    }
  }
  const absent = [...new Set(targets.filter((t) => !t.taken).map((t) => t.part))];
  if (absent.length) {
    throw new NotThisProduct(absent.map((p) => `"${p}" is on no plate of the print file`));
  }

  // Bambu Studio shows and hides whole objects: one for what is held as one piece, unless a step shows only some of it.
  const together = whole
    .pieces()
    .map((name) => ({ name, parts: whole.members(name).filter((n) => made.includes(n)) }))
    .filter((p) => p.parts.length)
    .flatMap((p) =>
      plans.every((s) => new Set(p.parts.map((n) => s.visible.has(n))).size === 1)
        ? [p]
        : p.parts.map((n) => ({ name: n, parts: [n] })),
    );
  const label = (name: string) => say(guide.groups?.[name]?.name ?? guide.parts?.[name]?.name, language) || name;
  const count = new Map<string, number>();
  const done = new Set<Placed>();
  // An object shows a volume only once, so every copy in it is an object of its own.
  const split = together.flatMap(({ name, parts }) => {
    const own = placed.filter((p) => parts.includes(p.part) && !done.has(p));
    const layers: Placed[][] = [[]];
    for (const p of own) {
      done.add(p);
      const free = layers.find((l) => l.every((o) => o.uuid !== p.uuid));
      if (free) {
        free.push(p);
      } else {
        layers.push([p]);
      }
    }
    return layers.map((volumes) => ({
      title: label(name),
      parts: layers.length > 1 ? parts.filter((n) => volumes.some((v) => v.part === n)) : parts,
      volumes,
    }));
  });
  // Of equal names, one that belongs to a single way says which: "Insert Duo". What is equal even then has a number.
  const titles = titlesOf(guide, language);
  const partsFor = partsWith(guide);
  const usual = picksOf(guide);
  const wayNames = (guide.choices ?? []).map(namesOf);
  const answers = [usual, ...steps.map((s) => s.picks)];
  const wayOf = (parts: string[]): string => {
    const has = (picks: string[]) => parts.every((n) => partsFor(picks).has(n));
    const picks = answers.find(has);
    return picks
      ? wayNames
          .flatMap((names, c) => {
            const fits = [...names.keys()].filter((k) => has(picks.with(c, names[k]!)));
            return fits.length === 1 ? titles[c]!.ways[fits[0]!]!.title || [] : [];
          })
          .join(" ")
      : "";
  };
  const equal = (all: { title: string }[], title: string) => all.filter((o) => o.title === title).length > 1;
  const named = split.map((b) => {
    const way = equal(split, b.title) ? wayOf(b.parts) : "";
    const title = `${b.title} ${way}`;
    return way && !split.some((o) => o.title === title) ? { ...b, title } : b;
  });
  const bodies = named.map((b) => {
    const nth = (count.get(b.title) ?? 0) + 1;
    count.set(b.title, nth);
    return equal(named, b.title) ? { ...b, title: `${b.title} ${nth}` } : b;
  });
  const nodes = () =>
    bodies.map((b, i) => ({
      id: 1001 + i,
      type: "group",
      name: b.title,
      nodes: b.volumes.map((v, k) => ({
        id: 2001 + 100 * i + k,
        type: "leaf",
        volume: v.uuid,
        name: v.name,
        assemble_transform: flatMatrix(aside.get(v) ?? closing.get(v)!),
      })),
      assemble_transform: STILL,
      offset_to_assembly: [0, 0, 0],
    }));

  const ways = (s: NonNullable<Guide["supplies"]>[number]) => {
    const answers = answersOf(guide);
    const own = needed(answers.needs(answers.supply(supplyKey(s))), titles, w);
    return own.length ? ` (${own.join(", ")})` : "";
  };
  const w = words(language);
  const doing = (s: Stretch, towards: Vector3): string => {
    const d = s.do;
    const turn = angle(s);
    const along = axisOf(s).dot(towards);
    if (!d) {
      return "";
    }
    const own = typeof d === "string" && DOES.has(d) ? w[d as "push"] : say(d as never, language);
    const round =
      Math.abs(turn) < TURN || Math.abs(along) < 0.15 ? "" : ` ${turn * along < 0 ? w.clockwise : w.anticlockwise}`;
    return `${own}${d === "turn" && turn && Math.abs(turn) < 360 ? ` ${Math.round(Math.abs(turn))}°` : ""}${round}`;
  };
  // The finished product, Bambu Studio's overall preview and what it draws see-through round a step. An optional part is in
  // the place it fills, or where the steps leave it when it would stand out of the product there. A bent part has no finished shape here: it is put out of sight inside the product, never beside it.
  // It has the first way of each choice. Bambu Studio cannot leave a part out, and in the overall preview it takes no notice of
  // a size, so what only other ways have stands behind the product there. Round a step stands the product of the step's own
  // way, and what that way does not have is so far below that no picture shows it.
  let frames = 0;
  const middle = high.clone().add(low).multiplyScalar(0.5);
  const gone = new Matrix4().makeTranslation(middle.x, middle.y, middle.z).scale(new Vector3(1e-3, 1e-3, 1e-3));
  const used = usedIn(guide);
  const without = (v: Placed, picks: string[]) => used.has(v.part) && !partsFor(picks).has(v.part);
  const below = new Matrix4().makeTranslation(0, 0, -20 * high.distanceTo(low));
  const round = (v: Placed, picks: string[]) =>
    without(v, picks) ? below.clone().multiply(closing.get(v)!) : closing.get(v)!;
  const closing = new Map(placed.map((v) => [v, home(v)]));
  for (const b of bodies) {
    if (b.parts.some((n) => bends.has(n))) {
      const move = within(
        b.volumes,
        placed.filter((v) => !bends.has(v.part) && !without(v, usual)),
      );
      for (const v of b.volumes) {
        closing.set(v, move.clone().multiply(home(v)));
      }
    }
  }
  const chosen = new Box3();
  const room = new Box3();
  for (const v of placed) {
    if (!guide.parts?.[v.part]?.optional && !bends.has(v.part) && !without(v, usual)) {
      for (const p of outlineOf(v, home(v))) {
        chosen.expandByPoint(p);
      }
    }
  }
  chosen.expandByScalar(1);
  const last = steps.find((s) => s.place === steps.at(-1)!.place)!;
  const rest = last.timeline.matrices(last.timeline.steps.length - 1, Infinity);
  for (const b of bodies) {
    if (
      b.parts.every((n) => guide.parts?.[n]?.optional) &&
      !chosen.containsBox(room.setFromPoints(b.volumes.flatMap((v) => outlineOf(v, home(v)))))
    ) {
      for (const v of b.volumes) {
        closing.set(v, new Matrix4().multiplyMatrices(rest.get(v.part)!, home(v)));
      }
    }
  }
  const spare = bodies
    .map((b) => b.volumes.filter((v) => without(v, usual) && !bends.has(v.part)))
    .filter((volumes) => volumes.length);
  const aside = behind(
    spare,
    placed.filter((v) => !spare.flat().includes(v)),
    closing,
  );
  const items = steps.map(({ step, title, timeline, index, cables: put, picks }, nth) => {
    const plan = timeline.steps[index]!;
    const bending = new Set(
      plan.runs.flatMap((r) =>
        r.ways.filter((w) => w.stretches[0]!.places[0]!.bent).flatMap((w) => timeline.members(w.what)),
      ),
    );
    const seen = (part: string) => plan.visible.has(part) && (!bends.has(part) || bending.has(part));
    const shown = bodies.map((b, i) => ({ ...b, i })).filter((b) => b.parts.some(seen));
    const flat = new Map<Placed, Matrix4>();
    const kept: { time: number; poses: Map<Placed, Matrix4>; key: string; now: Now | null; view: View }[] = [];
    for (const time of moments(timeline, plan)) {
      const stands = timeline.matrices(index, time);
      const poses = new Map<Placed, Matrix4>();
      for (const b of shown) {
        for (const v of b.volumes) {
          if (!seen(v.part)) {
            poses.set(v, gone);
            continue;
          }
          const stand = stands.get(v.part)!;
          let own = flat.get(v) ?? new Matrix4();
          if (stand.bent) {
            const moved = rigid(shapes.get(v.part)!, stand.bent);
            if (moved) {
              flat.set(v, (own = moved));
            }
          }
          poses.set(v, new Matrix4().copy(stand).multiply(own).multiply(home(v)));
        }
      }
      const now = happens(plan, time, (n) => timeline.members(n).some((p) => made.includes(p) && seen(p)));
      const view = plan.cues.findLast((c) => time >= c.from - 1e-6 || c === plan.cues[0])!.view;
      const key =
        `${now?.key} ${plan.cues.findIndex((c) => c.view === view)} ` +
        [...poses.values()].map((m) => m.elements.map((x) => x.toFixed(3)).join()).join("|");
      if (kept.at(-1)?.key !== key) {
        kept.push({ time, poses, key, now, view });
      }
    }
    kept.forEach((f, k) => {
      // While only the camera moves, what has just been done is still told.
      const next = kept[k + 1];
      if (!next || next.view === f.view || next.now?.key !== f.now?.key) {
        return;
      }
      const done = kept[k - 1]?.now;
      f.now =
        done && done.run !== f.now?.run
          ? { ...done, stretch: done.run.ways[0]!.stretches.at(-1)!, ended: true, key: "end" }
          : null;
    });
    const views = kept.map((f) => f.view);
    const cameras = new Map(
      [...new Set(views)].map((view) => {
        const near = view.on?.flatMap((n) => timeline.members(n));
        const on = near?.every((n) => made.includes(n)) ? near : null;
        const all = kept
          .filter((_, i) => views[i] === view)
          .flatMap((f) =>
            [...f.poses]
              .filter(([v]) => seen(v.part) && (!on || on.includes(v.part)))
              .flatMap(([v, m]) => some(v.shape.points, 300).map((p) => p.clone().sub(v.middle).applyMatrix4(m))),
          );
        return [
          view,
          camera(on || !view.on ? view : { turn: view.turn, tilt: view.tilt }, all.length ? all : [low, high]),
        ] as const;
      }),
    );
    const written = say(step.text, language);
    const minded = (step.notes ?? []).map((n) =>
      typeof n === "object" && "kind" in n && "text" in n
        ? { warning: n.kind === "warning", text: say(n.text as never, language) }
        : { warning: false, text: say(n as never, language) },
    );
    const named = (of: string[]) =>
      [...new Set(of.map((n) => label(timeline.pieces().find((p) => timeline.members(p).includes(n)) ?? n)))].join(
        ", ",
      );
    const unseen = [...plan.visible].filter((n) => !made.includes(n) || !seen(n));
    const flattened = [...plan.visible].filter((n) => bending.has(n) && seen(n));
    const strings = put
      .filter((p) => p.step === index)
      .map(({ wire }) => {
        const { from, to } = joined(guide, wire, label);
        return `${from} → ${to} (${w[wire.color]})`;
      });
    const tips = [
      ...minded.filter((n) => !n.warning).map((n) => n.text),
      ...(plan.runs.some((r) => r.move.end === "glue") ? [w.glueNeeded] : []),
      ...(flattened.length ? [fill(w.drawnFlat, named(flattened))] : []),
      ...(unseen.length ? [fill(w.notDrawn, named(unseen))] : []),
      ...(strings.length ? [fill(w.notDrawnWires, strings.join("; "))] : []),
    ];
    const before = nth
      ? []
      : [
          say(guide.intro, language),
          guide.supplies?.length
            ? `${w.supplies}: ${guide.supplies.map((s) => `${s.count ? `${s.count} × ` : ""}${say(s.name, language)}${ways(s)}`).join(", ")}`
            : "",
        ].filter(Boolean);
    const products = new Map(
      [...cameras].map(([view, c]) => [
        view,
        outline(
          kept
            .filter((_, i) => views[i] === view)
            .flatMap((f) =>
              [...f.poses].filter(([v]) => seen(v.part)).flatMap(([v, m]) => outlineOf(v, m).map(c.screen)),
            ),
        ),
      ]),
    );
    const note = kept.map((f, k) => {
      const { screen, towards } = cameras.get(views[k]!)!;
      const next = kept[k + 1]?.poses ?? f.poses;
      const own = shown
        .flatMap((b) => b.volumes.map((v, n) => ({ v, key: [b.i, n] as [number, number] })))
        .filter(({ v }) => seen(v.part));
      const volumes: Seen[] = own.map(({ v, key }) => {
        const m = f.poses.get(v)!;
        const then = next.get(v)!;
        return {
          key,
          box: boxOf(v).map((p) => p.applyMatrix4(m)),
          now: outlineOf(v, m).map(screen),
          then: outlineOf(v, then).map(screen),
          still: m.elements.every((x, i) => Math.abs(x - then.elements[i]!) < 1e-3),
        };
      });
      let happening: Happening | null = null;
      if (f.now) {
        const { run, stretch, ended } = f.now;
        const end = run.move.end;
        const last = stretch === run.ways[0]!.stretches.at(-1);
        const sign = last && typeof end === "string" ? (SIGNS[end] ?? null) : null;
        const bodies = run.ways.flatMap((way) => {
          const on = own.filter(({ v }) => timeline.members(way.what).includes(v.part));
          return apart(on, f.poses).map((body) => {
            const at = (poses: Map<Placed, Matrix4>) => {
              const all = body.flatMap(({ v }) => outlineOf(v, poses.get(v)!));
              const box = new Box3().setFromPoints(all);
              return { points: all.map(screen), middle: box.getCenter(new Vector3()) };
            };
            const now = at(f.poses);
            const then = at(next);
            const hidden = own.some(
              ({ v }) => !on.some((o) => o.v === v) && covers(v, f.poses.get(v)!, now.middle, towards),
            );
            return {
              hidden,
              going: {
                keys: body.map((o) => o.key),
                now: now.points,
                then: then.points,
                from: screen(now.middle),
                to: screen(then.middle),
                pull: stretch.do === "pull",
              } satisfies Going,
            };
          });
        });
        const open = bodies.filter((b) => !b.hidden);
        const ways = (open.length ? open : bodies.slice(0, 1)).map((b) => b.going); // nothing points at what is behind something
        const round = run.round ? `${run.round.index + 1} / ${run.round.all.length}` : "";
        const told = ended ? "" : doing(stretch, towards);
        const arrives =
          last && end
            ? typeof end === "string" && end in SIGNS
              ? w[end as "click"]
              : say(end as never, language)
            : "";
        happening = { word: [told, arrives, round].filter(Boolean).join(" · "), sign, ways };
      }
      const marks = (step.marks ?? []).flatMap((m) => {
        const on = own.filter(({ v }) => timeline.members(m.on).includes(v.part));
        if (!on.length) {
          return [];
        }
        const { v, key } = on[0]!;
        const m4 = f.poses.get(v)!;
        return [
          {
            text: say(m.text, language),
            key,
            at: screen(
              m.at
                ? new Vector3(...m.at).applyMatrix4(home(v).invert()).applyMatrix4(m4)
                : new Vector3().applyMatrix4(m4),
            ),
          },
        ];
      });
      return notes({
        seen: volumes,
        screen,
        product: products.get(views[k]!)!,
        text: written,
        warnings: minded.filter((n) => n.warning).map((n) => n.text),
        tips,
        before: k ? [] : before,
        happening,
        marks,
      });
    });
    frames += kept.length;
    return {
      type: "sub",
      id: nth + 1,
      name: title,
      step: nth + 1,
      is_final_assembly: 0, // Bambu Studio takes a final assembly's places from the model and does not count it as a step
      keyframes: kept.map((f, k) => ({
        id: k === kept.length - 1 ? 0 : k + 1,
        name: k === kept.length - 1 ? "end frame" : k ? "transition frame" : "start frame",
        is_camera_define: true,
        camera_user_defined: true,
        ...cameras.get(views[k]!)!.matrix,
        camera_margin_factor: 1.4,
        labels_show_type: 0,
        // All objects, also those not in the step: Bambu Studio leaves them, see-through, where the last picture had them.
        object_transformations: bodies.map((_, i) => ({ object_id: i, transformation: STILL })),
        volume_transformations: bodies.flatMap((b, i) =>
          b.volumes.map((v, n) => ({
            object_id: i,
            volume_idx: n,
            volume_name: v.name,
            uuid: v.uuid,
            transformation: flatMatrix(f.poses.get(v) ?? round(v, picks)),
          })),
        ),
        assembly_note: note[k],
      })),
      // No object_id: Bambu Studio looks for it first, among numbers it gives anew at every start, and one that happens to
      // be another object's hands the step to that one. Without it, place and name decide.
      children: shown.map((b) => ({ type: "single", name: b.title, object_idx: b.i, keyframes: [] })),
    };
  });
  even(items.flatMap((i) => i.keyframes.map((k) => k.assembly_note!)));
  const json = (value: unknown) => strToU8(`${JSON.stringify(value, null, 2)}\n`);
  files[MODEL] = json({ version: 1, nodes: nodes() });
  files[STEPS] = json({
    version: 1.2,
    assembly_part_number_label_font_size: 0,
    camera_ref_viewport_w: WIDTH,
    camera_ref_viewport_h: HEIGHT,
    pdf_export: { title: say(guide.title, language) },
    items,
  });
  const zip: Zippable = Object.fromEntries(
    Object.entries(files).map(([n, b]) => [n, /\.png$/i.test(n) ? [b, { level: 0 as const }] : b]),
  );
  return {
    file: zipSync(zip),
    parts: made,
    flat: made.filter((n) => bends.has(n)),
    left,
    copies: [...copies].map(([name, count]) => ({ name, count })),
    steps: items.length,
    frames,
    wires: wiresOf(guide).put.length + (guide.wires?.length ?? 0),
  };
}

const SIGNS: Record<string, Sign> = { click: "clip", glue: "glue", screw: "screw" };
const DOES = new Set(["insert", "push", "pull", "press", "turn", "lift", "bend"]);
interface Now {
  run: Run;
  stretch: Stretch;
  ended: boolean;
  key: string;
}
/** What begins or goes on at `time`; after the last way, what has just ended. Ways of what is not in the picture are left out. */
function happens(plan: StepPlan, time: number, seen: (what: string) => boolean): Now | null {
  const runs = plan.runs.filter((r) => r.ways.some((w) => seen(w.what)));
  for (const run of runs) {
    for (const [i, stretch] of run.ways[0]!.stretches.entries()) {
      if (run.from + stretch.to > time + 1e-3) {
        return { run, stretch, ended: false, key: `${plan.runs.indexOf(run)}.${i}` };
      }
    }
  }
  const run = runs.at(-1);
  return run?.move.end ? { run, stretch: run.ways[0]!.stretches.at(-1)!, ended: true, key: "end" } : null;
}

/** The corners of a volume's box as Bambu Studio lays it, and some of its points where a pose puts them. */
const boxOf = (v: Placed): Vector3[] => {
  const high = v.shape.points.reduce((m, p) => m.max(p), new Vector3(-Infinity, -Infinity, -Infinity)).sub(v.middle);
  return Array.from(
    { length: 8 },
    (_, i) => new Vector3(i & 1 ? high.x : -high.x, i & 2 ? high.y : -high.y, i & 4 ? high.z : -high.z),
  );
};
const outer = new WeakMap<Placed, Vector3[]>();
function outlineOf(v: Placed, m: Matrix4): Vector3[] {
  let own = outer.get(v);
  if (!own) {
    // the outermost points all round
    const ways = Array.from({ length: 200 }, (_, i) => {
      const z = 1 - (2 * i + 1) / 200;
      const a = i * 2.399963;
      const r = Math.sqrt(1 - z * z);
      return new Vector3(r * Math.cos(a), r * Math.sin(a), z);
    });
    const points = v.shape.points;
    outer.set(
      v,
      (own = [
        ...new Set(
          ways.map((d) => {
            let best = points[0]!;
            let far = -Infinity;
            for (const p of points) {
              const x = p.dot(d);
              if (x > far) {
                far = x;
                best = p;
              }
            }
            return best;
          }),
        ),
      ].map((p) => p.clone().sub(v.middle))),
    );
  }
  return own.map((p) => p.clone().applyMatrix4(m));
}
/** What lies apart, each for itself, as two straps do; many small things are told as one. */
function apart<T extends { v: Placed }>(volumes: T[], poses: Map<Placed, Matrix4>): T[][] {
  const sets = volumes.map((o) => ({
    all: [o],
    box: new Box3().setFromPoints(outlineOf(o.v, poses.get(o.v)!)).expandByScalar(0.2),
  }));
  for (let i = 0; i < sets.length; i++) {
    for (let k = i + 1; k < sets.length; k++) {
      if (sets[i]!.box.intersectsBox(sets[k]!.box)) {
        sets[i]!.box.union(sets[k]!.box);
        sets[i]!.all.push(...sets[k]!.all);
        sets.splice(k, 1);
        k = i;
      }
    }
  }
  return sets.length > 3 ? [volumes] : sets.map((x) => x.all);
}
/** Whether a volume stands between a point and the camera. */
function covers(v: Placed, m: Matrix4, point: Vector3, towards: Vector3): boolean {
  const back = m.clone().invert();
  const from = point.clone().applyMatrix4(back).add(v.middle);
  const ray = new Ray(from, towards.clone().transformDirection(back));
  const hit = new Vector3();
  return v.shape.faces.some(([a, b, c]) =>
    ray.intersectTriangle(v.shape.points[a]!, v.shape.points[b]!, v.shape.points[c]!, false, hit),
  );
}

/**
 * Moves volumes as one body to where the product hides them best: their longest side along its longest, at the height where
 * the fewest of their points are seen from the front, the back, the sides and above.
 */
function within(volumes: Placed[], product: Placed[]): Matrix4 {
  const all = new Box3().setFromPoints(product.flatMap((v) => outlineOf(v, home(v))));
  const low = all.min;
  const high = all.max;
  const points = volumes.flatMap((v) => outlineOf(v, home(v)));
  const box = new Box3().setFromPoints(points);
  const order = (size: Vector3) => [0, 1, 2].sort((a, b) => size.getComponent(b) - size.getComponent(a));
  const room = high.clone().sub(low);
  const from = order(box.getSize(new Vector3()));
  const to = order(room);
  const unit = (i: number) => new Vector3().setComponent(i, 1);
  const axes = [new Vector3(), new Vector3(), new Vector3()];
  from.forEach((f, i) => {
    axes[f] = unit(to[i]!);
  });
  const turn = new Matrix4().makeBasis(axes[0]!, axes[1]!, axes[2]!);
  if (turn.determinant() < 0) {
    turn.makeBasis(axes[0]!.negate(), axes[1]!, axes[2]!);
  }
  const along = unit(to[0]!);
  const free = (Math.max(0, room.getComponent(to[0]!) - box.getSize(new Vector3()).getComponent(from[0]!)) / 2) * 0.96;
  const middle = low.clone().add(high).multiplyScalar(0.5);
  const sample = some(points, 24);
  const eyes = [
    [0, -1, 0],
    [0, 1, 0],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0.5, -0.8, 0.35],
    [-0.5, -0.8, 0.35],
  ].map((e) => new Vector3(...(e as Triangle)).normalize());
  let best = { seen: Infinity, move: new Matrix4() };
  for (const k of [0, 1, -1, 0.5, -0.5]) {
    const move = new Matrix4()
      .makeTranslation(middle.clone().addScaledVector(along, k * free))
      .multiply(turn)
      .multiply(new Matrix4().makeTranslation(box.getCenter(new Vector3()).negate()));
    let seen = 0;
    for (const p of sample) {
      const at = p.clone().applyMatrix4(move);
      for (const e of eyes) {
        if (!product.some((v) => covers(v, home(v), at, e))) {
          seen++;
        }
      }
    }
    if (seen < best.seen) {
      best = { seen, move };
    }
    if (!seen) {
      break;
    }
  }
  return best.move;
}

/** Puts bodies in rows behind the product, on the same floor, so that none touches it or another one and it stays in the middle, clear of the panels. */
function behind(bodies: Placed[][], product: Placed[], stands: Map<Placed, Matrix4>): Map<Placed, Matrix4> {
  const around = (volumes: Placed[]) => {
    const box = new Box3();
    const p = new Vector3();
    for (const v of volumes) {
      for (const q of v.shape.points) {
        box.expandByPoint(p.copy(q).sub(v.middle).applyMatrix4(stands.get(v)!));
      }
    }
    return box;
  };
  const out = new Map<Placed, Matrix4>();
  if (!bodies.length) {
    return out;
  }
  const { min, max } = around(product.length ? product : bodies[0]!);
  const boxes = bodies.map(around);
  const size = boxes.reduce((m, b) => m.max(b.getSize(new Vector3())), new Vector3());
  const gap = 0.15 * Math.max(size.x, size.y, max.x - min.x);
  const columns = Math.ceil(Math.sqrt(bodies.length));
  bodies.forEach((volumes, i) => {
    const box = boxes[i]!;
    const row = Math.floor(i / columns);
    const inRow = Math.min(columns, bodies.length - row * columns);
    const middle = box.getCenter(new Vector3());
    const move = new Matrix4().makeTranslation(
      (min.x + max.x) / 2 + ((i % columns) - (inRow - 1) / 2) * (size.x + gap) - middle.x,
      max.y + gap + row * (size.y + gap) - box.min.y,
      min.z - box.min.z,
    );
    for (const v of volumes) {
      out.set(v, move.clone().multiply(stands.get(v)!));
    }
  });
  return out;
}

/** Bambu Studio lays a volume's middle on its origin when it loads it. */
const home = (v: Placed): Matrix4 =>
  v.pose.clone().multiply(new Matrix4().makeTranslation(v.middle.x, v.middle.y, v.middle.z));

/** How a bent part has moved from its first shape as a whole; null where it has another shape. */
function rigid(shape: Shape, bent: Bent): Matrix4 | null {
  const points = some(shape.points, 40);
  const own = { ...shape, points };
  const from = shaped(own, at(bent.bend, 0));
  const to = shaped(own, bent);
  const by = to[0]!.clone().sub(from[0]!);
  return to.every((p, i) => p.distanceTo(from[i]!.clone().add(by)) < 0.05)
    ? new Matrix4().makeTranslation(by.x, by.y, by.z)
    : null;
}

function join(pieces: Piece[], back: Matrix4): Shape {
  const out: Shape = { points: [], faces: [], raw: [] };
  for (const p of pieces) {
    const n = out.points.length;
    for (const q of p.points) {
      out.points.push(q.clone().applyMatrix4(back));
    }
    p.faces.forEach(([a, b, c], i) => {
      out.faces.push([a + n, b + n, c + n]);
      out.raw.push(p.raw[i]!);
    });
  }
  return out;
}
