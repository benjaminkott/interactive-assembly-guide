/** The parts as they are drawn: their meshes, the shape and the place each has at a moment, and how much of it is seen. */
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  EdgesGeometry,
  type LineBasicMaterial,
  LineSegments,
  Mesh,
  type MeshBasicMaterial,
  MeshStandardMaterial,
  type Scene,
} from "three";
import { mergeVertices, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import type { LoadedPart } from "./load.js";
import { boxOf, range, type Bends, type Bent, type Coords } from "./bend.js";
import { shade } from "./shade.js";
import { eachPoint, type Table } from "./table.js";
import type { Stand } from "./timeline.js";

export interface Drawn {
  mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  glow: Mesh;
  box: Box3;
  shapes: Bendable[];
  bent: boolean /** how far its loose bodies lie apart now */;
  spread: number;
  line: LineSegments /** how much of it is there, while it comes or goes */;
  there: number /** how much of it is seen while glue goes on */;
  clear: number;
}
/** A mesh that can bend: its points and normals as they are when finished. */
interface Bendable {
  geometry: BufferGeometry;
  points: Float32Array;
  normals: Float32Array | null;
}
export class DrawnParts extends Map<string, Drawn> {
  /** The table that was asked for last: the loose bodies of the parts lie as they do there. */
  laid: Table | null = null;
  private coords = new WeakMap<Bends, Map<BufferGeometry, { own: Coords; range: [number, number] }>>();

  constructor(
    private scene: Scene,
    private edges: LineBasicMaterial,
    private glowing: MeshBasicMaterial,
  ) {
    super();
  }

  /** Makes the mesh of a part, unseen, and adds it to the picture. */
  draw(name: string, part: LoadedPart): void {
    const color = shade(part.color);
    const source = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
    const hull = mergeVertices(new BufferGeometry().setAttribute("position", source.getAttribute("position")), 1e-3);
    hull.computeVertexNormals();
    const mesh = new Mesh(toCreasedNormals(source.clone(), 0.6), new MeshStandardMaterial({ color, roughness: 0.72 }));
    const line = new LineSegments(new EdgesGeometry(hull, 38), this.edges);
    const glow = new Mesh(hull, this.glowing);
    glow.visible = false;
    mesh.add(line, glow);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    this.scene.add(mesh);
    const shapes = [mesh.geometry, hull, line.geometry as BufferGeometry].map((geometry) => ({
      geometry,
      points: Float32Array.from(geometry.getAttribute("position").array),
      normals: geometry.getAttribute("normal") ? Float32Array.from(geometry.getAttribute("normal").array) : null,
    }));
    this.set(name, {
      mesh,
      glow,
      shapes,
      bent: false,
      spread: 0,
      line,
      there: 1,
      clear: 1,
      box: new Box3().setFromBufferAttribute(source.getAttribute("position") as never),
    });
  }

  /** Every part as it was drawn first, and in the colour it has now; for another guide of the same parts. */
  reset(colors: (name: string) => string): void {
    for (const [name, p] of this) {
      this.spread(name, p, 0);
      this.bend(p, null);
      p.there = p.clear = 1;
      p.mesh.material.color.copy(shade(colors(name)));
    }
    this.laid = null;
  }

  seenFrom(bend: Bends, geometry: BufferGeometry, points: Float32Array): { own: Coords; range: [number, number] } {
    let all = this.coords.get(bend);
    if (!all) {
      this.coords.set(bend, (all = new Map()));
    }
    let c = all.get(geometry);
    if (!c) {
      const own = bend.coords(new BufferAttribute(points, 3));
      all.set(geometry, (c = { own, range: range(own) }));
    }
    return c;
  }
  /** Gives a part the shape it has now. */
  bend(p: Drawn, bent: Bent | null): void {
    if (!bent && !p.bent) {
      return;
    }
    p.bent = Boolean(bent);
    for (const { geometry, points, normals } of p.shapes) {
      const at = geometry.getAttribute("position") as BufferAttribute;
      const normal = geometry.getAttribute("normal") as BufferAttribute | undefined;
      if (bent) {
        const { own } = this.seenFrom(bent.bend, geometry, points);
        bent.bend.apply(
          bent,
          own,
          this.seenFrom(bent.bend, p.glow.geometry, p.shapes[1]!.points).range,
          at.array as Float32Array,
          normal && normals ? { from: normals, to: normal.array as Float32Array } : undefined,
        );
      } else {
        at.array.set(points);
        if (normal && normals) {
          normal.array.set(normals);
        }
      }
      at.needsUpdate = true;
      if (normal) {
        normal.needsUpdate = true;
      }
      geometry.computeBoundingSphere();
    }
  }
  private boxNow(name: string, p: Drawn, { bent, spread }: Stand, laid: Table | null): Box3 {
    const own = spread ? laid?.spread.get(name) : undefined;
    if (own) {
      return own.boxes.reduce(
        (all, b, i) => all.union(b.clone().translate(own.by[i]!.clone().multiplyScalar(spread))),
        new Box3(),
      );
    }
    return bent ? boxOf(this.shapeOf(p, bent)) : p.box.clone();
  }
  /** The points of a part in the shape it has then. */
  shapeOf(p: Drawn, bent: Bent): Float32Array {
    const { geometry, points } = p.shapes[1]!;
    const { own, range } = this.seenFrom(bent.bend, geometry, points);
    const to = new Float32Array(points.length);
    bent.bend.apply(bent, own, range, to);
    return to;
  }
  /** Lays the loose bodies of a part side by side, or on their way back. */
  spread(name: string, p: Drawn, share: number): void {
    const own = this.laid?.spread.get(name);
    if (!own || p.spread === share) {
      return;
    }
    p.spread = share;
    for (const { geometry, points } of p.shapes) {
      const at = geometry.getAttribute("position") as BufferAttribute;
      eachPoint(points, own.boxes, (v, body, i) => v.addScaledVector(own.by[body]!, share).toArray(at.array, i));
      at.needsUpdate = true;
      geometry.computeBoundingSphere();
    }
  }
  /** The room that parts take; `laid` is the table their loose bodies lie on. */
  bounds(names: Iterable<string>, poses: Map<string, Stand>, laid = this.laid): Box3 {
    const all = new Box3();
    for (const n of names) {
      const p = this.get(n);
      if (p) {
        const at = poses.get(n)!;
        all.union(this.boxNow(n, p, at, laid).applyMatrix4(at));
      }
    }
    return all;
  }
  private lows = new WeakMap<Drawn, Map<string, number>>();
  /** How low the parts reach: by their points, as the box round a part that is turned reaches lower than the part. */
  lowest(names: Iterable<string>, poses: Map<string, Stand>): number {
    let low = Infinity;
    for (const n of names) {
      const p = this.get(n);
      if (!p) {
        continue;
      }
      const at = poses.get(n)!;
      const { elements: e } = at;
      const [x, y, z] = [e[2]!, e[6]!, e[10]!];
      if (at.bent || at.spread || [x, y, z].filter((v) => Math.abs(v) > 1e-6).length < 2) {
        low = Math.min(low, this.bounds([n], poses).min.z);
        continue;
      }
      let known = this.lows.get(p);
      if (!known) {
        this.lows.set(p, (known = new Map()));
      }
      const way = [x, y, z].map((v) => v.toFixed(6)).join();
      let own = known.get(way);
      if (own === undefined) {
        const { points } = p.shapes[1]!;
        own = Infinity;
        for (let i = 0; i < points.length; i += 3) {
          own = Math.min(own, x * points[i]! + y * points[i + 1]! + z * points[i + 2]!);
        }
        known.set(way, own);
      }
      low = Math.min(low, own + e[14]!);
    }
    return low;
  }
  shade(p: Drawn, through: boolean): void {
    const m = p.mesh.material;
    const there = p.there * p.clear;
    const see = through || there < 1;
    m.opacity = (through ? 0.28 : 1) * there;
    p.mesh.visible &&= there > 0;
    p.line.visible = there > 0.5;
    p.mesh.castShadow = !through && there > 0.5;
    p.glow.visible &&= there === 1;
    if (m.transparent !== see || m.depthWrite !== !through) {
      Object.assign(m, { transparent: see, depthWrite: !through, needsUpdate: true });
    }
  }
}
