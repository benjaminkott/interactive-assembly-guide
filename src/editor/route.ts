/**
 * The movement of a part as somebody sees it: where it lies at the start, the stops on its way, and its place at the end.
 * A guide writes that as `from`, `legs` or `path`; a change is written in the same words, and what is not changed stays as it is.
 */
import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { WrittenGuide } from "../format.js";
import { matrix, on, pieceOf, type Piece, type Place } from "../turning.js";
import { dot, long, membersOf, neat, numbers, times, unit, type Member, type V, type WrittenTrack } from "./moves.js";
import { drop, insert, remove, set, valueOf, type Path } from "./text.js";
import { mirrored, type Places } from "./ways.js";

/** The start, a stop or the end. Its place is told from the part's own place in the product. */
export interface Node {
  move: V;
  /** Turned by this about the line of the whole movement, or about its own. */
  degrees: number;
  /** A line of its own, where the one of the movement is not enough for how it is turned. */
  line?: Line;
}
export interface Line {
  axis: V;
  at: V;
}
export interface Route {
  form: "from" | "legs" | "path";
  /** The start first, the end last. */
  nodes: Node[];
  /** The line the part turns about, as far as a node has none of its own; null as long as it does not turn. */
  axis: V | null;
  at: V;
  /** The stretches, by the node they begin at, on which it is turned in like a screw. */
  screws: ReadonlySet<number>;
}
/** Why a movement is only shown. */
export type Kept = "bend" | "points" | "cable" | "turned";

const vec = (v: V) => new Vector3(...v);
const list = (v: Vector3): V => [v.x, v.y, v.z];
const rad = MathUtils.degToRad;
const HOME: V = [0, 0, 0];
const whole = (degrees: number) => Math.abs(degrees / 360 - Math.round(degrees / 360)) < 1e-6;

interface Turn {
  axis: V;
  degrees: number;
  at: V;
}
type Raw = Record<string, unknown>;
const turnOf = (raw: unknown): Turn | null | "points" => {
  const own = (raw as Raw | undefined)?.turn as Raw | undefined;
  if (!own) {
    return null;
  }
  const { axis, degrees, at = HOME } = own;
  return numbers(axis) && numbers(at) && typeof degrees === "number" ? { axis, degrees, at } : "points";
};

/** Reads a movement; or says why the editor only shows it. */
export function routeOf(track: WrittenTrack): Route | { kept: Kept } {
  if (track.wire) {
    return { kept: "cable" };
  }
  if (track.bend) {
    return { kept: "bend" };
  }
  const form = track.legs ? "legs" : track.path ? "path" : "from";
  const raws: unknown[] = form === "legs" ? track.legs! : form === "path" ? track.path! : [track.from, HOME];
  const nodes: Node[] = [];
  const screws = new Set<number>();
  let line: Turn | null = null;
  const same = (t: Turn) => {
    line ??= t;
    return (
      Math.abs(dot(unit(line.axis), unit(t.axis))) > 0.9999 && line.at.every((x, k) => Math.abs(x - t.at[k]!) < 0.01)
    );
  };
  /** In degrees about the line of the first turn. */
  const along = (t: Turn) => (dot(line!.axis, t.axis) < 0 ? -t.degrees : t.degrees);
  if (form === "legs") {
    nodes.push({ move: HOME, degrees: 0 });
    for (let i = raws.length - 1; i >= 0; i--) {
      const { by = HOME } = raws[i] as Raw;
      const turn = turnOf(raws[i]);
      if (!numbers(by) || turn === "points") {
        return { kept: "points" };
      }
      const next = nodes[0]!;
      let degrees = 0;
      if (turn && long(by) > 0 && Math.abs(dot(unit(by), unit(turn.axis))) > 0.999 && whole(turn.degrees)) {
        screws.add(i);
      } else if (turn) {
        if (!same(turn)) {
          return { kept: "turned" };
        }
        degrees = along(turn);
      }
      nodes.unshift({ move: next.move.map((x, k) => x - by[k]!) as V, degrees: next.degrees - degrees });
    }
  } else {
    for (const raw of raws) {
      const move = Array.isArray(raw) ? raw : ((raw as Raw)?.move ?? HOME);
      const turn = turnOf(raw);
      if (typeof raw === "string" || !raw || !numbers(move) || turn === "points") {
        return { kept: "points" };
      }
      if (turn?.degrees && !same(turn)) {
        const { axis, degrees, at } = turn;
        nodes.push({ move, degrees, line: { axis, at } });
        continue;
      }
      nodes.push({ move, degrees: turn?.degrees ? along(turn) : 0 });
    }
  }
  const own = line as Turn | null;
  return { form, nodes, axis: own?.axis ?? null, at: own?.at ?? HOME, screws };
}
export const canChange = (r: Route | { kept: Kept }): r is Route => "nodes" in r;
/** The node nobody moves: the place of the part in the product. A movement ends there; what is cut off begins there. */
export const fixedNode = (m: Pick<Member, "track">, r: Route): number => (m.track.cut ? 0 : r.nodes.length - 1);

// ── Where a node is ───────────────────────────────────────────────────────────────────────────────────────────────────

const poseOf = (move: V, degrees: number, axis: V | null, at: V): Matrix4 => {
  const q = axis && degrees ? new Quaternion().setFromAxisAngle(vec(axis).normalize(), rad(degrees)) : new Quaternion();
  const to = vec(move).add(vec(at)).sub(vec(at).applyQuaternion(q));
  return new Matrix4().compose(to, q, new Vector3(1, 1, 1));
};
/** How a part stands at a node, from its place in the product. */
export const matrixAt = (r: Route, i: number): Matrix4 => matrix(placeAt(r, i));
const placeAt = (r: Route, i: number): Place => {
  const n = r.nodes[i]!;
  const { axis, at } = n.line ?? r;
  return { move: vec(n.move), degrees: axis ? n.degrees : 0, axis: vec(axis ?? [0, 0, 1]).normalize(), at: vec(at) };
};
/** The way from a node to the next one, as the player goes it. */
const pieceAfter = (r: Route, i: number): Piece => pieceOf(placeAt(r, i), placeAt(r, i + 1));
/** The same between two nodes, as the player goes there: `share` 0 is node `i`, 1 the next one. */
export function matrixBetween(r: Route, i: number, share: number): Matrix4 {
  return matrix(on(pieceAfter(r, i), share));
}
/** How far the part turns from a node to the next one. */
export const turnsAfter = (r: Route, i: number): number => {
  const [a, b] = pieceAfter(r, i);
  return Math.abs(b.degrees - a.degrees);
};
/** The axis it turns about on that way. */
export const axisAfter = (r: Route, i: number): V => list(pieceAfter(r, i)[1].axis);

const rotation = (m: Matrix4) => new Quaternion().setFromRotationMatrix(m);
/** The turn of a pose as one about a line; null for none. */
function lineOf(m: Matrix4): { axis: V; degrees: number } | null {
  const q = rotation(m).normalize();
  if (q.w < 0) {
    q.set(-q.x, -q.y, -q.z, -q.w);
  }
  const s = Math.hypot(q.x, q.y, q.z);
  if (s < 1e-4) {
    return null;
  }
  const axis = neat([q.x / s, q.y / s, q.z / s], 1e-4);
  const degrees = Math.round(MathUtils.radToDeg(2 * Math.atan2(s, q.w)) * 100) / 100;
  // Half a turn is the same both ways round; it is told about the line that points up, back or right.
  const up = [axis[2], axis[1], axis[0]].find((x) => Math.abs(x) > 1e-3) ?? 1;
  return up < 0 && degrees > 179.99 ? { axis: times(axis, -1), degrees } : { axis, degrees };
}
/** The node that puts a part where a pose has it, told about a given line; null where that line does not do it. `near` is the angle it should be close to. */
function nodeFrom(m: Matrix4, axis: V | null, at: V, near: number): Node | null {
  const line = lineOf(m);
  let degrees = 0;
  if (line) {
    const like = axis && dot(unit(axis), unit(line.axis));
    if (!like || Math.abs(like) < 0.9999) {
      return null;
    }
    degrees = like < 0 ? -line.degrees : line.degrees;
  }
  degrees = Math.round((degrees + 360 * Math.round((near - degrees) / 360)) * 100) / 100 + 0;
  const to = new Vector3().setFromMatrixPosition(m);
  const move = to.sub(vec(at)).add(vec(at).applyQuaternion(rotation(m)));
  return { move: neat(list(move)), degrees };
}
/** The node that puts a part where a pose has it, about a line of its own through a point. */
function ownNode(m: Matrix4, at: V): Node | null {
  const axis = lineOf(m)?.axis;
  const node = axis && nodeFrom(m, axis, at, 0);
  return node ? { ...node, line: { axis, at } } : null;
}
const same = (a: Matrix4, b: Matrix4, most = 0.03) =>
  a.elements.every((x, k) => Math.abs(x - b.elements[k]!) < (k < 12 ? 1e-3 : most));

// ── Changes ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The line a node has to stay on because of a screw beside it. */
const track = (r: Route, i: number): V | null => {
  const s = [i, i - 1].find((k) => r.screws.has(k));
  return s === undefined ? null : unit(r.nodes[s + 1]!.move.map((x, k) => x - r.nodes[s]!.move[k]!) as V);
};
export function moveNode(r: Route, i: number, to: V): Route {
  const own = r.nodes[i]!;
  const line = track(r, i);
  let move = to;
  if (line) {
    // A screw comes straight to its hole, and never from its other side.
    const next = r.nodes[r.screws.has(i) ? i + 1 : i - 1]!.move;
    const far = dot(to.map((x, k) => x - next[k]!) as V, line);
    const least = r.screws.has(i) ? Math.min(-0.1, far) : Math.max(0.1, far);
    move = next.map((x, k) => x + line[k]! * least) as V;
  }
  return { ...r, nodes: r.nodes.with(i, { ...own, move: neat(move, 0.01) }) };
}
/** The part stands at a node as this pose says. As long as it can, a movement keeps one line to turn about; else the node of a path gets its own, and stages allow none: null. `middle` is the part's in the product. */
export function poseNode(r: Route, i: number, pose: Matrix4, middle: V): Route | null {
  if (r.screws.has(i) || r.screws.has(i - 1)) {
    return null;
  }
  const others = r.nodes.map((n, k) => (k === i ? 0 : n.degrees));
  const after = r.nodes[i + 1];
  const near = after && !after.line ? after.degrees : 0;
  const line = lineOf(pose);
  const own = nodeFrom(pose, r.axis, r.at, near);
  if (own && !(line && others.every((d) => !d))) {
    return { ...r, nodes: r.nodes.with(i, own) };
  }
  if (!line) {
    return null;
  }
  const mine = r.nodes[i]!.line;
  const kept = mine && nodeFrom(pose, mine.axis, mine.at, r.nodes[i]!.degrees);
  if (kept) {
    return { ...r, nodes: r.nodes.with(i, { ...kept, line: mine }) };
  }
  // Another line. What stands as the start does turns with it, what stands as the end does stays.
  const start = r.nodes[0]!.degrees;
  const follow = (d: number) => (start ? d / start : 0);
  if (r.nodes.some((n) => n.line) || (others.some((d) => d) && (i !== 0 || !start || r.nodes.at(-1)!.degrees))) {
    const node = r.form === "path" ? ownNode(pose, neat(middle, 0.1)) : null;
    return node && { ...r, nodes: r.nodes.with(i, node) };
  }
  const at = neat(middle, 0.1);
  const nodes = r.nodes.map((n, k): Node => {
    if (k === i) {
      return nodeFrom(pose, line.axis, at, 0)!;
    }
    if (!n.degrees) {
      return n;
    }
    // Its middle stays where it is.
    const degrees = Math.round(line.degrees * follow(n.degrees) * 100) / 100;
    const was = vec(middle).applyMatrix4(matrixAt(r, k));
    const now = vec(middle).applyMatrix4(poseOf(HOME, degrees, line.axis, at));
    return { move: neat(list(was.sub(now))), degrees };
  });
  return { ...r, nodes, axis: line.axis, at };
}
/** Turns the part about a line through its middle, from how it stands there. */
export function turnNode(r: Route, i: number, axis: V, degrees: number, middle: V): Route | null {
  if (r.screws.size) {
    // The screw turns about its own axis, and a movement has only one.
    return null;
  }
  const m = matrixAt(r, i);
  const c = vec(middle).applyMatrix4(m);
  const turn = new Matrix4().makeRotationAxis(vec(axis).normalize(), rad(degrees));
  const pose = new Matrix4()
    .makeTranslation(c)
    .multiply(turn)
    .multiply(new Matrix4().makeTranslation(c.clone().negate()))
    .multiply(m);
  return poseNode(r, i, pose, middle);
}
/** Puts a stop into the middle of a stretch; the part goes on just as before until somebody moves it. */
export function addStop(r: Route, after: number): Route | null {
  if (r.screws.has(after)) {
    return null;
  }
  const [a, b] = [r.nodes[after]!, r.nodes[after + 1]!];
  const half = {
    move: neat(a.move.map((x, k) => (x + b.move[k]!) / 2) as V),
    degrees: (a.degrees + b.degrees) / 2,
  };
  // Between two lines it turns about a third one, through the same point.
  const pose = matrixBetween(r, after, 0.5);
  const at = list(pieceAfter(r, after)[1].at);
  const stop: Node = a.line || b.line ? (ownNode(pose, at) ?? nodeFrom(pose, null, at, 0)!) : half;
  const nodes = r.nodes.toSpliced(after + 1, 0, stop);
  const screws = new Set([...r.screws].map((s) => (s > after ? s + 1 : s)));
  return { ...r, form: r.form === "from" ? "path" : r.form, nodes, screws };
}
export function removeStop(r: Route, i: number): Route | null {
  if (i <= 0 || i >= r.nodes.length - 1 || r.screws.has(i) || r.screws.has(i - 1)) {
    return null;
  }
  const screws = new Set([...r.screws].map((s) => (s > i ? s - 1 : s)));
  return { ...r, nodes: r.nodes.toSpliced(i, 1), screws };
}

// ── Into the text ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** A turn, with what else stands in the one that is there: the keys of tools stay. */
const turnValue = ({ axis, at }: Line | Route, degrees: number, raw?: unknown) => ({
  ...(raw as Raw | undefined),
  axis,
  degrees,
  at,
});
const poseValue = ({ move, degrees, line }: Node, r: Route, raw?: unknown): unknown => {
  const { move: _, turn, ...rest } = raw && !Array.isArray(raw) ? (raw as Raw) : ({} as Raw);
  if (!degrees) {
    return Object.keys(rest).length ? { move, ...rest } : move;
  }
  const still = move.every((x) => !x);
  return { ...(!still && { move }), turn: turnValue(line ?? r, degrees, turn), ...rest };
};
const sameLine = (a: Line | Route, b: Line | Route) =>
  a === b || (String(a.axis) === String(b.axis) && String(a.at) === String(b.at));
/** What stands there now says the same: it stays as somebody has written it. */
const sameNode = (a: Node | undefined, b: Node, x: Route, y: Route) =>
  a !== undefined &&
  a.degrees === b.degrees &&
  a.move.every((v, k) => Math.abs(v - b.move[k]!) < 1e-6) &&
  (!a.degrees || sameLine(a.line ?? x, b.line ?? y));

/** Which stop is new or gone, where the numbers differ by one. */
const odd = (a: Node[], b: Node[]): number => {
  const [short, all] = a.length < b.length ? [a, b] : [b, a];
  const i = all.findIndex((n, k) => n !== short[k]);
  // A part may wait at a place: then two nodes are the same, and either of them will do. The start and the end always stay.
  return i < 0 ? all.length - 2 : Math.max(1, Math.min(i, all.length - 2));
};
/** Writes a movement where the guide has it. */
export function writeRoute(text: string, m: Member, old: Route, next: Route): string {
  const { track: own } = m;
  if (m.alone) {
    const key = next.form;
    return set(text, m.path, { what: m.what, [key]: valueFor(own, old, next) });
  }
  if (old.form !== next.form) {
    return set(text, [...m.path, next.form], valueFor(own, old, next), old.form);
  }
  if (next.form === "from") {
    return sameNode(old.nodes[0], next.nodes[0]!, old, next)
      ? text
      : set(text, [...m.path, "from"], poseValue(next.nodes[0]!, next, own.from));
  }
  const at: Path = [...m.path, next.form];
  const items = valueFor(own, old, next) as unknown[];
  const more = next.nodes.length - old.nodes.length;
  if (more) {
    const i = odd(old.nodes, next.nodes);
    const k = next.form === "legs" && more < 0 ? Math.min(i, old.nodes.length - 2) : i;
    text = more > 0 ? insert(text, at, k, [{ value: items[k] }]) : drop(text, [...at, k]);
  }
  return items.reduce<string>((t, x, i) => settle(t, [...at, i], x), text);
}
/** Changes only the keys of a pose or a stretch that are not the same. */
function settle(text: string, path: Path, value: unknown): string {
  const old = path.reduce<unknown>((v, k) => (v as Raw | undefined)?.[k as string], valueOf(text));
  if (Array.isArray(old) || Array.isArray(value)) {
    return set(text, path, value);
  }
  for (const key of Object.keys(old as Raw)) {
    if ((value as Raw)[key] === undefined) {
      text = remove(text, [...path, key]);
    }
  }
  return Object.entries(value as Raw).reduce<string>((t, [k, v]) => set(t, [...path, k], v), text);
}
/** The whole value of a movement, with the words, cameras and times it has. */
function valueFor(track: WrittenTrack, old: Route, next: Route): unknown {
  if (next.form === "from") {
    return poseValue(next.nodes[0]!, next, track.from);
  }
  const more = next.nodes.length - old.nodes.length;
  const i = more ? odd(old.nodes, next.nodes) : Infinity;
  if (next.form === "path") {
    const raws: readonly unknown[] = track.path ?? [track.from];
    return next.nodes.map((n, k) => {
      const from = more > 0 && k === i ? -1 : k < i ? k : k - more;
      const raw = from < 0 ? undefined : raws[from];
      return raw !== undefined && sameNode(old.nodes[from], n, old, next) ? raw : poseValue(n, next, raw);
    });
  }
  const raws = (track.legs ?? []) as Raw[];
  return next.nodes.slice(1).map((b, k) => {
    const a = next.nodes[k]!;
    // A stretch that is split keeps its word at its beginning. Two that become one have the words of the first.
    const from = k < i ? k : k - more;
    const fresh = more > 0 && k === i;
    if (!fresh && a === old.nodes[from] && b === old.nodes[from + 1] && old.axis === next.axis && old.at === next.at) {
      return raws[from];
    }
    const { by: _, turn, ...rest } = (fresh ? {} : (raws[from] ?? {})) as Raw;
    const by = neat(b.move.map((x, j) => x - a.move[j]!) as V);
    const degrees = Math.round((b.degrees - a.degrees) * 100) / 100;
    if (next.screws.has(k)) {
      return { by, turn, ...rest };
    }
    const [x, y] = [old.nodes[from], old.nodes[from + 1]];
    const was = x && y ? y.degrees - x.degrees : 0;
    const kept = !fresh && was === degrees && old.axis === next.axis && old.at === next.at;
    return {
      by,
      ...(degrees && { turn: kept ? turn : turnValue(next, degrees, turn) }),
      ...rest,
    };
  });
}

// ── Equal parts, and where a part lay before ──────────────────────────────────────────────────────────────────────────

const SIGNS = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [n & 1 ? -1 : 1, n & 2 ? -1 : 1, n & 4 ? -1 : 1] as V);
/** A pose as a twin has it, which stands on the other side of the product. */
function reflected(m: Matrix4, signs: V, from: V, to: V): Matrix4 {
  const s = new Matrix4().makeScale(...signs);
  const [a, b] = [from, to].map((v) => new Matrix4().makeTranslation(...v));
  const there = b!.clone().multiply(s).multiply(a!.clone().invert());
  return there.clone().multiply(m).multiply(there.clone().invert());
}
interface Twin {
  member: Member;
  route: Route;
  signs: V;
}
/** The other parts of a move that go the same way as this one, or its mirror image. One with a way of its own is none of them. */
export function twinsOf(all: Member[], lead: Member, places: Places): Twin[] {
  const own = routeOf(lead.track);
  if (!canChange(own) || !lead.what) {
    return [];
  }
  const from = places.middle(lead.what);
  return all.flatMap((m) => {
    const route = routeOf(m.track);
    if (m.nth === lead.nth || m.move !== lead.move || !m.what || !canChange(route)) {
      return [];
    }
    if (route.nodes.length !== own.nodes.length || route.form !== own.form) {
      return [];
    }
    const to = places.middle(m.what);
    // Where the way itself does not say how it is mirrored, the place of the part does.
    const signs = [mirrored(lead, m, places)([1, 1, 1]), ...SIGNS].find((s) =>
      own.nodes.every((_, i) => same(reflected(matrixAt(own, i), s, from, to), matrixAt(route, i))),
    );
    return signs ? [{ member: m, route, signs }] : [];
  });
}
/** The same change for a twin; null where its line does not allow it. */
function follow(twin: Twin, lead: Route, next: Route, from: V, to: V): Route | null {
  const { route, signs } = twin;
  const flip = signs[0] * signs[1] * signs[2];
  const turned = lead.axis !== next.axis || lead.at !== next.at || !route.axis;
  let { axis, at } = route;
  let round = 1;
  if (next.axis) {
    const as = next.axis.map((x, k) => x * signs[k]! * flip + 0) as V;
    if (turned) {
      axis = as;
      at = neat(next.at.map((x, k) => (x - from[k]!) * signs[k]! + to[k]!) as V);
    } else {
      round = dot(as, axis!) < 0 ? -1 : 1;
    }
  }
  const nodes: Node[] = [];
  for (const [i, n] of next.nodes.entries()) {
    const was = turned && n.degrees && !n.line ? -1 : lead.nodes.indexOf(n);
    const pose = reflected(matrixAt(next, i), signs, from, to);
    const node =
      was >= 0
        ? route.nodes[was]!
        : n.line
          ? ownNode(pose, neat(n.line.at.map((x, k) => (x - from[k]!) * signs[k]! + to[k]!) as V))
          : nodeFrom(pose, axis, at, n.degrees * round);
    if (!node) {
      return null;
    }
    nodes.push(node);
  }
  return { ...next, nodes, axis, at };
}

export interface Origin {
  /** The step in the file that has put the part where it lies. */
  step: number;
  path: Path;
  route: Route | null;
  member: Member | null;
}
/** What has put a part to where a move begins: an earlier movement that ended there, or `set`. Null where it comes from outside, or from its place in the product. */
export function originOf(guide: WrittenGuide, m: Member): Origin | null {
  const at = m.path[1] as number;
  for (let i = at; i >= 0; i--) {
    const step = guide.steps[i]!;
    const moves = (step.moves ?? []).slice(0, i === at ? m.move : undefined);
    for (const [k, move] of [...moves.entries()].reverse()) {
      const own = membersOf(move, i, k).findLast((x) => x.what === m.what);
      if (own) {
        const route = routeOf(own.track);
        const away =
          canChange(route) && route.form === "path" && !same(matrixAt(route, route.nodes.length - 1), new Matrix4());
        return away ? { step: i, path: own.path, route, member: own } : null;
      }
    }
    if (m.what && step.set && Object.hasOwn(step.set, m.what)) {
      return { step: i, path: ["steps", i, "set", m.what], route: null, member: null };
    }
  }
  return null;
}
/** Whether a movement begins where the part was left. */
export function beginsThere(guide: WrittenGuide, m: Member, r: Route, o: Origin): boolean {
  const pose = o.route
    ? matrixAt(o.route, o.route.nodes.length - 1)
    : (() => {
        const own = routeOf({ from: guide.steps[o.step]!.set![m.what!] } as WrittenTrack);
        return canChange(own) ? matrixAt(own, 0) : null;
      })();
  return pose !== null && same(pose, matrixAt(r, 0));
}

/** The same movement, with everything that has not changed taken from the old one, so that both can be compared piece by piece. */
function settledOn(old: Route, next: Route): Route {
  const line = String(old.axis) === String(next.axis) && String(old.at) === String(next.at);
  const more = next.nodes.length - old.nodes.length;
  const nodes = next.nodes.map(
    (n, k) =>
      [old.nodes[k], old.nodes[k - more]].find(
        (o) =>
          o &&
          o.degrees === n.degrees &&
          String(o.move) === String(n.move) &&
          Boolean(o.line) === Boolean(n.line) &&
          (!o.line || sameLine(o.line, n.line!)),
      ) ?? n,
  );
  return { ...next, nodes, ...(line && { axis: old.axis, at: old.at }) };
}

export type Changed = { text: string; note?: string } | { no: string };
/**
 * Gives a part another movement. With `equal` the parts that go the same way get it too, mirrored where they stand on the
 * other side. Where the start is the place an earlier step has left the part at, it lies there from that step on.
 */
export function changeRoute(text: string, lead: Member, wanted: Route, equal: boolean, places: Places): Changed {
  const guide = valueOf(text) as WrittenGuide;
  const step = lead.path[1] as number;
  const all = membersOf(guide.steps[step]!.moves![lead.move]!, step, lead.move);
  const own = all[lead.nth]!;
  const old = routeOf(own.track);
  if (!canChange(old)) {
    return { no: "The editor cannot change this movement." };
  }
  const next = settledOn(old, wanted);
  const from = places.middle(own.what!);
  const todo = [{ member: own, old, next }];
  const twins = twinsOf(all, own, places);
  if (equal) {
    for (const twin of twins) {
      const also = follow(twin, old, next, from, places.middle(twin.member.what!));
      if (also) {
        todo.push({ member: twin.member, old: twin.route, next: also });
      }
    }
  }
  // One that is only a name goes the first one's way. It gets a way of its own when that is another one now, and only its own when it stays a name.
  const first = todo.find((t) => t.member.nth === 0);
  for (const m of all) {
    const mine = todo.find((t) => t.member === m);
    if (m.alone && first && !mine) {
      const route = routeOf(m.track);
      todo.push({ member: m, old: route as Route, next: route as Route });
    }
  }
  const base = first?.next ?? (routeOf(all[0]!.track) as Route);
  const like = (r: Route) =>
    canChange(base) &&
    r.nodes.length === base.nodes.length &&
    r.nodes.every((_, i) => same(matrixAt(r, i), matrixAt(base, i)));
  const origins = new Map<string, number>();
  for (const t of todo) {
    if (sameNode(t.old.nodes[0], t.next.nodes[0]!, t.old, t.next)) {
      continue;
    }
    const o = originOf(guide, t.member);
    if (!o || !beginsThere(guide, t.member, t.old, o)) {
      continue;
    }
    const done = left(text, t.next, o);
    if (done === null) {
      return { no: `Step ${o.step + 1} puts the part there. Change that movement first.` };
    }
    text = done;
    origins.set(t.member.what!, o.step);
  }
  for (const t of todo) {
    if (t.member.alone && like(t.next)) {
      continue;
    }
    text = writeRoute(text, t.member, t.old, t.next);
  }
  const earlier = [...origins.values()].filter((s) => s < step);
  return earlier.length
    ? { text, note: `The part now lies there from step ${Math.min(...earlier) + 1} on.` }
    : { text };
}
/** Lets a part lie, from an earlier step on, where a movement begins now. */
function left(text: string, next: Route, o: Origin): string | null {
  const start = next.nodes[0]!;
  if (!o.route || !o.member) {
    const there = o.path.reduce<unknown>((v, k) => (v as Raw)[k], valueOf(text));
    return set(text, o.path, poseValue(start, next, there));
  }
  const { route } = o;
  const end = route.nodes.length - 1;
  const others = route.nodes.slice(0, end).every((n) => !n.degrees);
  const line = others ? { axis: next.axis, at: next.at } : { axis: route.axis, at: route.at };
  const pose = matrixAt(next, 0);
  const node =
    nodeFrom(pose, line.axis, line.at, route.nodes[end]!.degrees) ??
    (route.form === "path" ? ownNode(pose, (start.line ?? next).at) : null);
  return node ? writeRoute(text, o.member, route, { ...route, ...line, nodes: route.nodes.with(end, node) }) : null;
}
