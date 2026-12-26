/** The parts that come in with a step, and how the one that is worked on comes in. */
import { html, nothing } from "lit";
import { Vector3 } from "three";
import { DOING, say, type GuideText } from "../format.js";
import type { GuideEditor } from "./app.js";
import { twinOf } from "./again.js";
import { takeOut } from "./build.js";
import { nameOfNode, turnWords } from "./handles.js";
import { canCut, isPlaced, setCut, takeCut, toldCut } from "./cutting.js";
import { cable } from "./kept.js";
import { dot, unit, wayOf, type Member, type Stage, type V } from "./moves.js";
import { beginsThere, canChange, fixedNode, matrixAt, originOf, routeOf, twinsOf, type Route } from "./route.js";
import { listed } from "./shown.js";
import { afterwards } from "./step-pane.js";
import { picture } from "./steps-pane.js";
import { movePart, movePlace, splitStep } from "./steps.js";
import { remove, set } from "./text.js";
import { mm, setEnd, setTurned, setWay, told } from "./ways.js";

const nameOf = (app: GuideEditor, m: Member): string => (m.what ? app.work!.name(m.what) : "Wire");
/** What a row says below its name. */
const under = (app: GuideEditor, m: Member): string =>
  m.track.wire
    ? cable(app.work!.written, m.track.wire, app.work!.language)
    : m.track.cut
      ? toldCut(m)
      : told(routeOf(m.track));
interface Row {
  name: string;
  all: Member[];
}
/** Equal parts of one move are one row. */
function rowsOf(app: GuideEditor): Row[] {
  const out: Row[] = [];
  for (const m of app.work!.members()) {
    const name = nameOf(app, m);
    const same = out.find((r) => r.name === name && r.all[0]!.move === m.move);
    if (same) {
      same.all.push(m);
    } else {
      out.push({ name, all: [m] });
    }
  }
  return out;
}

export function partsSection(app: GuideEditor) {
  const work = app.work!;
  const rows = rowsOf(app);
  const { member } = work;
  const mine = rows.find((r) => member && r.all.some((m) => m.move === member.move && m.nth === member.nth));
  const pick = (e: CustomEvent<{ item: HTMLElement & { value: string } }>) => {
    e.preventDefault();
    const row = rows[Number(e.detail.item.value)]!;
    if (row !== mine) {
      work.pick(row.all[0]!);
    }
  };
  return html`<section><h3>Movements</h3>
    ${
      rows.length
        ? html`<bk-item-group label="Movements" selection="single" hide-check .values=${mine ? [String(rows.indexOf(mine))] : []} @select=${pick}>${rows.map((r, i) => html`<bk-item value=${i} description=${under(app, r.all[0]!)}>${picture(app, r.all[0]!.what)}${r.name}${r.all.length > 1 ? ` × ${r.all.length}` : ""}</bk-item>`)}</bk-item-group>`
        : html`<bk-text variant="small" muted>No part moves in this step.</bk-text>`
    }
    ${mine && member ? wayEditor(app, mine, member) : nothing}
    ${sameAgain(app)}${adder(app)}</section>`;
}

/** The other side of a table is built like the first one: where equal parts are left for a whole step, one button does it. */
function sameAgain(app: GuideEditor) {
  const work = app.work!;
  const twin = work.step === null || app.picture?.holds ? null : twinOf(work, work.step);
  const n = twin?.parts.size ?? 0;
  return twin && n > 1
    ? html`<div class="again"><bk-text variant="small" muted>${n} equal parts are left. They can come in the same way.</bk-text><bk-button size="sm" @click=${() => app.twin(twin)}>Do the same with these ${n} parts</bk-button></div>`
    : nothing;
}

// ── A part from elsewhere ─────────────────────────────────────────────────────────────────────────────────────────────

function adder(app: GuideEditor) {
  const work = app.work!;
  const step = work.step!;
  const here = new Set(work.members().map((m) => m.what));
  const elsewhere = work.steps.flatMap((_, i) =>
    i === step
      ? []
      : work
          .members(i)
          .filter((m) => m.what && !here.has(m.what))
          .map((m) => ({ m, i })),
  );
  if (!elsewhere.length) {
    return nothing;
  }
  // There may be many of them, so their pictures are only drawn when somebody looks.
  const small = (id: string | null) => (app.adding ? picture(app, id) : nothing);
  return html`<bk-menu filter filter-label="Find a part" placement="bottom-start" @open=${() => (app.adding = true)} @close=${() => (app.adding = false)}><bk-button slot="trigger" size="sm" variant="ghost" flush="start" icon="add">Take a part from another step</bk-button>
    ${elsewhere.map(({ m, i }) => html`<bk-menu-item value="${i} ${m.move} ${m.nth}" description="${m.what}, step ${i + 1}" @click=${afterwards(() => app.does(movePart(work.text, i, m.move, m.nth, step)))}>${small(m.what)}${work.name(m.what!)}</bk-menu-item>`)}</bk-menu>`;
}

// ── How it comes in ───────────────────────────────────────────────────────────────────────────────────────────────────

const ENDS = { "": "No effect", click: "Click", glue: "Glue", screw: "Screw" } as const;

function wayEditor(app: GuideEditor, row: Row, member: Member) {
  const work = app.work!;
  const step = work.step!;
  const { text } = work;
  const m = member.move;
  const own = work.steps[step]!.moves![m]!;
  const way = wayOf(member.track);
  const route = routeOf(member.track);
  const inMove = work.members().filter((x) => x.move === m);
  const mates = inMove.length - 1;
  const together = mates > 0 && app.follow;
  const twins = twinsOf(inMove, member, work.room).length;
  const all = listed(inMove.map((x) => nameOf(app, x)));
  const nth = together ? null : member.nth;
  const count = work.steps[step]!.moves!.length;
  const split = () => {
    if (app.does(splitStep(text, step, m, `Add the ${row.name.toLowerCase()}`))) {
      void work.go(step + 1);
    }
  };
  const more = html`<bk-menu slot="end" placement="bottom-end"><bk-button slot="trigger" size="sm" variant="ghost" icon="more-horiz" label="More for ${row.name}"></bk-button>
    <bk-menu-item icon="arrow-up" ?disabled=${m === 0} @click=${afterwards(() => app.does(movePlace(text, step, m, m - 1)))}>Move earlier in this step</bk-menu-item>
    <bk-menu-item icon="arrow-down" ?disabled=${m === count - 1} @click=${afterwards(() => app.does(movePlace(text, step, m, m + 1)))}>Move later in this step</bk-menu-item>
    <bk-menu-item icon="call-split" ?disabled=${m === 0} description="This part and all later parts go to a new step" @click=${afterwards(split)}>Split the step here</bk-menu-item>
    <bk-menu-divider></bk-menu-divider>
    <bk-menu-item icon="delete" tone="danger" description=${together ? all : ""} @click=${afterwards(() => app.does(takeOut(text, step, m, nth)))}>Remove from this step</bk-menu-item></bk-menu>`;
  const other = html`<bk-menu filter filter-label="Find a step" placement="bottom-start"><bk-button slot="trigger" size="sm" variant="ghost" flush="start" icon="swap-horiz">Move to another step</bk-button>
    ${mates > 0 ? html`<bk-text slot="header" variant="small" muted>${together ? `These parts move together: ${all}.` : `This moves only ${member.what}.`}</bk-text>` : nothing}
    ${work.steps.map((s, i) => (i === step ? nothing : html`<bk-menu-item value=${i} @click=${afterwards(() => app.does(movePart(text, step, m, nth, i)))}>${i + 1}. ${say(s.title, work.language)}</bk-menu-item>`))}</bk-menu>`;
  const ending = typeof own.end === "string" ? own.end : own.end ? say(own.end, work.language) : "";
  const said = ending in ENDS;
  const end = html`<bk-select size="sm" label="At the end of the movement" .value=${said ? ending : "own"} @change=${(
    e: Event,
  ) => {
    const { value } = e.target as HTMLSelectElement;
    if (value !== "own") {
      app.does(setEnd(text, step, m, value || null, remove));
    }
  }}>${Object.entries(ENDS)
    .filter(([v]) => !(own.cut && v === "glue"))
    .map(
      ([v, t]) => html`<option value=${v}>${t}</option>`,
    )}${said ? nothing : html`<option value="own">“${ending}”</option>`}</bk-select>`;
  return html`<bk-surface class="way" layer="sunken" padding="md" radius="md"><bk-stack gap="3">
    <bk-bar><h4>Movement</h4>${more}</bk-bar>
    ${mates > 0 && (!app.follow || twins < mates) ? html`<bk-select size="sm" label="Part" .value=${String(member.nth)} @change=${(e: Event) => work.pick(inMove[Number((e.target as HTMLSelectElement).value)]!)}>${inMove.map((x) => html`<option value=${x.nth}>${x.what ?? "Wire"}</option>`)}</bk-select>` : nothing}
    ${canChange(route) ? nodesOf(app, member, route) : html`<bk-text variant="small" muted>This part ${told(route)}. The editor cannot change this movement. To change it, edit guide.json.</bk-text><div><bk-button size="sm" icon="code" @click=${() => void app.show(member.path)}>Show in guide.json</bk-button></div>`}
    ${"stages" in way ? screw(app, member, way.stages) : nothing}
    ${own.cut || canCut(work, member) ? cutting(app, member) : nothing}
    ${end}
    ${
      twins
        ? html`<bk-switch size="sm" .checked=${app.follow} label=${twins === 1 ? "Move the other part the same way" : `Move the other ${twins} parts the same way`} description="Mirrored on the opposite side" @change=${(
            e: Event,
          ) => {
            app.follow = (e.target as HTMLInputElement).checked;
          }}></bk-switch>`
        : nothing
    }
    <div>${other}</div></bk-stack></bk-surface>`;
}

/** The start, the stops and the end, one below the other, as they are seen in the picture. */
function nodesOf(app: GuideEditor, member: Member, r: Route) {
  const work = app.work!;
  const last = r.nodes.length - 1;
  const origin = originOf(work.written, member);
  const lies = origin && beginsThere(work.written, member, r, origin) && origin.step < work.step!;
  const c = work.room.middle(member.what!);
  const spots = r.nodes.map((_, k) => new Vector3(...c).applyMatrix4(matrixAt(r, k)));
  const fixed = fixedNode(member, r);
  const about = (k: number): string => {
    if (k === last && fixed !== last) {
      return `${mm(spots[k]!.distanceTo(spots[0]!))} from its place`;
    }
    if (k === last) {
      const off = spots[k]!.distanceTo(new Vector3(...c));
      return off < 0.05 ? "Its place" : `${mm(off)} from its final place`;
    }
    const far = spots[k]!.distanceTo(spots[k + 1]!);
    const goes = [
      far > 0.05 && `goes ${mm(far < 10 ? far : Math.round(far))}`,
      r.screws.has(k) ? "turns in like a screw" : turnWords(r, k),
    ];
    const text = goes.filter(Boolean).join(", ") || "waits";
    return `${k === 0 && lies ? "Where it already lies, " : ""}${text}`;
  };
  const go = (e: CustomEvent<{ item: HTMLElement & { value: string } }>) => {
    e.preventDefault();
    const k = Number(e.detail.item.value);
    work.open(k === fixed ? null : k);
  };
  const now = work.node;
  const add = Math.min(now ?? last - 1, last - 1);
  return html`<bk-item-group class="nodes" size="sm" label="Start, stops and end" selection="single" hide-check .values=${now === null ? [] : [String(now)]} @select=${go}>
      ${r.nodes.map((_, k) => html`<bk-item value=${k} description=${about(k)}>${nameOfNode(r, k)}</bk-item>`)}</bk-item-group>
    ${now === null || now === last || member.alone || r.form === "from" ? nothing : word(app, member, r, now)}
    ${r.screws.has(add) ? nothing : html`<div><bk-button size="sm" variant="ghost" flush="start" icon="add" @click=${() => app.picture?.addStop(add)}>Add a stop after ${nameOfNode(r, add).toLowerCase()}</bk-button></div>`}`;
}
/** The word the reader sees while the part goes on from a start or a stop. */
function word(app: GuideEditor, member: Member, r: Route, k: number) {
  const list = (r.form === "legs" ? member.track.legs : member.track.path) as unknown[];
  const raw = list[k] as { do?: GuideText } | V;
  const own = Array.isArray(raw) ? "" : (raw.do ?? "");
  // A text of the guide's own is shown and stays until another word is chosen.
  const now = DOING.some((w) => w === own) ? String(own) : own && "own";
  const path = [...member.path, r.form, k];
  const { text } = app.work!;
  const choose = (e: Event) => {
    const value = (e.target as HTMLSelectElement).value;
    app.does(
      !value
        ? remove(text, [...path, "do"])
        : Array.isArray(raw)
          ? set(text, path, { move: raw, do: value })
          : set(text, [...path, "do"], value),
    );
  };
  return html`<bk-select size="sm" label="Word in the picture" .value=${now} @change=${choose}><option value="">No word of its own</option>${now === "own" ? html`<option value="own" disabled>${say(own as GuideText, app.work!.language)}</option>` : nothing}${DOING.map((w) => html`<option value=${w}>${w[0]!.toUpperCase()}${w.slice(1)}</option>`)}</bk-select>`;
}
/** A part that has an edge in common with another one can be cut off it before it moves. */
function cutting(app: GuideEditor, member: Member) {
  const work = app.work!;
  const { cut } = member.track;
  const change = (e: Event) => {
    const { checked } = e.target as HTMLInputElement;
    if (app.does(checked ? setCut(work, member) : { text: takeCut(work, member) }) && checked) {
      // One sees at once where the knife goes.
      void app.updateComplete.then(() => app.picture?.replay());
    }
  };
  const about =
    cut && !isPlaced(work, member)
      ? "No common edge is found, so no line is shown"
      : "A knife goes along its edge, then it moves away";
  return html`<bk-switch size="sm" .checked=${Boolean(cut)} label="Cut it off first" description=${about} @change=${change}></bk-switch>`;
}
/** A part that goes straight can be turned in like a screw. */
function screw(app: GuideEditor, member: Member, stages: Stage[]) {
  const work = app.work!;
  const write = (next: Stage[]) =>
    app.does(setWay(work.text, work.step!, member.move, member.nth, next, app.follow, work.room));
  const equal = () =>
    (app.follow ? work.members() : []).flatMap((m) => {
      const way = m.move === member.move ? wayOf(m.track) : null;
      return way && "stages" in way ? [way.stages] : [];
    });
  const last = stages.length - 1;
  const turned = stages[last]!.turns;
  const deep = () => {
    const box = work.room.box(member.what!);
    const u = unit(stages[last]!.by);
    return (
      0.6 * Math.abs(dot([box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z], u.map(Math.abs) as V))
    );
  };
  return html`<div class=${turned === undefined ? nothing : "stage-row"}><bk-switch size="sm" .checked=${turned !== undefined} label="Turn like a screw" @change=${(e: Event) => write(setTurned(stages, (e.target as HTMLInputElement).checked ? 4 : null, deep(), equal()))}></bk-switch>
    ${
      turned === undefined
        ? nothing
        : html`<bk-input-number size="sm" label="Turns" steppers="none" min="0.25" step="any" .value=${String(Math.abs(Math.round(turned * 100) / 100))} @change=${(
            e: Event,
          ) => {
            const value = Number((e.target as HTMLInputElement).value);
            if (value > 0) {
              write(setTurned(stages, Math.sign(turned) * value, deep()));
            }
          }}></bk-input-number>`
    }</div>`;
}
