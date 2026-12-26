/**
 * The movement of a part over the picture: its start, its stops and its end on one line, each start and stop with a grey copy
 * of the part. A hand or the keys move and turn them; the guide is written once, when the hand lets go.
 */
import { html, svg, type TemplateResult } from "lit";
import {
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  type Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Plane,
  Vector3,
} from "three";
import type { Stage } from "../stage.js";
import type { Member, V } from "./moves.js";
import {
  addStop,
  axisAfter,
  canChange,
  changeRoute,
  fixedNode,
  matrixAt,
  matrixBetween,
  moveNode,
  removeStop,
  routeOf,
  turnNode,
  turnsAfter,
  type Route,
} from "./route.js";
import type { Work } from "./work.js";

export interface Px {
  x: number;
  y: number;
}
/** What the handles need of the picture they lie over. */
export interface View {
  work(): Work;
  stage(): Stage | null;
  host(): HTMLElement;
  /** The step of the picture and the moment in it that is seen. */
  at(): number;
  time(): number;
  /** Whether equal parts do the same. */
  equal(): boolean;
  told(type: "refused" | "noted", text: string): void;
}
interface Hold {
  id: number;
  kind: "move" | "lift" | "turn" | "tip";
  node: number;
  /** The movement when the hand took hold of it. */
  was: Route;
  start: Px;
  /** Where the pointer is on the plane it moves on. */
  from: Vector3 | null;
  on: boolean;
}
const [X, Y, Z] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
/** A pointer that has gone less than this has only pressed. */
const SAID = 4;
/** So near, in pixels, a stop goes straight on from the next one, and a part lies on the floor. */
const NEAR = 7;
const ONE_LINE = "This movement is written in stages. In stages, a part turns about one axis only.";
export const nameOfNode = (r: Route, i: number): string =>
  i === 0 ? "Start" : i === r.nodes.length - 1 ? "End" : `Stop ${i}`;
/** How a part turns to the next node, in words; empty where it does not. Degrees say nothing about a slanted axis. */
export function turnWords(r: Route, i: number): string {
  const by = Math.round(turnsAfter(r, i));
  if (!by) {
    return "";
  }
  const straight = axisAfter(r, i).filter((x) => Math.abs(x) > 1e-3).length === 1;
  return straight ? `turns ${by}°` : "turns";
}

export class Handles {
  /** The movement as the hand has it; the guide does not know of it yet. */
  private live: Route | null = null;
  private hold: Hold | null = null;
  private ghosted = "";
  private edges = new Map<string, EdgesGeometry>();
  private grey = new LineBasicMaterial({ transparent: true, opacity: 0.55 });
  private faces = [0.2, 0.34].map(
    (opacity) => new MeshBasicMaterial({ color: "#8a8f98", transparent: true, opacity, depthWrite: false }),
  );

  constructor(private view: View) {}

  // ── What there is ────────────────────────────────────────────────────────────────────────────────────────────────

  get member(): Member | null {
    return this.view.work().member;
  }
  /** The movement of the picked part, where the editor can change it. */
  get route(): Route | null {
    if (this.live) {
      return this.live;
    }
    const { member } = this;
    const own = member?.what ? routeOf(member.track) : null;
    return own && canChange(own) ? own : null;
  }
  /** The node that has no handle, because it is the part's place in the product. */
  fixed(r: Route): number {
    return this.member ? fixedNode(this.member, r) : r.nodes.length - 1;
  }
  get held(): boolean {
    return this.hold !== null;
  }
  private get middle(): V {
    return this.view.work().room.middle(this.member!.what!);
  }
  /** Where the thing is seen that the part goes to: what a movement says is told from there. */
  private get frame(): Matrix4 {
    return this.view.work().plan.timeline.carrier(this.view.at(), this.view.time(), this.member!.what!);
  }
  /** The middle of the part at a node, as it is seen. */
  private spot(r: Route, i: number): Vector3 {
    return new Vector3(...this.middle).applyMatrix4(matrixAt(r, i)).applyMatrix4(this.frame);
  }
  /** The ground that everything stands on. */
  private floor(): number {
    const work = this.view.work();
    const { timeline } = work.plan;
    const own = new Set(work.room.own(this.member!.what!));
    const poses = timeline.matrices(this.view.at(), this.view.time());
    const all = [...timeline.steps[this.view.at()]!.visible].filter((n) => work.parts.has(n));
    const others = all.filter((n) => !own.has(n));
    return Math.min(...(others.length ? others : all).map((n) => work.room.boxAt(n, poses.get(n)!).min.z));
  }
  /** How high the lowest corner of the part is at a node. */
  private low(r: Route, i: number): number {
    const { room } = this.view.work();
    const m = this.frame.multiply(matrixAt(r, i));
    return Math.min(...room.own(this.member!.what!).map((n) => room.boxAt(n, m).min.z));
  }
  /** How far above the floor the part is at a node; 0 where it lies on it. */
  above(r: Route, i: number): number {
    const far = this.low(r, i) - this.floor();
    return Math.abs(far) < this.view.work().room.near ? 0 : far;
  }

  // ── Changes ──────────────────────────────────────────────────────────────────────────────────────────────────────

  /** Writes the movement; `key` joins changes that are one for whoever takes them back. */
  write(next: Route | null, key: string | null = null): boolean {
    if (!next) {
      this.view.told("refused", ONE_LINE);
      return false;
    }
    const work = this.view.work();
    const out = changeRoute(work.text, this.member!, next, this.view.equal(), work.room);
    const no = "no" in out ? out.no : work.change({ text: out.text }, key);
    if (no) {
      this.view.told("refused", no);
    } else if ("note" in out && out.note) {
      this.view.told("noted", out.note);
    }
    return !no;
  }
  /** Moves a node by this, as it is seen. */
  private by(r: Route, i: number, d: Vector3): Route {
    const own = d.clone().transformDirection(this.frame.invert()).multiplyScalar(d.length());
    return moveNode(r, i, r.nodes[i]!.move.map((x, k) => x + own.getComponent(k)) as V);
  }
  private turned(r: Route, i: number, axis: Vector3, degrees: number): Route | null {
    const own = axis.clone().transformDirection(this.frame.invert());
    return turnNode(r, i, own.toArray() as V, degrees, this.middle);
  }
  /** The level line that points most to the eye: a part turned over about it is seen to turn. */
  private get tipping(): Vector3 {
    const d = this.eye();
    return Math.abs(d.x) > Math.abs(d.y) ? X : Y;
  }
  private eye(): Vector3 {
    const { left, top, width, height } = this.view.host().getBoundingClientRect();
    return this.view.stage()!.ray(left + width / 2, top + height / 2).ray.direction;
  }
  canTurn(i: number, over: boolean): boolean {
    const r = this.route;
    return r !== null && this.turned(r, i, over ? this.tipping : Z, 90) !== null;
  }
  /** Turns the part on the spot, or over. One that lies on the floor lies on it again. */
  turn(i: number, over: boolean, degrees = 90, key: string | null = null): void {
    const r = this.route!;
    const lay = this.above(r, i) === 0;
    const next = this.turned(r, i, over ? this.tipping : Z, degrees);
    this.write(next && lay ? this.laid(next, i) : next, key);
  }
  private laid(r: Route, i: number): Route {
    return this.by(r, i, new Vector3(0, 0, this.floor() - this.low(r, i)));
  }
  lay(i: number): void {
    this.write(this.laid(this.route!, i));
  }
  add(after: number): void {
    if (this.write(addStop(this.route!, after))) {
      this.view.work().open(after + 1);
    }
  }
  remove(i: number): void {
    if (this.write(removeStop(this.route!, i))) {
      this.view.work().open(Math.max(0, i - 1));
    }
  }
  canRemove(i: number): boolean {
    return this.route !== null && removeStop(this.route, i) !== null;
  }
  /** How far an arrow key moves a part: 10 mm, and less where the product is small. */
  get step(): number {
    const { size } = this.view.work().room;
    return [10, 5, 2, 1].find((x) => x <= size / 15) ?? 0.5;
  }
  /** The level direction that is seen to go most to this side. */
  private toward(at: Vector3, dx: number, dy: number): Vector3 {
    const stage = this.view.stage()!;
    const a = stage.project(at);
    const like = (d: Vector3) => {
      const b = stage.project(at.clone().addScaledVector(d, this.view.work().room.size * 0.05));
      return (b.x - a.x) * dx + (b.y - a.y) * dy;
    };
    const right = [X, X.clone().negate(), Y, Y.clone().negate()].reduce((p, q) => (like(q) > like(p) ? q : p));
    return right.clone();
  }
  /** What a key does to a node; false where it does nothing. */
  key(e: KeyboardEvent, i: number): boolean {
    const r = this.route;
    if (!r || e.ctrlKey || e.metaKey || e.altKey || i === this.fixed(r)) {
      return false;
    }
    const far = e.shiftKey ? this.step / 10 : this.step;
    const name = `way ${this.member!.path.join(".")} ${i}`;
    const at = this.spot(r, i);
    // Right and up are never the same direction, from wherever one looks.
    const right = this.toward(at, 1, 0);
    const up = new Vector3().crossVectors(Z, right);
    const by: Record<string, Vector3> = {
      ArrowRight: right,
      ArrowLeft: right.clone().negate(),
      ArrowUp: up,
      ArrowDown: up.clone().negate(),
      PageUp: Z.clone(),
      PageDown: Z.clone().negate(),
    };
    const d = by[e.key];
    if (d) {
      this.write(this.by(r, i, d.multiplyScalar(far)), name);
    } else if (/^[rt]$/i.test(e.key)) {
      this.turn(i, /t/i.test(e.key), e.shiftKey ? 5 : 90, name);
    } else if (e.key === "Delete" && i > 0 && i < r.nodes.length - 1) {
      this.remove(i);
    } else {
      return false;
    }
    return true;
  }

  // ── The hand ─────────────────────────────────────────────────────────────────────────────────────────────────────

  take(e: PointerEvent, node: number, kind: Hold["kind"]): void {
    if (e.button || !this.route || node === this.fixed(this.route)) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const start = { x: e.clientX, y: e.clientY };
    this.hold = { id: e.pointerId, kind, node, was: this.route, start, from: null, on: false };
    this.hold.from = this.meets(start);
  }
  /** Where the pointer meets the plane the hand moves on. */
  private meets({ x, y }: Px): Vector3 | null {
    const { kind, was, node } = this.hold!;
    const at = this.spot(was, node);
    const { ray } = this.view.stage()!.ray(x, y);
    const level = Math.abs(ray.direction.z) > 0.12;
    const facing = ray.direction.clone().setZ(0).normalize();
    const face = kind === "turn" ? Z : kind === "tip" ? this.tipping : kind === "lift" || !level ? facing : Z;
    return ray.intersectPlane(new Plane().setFromNormalAndCoplanarPoint(face, at), new Vector3());
  }
  /** The pointer has moved. True where something is to be drawn. */
  drag(e: PointerEvent): boolean {
    const { hold } = this;
    if (!hold || e.pointerId !== hold.id) {
      return false;
    }
    const now = { x: e.clientX, y: e.clientY };
    if (!hold.on && Math.hypot(now.x - hold.start.x, now.y - hold.start.y) < SAID) {
      return false;
    }
    if (!hold.on) {
      hold.on = true;
      this.view.work().held = true;
    }
    const to = this.meets(now);
    if (!to || !hold.from) {
      return false;
    }
    const next =
      hold.kind === "move" || hold.kind === "lift"
        ? this.moved(hold, to.sub(hold.from), e.shiftKey)
        : this.wound(hold, to, e.shiftKey);
    this.live = next ?? this.live;
    return next !== null;
  }
  private moved({ was, node, kind }: Hold, d: Vector3, fine: boolean): Route {
    if (kind === "lift") {
      d.set(0, 0, d.z);
    }
    const at = this.spot(was, node);
    const stage = this.view.stage()!;
    const a = stage.project(at);
    /** Pixels for one unit here, whichever way it goes. */
    const e = this.view.work().room.size * 0.02;
    const px = Math.max(
      ...[X, Y, Z].map((k) => {
        const b = stage.project(at.clone().addScaledVector(k, e));
        return Math.hypot(b.x - a.x, b.y - a.y) / e;
      }),
    );
    const grid = ([1, 0.1].find((g) => g * px <= 3) ?? 0.01) * (fine ? 0.1 : 1);
    d.set(...(d.toArray().map((x) => Math.round(x / grid) * grid) as V));
    // In line with the node before or after it, the part goes straight.
    const others = [node + 1, node - 1].filter((i) => was.nodes[i]).map((i) => this.spot(was, i));
    if (!fine) {
      for (const k of kind === "lift" ? [2] : [0, 1]) {
        const line = others.find(
          (o) => Math.abs(at.getComponent(k) + d.getComponent(k) - o.getComponent(k)) * px < NEAR,
        );
        if (line) {
          d.setComponent(k, line.getComponent(k) - at.getComponent(k));
        }
      }
      if (kind === "lift") {
        const low = this.low(was, node) + d.z - this.floor();
        d.z -= Math.abs(low) * px < NEAR ? low : 0;
      }
    }
    return this.by(was, node, d);
  }
  private wound({ was, node, kind, from }: Hold, to: Vector3, fine: boolean): Route | null {
    const axis = kind === "turn" ? Z : this.tipping;
    const c = this.spot(was, node);
    const [a, b] = [from!.clone().sub(c), to.sub(c)];
    const angle = (Math.atan2(new Vector3().crossVectors(a, b).dot(axis), a.dot(b)) * 180) / Math.PI;
    const grid = fine ? 5 : 90;
    const next = this.turned(was, node, axis, Math.round(angle / grid) * grid);
    return next && this.above(was, node) === 0 ? this.laid(next, node) : next;
  }
  /** The hand lets go: what it did is written. True where it had hold of something. */
  release(e: PointerEvent): boolean {
    const { hold, live } = this;
    if (!hold || e.pointerId !== hold.id) {
      return false;
    }
    this.drop();
    if (live && e.type !== "pointercancel") {
      this.write(live);
    }
    return true;
  }
  /** Lets go as if nothing had been. True where there was something. */
  drop(): boolean {
    const was = this.hold !== null;
    this.hold = this.live = null;
    this.view.work().held = false;
    return was;
  }

  // ── The picture ──────────────────────────────────────────────────────────────────────────────────────────────────

  /** Grey copies of the part at its start and its stops, in the layer of the stage. */
  ghosts(on: boolean): void {
    const stage = this.view.stage();
    const r = on ? this.route : null;
    if (!stage) {
      return;
    }
    const parts = r ? this.view.work().room.own(this.member!.what!) : [];
    const key = r ? `${parts} ${r.nodes.length} ${this.view.work().node}` : "";
    if (key !== this.ghosted) {
      this.ghosted = key;
      this.clear(stage);
      for (let i = 0; r && i < r.nodes.length; i++) {
        if (i === this.fixed(r)) {
          continue;
        }
        for (const n of parts) {
          const geometry = this.view.work().parts.get(n)!.geometry;
          const mesh = new Mesh(geometry, this.faces[Number(i === this.view.work().node)]!);
          let edge = this.edges.get(n);
          if (!edge) {
            this.edges.set(n, (edge = new EdgesGeometry(geometry, 38)));
          }
          mesh.add(new LineSegments(edge, this.grey));
          mesh.matrixAutoUpdate = false;
          mesh.userData.node = i;
          stage.layer.add(mesh);
        }
      }
    }
    if (r) {
      const { frame } = this;
      const poses = r.nodes.map((_, i) => frame.clone().multiply(matrixAt(r, i)));
      for (const own of this.own(stage)) {
        own.matrix.copy(poses[own.userData.node as number]!);
      }
    }
    stage.redraw();
  }
  private own = (stage: Stage): Object3D[] => stage.layer.children.filter((x) => "node" in x.userData);
  private clear(stage: Stage): void {
    for (const own of this.own(stage)) {
      stage.layer.remove(own);
    }
  }
  /** The colour of the lines that are drawn round things. */
  recolor(ink: string): void {
    this.grey.color.set(ink);
  }
  /** Another stage, or none. */
  forget(): void {
    this.drop();
    this.ghosted = "";
    for (const g of this.edges.values()) {
      g.dispose();
    }
    this.edges.clear();
  }
  /** The copy under the pointer, by its node. */
  ghostAt(x: number, y: number): number | null {
    const stage = this.view.stage()!;
    const [hit] = stage.ray(x, y).intersectObjects(this.own(stage), false);
    return hit ? (hit.object.userData.node as number) : null;
  }

  /** Whether the start or a stop is out of the picture. */
  outside(): boolean {
    const r = this.route;
    const { left, top, width, height } = this.view.host().getBoundingClientRect();
    return Boolean(
      r?.nodes.some((_, i) => {
        const { x, y } = this.view.stage()!.project(this.spot(r, i));
        return x < left + 60 || x > left + width - 60 || y < top + 60 || y > top + height - 90;
      }),
    );
  }
  /** The line with its handles. Without `on` only the line: a hint shows where the part goes, and nobody changes it there. */
  draw(on: boolean): { lines: TemplateResult[]; buttons: TemplateResult[] } {
    const r = this.route;
    const stage = this.view.stage()!;
    const lines: TemplateResult[] = [];
    const buttons: TemplateResult[] = [];
    if (!r) {
      return { lines, buttons };
    }
    const host = this.view.host().getBoundingClientRect();
    const spot = (v: Vector3): Px => {
      const p = stage.project(v);
      return { x: p.x - host.left, y: p.y - host.top };
    };
    const inside = ({ x, y }: Px, wide = 34): string =>
      `left:${Math.max(wide, Math.min(host.width - wide, x)).toFixed(1)}px;top:${Math.max(18, Math.min(host.height - 74, y)).toFixed(1)}px`;
    const { frame, middle } = this;
    const now = this.view.work().node;
    const last = r.nodes.length - 1;
    const fixed = this.fixed(r);
    const d = (all: Px[]) => `M${all.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L")}`;
    const at = r.nodes.map((_, i) => spot(this.spot(r, i)));
    /** Points along a stretch: a part that turns about a line beside it goes round. */
    const along = (i: number, share: number) =>
      spot(new Vector3(...middle).applyMatrix4(matrixBetween(r, i, share)).applyMatrix4(frame));
    const way = r.nodes.slice(0, -1).flatMap((_, i) => {
      const n = turnsAfter(r, i) ? 16 : 1;
      return Array.from({ length: n }, (_, k) => along(i, k / n));
    });
    way.push(at[last]!);
    if (on && now !== null && now !== fixed) {
      // Where above the floor it is.
      const own = this.spot(r, now);
      const foot = spot(own.clone().setZ(this.floor()));
      lines.push(svg`<path class="pole" d=${d([at[now]!, foot])}></path>`);
    }
    const tip = way.at(-1)!;
    const before = way.findLast((p) => Math.hypot(p.x - tip.x, p.y - tip.y) > 14);
    const head = before ? arrowHead(before, tip) : "";
    lines.push(svg`<path class="rim" d=${d(way) + head}></path><path class="way" d=${d(way) + head}></path>`);
    if (!on) {
      return { lines, buttons };
    }
    if (now !== null && now !== fixed) {
      this.rings(r, now, spot, inside, lines, buttons);
    }
    r.nodes.forEach((_, i) => {
      const name = nameOfNode(r, i);
      if (i < last) {
        const words = turnWords(r, i);
        const [a, b] = [at[i]!, at[i + 1]!];
        const mid = along(i, 0.5);
        const far = Math.hypot(a.x - b.x, a.y - b.y);
        if (words) {
          buttons.push(
            html`<span class="turns" style=${inside(mid, 60)}><bk-icon name="rotate-right"></bk-icon>${words[0]!.toUpperCase()}${words.slice(1)}</span>`,
          );
        }
        if (far > 64 && !r.screws.has(i)) {
          buttons.push(
            html`<button type="button" class="plus" style=${inside(words ? along(i, 0.8) : mid)} aria-label="Add a stop after ${name.toLowerCase()}" title="Add a stop" @click=${() => this.add(i)}><bk-icon name="add"></bk-icon></button>`,
          );
        }
      }
      if (i === fixed) {
        buttons.push(html`<span class="node end" style=${inside({ x: at[i]!.x, y: at[i]!.y + 28 })}>${name}</span>`);
      } else {
        const kind = i === 0 || i === last ? "start" : "stop";
        buttons.push(
          html`<button type="button" class="node ${kind}" data-node=${i} style=${inside(at[i]!)} aria-pressed=${now === i} aria-label=${name} aria-description="Arrow keys move the part. Page up and Page down change its height. R turns it. T turns it over." @pointerdown=${(e: PointerEvent) => this.press(e, i)} @click=${() => this.view.work().open(i)} @keydown=${(e: KeyboardEvent) => this.typed(e, i)} @blur=${() => this.view.work().history.settle()}>${kind === "stop" ? i : name}</button>`,
        );
      }
    });
    return { lines, buttons };
  }
  private press(e: PointerEvent, i: number): void {
    if (e.button) {
      return;
    }
    this.view.work().open(i);
    this.take(e, i, "move");
    (e.currentTarget as HTMLElement).focus({ preventScroll: true });
  }
  private typed(e: KeyboardEvent, i: number): void {
    if (this.key(e, i)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }
  /** Round the chosen node: a ring to turn it, one to turn it over, and a grip to lift it. */
  private rings(
    r: Route,
    i: number,
    spot: (v: Vector3) => Px,
    inside: (p: Px, wide?: number) => string,
    lines: TemplateResult[],
    buttons: TemplateResult[],
  ): void {
    const { room } = this.view.work();
    const c = this.spot(r, i);
    const at = spot(c);
    const size = room.box(this.member!.what!).getSize(new Vector3());
    const e = room.size * 0.02;
    const px = Math.max(
      ...[X, Y, Z].map((k) => {
        const p = spot(c.clone().addScaledVector(k, e));
        return Math.hypot(p.x - at.x, p.y - at.y) / e;
      }),
    );
    // Large enough to take hold of, and never larger than the picture.
    const { clientWidth: w, clientHeight: h } = this.view.host();
    const radius = Math.max(56, Math.min(0.26 * Math.min(w, h), 0.55 * size.length() * px)) / px;
    const ring = (axis: Vector3, kind: "turn" | "tip", name: string) => {
      const u = axis === Z ? X : Z;
      const v = new Vector3().crossVectors(axis, u);
      const points = Array.from({ length: 49 }, (_, k) => {
        const a = (k / 48) * 2 * Math.PI;
        return spot(
          c
            .clone()
            .addScaledVector(u, radius * Math.cos(a))
            .addScaledVector(v, radius * Math.sin(a)),
        );
      });
      const line = `M${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L")}`;
      lines.push(svg`<path class="ringrim" d=${line}></path><path class="ring" d=${line}></path>`);
      const grip = points.reduce((a, b) =>
        kind === "turn" ? (b.x > a.x ? b : a) : b.y - b.x * 0.6 < a.y - a.x * 0.6 ? b : a,
      );
      buttons.push(
        html`<button type="button" tabindex="-1" class="grip" style=${inside(grip)} aria-label=${name} title="${name}: pull" @pointerdown=${(e: PointerEvent) => this.take(e, i, kind)}><bk-icon name="rotate-right"></bk-icon></button>`,
      );
    };
    if (this.canTurn(i, false)) {
      ring(Z, "turn", "Turn");
    }
    if (i > 0 && this.canTurn(i, true)) {
      ring(this.tipping, "tip", "Turn over");
    }
    buttons.push(
      html`<button type="button" tabindex="-1" class="grip lift" style=${inside({ x: at.x, y: at.y - 34 })} aria-label="Lift" title="Lift: pull up or down" @pointerdown=${(e: PointerEvent) => this.take(e, i, "lift")}><bk-icon name="arrow-up"></bk-icon></button>`,
    );
  }
}
/** The two strokes at the end of a line. */
function arrowHead(a: Px, b: Px, long = 12): string {
  const t = Math.atan2(b.y - a.y, b.x - a.x);
  const at = (d: number) => `${(b.x - Math.cos(t + d) * long).toFixed(1)} ${(b.y - Math.sin(t + d) * long).toFixed(1)}`;
  return `M${at(0.55)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}L${at(-0.55)}`;
}
