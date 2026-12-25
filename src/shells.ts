/** The loose bodies a mesh is made of. */
import { Box3, Vector3, type BufferGeometry } from "three";

/** Which boxes hang together: the numbers of those that touch, one list for each body. */
export function bodies(boxes: Box3[]): number[][] {
  let all = boxes.map((_, i) => [i]);
  const near = boxes.map((b) => b.clone().expandByScalar(0.25));
  for (const i of boxes.keys()) {
    const touching = all.filter((own) => own.some((k) => near[k]!.intersectsBox(near[i]!)));
    all = [...all.filter((own) => !touching.includes(own)), touching.flat()];
  }
  return all.sort((a, b) => a[0]! - b[0]!);
}
const SHELLS = new WeakMap<BufferGeometry, Box3[]>();
/** The boxes of a mesh's loose shells: a part may be two pieces that lie apart. One box where there are too many to be pieces. */
export function shells(geometry: BufferGeometry): Box3[] {
  const known = SHELLS.get(geometry);
  if (known) {
    return known;
  }
  const at = geometry.getAttribute("position");
  const index = geometry.index;
  const n = index?.count ?? at.count;
  const ids = new Map<string, number>();
  const of = new Int32Array(at.count);
  const up: number[] = [];
  const v = new Vector3();
  const top = (i: number) => {
    while (up[i] !== i) {
      i = up[i] = up[up[i]!]!;
    }
    return i;
  };
  for (let i = 0; i < at.count; i++) {
    const key = `${Math.round(at.getX(i) * 1e3)},${Math.round(at.getY(i) * 1e3)},${Math.round(at.getZ(i) * 1e3)}`;
    let id = ids.get(key);
    if (id === undefined) {
      ids.set(key, (id = up.length));
      up.push(id);
    }
    of[i] = id;
  }
  const corner = (i: number) => of[index ? index.getX(i) : i]!;
  for (let i = 0; i < n; i += 3) {
    const a = top(corner(i));
    up[top(corner(i + 1))] = a;
    up[top(corner(i + 2))] = a;
  }
  const found = new Map<number, Box3>();
  const all = new Box3();
  for (let i = 0; i < at.count; i++) {
    const id = top(of[i]!);
    let b = found.get(id);
    if (!b) {
      found.set(id, (b = new Box3()));
    }
    b.expandByPoint(v.fromBufferAttribute(at, i));
    all.expandByPoint(v);
  }
  const out = found.size > 150 ? [all] : [...found.values()];
  SHELLS.set(geometry, out);
  return out;
}
