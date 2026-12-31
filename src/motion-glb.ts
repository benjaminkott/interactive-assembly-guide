/** The movements of a guide as one animated GLB, which Blender and other 3D programs open by themselves. */
import { Color, Matrix4, Quaternion, Vector3 } from "three";
import type { Block, Keys, Motion, MotionPart } from "./motion.js";

const FLOAT = 5126;
const WHOLE = 5125;
/** glTF is in metres with y up. */
const turned = (x: number, y: number, z: number): [number, number, number] => [x / 1000, z / 1000, -y / 1000];
const TURN = new Matrix4().set(0.001, 0, 0, 0, 0, 0, 0.001, 0, 0, -0.001, 0, 0, 0, 0, 0, 1);
const BACK = TURN.clone().invert();

type Numbers = Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>;
type Kind = "SCALAR" | "VEC3" | "VEC4";
type Twelve = [number, number, number, number, number, number, number, number, number, number, number, number];
type Path = "translation" | "rotation" | "scale" | "weights";

class Glb {
  private pieces: Numbers[] = [];
  private size = 0;
  private views: object[] = [];
  private accessors: object[] = [];
  private times = new Map<string, number>();
  readonly nodes: object[] = [];
  readonly meshes: object[] = [];
  readonly materials: object[] = [];
  readonly samplers: object[] = [];
  readonly channels: object[] = [];

  add(numbers: Numbers, type: Kind, target?: number): number {
    const wide = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
    const min = Array.from<number>({ length: wide }).fill(Infinity);
    const max = Array.from<number>({ length: wide }).fill(-Infinity);
    numbers.forEach((x, i) => {
      min[i % wide] = Math.min(min[i % wide]!, x);
      max[i % wide] = Math.max(max[i % wide]!, x);
    });
    this.views.push({ buffer: 0, byteOffset: this.size, byteLength: numbers.byteLength, ...(target && { target }) });
    this.pieces.push(numbers);
    this.size += numbers.byteLength;
    return (
      this.accessors.push({
        bufferView: this.views.length - 1,
        componentType: numbers instanceof Float32Array ? FLOAT : WHOLE,
        count: numbers.length / wide,
        type,
        min,
        max,
      }) - 1
    );
  }
  /** Moves a node: a row of numbers for each of these frames. */
  animate(node: number, path: Path, frames: number[], rows: number[][], fps: number, jumps = false): void {
    const key = frames.join();
    let input = this.times.get(key);
    if (input === undefined) {
      input = this.add(
        Float32Array.from(frames, (f) => f / fps),
        "SCALAR",
      );
      this.times.set(key, input);
    }
    const type = path === "rotation" ? "VEC4" : path === "weights" ? "SCALAR" : "VEC3";
    const output = this.add(Float32Array.from(rows.flat()), type);
    this.samplers.push({ input, output, interpolation: jumps ? "STEP" : "LINEAR" });
    this.channels.push({ sampler: this.samplers.length - 1, target: { node, path } });
  }
  bytes(more: object): Uint8Array<ArrayBuffer> {
    const json = new TextEncoder().encode(
      JSON.stringify({
        ...more,
        buffers: [{ byteLength: this.size }],
        bufferViews: this.views,
        accessors: this.accessors,
        nodes: this.nodes,
        meshes: this.meshes,
        materials: this.materials,
        animations: [{ name: "Assembly", samplers: this.samplers, channels: this.channels }],
      }),
    );
    const long = Math.ceil(json.length / 4) * 4;
    const out = new Uint8Array(28 + long + this.size);
    const view = new DataView(out.buffer);
    [0x46546c67, 2, out.length, long, 0x4e4f534a].forEach((x, i) => {
      view.setUint32(4 * i, x, true);
    });
    out.fill(0x20, 20, 20 + long);
    out.set(json, 20);
    view.setUint32(20 + long, this.size, true);
    view.setUint32(24 + long, 0x004e4942, true);
    let at = 28 + long;
    for (const piece of this.pieces) {
      out.set(new Uint8Array(piece.buffer), at);
      at += piece.byteLength;
    }
    return out;
  }
}

/** What stands still between two keys has a key at the end of its rest too: programs draw a line from key to key. */
function rested<T>(frames: number[], rows: T[]): { frames: number[]; rows: T[] } {
  const out: { frames: number[]; rows: T[] } = { frames: [], rows: [] };
  frames.forEach((frame, i) => {
    if (i && frame > frames[i - 1]! + 1) {
      out.frames.push(frame - 1);
      out.rows.push(rows[i - 1]!);
    }
    out.frames.push(frame);
    out.rows.push(rows[i]!);
  });
  return out;
}

/** `binary` is the content of motion.bin. */
export function motionGlb(motion: Motion, binary: Uint8Array): Uint8Array<ArrayBuffer> {
  const view = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
  const read = ({ at, length, type }: Block): number[] =>
    Array.from({ length }, (_, i) =>
      type === "f32"
        ? view.getFloat32(at + 4 * i, true)
        : type === "u32"
          ? view.getUint32(at + 4 * i, true)
          : view.getInt32(at + 4 * i, true),
    );
  const keysOf = ({ frames, values }: Keys): { frames: number[]; rows: number[][] } => {
    const at = read(frames);
    const all = read(values);
    const wide = all.length / at.length;
    return { frames: at, rows: at.map((_, i) => all.slice(i * wide, (i + 1) * wide)) };
  };
  const { fps } = motion;
  const glb = new Glb();
  /** Places a node by matrices in the space of glTF. */
  const place = (node: number, frames: number[], matrices: Matrix4[]) => {
    let last: Quaternion | null = null;
    const stands = matrices.map((m) => {
      const [at, turn, size] = [new Vector3(), new Quaternion(), new Vector3()];
      m.decompose(at, turn, size);
      // The same turn can be written in two ways; the nearer one keeps the way between two pictures short.
      if (last && last.dot(turn) < 0) {
        turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
      }
      last = turn;
      return { at: at.toArray(), turn: turn.toArray() };
    });
    const { frames: when, rows } = rested(frames, stands);
    glb.animate(
      node,
      "translation",
      when,
      rows.map((r) => r.at),
      fps,
    );
    glb.animate(
      node,
      "rotation",
      when,
      rows.map((r) => r.turn),
      fps,
    );
  };
  const points = (numbers: number[]) => {
    const out = new Float32Array(numbers.length);
    for (let i = 0; i < numbers.length; i += 3) {
      out.set(turned(numbers[i]!, numbers[i + 1]!, numbers[i + 2]!), i);
    }
    return out;
  };
  const meshOf = (part: MotionPart): number => {
    const own = points(read(part.mesh.points));
    const { shape } = part;
    const all = shape ? points(read(shape.shapes)) : null;
    const targets = Array.from({ length: shape?.count ?? 0 }, (_, i) => ({
      POSITION: glb.add(
        own.map((x, k) => all![i * own.length + k]! - x),
        "VEC3",
      ),
    }));
    glb.materials.push({
      name: part.name,
      pbrMetallicRoughness: {
        baseColorFactor: [...new Color(part.color).toArray(), 1],
        metallicFactor: 0,
        roughnessFactor: 0.72,
      },
    });
    return (
      glb.meshes.push({
        name: part.name,
        primitives: [
          {
            attributes: { POSITION: glb.add(own, "VEC3", 34962) },
            indices: glb.add(Uint32Array.from(read(part.mesh.triangles)), "SCALAR", 34963),
            material: glb.materials.length - 1,
            ...(targets.length && { targets }),
          },
        ],
        ...(targets.length && {
          weights: targets.map(() => 0),
          extras: { targetNames: targets.map((_, i) => `shape ${i + 1}`) },
        }),
      }) - 1
    );
  };
  for (const part of motion.parts) {
    const node = glb.nodes.push({ name: part.name, mesh: meshOf(part), extras: { label: part.label } }) - 1;
    const { frames, rows } = keysOf(part.matrix);
    place(
      node,
      frames,
      rows.map((r) => {
        const m = new Matrix4().set(...(r as Twelve), 0, 0, 0, 1);
        return m.premultiply(TURN).multiply(BACK);
      }),
    );
    // glTF cannot hide a node in time: one that is not seen has no size.
    const there = keysOf(part.opacity);
    const seen: { frames: number[]; rows: number[][] } = { frames: [], rows: [] };
    there.rows.forEach(([opacity], i) => {
      const size = opacity! > 0 ? 1 : 0;
      if (seen.rows.at(-1)?.[0] !== size) {
        seen.frames.push(there.frames[i]!);
        seen.rows.push([size, size, size]);
      }
    });
    glb.animate(node, "scale", seen.frames, seen.rows, fps, true);
    if (part.shape) {
      const { count } = part.shape;
      const own = keysOf(part.shape);
      const held = rested(own.frames, own.rows);
      const weights = held.rows.map(([now]) => Array.from({ length: count }, (_, i) => Number(i === now)));
      glb.animate(node, "weights", held.frames, weights, fps);
    }
  }
  const lens = keysOf(motion.camera);
  const camera = glb.nodes.push({ name: "Camera", camera: 0 }) - 1;
  place(
    camera,
    lens.frames,
    lens.rows.map((r) => {
      const at = (i: number) => new Vector3(...turned(r[i]!, r[i + 1]!, r[i + 2]!));
      const eye = at(0);
      return new Matrix4().lookAt(eye, at(3), at(6)).setPosition(eye);
    }),
  );
  return glb.bytes({
    asset: { version: "2.0", generator: "Interactive Assembly Guide" },
    scene: 0,
    scenes: [{ name: motion.title, nodes: glb.nodes.map((_, i) => i) }],
    cameras: [
      {
        type: "perspective",
        name: "Camera",
        perspective: {
          yfov: (lens.rows[0]![9]! * Math.PI) / 180,
          aspectRatio: motion.size.width / motion.size.height,
          znear: 0.001,
          zfar: 100,
        },
      },
    ],
  });
}
