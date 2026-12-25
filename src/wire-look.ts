/** How cables are drawn: round strings in their true colour with a rim, jumpers' plugs, and the names along a row of pins, as a board has them printed. */
import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type Camera,
  type Color,
  type Material,
} from "three";
import { printed } from "./pins.js";
import { HOUSING, type Pin } from "./wires.js";
import type { Strung } from "./timeline.js";

const SIDES = 10;
const UP = new Vector3(0, 0, 1);
/** A hull a little larger, seen from inside; as wide on the screen at every distance, but from afar never so wide that the cable's own colour is lost in it. */
function rim(wide: number): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ side: BackSide });
  m.onBeforeCompile = (x) => {
    x.vertexShader = x.vertexShader.replace(
      "#include <project_vertex>",
      `vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0); mvPosition.xyz += normalize(normalMatrix * normal) * min(-mvPosition.z * ${wide.toFixed(5)}, ${(wide * 220).toFixed(3)}); gl_Position = projectionMatrix * mvPosition;`,
    );
  };
  m.customProgramCacheKey = () => `wire ${wide}`;
  return m;
}
/** The names lie on the board and what stands low on it; cables and plugs before them stay before them. */
function label(): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false });
  m.onBeforeCompile = (x) => {
    x.vertexShader = x.vertexShader.replace(
      "#include <project_vertex>",
      "#include <project_vertex>\nvec4 lifted = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + 5.0, 1.0); gl_Position.z = lifted.z / lifted.w * gl_Position.w;",
    );
  };
  m.customProgramCacheKey = () => "wire names";
  return m;
}
interface String {
  group: Group;
  tube: Mesh<BufferGeometry, MeshStandardMaterial>;
  edge: Mesh<BufferGeometry, MeshBasicMaterial>;
  plugs: Group[];
  points: Vector3[];
}
interface Tag {
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  key: string;
  side: number;
}

export class WireLook {
  readonly group = new Group();
  private rims = { still: rim(0.0009), now: rim(0.0022) };
  private box = new BoxGeometry(HOUSING.wide, HOUSING.wide, HOUSING.long).translate(0, 0, HOUSING.long / 2);
  /** The end where the cable leaves is open; a notch on one side is where a jumper's metal is seen. */
  private window = new BoxGeometry(1.1, 0.12, 4).translate(0, -HOUSING.wide / 2, HOUSING.long * 0.62);
  private metal = new BoxGeometry(0.64, 0.64, HOUSING.metal).translate(0, 0, -HOUSING.metal / 2);
  private black = new MeshStandardMaterial({ color: "#2b2b31", roughness: 0.6 });
  private gold = new MeshStandardMaterial({ color: "#d2ac4e", roughness: 0.45 });
  private strings: String[] = [];
  private tags = new Map<string, Tag>();

  recolor(accent: string, ink: Color): void {
    this.rims.now.color.set(accent);
    this.rims.still.color.copy(ink);
    this.black.emissive.set("#000000");
  }

  private there = 1;
  /** How much is seen of the cables, from 0 to 1. */
  fade(there: number): void {
    if (there === this.there) {
      return;
    }
    this.there = there;
    this.group.visible = there > 0;
    const tubes = this.strings.map((s) => s.tube.material);
    for (const m of [this.rims.still, this.rims.now, this.black, this.gold, ...tubes]) {
      m.opacity = there;
      if (m.transparent !== there < 1) {
        m.transparent = there < 1;
        m.needsUpdate = true;
      }
    }
  }

  /** Draws these cables along their points; `now` are the ones being put on. */
  draw(all: Strung[], ways: Vector3[][], now: (s: Strung) => boolean): void {
    all.forEach((s, i) => {
      const own = (this.strings[i] ??= this.string());
      const { cable } = s;
      const points = ways[i]!;
      const still =
        own.points.length === points.length && own.points.every((p, k) => p.distanceToSquared(points[k]!) < 1e-8);
      const on = now(s);
      own.group.visible = true;
      own.tube.material.color.set(cable.color);
      own.edge.material = on ? this.rims.now : this.rims.still;
      if (!still || own.tube.userData.thick !== cable.thick) {
        own.tube.geometry.dispose();
        own.tube.geometry = own.edge.geometry = tube(points, cable.thick / 2);
        own.points = points.map((p) => p.clone());
        own.tube.userData.thick = cable.thick;
      }
      ([cable.a, cable.b] as const).forEach((pin, k) => {
        const plug = own.plugs[k]!;
        const has = pin.kind === "pin" || pin.kind === "socket";
        plug.visible = has;
        if (!has) {
          return;
        }
        const { at, out } = s.ends[k]!;
        const x = side(out);
        plug.position.copy(at);
        plug.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, out.clone().cross(x), out));
        (plug.children[1] as Mesh).material = on ? this.rims.now : this.rims.still;
        plug.children[3]!.visible = pin.kind === "socket";
      });
    });
    for (const s of this.strings.slice(all.length)) {
      s.group.visible = false;
    }
  }
  private string(): String {
    const tube = new Mesh(new BufferGeometry(), new MeshStandardMaterial({ roughness: 0.55 }));
    const edge = new Mesh(tube.geometry, this.rims.still);
    const group = new Group();
    tube.castShadow = tube.receiveShadow = true;
    group.add(tube, edge);
    const plugs = [0, 1].map(() => {
      const g = new Group();
      const body = new Mesh(this.box, this.black);
      body.castShadow = body.receiveShadow = true;
      g.add(body, new Mesh(hull, this.rims.still), new Mesh(this.window, this.gold), new Mesh(this.metal, this.gold));
      group.add(g);
      return g;
    });
    this.group.add(group);
    return { group, tube, edge, plugs, points: [] };
  }

  /**
   * The names of whole rows, on the side of the pins that the reader sees, the chosen ones on the accent. `rows` has one
   * entry for each row that is shown: a pin of it, how its part stands, its part's middle, and the names chosen in it.
   */
  name(
    rows: { pin: Pin; stand: Matrix4; middle: Vector3; chosen: Set<string> }[],
    camera: Camera,
    colors: { accent: string; on: string; paper: string; ink: string },
  ): void {
    const seen = new Set<string>();
    const eye = camera.position;
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const high = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    for (const { pin, stand, middle, chosen } of rows) {
      const id = `${pin.part} ${pin.among[0]!.name}`;
      seen.add(id);
      let tag = this.tags.get(id);
      if (!tag) {
        const mesh = new Mesh(new PlaneGeometry(1, 1), label());
        mesh.renderOrder = 5;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
        this.tags.set(id, (tag = { mesh, key: "", side: 0 }));
      }
      const out = pin.out.clone().transformDirection(stand);
      const row = pin.row ? pin.row.clone().transformDirection(stand) : side(out);
      const pitch = pin.row?.length() ?? 2.54;
      const beside = out.clone().cross(row).normalize();
      const first = pin.among[0]!.at.clone().applyMatrix4(stand);
      const last = pin.among.at(-1)!.at.clone().applyMatrix4(stand);
      const centre = first.clone().add(last).multiplyScalar(0.5);
      // The side towards the reader, so that no plug stands before a name; where both are alike, the one off the board.
      const worth =
        beside.dot(eye.clone().sub(centre).normalize()) +
        0.3 * Math.sign(beside.dot(centre.clone().sub(middle.clone().applyMatrix4(stand))));
      if (!tag.side || (Math.sign(worth) !== tag.side && Math.abs(worth) > 0.12)) {
        tag.side = Math.sign(worth) || 1;
      }
      const to = beside.multiplyScalar(tag.side);
      const tall = Math.min(pitch, 4);
      const names = pin.among.map((p) => printed(p.name));
      const wide = tall * (0.7 + 0.5 * Math.max(...names.map((n) => n.length)));
      // Written so that it reads from left to right, or upwards where the names stand upright in the picture.
      const x = to.dot(right);
      const y = to.dot(high);
      const flip = Math.abs(x) > 0.35 * Math.abs(y) ? x < 0 : y < 0;
      const reading = flip ? to.clone().negate() : to;
      const lines = out.clone().cross(reading);
      const down = lines.dot(row) < 0;
      const key = [names.join(), [...chosen].join(), flip === tag.side > 0, down, colors.accent, colors.ink].join("|");
      if (key !== tag.key) {
        tag.key = key;
        write(tag.mesh, pin, chosen, tall, wide, pitch, colors, flip, down);
      }
      const length = pitch * pin.among.length;
      const where = centre.addScaledVector(to, 0.5 * Math.min(pitch, 2.54) + 0.5 + wide / 2).addScaledVector(out, 0.05);
      tag.mesh.visible = eye.clone().sub(centre).normalize().dot(out) > 0.12;
      tag.mesh.matrix
        .makeBasis(reading.clone().multiplyScalar(wide), lines.multiplyScalar(length), out)
        .setPosition(where);
    }
    for (const [id, t] of this.tags) {
      if (!seen.has(id)) {
        t.mesh.visible = false;
      }
    }
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        (o.material as MeshBasicMaterial).map?.dispose();
        (o.material as Material).dispose();
      }
    });
  }
}
/** The housing's hull for its rim: with normals that point out of its corners, so that the rim has no gaps. */
const hull = (() => {
  const g = new BoxGeometry(HOUSING.wide, HOUSING.wide, HOUSING.long);
  const at = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const v = new Vector3();
  for (let i = 0; i < at.count; i++) {
    v.set(Math.sign(at.getX(i)), Math.sign(at.getY(i)), Math.sign(at.getZ(i))).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g.translate(0, 0, HOUSING.long / 2);
})();
/** Some direction across `d`, the same one for the same `d`. */
export const side = (d: Vector3): Vector3 =>
  new Vector3(1, 0, 0).applyQuaternion(new Quaternion().setFromUnitVectors(UP, d));

/** The names of a row, one line for each pin. */
function write(
  mesh: Tag["mesh"],
  pin: Pin,
  chosen: Set<string>,
  tall: number,
  wide: number,
  pitch: number,
  c: { accent: string; on: string; paper: string; ink: string },
  flip: boolean,
  down: boolean,
): void {
  const n = pin.among.length;
  const PX = 56;
  const w = Math.round((PX * wide) / tall);
  const h = Math.round((PX * pitch) / tall);
  const el = Object.assign(document.createElement("canvas"), { width: w, height: h * n });
  const pen = el.getContext("2d")!;
  pen.globalAlpha = 0.94;
  pen.fillStyle = c.paper;
  pen.beginPath();
  pen.roundRect(1.5, 1.5, w - 3, h * n - 3, 10);
  pen.fill();
  pen.globalAlpha = 0.45;
  pen.strokeStyle = c.ink;
  pen.lineWidth = 3;
  pen.stroke();
  pen.globalAlpha = 1;
  pen.textBaseline = "middle";
  pen.textAlign = flip ? "right" : "left";
  pin.among.forEach(({ name }, i) => {
    const y = (down ? i : n - 1 - i) * h;
    const on = chosen.has(name);
    if (on) {
      pen.fillStyle = c.accent;
      pen.beginPath();
      pen.roundRect(0, y + (h - PX) / 2, w, PX, 10);
      pen.fill();
    }
    pen.fillStyle = on ? c.on : c.ink;
    pen.globalAlpha = on ? 1 : 0.72;
    pen.font = `${on ? 700 : 500} ${Math.round(PX * (on ? 0.74 : 0.64))}px system-ui, sans-serif`;
    pen.fillText(printed(name), flip ? w - PX * 0.28 : PX * 0.28, y + h / 2 + 2, w - PX * 0.4);
    pen.globalAlpha = 1;
  });
  mesh.material.map?.dispose();
  const map = new CanvasTexture(el);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  mesh.material.map = map;
  mesh.material.needsUpdate = true;
}

/** A round string along points, closed at its ends. */
function tube(points: Vector3[], r: number): BufferGeometry {
  const n = points.length;
  const at = new Float32Array((n + 2) * SIDES * 3);
  const normal = new Float32Array(at.length);
  const index: number[] = [];
  const way = (i: number) =>
    points[Math.min(n - 1, i + 1)]!.clone()
      .sub(points[Math.max(0, i - 1)]!)
      .normalize();
  let u = side(way(0));
  for (let j = 0; j < n + 2; j++) {
    const i = Math.min(n - 1, Math.max(0, j - 1));
    const d = way(i);
    const cap = j === 0 ? -1 : j === n + 1 ? 1 : 0;
    u = u.clone().addScaledVector(d, -u.dot(d));
    if (u.lengthSq() < 1e-6) {
      u = side(d);
    }
    u.normalize();
    const w = d.clone().cross(u);
    for (let k = 0; k < SIDES; k++) {
      const a = (2 * Math.PI * k) / SIDES;
      const e = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a));
      const q = 3 * (j * SIDES + k);
      points[i]!.clone()
        .addScaledVector(e, cap ? r * 0.2 : r)
        .addScaledVector(d, cap * r * 0.6)
        .toArray(at, q);
      (cap ? d.clone().multiplyScalar(cap) : e).toArray(normal, q);
      if (j) {
        const p = j * SIDES + k;
        const s = j * SIDES + ((k + 1) % SIDES);
        index.push(p - SIDES, s, p, p - SIDES, s - SIDES, s);
      }
    }
  }
  const g = new BufferGeometry()
    .setAttribute("position", new BufferAttribute(at, 3))
    .setAttribute("normal", new BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}
