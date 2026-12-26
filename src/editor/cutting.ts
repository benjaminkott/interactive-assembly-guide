/** What is cut out of a sheet or off a board: whether a part can be, the text that says it, and the sheet both were before. */
import { Matrix4 } from "three";
import { sharedEdge } from "../cut.js";
import type { GuideText, WrittenGuide } from "../format.js";
import { looking } from "../layout.js";
import { around, type Doubt } from "./check.js";
import { nameThing } from "./joined.js";
import { neat, partsIn, times, unit, type Member, type V } from "./moves.js";
import { isHome, type Room } from "./room.js";
import { canChange, matrixAt, routeOf } from "./route.js";
import { remove, set, valueOf } from "./text.js";
import { mm, sideOf } from "./ways.js";
import type { Work } from "./work.js";

/** Where a part and what stays are one sheet: the side of it that is looked at, and what stays. */
interface Edge {
  normal: V;
  stays: string[];
}
const HOME = new Matrix4();
const known = new WeakMap<Room, Map<string, Edge | null>>();
/** The edge a part has in common with what lies beside it when it moves, on both sides of the sheet; null where there is none. */
function edgeOf(work: Work, member: Member): Edge | null {
  const at = work.seenAs(member.path[1] as number);
  const run = work.runOf(member);
  if (at === null || !run || !member.what) {
    return null;
  }
  const { room } = work;
  const { timeline } = work.plan;
  const plan = timeline.steps[at]!;
  const { others } = around(timeline, plan, at, plan.runs.indexOf(run), member.what);
  const own = room.own(member.what);
  const boxes = own.map((n) => room.box(n));
  const beside = [...others].flatMap(([n, m]) =>
    work.parts.has(n) &&
    !own.includes(n) &&
    isHome(m) &&
    work.written.parts?.[n]?.kind !== "context" &&
    boxes.some((b) => room.touch(b, room.box(n)))
      ? [n]
      : [],
  );
  if (!beside.length) {
    return null;
  }
  const { view } = plan.cues.findLast((c) => run.from >= c.from) ?? plan.cues[0]!;
  const all = known.get(room) ?? new Map<string, Edge | null>();
  known.set(room, all);
  const key = JSON.stringify([own, beside.sort(), view.turn, view.tilt]);
  let edge = all.get(key);
  if (edge === undefined) {
    const solid = (name: string) => ({ name, points: room.body(name).points, m: HOME });
    const [off, rest, look] = [own.map(solid), beside.map(solid), looking(view)];
    const found = sharedEdge(off, rest, look);
    // A pad that is level with the rim of its tray is no sheet with it: a sheet is as thick on both sides of the cut.
    const under = found && sharedEdge(off, rest, { ...look, eye: found.normal.clone().negate() });
    const whole = under && under.normal.dot(found.normal) < -0.999 && [...under.stays].some((n) => found.stays.has(n));
    edge = whole ? { normal: neat(found.normal.toArray() as V, 1e-4), stays: [...found.stays] } : null;
    all.set(key, edge);
  }
  return edge;
}
const moveOf = (work: Work, m: Member) => work.steps[m.path[1] as number]!.moves![m.move]!;
/** Whether a movement can begin with a cut: its part goes alone, is not glued, and has an edge in common with what is there. */
export function canCut(work: Work, member: Member): boolean {
  const own = moveOf(work, member);
  return !own.again && !own.with && own.end !== "glue" && !own.wire && edgeOf(work, member) !== null;
}
/** Whether the player knows where the cut of a movement goes. */
export function isPlaced(work: Work, member: Member): boolean {
  const at = work.seenAs(member.path[1] as number);
  const run = work.runOf(member);
  return at === null || !run || work.plan.cuts.of(at).has(run);
}

/** The part is cut off first. A movement that already leads away stays; one that led to its place goes back the way it came, or up off the sheet where that is not free. */
export function setCut(work: Work, member: Member): { text: string } | { no: string } {
  const edge = edgeOf(work, member);
  if (!canCut(work, member) || !edge) {
    return { no: "This part has no edge in common with another part." };
  }
  const { room } = work;
  const what = member.what!;
  const route = routeOf(member.track);
  let { text } = work;
  if (!(canChange(route) && route.form === "path" && leadsAway(member))) {
    const there = new Set(edge.stays);
    const from = canChange(route) && route.nodes.length === 2 && !route.nodes[0]!.degrees ? route.nodes[0]!.move : null;
    const free = from?.some((x) => x) && !room.blocked(what, unit(from), there).length;
    // A sheet that is seen from below comes off downwards; one that stands comes off to whoever looks at it.
    const to = free
      ? withDo(asWritten(work, member).from ?? asWritten(work, member).path?.[0], undefined)
      : neat(times(edge.normal, room.away(what, edge.normal, there)), 0.1);
    const old = (["from", "legs", "path", "bend"] as const).find((k) => member.track[k] !== undefined);
    text = set(text, [...member.path, "path"], [[0, 0, 0], to], old);
  }
  return { text: set(text, [...member.path, "cut"], true) };
}
/** Whether a movement sets out from the place of its part, and does not end there. */
function leadsAway(member: Member): boolean {
  const route = routeOf(member.track);
  return canChange(route) && isHome(matrixAt(route, 0)) && !isHome(matrixAt(route, route.nodes.length - 1));
}
/** The movement as it stands in the file, with the keys of tools: a guide that is read has none of them. */
const asWritten = (work: Work, member: Member) =>
  member.path.reduce<unknown>((v, k) => (v as Record<string, unknown>)[k], valueOf(work.text)) as Member["track"];
type Pose = NonNullable<Member["track"]["path"]>[number];
const doOf = (pose: unknown) => (pose && typeof pose === "object" ? (pose as { do?: GuideText }).do : undefined);
/** A pose with this word for the way from there on, or with none. */
function withDo(pose: unknown, word: GuideText | undefined): Pose {
  if (Array.isArray(pose)) {
    return (word === undefined ? pose : { move: pose, do: word }) as Pose;
  }
  const { do: _, ...rest } = pose as Record<string, unknown>;
  const own = Object.keys(rest).length ? rest : { move: [0, 0, 0] };
  const plain = word === undefined && "move" in own && Object.keys(own).length === 1;
  return (plain ? own.move : { ...own, ...(word !== undefined && { do: word }) }) as Pose;
}
/**
 * A path the other way round, each word with the stretch it is about. A word holds until the next one and nothing ends it,
 * so a stretch that had none has the word of the one that comes before it now.
 */
function wayBack(path: readonly Pose[]): Pose[] {
  let word: GuideText | undefined;
  const words = path.map((pose) => (word = doOf(pose) ?? word));
  let said: GuideText | undefined;
  return path.toReversed().map((pose, i) => {
    const own = words[path.length - 2 - i];
    const fresh = own !== undefined && JSON.stringify(own) !== JSON.stringify(said);
    said = own ?? said;
    return withDo(pose, fresh ? own : undefined);
  });
}
/** The part is not cut off any more. One that lay there before only goes away; any other comes in the way it went. */
export function takeCut(work: Work, member: Member): string {
  const text = remove(work.text, [...member.path, "cut"]);
  const step = member.path[1] as number;
  const at = work.seenAs(step);
  const { steps } = work.plan.timeline;
  const own = new Set(work.room.own(member.what!));
  const comes = (names: Iterable<string>) => partsIn(work.written, names).some((n) => own.has(n));
  const lay =
    (at !== null && steps.slice(0, at).some((s) => !s.ahead && [...own].some((n) => s.visible.has(n)))) ||
    work.members(step).some((m) => m.move < member.move && m.what && comes([m.what]));
  if (lay || !leadsAway(member)) {
    return text;
  }
  const back = wayBack(asWritten(work, member).path!);
  return back.length === 2 && !doOf(back[0])
    ? set(text, [...member.path, "from"], back[0], "path")
    : set(text, [...member.path, "path"], back);
}

/** What is cut off and what stays become a group. What brought only the piece until now brings the whole sheet. */
export function makeSheet(work: Work, d: Doubt): string[] {
  const guide = valueOf(work.text) as WrittenGuide;
  const groups = Object.keys(guide.groups ?? {});
  const is = (name: string, parts: string[]) => {
    const own = work.room.own(name);
    return own.length === parts.length && parts.every((n) => own.includes(n));
  };
  const parts = [...d.by, ...d.parts];
  // A group that has one of them and others beside them cannot be inside the new one.
  if (
    groups.some(
      (g) => work.room.own(g).some((n) => parts.includes(n)) && !work.room.own(g).every((n) => parts.includes(n)),
    )
  ) {
    return [];
  }
  const of = [d.by, d.parts].flatMap((all) => groups.find((g) => is(g, all)) ?? all);
  const text = nameThing(work.text, { parts, group: null, of, open: true }, "Sheet", work.language);
  const id = Object.keys((valueOf(text) as WrittenGuide).groups!).find((g) => !groups.includes(g))!;
  const brings = work.steps
    .slice(0, d.step + 1)
    .flatMap((_, i) => work.members(i))
    .find((m) => m.what && work.room.own(m.what).some((n) => parts.includes(n)));
  return brings && !brings.track.cut && !brings.alone && is(brings.what!, d.by)
    ? [set(text, [...brings.path, "what"], id), text]
    : [text];
}

/** Where what is cut off goes, in a few words. */
export function toldCut(member: Member): string {
  const route = routeOf(member.track);
  const last = canChange(route) ? route.nodes.at(-1)!.move : null;
  const far = last ? Math.hypot(...last) : 0;
  return far > 0.05 ? `cut off, then ${sideWords(last!)}, ${mm(far)}` : "cut off";
}
function sideWords(v: V): string {
  const side = sideOf(v);
  return `${side.slant ? "at a slant " : ""}${side.to}`;
}
