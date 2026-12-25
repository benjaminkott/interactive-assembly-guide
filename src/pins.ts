/** The names of pins, and the cables that go by them. */
import type { Guide, Wire } from "./format.js";
import { Problem, type Path } from "./problem.js";
import { placeOf } from "./variant.js";

/** What stands on the board: a name twice on one part has a number behind a #, which only the guide sees. */
export const printed = (name: string): string => name.replace(/#[^#]*$/, "");

/** The rows a pin may be in, by "part.name", and its place there, one for each part. Names may have dots of their own, so there can be two: then the guide is refused. */
export function rowsOf<Row extends { names: string[] }>(
  guide: { parts?: Record<string, { pins?: Row[] | undefined }> | undefined },
  ref: string,
): { part: string; row: Row; i: number }[] {
  return Object.entries(guide.parts ?? {}).flatMap(([part, about]) => {
    if (!ref.startsWith(`${part}.`)) {
      return [];
    }
    const name = ref.slice(part.length + 1);
    const row = about.pins?.find((r) => r.names.includes(name));
    return row ? [{ part, row, i: row.names.indexOf(name) }] : [];
  });
}
/** The row a pin is in, and its place there. */
export const rowOf = <Row extends { names: string[] }>(
  guide: { parts?: Record<string, { pins?: Row[] | undefined }> | undefined },
  ref: string,
): { part: string; row: Row; i: number } | null => rowsOf(guide, ref)[0] ?? null;

/** Every cable of a guide in its order: those that belong to parts, and those that moves put on, each with its place in the guide. */
export function wiresOf(guide: Guide): {
  fixed: Wire[];
  put: { step: number; move: number; wire: Wire; path: Path }[];
} {
  return {
    fixed: guide.wires ?? [],
    put: guide.steps.flatMap((s, step) =>
      (s.moves ?? []).flatMap((m, move) =>
        [m, ...(m.with ?? [])].flatMap((t, i) =>
          t.wire
            ? [
                {
                  step,
                  move,
                  wire: t.wire,
                  path: ["steps", step, "moves", move, ...(i ? ["with", i - 1] : []), "wire"],
                },
              ]
            : [],
        ),
      ),
    ),
  };
}

/** Pins a guide names and does not have, and names nobody can tell apart. */
export function unknownPins(guide: Guide): Problem[] {
  const out: Problem[] = [];
  const wrong = (path: Path, message: string, kind: "name" | "ambiguous" = "name") =>
    out.push(new Problem(placeOf(guide, path), message, kind));
  const { fixed, put } = wiresOf(guide);
  for (const [id, p] of Object.entries(guide.parts ?? {})) {
    const names = (p.pins ?? []).flatMap((r) => r.names);
    for (const n of new Set(names.filter((n, i) => names.indexOf(n) !== i))) {
      wrong(
        ["parts", id, "pins"],
        `two are called "${n}"; write the second one "${n}#2", the reader sees "${printed(n)}"`,
        "ambiguous",
      );
    }
  }
  const look = (wire: Wire, path: Path) => {
    for (const side of ["from", "to"] as const) {
      const ref = wire[side];
      if (typeof ref !== "string" || rowOf(guide, ref)) {
        continue;
      }
      const part = Object.keys(guide.parts ?? {})
        .filter((n) => ref.startsWith(`${n}.`))
        .sort((x, y) => y.length - x.length)[0];
      const names = part === undefined ? [] : (guide.parts![part]!.pins ?? []).flatMap((r) => r.names);
      wrong(
        [...path, side],
        `"${ref}" is no pin${part === undefined ? "; write it as part.pin" : names.length ? `; "${part}" has ${names.join(", ")}` : `; "${part}" has no pins`}`,
      );
    }
  };
  fixed.forEach((w, i) => look(w, ["wires", i]));
  put.forEach(({ wire, path }) => look(wire, path));
  return out;
}

/** Both ends of a cable as the reader is told them: "ESP32 board · 3V3". An end at no part is a dash. */
export function joined(guide: Guide, wire: Wire, name: (part: string) => string): { from: string; to: string } {
  const end = (ref: Wire["from"]) => {
    const own = typeof ref === "string" ? rowOf(guide, ref) : null;
    return own ? `${name(own.part)}\u00a0·\u00a0${printed(own.row.names[own.i]!)}` : "–";
  };
  return { from: end(wire.from), to: end(wire.to) };
}
