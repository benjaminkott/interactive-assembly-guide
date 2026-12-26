/** How glue is drawn: a white film over a whole face, small drops, or a line, each with a thin dark rim that stands out on every colour, and the bottle that puts it on. */
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  LatheGeometry,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
  type Material,
  type PerspectiveCamera,
} from "three";
import type { Film } from "./glue.js";

const INK = "#1d2b3a";
const WHITE = "#fbfaf3";
const BLUE = "#2374c6";
/** The rim's width, as a share of how far away it is. */
const THIN = 0.0011;
/** A hull a little larger, seen from inside: a rim as wide on the screen at every distance. `front` draws it before everything else, `small` keeps it thin on a small drop. */
export function rim(front: boolean, small = false, color = INK): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ color, side: BackSide });
  m.onBeforeCompile = (x) => {
    x.vertexShader = x.vertexShader.replace(
      "#include <project_vertex>",
      `vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0); float thick = ${small ? `min(-mvPosition.z * ${THIN.toFixed(5)}, 0.3 * length(modelMatrix[0].xyz))` : `-mvPosition.z * ${THIN.toFixed(5)}`}; mvPosition.xyz += normalize(normalMatrix * normal) * thick; gl_Position = projectionMatrix * mvPosition;${front ? NEAR : above(small)}`,
    );
  };
  m.customProgramCacheKey = () => `rim ${front} ${small}`;
  return m;
}
/** The rim of what lies on a face is not to sink into it on the near side. */
const above = (small: boolean) =>
  ` vec4 above = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + ${small ? "min(2.0 * thick, 0.3 * length(modelMatrix[0].xyz))" : "2.0 * thick"}, 1.0); gl_Position.z = above.z / above.w * gl_Position.w;`;
/** The bottle is a sign, not a part: nothing stands before it. */
const NEAR = " gl_Position.z = gl_Position.z * 0.04 - 0.96 * gl_Position.w;";
export function before<T extends Material>(m: T): T {
  m.onBeforeCompile = (x) => {
    x.vertexShader = x.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>${NEAR}`);
  };
  m.customProgramCacheKey = () => "before";
  return m;
}

const lathe = (points: [number, number][]) =>
  new LatheGeometry(
    points.map(([r, z]) => new Vector2(r, z)),
    28,
  ).rotateX(Math.PI / 2);
/** A drop that has settled: a low dome. One wide and one high, on the ground z = 0. */
const DROP: [number, number][] = [
  [0.0001, -0.02],
  [0.98, -0.02],
  [1, 0.06],
  [0.97, 0.24],
  [0.88, 0.47],
  [0.72, 0.69],
  [0.5, 0.87],
  [0.25, 0.97],
  [0.0001, 1],
];
/** What of a film is laid, up to a front that is round like what a nozzle leaves; `edge` darkens the front itself. */
interface Laid {
  share: { value: number };
  back: { value: number };
  round: { value: number };
}
function laid<T extends Material>(m: T, of: Laid, kind: "film" | "edge" | "shade"): T {
  const edge = kind === "film";
  const wide = kind === "edge" ? 1.25 : 7;
  m.onBeforeCompile = (x) => {
    Object.assign(x.uniforms, {
      laidShare: of.share,
      laidBack: of.back,
      laidRound: of.round,
      laidInk: { value: new Color(INK) },
    });
    x.vertexShader = x.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nattribute vec2 way; varying vec2 vWay;${edge ? "" : " attribute vec3 inward; varying float vIn;"}`,
      )
      .replace(
        "#include <project_vertex>",
        edge
          ? "vWay = way;\n#include <project_vertex>"
          : `vWay = way; vIn = min(1.0, length(inward)); float far = -(modelViewMatrix * vec4(transformed, 1.0)).z; transformed += inward * far * ${(wide * THIN).toFixed(5)};\n#include <project_vertex>`,
      );
    x.fragmentShader = x.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec2 vWay; uniform float laidShare, laidBack, laidRound; uniform vec3 laidInk;${edge ? "" : " varying float vIn;"}`,
      )
      .replace(
        "#include <clipping_planes_fragment>",
        "#include <clipping_planes_fragment>\nfloat ahead = laidShare * (1.0 + laidRound) - mix(vWay.x, 1.0 - vWay.x, laidBack) - laidRound * vWay.y * vWay.y; float pixel = fwidth(ahead); if (ahead < 0.0) discard;",
      )
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>${edge ? "\nif (laidShare < 1.0 && ahead < 1.4 * pixel) gl_FragColor = vec4(laidInk, 1.0);" : kind === "shade" ? "\ngl_FragColor.a *= (1.0 - vIn) * (1.0 - vIn);" : ""}`,
      );
  };
  m.customProgramCacheKey = () => `laid ${kind}`;
  m.polygonOffset = true;
  m.polygonOffsetFactor = m.polygonOffsetUnits = { film: -2, shade: -3, edge: -4 }[kind];
  return m;
}
const up = new Vector3(0, 0, 1);

export class GlueLook {
  readonly group = new Group();
  private body = new MeshStandardMaterial({ color: WHITE, emissive: WHITE, emissiveIntensity: 0.24, roughness: 0.16 });
  private rim = rim(false);
  private dark = rim(false, true);
  private drop = lathe(DROP);
  private drops: Group[] = [];
  private beads: { group: Group; of: unknown }[] = [];
  private films = new Map<
    Film,
    { group: Group; faces: { mesh: Mesh; points: Float32Array; inward?: Float32Array }[]; of: Laid; bent: boolean }
  >();
  private bottle = new Group();

  constructor() {
    const paint = (geometry: BufferGeometry, color: string) => {
      const m = new Mesh(
        geometry,
        before(new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.5 })),
      );
      m.add(new Mesh(geometry, rim(true)));
      return m;
    };
    const sign = new Shape();
    sign.moveTo(0, 0.13);
    sign.bezierCurveTo(0.03, 0.07, 0.075, 0.03, 0.075, -0.02);
    sign.absarc(0, -0.02, 0.075, 0, Math.PI, true);
    sign.bezierCurveTo(-0.075, 0.03, -0.03, 0.07, 0, 0.13);
    const mark = new Mesh(
      new ShapeGeometry(sign, 16)
        .rotateX(Math.PI / 2)
        .rotateZ(Math.PI)
        .translate(0, 0.196, 0.72),
      before(new MeshBasicMaterial({ color: "#ffffff", side: DoubleSide })),
    );
    this.bottle.add(
      paint(
        lathe([
          [0.0001, 0],
          [0.02, 0],
          [0.032, 0.02],
          [0.085, 0.3],
          [0.0001, 0.3],
        ]),
        BLUE,
      ),
      paint(
        lathe([
          [0.0001, 0.3],
          [0.125, 0.3],
          [0.125, 0.37],
          [0.0001, 0.37],
        ]),
        BLUE,
      ),
      paint(
        lathe([
          [0.0001, 0.37],
          [0.1, 0.37],
          [0.17, 0.44],
          [0.185, 0.5],
          [0.185, 0.96],
          [0.16, 1.01],
          [0.0001, 1.02],
        ]),
        "#ffffff",
      ),
      paint(
        lathe([
          [0.188, 0.54],
          [0.19, 0.55],
          [0.19, 0.89],
          [0.188, 0.9],
        ]),
        BLUE,
      ),
      mark,
    );
    this.group.add(this.bottle);
    this.clear();
  }
  clear(): void {
    for (const d of this.drops) {
      d.visible = false;
    }
    for (const b of this.beads) {
      b.group.visible = false;
    }
    for (const f of this.films.values()) {
      f.group.visible = false;
    }
    this.bottle.visible = false;
  }

  /** A film, as far as `share` of it is laid, on a part that stands at `m`. `back` lays it from its other end; `bend` gives its places on a part that is bent, `m` is none then. */
  spread(
    film: Film,
    m: Matrix4,
    share: number,
    back: boolean,
    lift: number,
    bend: ((p: Vector3) => Vector3) | null,
  ): void {
    let f = this.films.get(film);
    if (!f) {
      const of: Laid = {
        share: { value: 0 },
        back: { value: 0 },
        round: { value: Math.min(0.2, (0.3 * film.wide) / film.long) },
      };
      const group = new Group();
      group.matrixAutoUpdate = false;
      const face = (points: Float32Array, way: Float32Array, material: Material, inward?: Float32Array) => {
        const g = new BufferGeometry()
          .setAttribute("position", new BufferAttribute(points.slice(), 3))
          .setAttribute("way", new BufferAttribute(way, 2));
        const n = new Float32Array(points.length);
        for (let i = 0; i < n.length; i += 3) {
          film.normal.toArray(n, i);
        }
        g.setAttribute("normal", new BufferAttribute(n, 3));
        if (inward) {
          g.setAttribute("inward", new BufferAttribute(inward.slice(), 3));
        }
        const mesh = new Mesh(g, material);
        mesh.frustumCulled = false;
        mesh.renderOrder = group.children.length;
        group.add(mesh);
        return { mesh, points, ...(inward && { inward }) };
      };
      const faces = [
        face(
          film.points,
          film.way,
          laid(
            new MeshStandardMaterial({
              color: WHITE,
              emissive: WHITE,
              emissiveIntensity: 0.12,
              roughness: 0.3,
              side: DoubleSide,
              transparent: true,
              opacity: 0.9,
              depthWrite: false,
            }),
            of,
            "film",
          ),
        ),
        face(
          film.rim,
          film.rimWay,
          laid(
            new MeshBasicMaterial({
              color: INK,
              side: DoubleSide,
              transparent: true,
              opacity: 0.22,
              depthWrite: false,
            }),
            of,
            "shade",
          ),
          film.inward,
        ),
        face(
          film.rim,
          film.rimWay,
          laid(new MeshBasicMaterial({ color: INK, side: DoubleSide, transparent: true }), of, "edge"),
          film.inward,
        ),
      ];
      this.films.set(film, (f = { group, faces, of, bent: false }));
      this.group.add(group);
    }
    f.group.visible = share > 0;
    if (!f.group.visible) {
      return;
    }
    f.of.share.value = share;
    f.of.back.value = back ? 1 : 0;
    if (bend || f.bent) {
      for (const { mesh, points, inward } of f.faces) {
        const at = mesh.geometry.getAttribute("position") as BufferAttribute;
        const to = mesh.geometry.getAttribute("inward") as BufferAttribute | undefined;
        const p = new Vector3();
        const q = new Vector3();
        for (let i = 0; i < at.count; i++) {
          p.fromArray(points, 3 * i);
          if (to && inward) {
            q.fromArray(inward, 3 * i);
            if (bend && q.lengthSq()) {
              q.copy(bend(q.add(p)).sub(bend(p))).normalize();
            }
            q.toArray(to.array, 3 * i);
          }
          (bend ? bend(p) : p).toArray(at.array, 3 * i);
        }
        at.needsUpdate = true;
        if (to) {
          to.needsUpdate = true;
        }
      }
    }
    f.bent = Boolean(bend);
    if (bend) {
      f.group.matrix.identity();
    } else {
      f.group.matrix.copy(m).multiply(new Matrix4().makeTranslation(film.normal.clone().multiplyScalar(lift)));
    }
    f.group.matrixWorldNeedsUpdate = true;
  }
  /** The `i`th drop: how wide and how high it is now. */
  put(i: number, at: Vector3, normal: Vector3, r: number, height: number): void {
    let d = this.drops[i];
    if (!d) {
      this.drops[i] = d = new Group();
      d.add(new Mesh(this.drop, this.body), new Mesh(this.drop, this.dark));
      this.group.add(d);
    }
    d.visible = r > 0 && height > 0;
    d.position.copy(at);
    d.quaternion.setFromUnitVectors(up, normal);
    d.scale.set(Math.max(r, 1e-6), Math.max(r, 1e-6), Math.max(height, 1e-6));
  }
  /** A bead along points, as far as `share` of it is laid. */
  lay(i: number, points: { at: Vector3; normal: Vector3 }[], r: number, height: number, share: number): void {
    let b = this.beads[i];
    if (!b) {
      this.beads[i] = b = { group: new Group(), of: null };
      this.group.add(b.group);
    }
    b.group.visible = share > 0 && height > 0;
    if (!b.group.visible) {
      return;
    }
    for (const m of b.group.children as Mesh[]) {
      m.geometry.dispose();
    }
    b.group.clear();
    const g = bead(points, r, height, share);
    b.group.add(new Mesh(g, this.body), new Mesh(g, this.rim));
  }
  /** The bottle with its tip at a place, `long` from end to end. It leans to where it hides least. */
  hold(tip: Vector3, normal: Vector3, long: number, camera: PerspectiveCamera): Vector3 {
    const x = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const y = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const eye = camera.position.clone().sub(tip).normalize();
    const high = normal.dot(y);
    const lean = x
      .multiplyScalar(normal.dot(x) < -0.55 ? -0.8 : 0.8)
      .addScaledVector(y, high < -0.75 ? -0.7 : high < -0.45 ? 0.35 : 0.7);
    const d = normal.clone().multiplyScalar(0.55).add(lean).normalize();
    if (d.dot(normal) < 0.3) {
      d.addScaledVector(normal, 0.3 - d.dot(normal)).normalize();
    }
    // Its label looks at the reader.
    const face = eye.addScaledVector(d, -eye.dot(d)).normalize();
    const side = face.clone().cross(d);
    this.bottle.quaternion.copy(new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(side, face, d)));
    this.bottle.position.copy(tip);
    this.bottle.scale.setScalar(long);
    this.bottle.visible = true;
    return d;
  }
  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        (o.material as Material).dispose();
      }
    });
  }
}

/** The place at `share` of a line. */
export function along(points: Vector3[], share: number): { at: Vector3; index: number; k: number } {
  const lengths = points.slice(1).map((p, i) => p.distanceTo(points[i]!));
  let s = MathUtils.clamp(share, 0, 1) * lengths.reduce((a, b) => a + b, 0);
  let i = 0;
  while (i < lengths.length - 1 && s > lengths[i]!) {
    s -= lengths[i++]!;
  }
  const k = lengths[i] ? Math.min(1, s / lengths[i]!) : 0;
  return { at: points[i]!.clone().lerp(points[i + 1] ?? points[i]!, k), index: i, k };
}
/** A round string on its ground, with round ends. */
export function bead(
  points: { at: Vector3; normal: Vector3 }[],
  r: number,
  height: number,
  share: number,
): BufferGeometry {
  const end = along(
    points.map((p) => p.at),
    share,
  );
  const own = [...points.slice(0, end.index + 1), { at: end.at, normal: points[end.index]!.normal }].filter(
    (p, i, all) => !i || p.at.distanceTo(all[i - 1]!.at) > 1e-4,
  );
  const rings: { at: Vector3; u: Vector3; n: Vector3; r: number }[] = [];
  const SIDES = 14;
  const way = (i: number) => {
    const a = own[Math.max(0, i - 1)]!.at;
    const b = own[Math.min(own.length - 1, i + 1)]!.at;
    const d = b.clone().sub(a);
    return d.length() > 1e-6 ? d.normalize() : new Vector3(1, 0, 0);
  };
  own.forEach((p, i) => {
    const d = way(i);
    const n = p.normal;
    const u = d.clone().cross(n).normalize();
    const cap = (sign: number) => {
      for (let k = 1; k <= 6; k++) {
        const a = ((k / 6) * Math.PI) / 2;
        rings.push({
          at: p.at.clone().addScaledVector(d, sign * r * Math.sin(a)),
          u,
          n,
          r: Math.max(0.001, Math.cos(a)),
        });
      }
    };
    if (!i) {
      cap(-1);
      rings.reverse();
    }
    rings.push({ at: p.at, u, n, r: 1 });
    if (i === own.length - 1) {
      cap(1);
    }
  });
  const at = new Float32Array(rings.length * SIDES * 3);
  const index: number[] = [];
  rings.forEach((ring, j) => {
    for (let k = 0; k < SIDES; k++) {
      const a = (2 * Math.PI * k) / SIDES;
      const p = ring.at
        .clone()
        .addScaledVector(ring.u, r * ring.r * Math.cos(a))
        .addScaledVector(ring.n, ring.r * (Math.sin(a) > 0 ? height * Math.sin(a) : 0.1 * height * Math.sin(a)));
      p.toArray(at, 3 * (j * SIDES + k));
      if (j) {
        const q = j * SIDES + k;
        const s = j * SIDES + ((k + 1) % SIDES);
        index.push(q - SIDES, q, s, q - SIDES, s, s - SIDES);
      }
    }
  });
  const g = new BufferGeometry().setAttribute("position", new BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
