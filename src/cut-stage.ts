/** The cuts of a step: the line and the knife of a moment, where they are seen from, and the seam that is not seen before. */
import {
  type BufferAttribute,
  type BufferGeometry,
  ExtrudeGeometry,
  Group,
  type Material,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  Quaternion,
  Shape,
  Sphere,
  Vector3,
} from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Sight } from "./arrow.js";
import { APART, type Cut, type Cuts } from "./cut.js";
import type { DrawnParts } from "./drawn-parts.js";
import type { View } from "./format.js";
import { along, bead, before, rim } from "./glue-look.js";
import { clearest } from "./glue-stage.js";
import { across, nearest } from "./glue.js";
import { looking, type Near } from "./layout.js";
import { shells } from "./shells.js";
import type { Cue, Run, Stand, Timeline } from "./timeline.js";

/** The knife's length as a share of the picture's height, and its least; half the width of the line, in pixels. */
const KNIFE = 0.24;
const LEAST = 64;
const LINE = 2.6;
/** Parts with more triangles than this are looked at near the line only. */
const MANY = 1500;
/** The ways the knife may lean, to the right first, in degrees. */
const LEANS = [38, -38, 12, -12, 62, -62];
const WHITE = "#ffffff";
const STEEL = "#dfe5ea";
const INK = "#1d2b3a";

/** How far what is cut off reaches into the rest while both are drawn as one sheet. */
const OVER = 0.03;
/** How long the whole line is seen when it is cut, in seconds. */
const SHOWN = 0.6;
/** From here on the line is seen well enough: the camera stays where it is. */
const FLAT = 0.5;
/** The seam of a part: where each triangle and each line of it begins among the points, and the places of corners that are moved. */
interface Seam {
  faces: Set<number>;
  lines: Set<number>;
  moved: Map<number, Vector3>;
}
/** The seams that were found: as long as a cut is the same, they are. */
const SEAMS = new WeakMap<Cut, Map<string, Seam>>();
const STILL = new Matrix4();
const placeKey = (p: Vector3): string =>
  p
    .toArray()
    .map((x) => Math.round(x * 100))
    .join();
/** The triangles that are near to the line, seen on the side of the sheet: a large part has many others, and each would be compared with all. */
function atLine(points: Float32Array, { lines, normal }: Cut): number[] {
  const all = Array.from({ length: points.length / 9 }, (_, i) => 3 * i);
  if (all.length < MANY) {
    return all;
  }
  const [u, v] = across(normal);
  const box = (of: Vector3[]) => {
    const x = of.map((p) => p.dot(u));
    const y = of.map((p) => p.dot(v));
    return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)] as const;
  };
  const line = lines.flatMap((l) => l.slice(1).map((p, i) => box([l[i]!, p])));
  return all.filter((i) => {
    const [x0, x1, y0, y1] = box([0, 1, 2].map((k) => new Vector3().fromArray(points, 3 * (i + k))));
    return line.some(([a, b, c, d]) => x0 < b + APART && x1 > a - APART && y0 < d + APART && y1 > c - APART);
  });
}
/** Leaves out some of the triangles or lines of a mesh. */
function without(geometry: BufferGeometry, each: 2 | 3, left: Set<number>[]): void {
  const index: number[] = [];
  for (let i = 0; i < geometry.getAttribute("position").count; i += each) {
    if (!left.some((own) => own.has(i))) {
      index.push(...[i, i + 1, i + 2].slice(0, each));
    }
  }
  geometry.setIndex(left.length ? index : null);
}

export class CutStage {
  readonly group = new Group();
  private line = new Group();
  private sign = new Group();
  private blue = before(new MeshBasicMaterial());
  private edge = rim(true, false, WHITE);
  /** The knife at this moment, for the word beside it: all the room it takes on its way, so that the word keeps its place, and its line. */
  knife: { rooms: Vector3[][]; tips: Vector3[] } | null = null;
  private looked = new Set<number>();
  /** The cuts of all steps, each with the seam of its parts and how they stand to the first of them. */
  private seams: { step: number; run: Run; parts: Map<string, Seam>; back: Map<string, Matrix4> }[] = [];
  private joined = new Map<string, string>();

  constructor(
    private timeline: Timeline,
    private parts: DrawnParts,
    private cuts: Cuts,
    private size: number,
    private host: HTMLElement,
    private camera: PerspectiveCamera,
    private looks: Map<Cue, View>,
    accent: string,
  ) {
    this.recolor(accent);
    this.sign.add(...knife(this.blue));
    this.line.renderOrder = 1;
    this.group.add(this.line, this.sign);
    timeline.steps.forEach((_, step) => {
      for (const [run, cut] of cuts.of(step)) {
        const poses = timeline.matrices(step, run.cut!.from);
        const parts = this.seam(step, run, cut);
        const first = poses
          .get([...parts.keys()][0]!)!
          .clone()
          .invert();
        const back = new Map([...parts.keys()].map((n) => [n, first.clone().multiply(poses.get(n)!)]));
        this.seams.push({ step, run, parts, back });
      }
    });
    this.sign.visible = false;
  }

  recolor(accent: string): void {
    this.blue.color.set(accent);
  }

  /** Finds where the cuts of a step are seen from, when it is first shown. */
  of(step: number | null): void {
    if (step === null || this.looked.has(step)) {
      return;
    }
    this.looked.add(step);
    const plan = this.timeline.steps[step]!;
    for (const [run, { lines, normal, off, stays }] of this.cuts.of(step)) {
      const cue = plan.cues.find((c) => c.cut === run)!;
      const poses = this.timeline.matrices(step, run.cut!.from);
      const sheet = this.parts.bounds([...off, ...stays], poses).getBoundingSphere(new Sphere());
      let { turn, tilt } = cue.view;
      if (looking(cue.view).eye.dot(normal) < FLAT) {
        const spots = lines.flatMap((l) => Array.from({ length: 12 }, (_, i) => ({ at: along(l, i / 12).at, normal })));
        const solid = [...plan.visible]
          .filter((n) => !off.has(n))
          .map((n) => {
            const { mesh } = this.parts.get(n)!;
            mesh.matrixWorld.copy(poses.get(n)!);
            return mesh;
          });
        ({ turn, tilt } = clearest(cue.view, spots, solid, this.size).view);
      }
      this.looks.set(cue, { turn, tilt, ball: sheet } as Near);
    }
  }

  /**
   * The seam of a cut: the walls and the edges of each part that lie at the other one, and for what is cut off the places
   * of its corners where both touch. A model may leave out what the knife takes away, and before the cut nothing is missing.
   */
  private seam(step: number, run: Run, cut: Cut): Map<string, Seam> {
    const known = SEAMS.get(cut);
    if (known) {
      return known;
    }
    const poses = this.timeline.matrices(step, run.cut!.from);
    const corners = (name: string) => {
      const { points } = this.parts.get(name)!.shapes[0]!;
      const out = new Float32Array(points.length);
      const p = new Vector3();
      for (let i = 0; i < out.length; i += 3) {
        p.fromArray(points, i).applyMatrix4(poses.get(name)!).toArray(out, i);
      }
      return out;
    };
    const sides = [cut.off, cut.stays].map((names) =>
      [...names].map((name) => {
        const all = corners(name);
        const near = atLine(all, cut);
        return { name, all, near, points: Float32Array.from(near.flatMap((i) => [...all.subarray(3 * i, 3 * i + 9)])) };
      }),
    );
    const out = new Map<string, Seam>();
    sides.forEach((own, side) => {
      const other = sides[1 - side]!;
      for (const { name, all, near } of own) {
        const { shapes } = this.parts.get(name)!;
        // Which bodies a part has is asked while all of it is there.
        shells(shapes[0]!.geometry);
        const at = (i: number) => new Vector3().fromArray(all, 3 * i);
        const touches = (p: Vector3) => (nearest(p, other)?.off ?? Infinity) < APART;
        const seam: Seam = { faces: new Set(), lines: new Set(), moved: new Map() };
        const walls = new Map<string, Vector3>();
        for (const i of near) {
          const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
          const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
          const middle = nearest(a.clone().add(b).add(c).divideScalar(3), other);
          if (middle && middle.off < APART && middle.normal.dot(n) < -0.9 && [a, b, c].every(touches)) {
            seam.faces.add(i);
            for (const p of [a, b, c]) {
              const key = placeKey(p);
              walls.set(key, (walls.get(key) ?? new Vector3()).add(n));
            }
          }
        }
        const lines = shapes[2]!.points;
        const m = poses.get(name)!;
        for (let i = 0; i < lines.length / 3; i += 2) {
          const [a, b] = [0, 1].map((k) => new Vector3().fromArray(lines, 3 * (i + k)).applyMatrix4(m)) as [
            Vector3,
            Vector3,
          ];
          if (walls.has(placeKey(a)) && walls.has(placeKey(b)) && touches(a.clone().lerp(b, 0.5))) {
            seam.lines.add(i);
          }
        }
        if (!side) {
          const back = m.clone().invert();
          for (const i of near.flatMap((i) => [i, i + 1, i + 2])) {
            const p = at(i);
            const wall = walls.get(placeKey(p));
            if (wall) {
              // A little too far, so that no light comes through between corners that do not meet.
              const to = nearest(p, other)!.at.addScaledVector(wall.clone().normalize(), OVER);
              seam.moved.set(i, to.applyMatrix4(back));
            }
          }
        }
        out.set(name, seam);
      }
    });
    SEAMS.set(cut, out);
    return out;
  }

  /** Draws what is still one sheet without its seam. Without `poses` everything stands in its place. */
  join(step: number | null, time: number, poses: Map<string, Stand> | null, seen: ReadonlySet<string>): void {
    const hidden = new Map<string, number[]>();
    this.seams.forEach(({ step: at, run, parts, back }, i) => {
      const all = [...parts.keys()];
      const whole = step === null || step < at || (step === at && time < run.cut!.to);
      const first = poses?.get(all[0]!) ?? STILL;
      // They stand to each other as they do when they are cut.
      const together = all.every((n) => {
        const own = first.clone().multiply(back.get(n)!);
        return (poses?.get(n) ?? STILL).elements.every((x, k) => Math.abs(x - own.elements[k]!) < 1e-3);
      });
      for (const n of all) {
        hidden.set(n, [...(hidden.get(n) ?? []), ...(whole && together && all.every((n) => seen.has(n)) ? [i] : [])]);
      }
    });
    for (const [n, own] of hidden) {
      const key = own.join();
      if ((this.joined.get(n) ?? "") === key) {
        continue;
      }
      this.joined.set(n, key);
      const seams = own.map((k) => this.seams[k]!.parts.get(n)!);
      const [faces, , lines] = this.parts.get(n)!.shapes;
      without(
        faces!.geometry,
        3,
        seams.map((s) => s.faces),
      );
      without(
        lines!.geometry,
        2,
        seams.map((s) => s.lines),
      );
      const at = faces!.geometry.getAttribute("position") as BufferAttribute;
      at.array.set(faces!.points);
      for (const { moved } of seams) {
        for (const [i, p] of moved) {
          at.setXYZ(i, p.x, p.y, p.z);
        }
      }
      at.needsUpdate = true;
    }
  }

  /** The line as far as it is cut, and the knife at its end. */
  draw(step: number | null, time: number, sight: Sight): void {
    this.sign.visible = this.line.visible = false;
    this.knife = null;
    for (const [run, { lines, normal }] of step === null ? [] : this.cuts.of(step)) {
      const { from, to } = run.cut!;
      if (time < from - 0.25 || time > to + SHOWN) {
        continue;
      }
      const lengths = lines.map(long);
      const total = lengths.reduce((a, b) => a + b, 0);
      const share = MathUtils.clamp((time - from) / (to - from), 0, 1);
      for (const m of this.line.children as Mesh[]) {
        m.geometry.dispose();
      }
      this.line.clear();
      let left = share * total;
      let tip = lines[0]![0]!;
      lines.forEach((l, i) => {
        const own = Math.min(1, left / lengths[i]!);
        if (left > 1e-6) {
          const r = LINE / sight.unit(l[0]!);
          const g = bead(
            l.map((at) => ({ at, normal })),
            r,
            0.5 * r,
            own,
          );
          this.line.add(new Mesh(g, this.edge), new Mesh(g, this.blue));
          tip = along(l, own).at;
        }
        left -= lengths[i]!;
      });
      this.line.visible = share > 0;
      this.hold(lines, tip, time <= to + 0.12, sight);
      return;
    }
  }

  /** The knife is a sign and as large in every picture. It leans to where it hides least of the line at the end, which is what paper shows. */
  private hold(lines: Vector3[][], tip: Vector3, shown: boolean, sight: Sight): void {
    if (!shown) {
      return;
    }
    const pixels = Math.max(LEAST, KNIFE * this.host.clientHeight);
    const end = sight.px(lines.at(-1)!.at(-1)!);
    const dots = lines.flatMap((l) => Array.from({ length: 48 }, (_, i) => sight.px(along(l, i / 48).at)));
    const covers = (lean: number) => {
      const a = MathUtils.degToRad(lean);
      return dots.filter(({ x, y }) => {
        const [dx, dy] = [x - end.x, end.y - y];
        const up = dx * Math.sin(a) + dy * Math.cos(a);
        const side = dx * Math.cos(a) - dy * Math.sin(a);
        return up > 0.12 * pixels && up < 1.05 * pixels && Math.abs(side) < 0.14 * pixels;
      }).length;
    };
    const lean = LEANS.reduce((best, l) => (covers(l) < covers(best) ? l : best), LEANS[0]!);
    const size = pixels / sight.unit(tip);
    const { camera } = this;
    const turned = camera.quaternion
      .clone()
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -MathUtils.degToRad(lean)));
    this.sign.quaternion.copy(turned);
    this.sign.position.copy(tip);
    this.sign.scale.setScalar(size);
    this.sign.visible = true;
    const room = (at: Vector3) =>
      [
        [0, 0],
        [-0.06, 1],
        [0.2, 1],
      ].map(([x, y]) => at.clone().add(new Vector3(x! * size, y! * size, 0).applyQuaternion(turned)));
    const stops = lines.flatMap((l) => [0, 0.2, 0.4, 0.6, 0.8].map((k) => along(l, k).at));
    this.knife = { rooms: [stops.flatMap(room)], tips: stops };
  }

  dispose(): void {
    for (const n of this.joined.keys()) {
      const { shapes } = this.parts.get(n)!;
      shapes[0]!.geometry.setIndex(null);
      const at = shapes[0]!.geometry.getAttribute("position") as BufferAttribute;
      at.array.set(shapes[0]!.points);
      at.needsUpdate = true;
      shapes[2]!.geometry.setIndex(null);
    }
    this.group.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        (o.material as Material).dispose();
      }
    });
    this.blue.dispose();
    this.edge.dispose();
  }
}

const long = (line: Vector3[]): number => line.slice(1).reduce((sum, p, i) => sum + p.distanceTo(line[i]!), 0);

/** A cutter, one long, with the tip of its blade at 0 and its handle upwards. */
function knife(blue: MeshBasicMaterial): Mesh[] {
  const flat = (points: [number, number][]) => {
    const s = new Shape();
    points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    return s;
  };
  const solid = (shape: Shape, z: number, color: string | null, edge: string | null) => {
    const g = new ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, z);
    const own = new Mesh(g, color ? before(new MeshBasicMaterial({ color })) : blue);
    if (edge) {
      const hull = mergeVertices(g.clone().deleteAttribute("normal").deleteAttribute("uv"));
      hull.computeVertexNormals();
      own.add(new Mesh(hull, rim(true, false, edge)));
    }
    return own;
  };
  const body = new Shape();
  const [x0, x1, y0, y1, r] = [-0.035, 0.165, 0.33, 1, 0.07];
  body.moveTo(x0 + 0.03, y0);
  body.lineTo(x1 - 0.03, y0);
  body.lineTo(x1, y0 + 0.08);
  body.lineTo(x1, y1 - r);
  body.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
  body.lineTo(x0 + r, y1);
  body.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false);
  body.lineTo(x0, y0 + 0.08);
  const notch = (y: number) =>
    solid(
      flat([
        [0, y],
        [0.13, y + 0.11],
        [0.13, y + 0.125],
        [0, y + 0.015],
      ]),
      0.012,
      INK,
      null,
    );
  return [
    solid(
      flat([
        [0, 0],
        [0.13, 0.13],
        [0.13, 0.36],
        [0, 0.36],
      ]),
      0,
      STEEL,
      INK,
    ),
    notch(0.11),
    notch(0.21),
    solid(body, 0.02, null, WHITE),
    solid(
      flat([
        [0.04, 0.46],
        [0.09, 0.46],
        [0.09, 0.72],
        [0.04, 0.72],
      ]),
      0.04,
      WHITE,
      null,
    ),
  ];
}
