/**
 * The lines round parts: round what is new in a step, as printed brick instructions have it, and round what is marked, by
 * a reader in the list or by who holds it in the editor.
 *
 * They go round several parts as one, wherever those touch each other or stand behind something. So they cannot be a larger
 * hull of each part, as the glow of a moving one is: a picture of its own, the mask, says where the parts are, and a line is
 * laid over the canvas beside them. That is one more pass without light or shadow, and none at all where there is no line.
 *
 * Red in the mask is what is seen of the new parts, blue what is seen of the marked ones, green all of the marked ones, also
 * what is hidden.
 */
import {
  AdditiveBlending,
  type Box3,
  Color,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import type { DrawnParts } from "./drawn-parts.js";
import { corners } from "./layout.js";

/** The colour round what is new. What is marked has the accent. Beside each lies a thin seam, light by a dark line and dark by a light one: one of the two is seen on every part and every page. */
const LINE = "#0b63e5";
const LIGHT = "#ffffff";
const DARK = "#15151a";
/** How far the line and its seam reach, in pixels of the page. What is marked is one thing among many, so its line is wider. */
const NEW = { line: 2.4, seam: 3.5 };
const MARKED = { line: 2.8, seam: 4.6 };

/** How much is seen of the line where other parts hide what is marked. */
const BEHIND = 0.55;

/** What lines there are: round `brought`, of which `there` is seen, from 0 to 1, and round `marked`. */
export interface Lines {
  brought: ReadonlySet<string>;
  there: number;
  marked: ReadonlySet<string>;
  /** The room that all of them take: nothing is drawn far from it. */
  room: Box3;
}

const plain = (hex: string): Vector3 => {
  const { r, g, b } = new Color(hex).getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);
  return new Vector3(r, g, b);
};

/** The pixels of the canvas that a room takes, counted from below, with an edge round it. */
function around(room: Box3, camera: PerspectiveCamera, size: Vector2, edge: number) {
  const low = new Vector2(Infinity, Infinity);
  const high = new Vector2(-Infinity, -Infinity);
  const all = { x: 0, y: 0, width: size.x, height: size.y };
  for (const p of corners(room)) {
    if (p.clone().applyMatrix4(camera.matrixWorldInverse).z > -camera.near) {
      return all; // it reaches behind the camera
    }
    p.project(camera);
    const at = new Vector2(((p.x + 1) / 2) * size.x, ((p.y + 1) / 2) * size.y);
    low.min(at);
    high.max(at);
  }
  low.subScalar(edge).floor().clampScalar(0, Infinity);
  high.addScalar(edge).ceil().min(size);
  return { x: low.x, y: low.y, width: high.x - low.x, height: high.y - low.y };
}

export class OutlineStage {
  private scene = new Scene();
  private own = new Map<string, Mesh>();
  /** The marked parts once more, seen through everything. */
  private whole = new Map<string, Mesh>();
  /** Neither, new, marked, and both. */
  private seen = ["#000000", "#ff0000", "#0000ff", "#ff00ff"].map((color) => new MeshBasicMaterial({ color }));
  private through = new MeshBasicMaterial({
    color: "#00ff00",
    blending: AdditiveBlending,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  private mask = new WebGLRenderTarget(1, 1, { samples: 4 });
  private quad = new FullScreenQuad(
    new ShaderMaterial({
      uniforms: {
        mask: { value: this.mask.texture },
        pixel: { value: new Vector2() },
        fresh: { value: new Vector2() },
        picked: { value: new Vector2() },
        line: { value: plain(LINE) },
        seam: { value: plain(LIGHT) },
        accent: { value: new Vector3() },
        beside: { value: new Vector3() },
        there: { value: 1 },
      },
      vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: `
        uniform sampler2D mask; uniform vec2 pixel, fresh, picked; uniform vec3 line, seam, accent, beside; uniform float there;
        varying vec2 at;
        void main() {
          vec3 inner = vec3(0.0), outer = vec3(0.0);
          for (int i = 0; i < 16; i++) {
            float a = float(i) * 0.39269908;
            vec2 d = vec2(cos(a), sin(a)) * pixel;
            if (fresh.x > 0.0) {
              inner.r = max(inner.r, max(texture2D(mask, at + d * fresh.x * 0.5).r, texture2D(mask, at + d * fresh.x).r));
              outer.r = max(outer.r, texture2D(mask, at + d * fresh.y).r);
            }
            if (picked.x > 0.0) {
              inner.gb = max(inner.gb, max(texture2D(mask, at + d * picked.x * 0.5).gb, texture2D(mask, at + d * picked.x).gb));
              outer.gb = max(outer.gb, texture2D(mask, at + d * picked.y).gb);
            }
          }
          outer = max(outer, inner);
          vec3 own = texture2D(mask, at).rgb;
          float added = outer.r * (1.0 - own.r) * there;
          float marked = outer.g * (1.0 - own.g) * mix(${BEHIND}, 1.0, outer.b);
          float share = marked + added * (1.0 - marked);
          if (share < 0.004) discard;
          vec3 color = mix(beside, accent, inner.g) * marked + mix(seam, line, inner.r) * added * (1.0 - marked);
          gl_FragColor = vec4(color, share);
        }`,
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
    }),
  );

  constructor(
    private parts: DrawnParts,
    accent: string,
  ) {
    this.recolor(accent);
  }

  recolor(accent: string): void {
    const { uniforms } = this.quad.material as ShaderMaterial;
    const line = plain(accent);
    uniforms.accent!.value = line;
    uniforms.beside!.value = plain(line.dot(new Vector3(0.3, 0.59, 0.11)) > 0.6 ? DARK : LIGHT);
  }

  /** A mesh of its own for a part, in the place and the shape that the part has now. */
  private twin(all: Map<string, Mesh>, name: string): Mesh {
    const { mesh: part } = this.parts.get(name)!;
    let mesh = all.get(name);
    if (!mesh) {
      all.set(name, (mesh = new Mesh(part.geometry, this.through)));
      mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
    }
    mesh.matrix.copy(part.matrix);
    mesh.matrixWorldNeedsUpdate = true;
    return mesh;
  }

  /** Lays the lines over the picture that was just drawn. */
  draw(renderer: WebGLRenderer, camera: PerspectiveCamera, { brought, there, marked, room }: Lines): void {
    for (const mesh of this.whole.values()) {
      mesh.visible = false;
    }
    for (const [name, p] of this.parts) {
      const kind = Number(brought.has(name)) + 2 * Number(marked.has(name));
      const mesh = this.twin(this.own, name);
      // What is see-through hides nothing.
      mesh.visible = p.mesh.visible && (kind > 0 || !p.mesh.material.transparent);
      mesh.material = this.seen[kind]!;
      if (kind > 1) {
        this.twin(this.whole, name).visible = p.mesh.visible;
      }
    }
    const size = renderer.getDrawingBufferSize(new Vector2());
    const ratio = renderer.getPixelRatio();
    const { uniforms } = this.quad.material as ShaderMaterial;
    const reach = Math.ceil(MARKED.seam * ratio) + 2;
    const { x, y, width, height } = around(room, camera, size, reach);
    if (width <= 0 || height <= 0) {
      return;
    }
    this.mask.setSize(size.x, size.y);
    // The outermost pixels look further out: there the mask must not hold what an earlier picture left.
    const mask = around(room, camera, size, 2 * reach);
    this.mask.scissor.set(mask.x, mask.y, mask.width, mask.height);
    this.mask.scissorTest = true;
    uniforms.pixel!.value.set(1 / size.x, 1 / size.y);
    // A line that is not there costs nothing.
    const wide = (names: ReadonlySet<string>, { line, seam }: typeof NEW) =>
      new Vector2(line, seam).multiplyScalar(names.size ? ratio : 0);
    uniforms.fresh!.value = wide(brought, NEW);
    uniforms.picked!.value = wide(marked, MARKED);
    uniforms.there!.value = there;
    renderer.setRenderTarget(this.mask);
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(null);
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setScissor(x / ratio, y / ratio, width / ratio, height / ratio);
    renderer.setScissorTest(true);
    this.quad.render(renderer);
    renderer.setScissorTest(false);
    renderer.autoClear = autoClear;
  }

  dispose(): void {
    this.mask.dispose();
    for (const material of [...this.seen, this.through]) {
      material.dispose();
    }
    (this.quad.material as ShaderMaterial).dispose();
    this.quad.dispose();
  }
}
