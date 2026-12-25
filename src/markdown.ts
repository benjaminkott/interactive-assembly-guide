/** The guide as Markdown, to paste into a model's description, a README or a wiki. Plain Markdown, no HTML. */
import type { Joined, Row } from "./assembly-guide.js";
import { letter, pickOne } from "./choices.js";
import type { Paper, PaperPage, PaperPlace } from "./paper.js";
import { fill, size, words } from "./words.js";

/** The guide's words stand as they are written: nothing in them is taken for Markdown or HTML. */
const plain = (s: string) =>
  s
    .trim()
    .replace(/[\\`*_[\]<>&~|]/g, "\\$&")
    .replace(/^([ \t]*)([#+=-])/gm, "$1\\$2")
    .replace(/^([ \t]*\d+)([.)])/gm, "$1\\$2");
const oneLine = (s: string) => plain(s.replace(/\s+/g, " "));
/** A line of the guide's text is a paragraph. */
const paragraphs = (s: string) => plain(s).split(/\n\s*/).filter(Boolean);
const counted = (r: Row) => `${oneLine(r.name)}${r.count > 1 ? ` × ${r.count}` : ""}`;
const list = (rows: Row[]) => rows.map((r) => `- ${counted(r)}`).join("\n");
const address = (path: string) => encodeURI(path).replace(/[()#?]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);

/** Every page's `pictures` is the relative path of its picture, or null for none. */
export function markdownText(guide: Paper<string | null>, language: string, alone = false): string {
  const w = words(language);
  const { whole, end } = guide;
  type Told = PaperPage<string | null>;
  const picture = ({ pictures, title }: Told) => (pictures ? [`![${oneLine(title)}](${address(pictures)})`] : []);
  const wiring = (all: Joined[] = []) =>
    all.length
      ? [
          [
            `| ${w.from} | ${w.to} | ${w.color} |`,
            "| --- | --- | --- |",
            ...all.map((j) => `| ${oneLine(j.from)} | ${oneLine(j.to)} | ${oneLine(j.color)} |`),
          ].join("\n"),
        ]
      : [];
  const step = (s: Told) => [
    ...(s.only.length ? [`*${fill(w.onlyWith, s.only.map(oneLine).join(", "))}*`] : []),
    ...paragraphs(s.text),
    ...(s.parts.length ? [`**${w.sheetParts}:** ${s.parts.map(counted).join(", ")}`] : []),
    ...wiring(s.wiring),
    ...s.notes.map((n) =>
      paragraphs(n.text)
        .map((p, j) => `> ${n.warning && !j ? `**${w.warning}:** ` : ""}${p}`)
        .join("\n>\n"),
    ),
    ...picture(s),
  ];

  const ways = (choices: typeof guide.choices) =>
    choices.flatMap((c) => {
      const own = c.ways
        .filter((way) => !way.out || way.parts.length || way.supplies.length)
        .map((way, i) => ({
          title: `${c.yesNo ? "" : `${letter(i)}: `}${oneLine(way.out ? fill(w.without, c.ways[0]!.title) : way.title)}`,
          needs: [...way.parts.map((p) => p.name), ...way.supplies].map(oneLine),
        }));
      return [
        `**${oneLine(c.title)}**${c.yesNo ? ` (${w.optional})` : ""}`,
        own.map(({ title, needs }) => `- ${title}${needs.length ? ` (${needs.join(", ")})` : ""}`).join("\n"),
      ];
    });

  const out = [`# ${oneLine(whole.title)}`];
  if (!alone) {
    out.push(...paragraphs(whole.text), ...picture(whole), `## ${w.overview}`);
    if (guide.chapters.length) {
      out.push(
        `### ${w.chapters}`,
        guide.chapters
          .map(
            (c) =>
              `${c.no}. ${oneLine(c.title)} (${[...(c.optional ? [w.optional] : []), size({ steps: c.places.length, parts: c.brings }, w)].join(", ")})`,
          )
          .join("\n"),
      );
    }
    if (whole.parts.length) {
      out.push(`### ${w.all}`, list(whole.parts));
    }
    if (whole.supplies.length) {
      out.push(`### ${w.supplies}`, list(whole.supplies));
    }
    if (guide.choices.length) {
      out.push(`### ${w.yours}`, ...ways(guide.choices));
    }
    if (whole.wiring.length) {
      out.push(`### ${w.wiring}`, ...wiring(whole.wiring));
    }
  }

  const steps = (places: PaperPlace<string | null>[]) =>
    places.forEach((place, i) => {
      if ("steps" in place) {
        for (const s of place.steps) {
          const title = oneLine(s.title);
          out.push(
            `### ${s.number}${s.number.includes(".") ? "" : "."} ${place.optional ? fill(w.optionalPart, title) : title}`,
            ...step(s),
          );
        }
        return;
      }
      out.push(
        `### ${place.no}. ${oneLine(place.title)}`,
        ...paragraphs(place.text),
        pickOne(place.ways, places[i + 1]?.no ?? null, w, (s) => `**${s}**`),
      );
      for (const way of place.ways) {
        out.push(`#### ${way.letter}: ${oneLine(way.title)}`, ...paragraphs(way.text));
        if (!way.steps.length) {
          out.push(w.noStep);
        }
        for (const s of way.steps) {
          out.push(`##### ${way.steps.length > 1 ? `${s.number} ` : ""}${oneLine(s.title)}`, ...step(s));
        }
      }
    });
  if (guide.places.length) {
    out.push(`## ${w.steps}`);
    steps(guide.places);
  }
  for (const c of guide.chapters) {
    out.push(
      `## ${c.no}. ${c.optional ? fill(w.optionalPart, oneLine(c.title)) : oneLine(c.title)}`,
      ...(c.only.length ? [`*${fill(w.onlyWith, c.only.map(oneLine).join(", "))}*`] : []),
      ...paragraphs(c.text),
    );
    if (c.parts.length) {
      out.push(`**${w.chapterParts}**`, list(c.parts));
    }
    out.push(...ways(c.choices), ...picture(c));
    steps(c.places);
  }
  if (!alone) {
    out.push(`## ${oneLine(end.title)}`, ...step(end));
  }
  return `${out.join("\n\n")}\n`;
}
