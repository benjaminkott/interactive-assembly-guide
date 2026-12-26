/** A page of the site as Markdown, made from its HTML: for AI agents, and for everybody who reads without a browser. */

interface Element {
  name: string;
  attributes: Record<string, string | undefined>;
  children: Node[];
}
type Node = Element | string;
const isElement = (node: Node): node is Element => typeof node !== "string";

const EMPTY = new Set(["img", "input", "br", "hr"]);
/** What only helps in a browser: ways to other pages, and fields. */
const LEFT_OUT = new Set("button input nav aside bk-nav bk-nav-toc bk-page-pager bk-bar bk-input-text".split(" "));
/** The dark twin of a picture, the menu of the docs on a phone, and what a player says while it plays. */
const NOT_READ = ["on-dark", "docs-top", "turn", "say", "state"];
const INLINE = new Set("a b strong em i code span small br img bk-link bk-button".split(" "));
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };
const plain = (text: string): string =>
  text.replace(/&(?:#(\d+)|(\w+));/g, (all: string, code?: string, name = "") =>
    code ? String.fromCodePoint(Number(code)) : (ENTITIES[name] ?? all),
  );

/** The elements of a page as a tree. The pages are our own: what opens also closes, and a page that doesn't stops the build. */
function parse(html: string): Element {
  const root: Element = { name: "", attributes: {}, children: [] };
  const open = [root];
  const read = html.replace(/<!--[\s\S]*?-->|<(script|style|svg|video)\b[\s\S]*?<\/\1>/g, "");
  for (const [, close, name, given, text] of read.matchAll(
    /<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[\w:.-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g,
  )) {
    const inside = open.at(-1)!;
    if (text !== undefined) {
      inside.children.push(plain(text));
    } else if (close) {
      if (inside.name !== close) {
        throw new Error(`</${close}> closes <${inside.name}>`);
      }
      open.pop();
    } else {
      const attributes = Object.fromEntries(
        [...given.matchAll(/([\w:.-]+)(?:="([^"]*)")?/g)].map(([, key, value]) => [key, plain(value ?? "")]),
      );
      const element: Element = { name, attributes, children: [] };
      inside.children.push(element);
      if (!EMPTY.has(name)) {
        open.push(element);
      }
    }
  }
  if (open.length > 1) {
    throw new Error(`<${open.at(-1)!.name}> stays open`);
  }
  return root;
}

const textOf = (node: Node): string => (typeof node === "string" ? node : node.children.map(textOf).join(""));
const all = (node: Element, name: string): Element[] =>
  node.children.filter(isElement).flatMap((c) => (c.name === name ? [c] : all(c, name)));
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
/** Code in a line; code with a backtick in it stands between two. */
const code = (text: string) => (text.includes("`") ? `\`\` ${text} \`\`` : `\`${text}\``);
const fence = (text: string, language: string) => {
  const marks = "`".repeat(Math.max(3, ...[...text.matchAll(/`{3,}/g)].map(([m]) => m.length + 1)));
  return `${marks}${language}\n${text.replace(/^\n+|\s+$/g, "")}\n${marks}`;
};

/** `link` gives the address that stands in the Markdown for an address of the page. */
export function toMarkdown(html: string, link: (address: string) => string): string {
  const hidden = ({ name, attributes }: Element) =>
    LEFT_OUT.has(name) ||
    "hidden" in attributes ||
    (attributes.class ?? "").split(" ").some((own) => NOT_READ.includes(own));
  const inline = (node: Node): string => {
    if (typeof node === "string") {
      return node.replace(/\s+/g, " ");
    }
    if (hidden(node)) {
      return "";
    }
    const { name, attributes } = node;
    const inner = () => node.children.map(inline).join("");
    if (name === "code" || name === "bk-code") {
      return code(oneLine(textOf(node)));
    }
    if (name === "img") {
      return attributes.alt ? `![${attributes.alt}](${link(attributes.src!)})` : " ";
    }
    if (name === "br") {
      return " ";
    }
    if (name === "a" || name === "bk-link" || name === "bk-button") {
      return attributes.href === undefined ? "" : `[${oneLine(inner())}](${link(attributes.href)})`;
    }
    if (name === "strong" || name === "b") {
      return `**${inner().trim()}**`;
    }
    return inner();
  };
  const table = (node: Element) => {
    const [head, ...rows] = all(node, "tr").map((row) =>
      row.children.filter(isElement).map((cell) => oneLine(inline(cell)).replaceAll("|", "\\|")),
    );
    const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
    return [line(head), line(head.map(() => "---")), ...rows.map(line)].join("\n");
  };
  /** A list whose entries begin with a heading: these are sections, and their numbers go into the headings. */
  const sections = (items: Element[], level: number): string[] =>
    items.flatMap((item, i) => {
      const [first, ...rest] = blocks(item, level + 1);
      return [first.replace(/^#+/, `$& ${i + 1}.`), ...rest];
    });
  const list = (node: Element, level: number): string =>
    node.children
      .filter(isElement)
      .filter((item) => item.name === "li")
      .map((item, i) => {
        const mark = node.name === "ol" ? `${i + 1}. ` : "- ";
        return (
          mark +
          blocks(item, level)
            .join("\n")
            .replaceAll("\n", `\n${" ".repeat(mark.length)}`)
        );
      })
      .join("\n");
  /** The pieces of an element, one below the other. `level` is the heading that it stands under. */
  const blocks = (parent: Element, level: number): string[] => {
    const out: string[] = [];
    let line = "";
    const end = () => {
      if (line.trim()) {
        out.push(oneLine(line));
      }
      line = "";
    };
    for (const node of parent.children) {
      if (typeof node === "string" || (INLINE.has(node.name) && !hidden(node))) {
        // Buttons that stand in a row are links of their own.
        line +=
          typeof node !== "string" && node.name === "bk-button" && line.trim() ? ` · ${inline(node)}` : inline(node);
        continue;
      }
      end();
      if (!hidden(node)) {
        out.push(...block(node, level));
      }
    }
    end();
    return out;
  };
  const block = (node: Element, level: number): string[] => {
    const { name, attributes, children } = node;
    const heading = (deep: number, text: string) => `${"#".repeat(Math.min(deep, 6))} ${text}`;
    if (/^h[1-6]$/.test(name)) {
      return [heading(Number(name[1]), oneLine(inline(node)))];
    }
    if (name === "bk-page-section") {
      const own = attributes.heading ? Number(attributes.level ?? 2) : level;
      return [
        ...(attributes.heading ? [heading(own, attributes.heading)] : []),
        ...(attributes.description ? [attributes.description] : []),
        ...blocks(node, own),
      ];
    }
    if (name === "bk-accordion-item" || name === "bk-disclosure") {
      const text = attributes.heading ?? attributes.label ?? attributes.summary;
      return [...(text ? [heading(level + 1, text)] : []), ...blocks(node, level + 1)];
    }
    if (name === "bk-card") {
      const text = oneLine(
        children
          .filter((c) => !isElement(c) || c.attributes.slot !== "media")
          .map(inline)
          .join(""),
      );
      return [`- [${attributes.heading}](${link(attributes.href!)})${text && `: ${text}`}`];
    }
    if (name === "bk-code") {
      const language = attributes.variant === "terminal" ? "sh" : (attributes.language ?? "");
      return [fence(textOf(node), language)];
    }
    if (name === "ol" && attributes.class === "lines") {
      const lines = children
        .filter(isElement)
        .map((c) => " ".repeat(2 * Number(/\d+/.exec(c.attributes.style!)![0])) + textOf(c));
      return [fence(lines.join("\n"), "json")];
    }
    const items = children.filter(isElement).filter((c) => c.name === "li");
    if (name === "ol" && items.every((item) => item.children.find(isElement)?.name === "h2")) {
      return sections(items, 1);
    }
    if (name === "ol" || name === "ul") {
      return [list(node, level)];
    }
    if (name === "table") {
      return [table(node)];
    }
    if (name === "assembly-guide") {
      return attributes.src ? [`The page shows this guide in the player: [guide.json](${link(attributes.src)})`] : [];
    }
    return blocks(node, level);
  };
  return `${blocks(parse(html), 1)
    .join("\n\n")
    .replace(/(^- .*)\n\n(?=- )/gm, "$1\n")
    .trim()}\n`;
}
