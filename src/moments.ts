/**
 * Small pictures of a whole step as it begins and as it ends. Like the pictures of parts they are drawn in a corner of the
 * stage's own canvas, which the stage draws again before the browser shows it.
 */
import {
  DirectionalLight,
  HemisphereLight,
  type LineBasicMaterial,
  LineSegments,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Vector3,
  Vector4,
  type WebGLRenderer,
} from "three";
import type { DrawnParts } from "./drawn-parts.js";
import type { View } from "./format.js";
import type { Stand } from "./timeline.js";
import type { WireStage } from "./wire-stage.js";

/** What stands where at a moment. */
export interface Moment {
  poses: Map<string, Stand>;
  visible: string[];
  through: ReadonlySet<string>;
}
/** Flatter than this one would not see what lies beside what. */
const LEAST = 18;

export class Moments {
  private scene = new Scene();
  private sun = new DirectionalLight("#fff6e8", 3.2);
  private ground = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: 0.14 }));
  private camera = new OrthographicCamera();
  private meshes = new Map<string, { mesh: Mesh; line: LineSegments }>();
  private materials = new Map<string, MeshStandardMaterial>();

  constructor(
    private renderer: WebGLRenderer,
    private parts: DrawnParts,
    private edges: LineBasicMaterial,
  ) {
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(512, 512);
    this.sun.shadow.radius = 3;
    this.ground.receiveShadow = true;
    this.camera.up.set(0, 0, 1);
    this.scene.add(new HemisphereLight("#ffffff", "#c4bcae", 2.5), this.sun, this.sun.target, this.ground);
  }

  /** Draws `now` so large that everything of `all` has its room: so the beginning and the end of a step are seen from the same place. */
  draw(now: Moment, all: Moment[], view: View, wires: WireStage, width: number, height: number): HTMLCanvasElement {
    const { renderer: r, scene, camera } = this;
    for (const own of this.meshes.values()) {
      own.mesh.visible = false;
    }
    for (const n of now.visible) {
      const p = this.parts.get(n)!;
      const at = now.poses.get(n)!;
      this.parts.bend(p, at.bent);
      this.parts.spread(n, p, 0);
      const { mesh, line } = this.meshOf(n);
      const through = now.through.has(n);
      mesh.material = this.material(p.mesh.material.color.getHexString(), through);
      mesh.matrix.copy(at);
      mesh.castShadow = !through;
      mesh.visible = true;
      line.visible = true;
    }
    this.aim(all, view, width / height);
    if (wires.any) {
      scene.add(wires.group);
    }
    const canvas = r.domElement;
    const k = Math.min(1, canvas.width / width, canvas.height / height);
    const [w, h] = [Math.floor(width * k), Math.floor(height * k)];
    const ratio = r.getPixelRatio();
    const port = r.getViewport(new Vector4());
    const scissor = r.getScissor(new Vector4());
    r.setViewport(0, 0, w / ratio, h / ratio);
    r.setScissor(0, 0, w / ratio, h / ratio);
    r.setScissorTest(true);
    try {
      r.clear();
      r.render(scene, camera);
      const out = Object.assign(document.createElement("canvas"), { width, height });
      out.getContext("2d")!.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, width, height);
      return out;
    } finally {
      r.setScissorTest(false);
      r.setViewport(port);
      r.setScissor(scissor);
    }
  }
  private aim(all: Moment[], view: View, aspect: number): void {
    const { camera, sun } = this;
    const boxes = all.flatMap(({ visible, poses }) =>
      visible.map((n) => this.parts.bounds([n], poses)).filter((b) => !b.isEmpty()),
    );
    const whole = boxes.reduce((a, b) => a.union(b), boxes[0]?.clone() ?? this.parts.bounds([], new Map()));
    if (whole.isEmpty()) {
      return;
    }
    const middle = whole.getCenter(new Vector3());
    const size = whole.getSize(new Vector3()).length() / 2 || 1;
    const turn = MathUtils.degToRad(view.turn ?? 32);
    const tilt = MathUtils.degToRad(Math.max(LEAST, view.tilt ?? 20));
    camera.position
      .set(Math.sin(turn) * Math.cos(tilt), -Math.cos(turn) * Math.cos(tilt), Math.sin(tilt))
      .multiplyScalar(size * 4)
      .add(middle);
    camera.lookAt(middle);
    camera.updateMatrixWorld();
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    const v = new Vector3();
    for (const { min, max } of boxes) {
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z);
        v.applyMatrix4(camera.matrixWorldInverse);
        [x0, x1, y0, y1] = [Math.min(x0, v.x), Math.max(x1, v.x), Math.min(y0, v.y), Math.max(y1, v.y)];
      }
    }
    const half = (Math.max(x1 - x0, (y1 - y0) * aspect) / 2) * 1.08;
    const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
    Object.assign(camera, {
      left: x - half,
      right: x + half,
      top: y + half / aspect,
      bottom: y - half / aspect,
      near: 0.1 * size,
      far: 9 * size,
    });
    camera.updateProjectionMatrix();
    this.ground.position.set(middle.x, middle.y, whole.min.z - size * 0.001);
    this.ground.scale.setScalar(size * 12);
    sun.target.position.copy(middle);
    sun.position
      .set(-0.5, -0.75, 1.5)
      .multiplyScalar(size * 2)
      .add(middle);
    sun.shadow.normalBias = size * 0.006;
    const c = sun.shadow.camera;
    const r = size * 1.3;
    Object.assign(c, { left: -r, right: r, top: r, bottom: -r, near: size * 0.1, far: size * 8 });
    c.updateProjectionMatrix();
  }
  private meshOf(name: string) {
    let own = this.meshes.get(name);
    if (!own) {
      const p = this.parts.get(name)!;
      const mesh = new Mesh(p.mesh.geometry);
      const line = new LineSegments(p.shapes[2]!.geometry, this.edges);
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      mesh.add(line);
      this.scene.add(mesh);
      this.meshes.set(name, (own = { mesh, line }));
    }
    return own;
  }
  private material(color: string, through: boolean): MeshStandardMaterial {
    const key = `${color} ${through}`;
    let own = this.materials.get(key);
    if (!own) {
      own = new MeshStandardMaterial({ color: `#${color}`, roughness: 0.72 });
      if (through) {
        Object.assign(own, { transparent: true, opacity: 0.28, depthWrite: false });
      }
      this.materials.set(key, own);
    }
    return own;
  }
  /** The shapes are the stage's own, which disposes of them. */
  dispose(): void {
    this.sun.dispose();
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    for (const m of this.materials.values()) {
      m.dispose();
    }
  }
}
