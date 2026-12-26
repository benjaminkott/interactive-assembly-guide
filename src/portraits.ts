/**
 * Pictures of parts alone, for the lists of a page. They are drawn in a corner of the stage's own canvas, which the stage
 * draws again before the browser shows it.
 */
import {
  Box3,
  type BufferAttribute,
  type BufferGeometry,
  DirectionalLight,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  Raycaster,
  Scene,
  Vector3,
  Vector4,
  type WebGLRenderer,
} from "three";
import type { DrawnParts } from "./drawn-parts.js";
import { bodies, shells } from "./shells.js";
import { CONTENTS } from "./ending.js";
import type { Stand, Timeline } from "./timeline.js";
import type { WireStage } from "./wire-stage.js";

export class Portraits {
  constructor(
    private renderer: WebGLRenderer,
    private parts: DrawnParts,
    private wires: WireStage,
    private timeline: Timeline,
    private edges: LineBasicMaterial,
  ) {}

  /**
   * Parts alone, as they are when finished, filling a square of `size` pixels, seen from where most of their shape shows:
   * a screw from the end the tool goes in, and a part that the guide lays on a side not from that side.
   * With `built` they stand as in the product, seen from the front, with the cables of these steps. What else lies far apart in the product, a pair of straps for instance, is laid side by side. Drawn in a corner of the stage's own canvas, which is drawn again before the browser shows it.
   */
  draw(names: string[], size: number, now: Map<string, Stand>, built?: ReadonlySet<number>): HTMLCanvasElement {
    const own = names.map((n) => this.parts.get(n)!);
    const scene = new Scene();
    const sun = new DirectionalLight("#fff6e8", 3.2);
    const sky = new HemisphereLight("#ffffff", "#b9b1a4", 2.4);
    let judged = true;
    const camera = new OrthographicCamera();
    const r = this.renderer;
    own.forEach((p, i) => {
      this.parts.bend(p, null);
      this.parts.spread(names[i]!, p, 0);
    });
    const aside = built ? (g: BufferGeometry) => g : gathered(own.flatMap((p) => shells(p.mesh.geometry)));
    const copies = own.map((p) => ({ face: aside(p.mesh.geometry), edge: aside(p.shapes[2]!.geometry) }));
    const faces = own.map((p) => new MeshStandardMaterial({ color: p.mesh.material.color, roughness: 0.72 }));
    const plain = new MeshStandardMaterial({ color: PLAIN.face, roughness: 0.72 });
    const line = new LineBasicMaterial({ color: PLAIN.edge, transparent: true, opacity: PLAIN.opacity });
    const lines = copies.map((c) => new LineSegments(c.edge, line));
    const meshes = copies.map((c, i) => new Mesh(c.face, plain).add(lines[i]!));
    /** In its own colours, or as every part is while a view is chosen for it. */
    const paint = (own: boolean) => {
      judged = !own;
      meshes.forEach((m, i) => (m.material = own ? faces[i]! : plain));
      lines.forEach((l) => (l.material = own ? this.edges : line));
    };
    scene.add(sky, sun, ...meshes);
    camera.up.set(0, 0, 1);
    if (built?.size && this.wires.any) {
      const { step } = this.timeline.end!;
      this.wires.show(null, 0, now);
      this.wires.show(step, Infinity, this.timeline.matrices(step, Infinity), { parts: new Set(names), steps: built });
      scene.add(this.wires.group);
    }
    const ratio = r.getPixelRatio();
    const { width, height } = r.domElement;
    const side = Math.min(size, width, height);
    const shoot = (seen: View, x: number, y: number, side: number) => {
      const box = new Box3();
      const v = new Vector3();
      camera.position.copy(from(seen));
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      // Its faces, not its edges: a round part has none where it is widest.
      for (const { face } of copies) {
        const at = face.getAttribute("position");
        for (let i = 0; i < at.count; i++) {
          box.expandByPoint(v.fromBufferAttribute(at, i).applyMatrix4(camera.matrixWorldInverse));
        }
      }
      const mid = box.getCenter(new Vector3());
      const half = (Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / 2) * 1.14 || 1;
      const deep = box.max.z - box.min.z + 2;
      Object.assign(camera, {
        left: mid.x - half,
        right: mid.x + half,
        top: mid.y + half,
        bottom: mid.y - half,
        near: -box.max.z - deep,
        far: -box.min.z + deep,
      });
      camera.updateProjectionMatrix();
      sun.position.set(-0.55, 0.75, 1).applyQuaternion(camera.quaternion); // over the viewer's left shoulder, wherever the part is seen from
      // The sky too, from above and from the viewer: equal parts look equal from every side. While a view is chosen it stays
      // in one place, because the choice depends on it.
      if (!judged) {
        sky.position.set(0, 1, 1).applyQuaternion(camera.quaternion);
      }
      r.setViewport(x / ratio, y / ratio, side / ratio, side / ratio);
      r.setScissor(x / ratio, y / ratio, side / ratio, side / ratio);
      r.clear();
      r.render(scene, camera);
    };
    const view = r.getViewport(new Vector4());
    const scissor = r.getScissor(new Vector4());
    r.setScissorTest(true);
    r.shadowMap.enabled = false;
    try {
      if (built) {
        paint(true);
        shoot([CONTENTS.turn, CONTENTS.tilt], 0, 0, side);
      } else {
        const down = own.length === 1 && this.timeline.down(names[0]!, names);
        const front = (own.length === 1 && toolEnd(copies[0]!.face)) || (down && new Vector3(...down).negate());
        const views = front ? VIEWS.filter((v) => from(v).dot(front) > 0) : VIEWS;
        const across = Math.ceil(views.length / 2);
        const small = Math.min(72, Math.floor(Math.min(width / across, height / 2)));
        views.forEach((v, i) => shoot(v, (i % across) * small, Math.floor(i / across) * small, small));
        const { pen } = flat(small * across, small * 2);
        pen.drawImage(r.domElement, 0, height - 2 * small, small * across, small * 2, 0, 0, small * across, small * 2);
        // How much of its shape a view shows: the steps from one pixel to the next, all over the picture.
        const shown = views.map(([, tilt], i) => {
          const { data } = pen.getImageData((i % across) * small, (1 - Math.floor(i / across)) * small, small, small);
          const at = (x: number, y: number) => {
            const k = 4 * (y * small + x);
            return data[k + 3]! ? 40 + data[k]! + data[k + 1]! + data[k + 2]! : 0;
          };
          let sum = 0;
          for (let y = 1; y < small; y++) {
            for (let x = 1; x < small; x++) {
              const v = at(x, y);
              if (v) {
                sum +=
                  0.5 + Math.min(1, Math.abs(v - at(x - 1, y)) / 90) + Math.min(1, Math.abs(v - at(x, y - 1)) / 90);
              }
            }
          }
          return tilt < 0 ? sum * 0.85 : sum; // from below only where there is clearly more to see
        });
        paint(true);
        shoot(views[shown.indexOf(Math.max(...shown))]!, 0, 0, side);
      }
      const out = flat(size, size);
      out.pen.imageSmoothingQuality = "high";
      out.pen.drawImage(r.domElement, 0, height - side, side, side, 0, 0, size, size);
      return out.el;
    } finally {
      r.setScissorTest(false);
      r.setViewport(view);
      r.setScissor(scissor);
      r.shadowMap.enabled = true;
      for (const m of [...faces, plain, line]) {
        m.dispose();
      }
      for (const c of copies) {
        if (c.face !== own[copies.indexOf(c)]!.mesh.geometry) {
          c.face.dispose();
          c.edge.dispose();
        }
      }
    }
  }
}

type View = readonly [turn: number, tilt: number];
/** Where a part alone may be seen from. */
const VIEWS = [-28, 62, 152, 242].flatMap((turn) => [24, 58, -40].map((tilt): View => [turn, tilt]));
/** The way from the part to the eye. */
const from = ([turn, tilt]: View) =>
  new Vector3(0, -1, 0)
    .applyAxisAngle(new Vector3(-1, 0, 0), MathUtils.degToRad(tilt))
    .applyAxisAngle(new Vector3(0, 0, 1), MathUtils.degToRad(turn));
/** What every part looks like while its view is chosen: the same part is seen from the same side in every colour and look. */
const PLAIN = { face: "#d8d8d8", edge: "#000000", opacity: 0.3 };
const flat = (width: number, height: number) => {
  const el = Object.assign(document.createElement("canvas"), { width, height });
  return { el, pen: el.getContext("2d", { willReadFrequently: true })! };
};
/**
 * Where the end of a screw looks that the tool goes into: a long round part along x, y or z with a hole in the middle of one
 * end, which is not the narrower one and not open right through. Null for any other part.
 */
function toolEnd(geometry: BufferGeometry): Vector3 | null {
  const at = geometry.getAttribute("position");
  const box = new Box3().setFromBufferAttribute(at as BufferAttribute);
  const size = box.getSize(new Vector3());
  const [thin, wide, long] = size.toArray().sort((a, b) => a - b) as [number, number, number];
  const axis = (["x", "y", "z"] as const).find((k) => size[k] === long)!;
  if (long < 1.2 * wide || thin < 0.95 * wide) {
    return null;
  }
  // A little beside the middle, where the edges of its triangles meet.
  const mid = box.getCenter(new Vector3()).addScalar(wide / 1000);
  const v = new Vector3();
  const reach = [0, 0];
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i).sub(mid);
    const h = v[axis] / long;
    v[axis] = 0;
    const r = v.length();
    if (r > 0.55 * wide) {
      return null;
    }
    if (Math.abs(h) > 0.4) {
      reach[+(h > 0)] = Math.max(reach[+(h > 0)]!, r);
    }
  }
  const mesh = new Mesh(geometry);
  const ends = [-1, 1].flatMap((way, i) => {
    const out = new Vector3();
    out[axis] = way;
    const [hit] = new Raycaster(mid.clone().addScaledVector(out, long), out.clone().negate()).intersectObject(mesh);
    const deep = hit ? hit.distance - long / 2 : 0;
    return deep > 0.05 * wide && reach[i]! > 0.9 * reach[1 - i]! ? [out] : [];
  });
  return ends.length === 1 ? ends[0]! : null;
}
/** Lays bodies that are apart side by side: gives a mesh back as it is, or a copy with its bodies moved. */
function gathered(boxes: Box3[]): (geometry: BufferGeometry) => BufferGeometry {
  const own = bodies(boxes);
  if (own.length < 2) {
    return (g) => g;
  }
  const whole = own.map((b) => b.reduce((all, i) => all.union(boxes[i]!), new Box3()));
  const sizes = whole.map((b) => b.getSize(new Vector3()));
  const wide = (k: "x" | "y") => Math.max(...sizes.map((s) => s[k]));
  const axis = wide("x") <= wide("y") ? "x" : "y";
  const gap = Math.max(wide(axis) * 0.8, 0.2 * Math.max(...sizes.flatMap((s) => s.toArray())));
  const home = whole[0]!.getCenter(new Vector3());
  const by: Vector3[] = [];
  const near = boxes.map((b) => b.clone().expandByScalar(0.01));
  let at = 0;
  whole.forEach((b, n) => {
    const to = home.clone();
    to[axis] = at + sizes[n]![axis] / 2;
    at += sizes[n]![axis] + gap;
    to.sub(b.getCenter(new Vector3()));
    for (const i of own[n]!) {
      by[i] = to;
    }
  });
  return (geometry) => {
    const g = geometry.clone();
    const p = g.getAttribute("position");
    const v = new Vector3();
    let last = 0;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      if (!near[last]!.containsPoint(v)) {
        last = Math.max(
          0,
          near.findIndex((b) => b.containsPoint(v)),
        );
      }
      v.add(by[last]!);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    // The copy has the ball of where the bodies were: seen by that, they would be out of the picture and not drawn.
    g.computeBoundingSphere();
    return g;
  };
}
