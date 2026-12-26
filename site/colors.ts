/** Colours for the code blocks: comments, texts, numbers, words of the language and tags. bk-code knows the class names. */
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const TEXT = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/.source;
const NUMBER = /(?<![\w#.-])-?\d+(?:\.\d+)?\b/.source;
const JS = `(?<comment>(?<!:)//[^\\n]*|/\\*[\\s\\S]*?\\*/|<!--[\\s\\S]*?-->)|(?<string>${TEXT})|(?<name></?[a-zA-Z][\\w-]*|(?<=[\\w"'\\s}])/?>)|(?<keyword>\\b(?:import|from|export|default|function|const|let|return|new|await|async|type|declare|module|namespace|interface|extends)\\b)|(?<number>${NUMBER})`;
const KINDS: Record<string, string> = {
  json: `(?<title>"(?:[^"\\\\]|\\\\.)*"(?=\\s*:))|(?<string>"(?:[^"\\\\]|\\\\.)*")|(?<number>-?\\d+(?:\\.\\d+)?)|(?<keyword>\\b(?:true|false|null)\\b)`,
  sh: `(?<comment>(?<=^|\\s)#[^\\n]*)|(?<string>${TEXT})|(?<title>(?<=\\s)--?[a-z][\\w-]*)`,
  css: `(?<comment>/\\*[\\s\\S]*?\\*/)|(?<title>--?[a-z][\\w-]*(?=\\s*:))|(?<number>#[\\da-f]{3,8}\\b|${NUMBER}(?:px|svh)?)`,
  js: JS,
  ts: JS,
  jsx: JS,
  vue: JS,
  svelte: JS,
  html: JS,
};
const colored = (code: string, kind: string) => {
  let out = "";
  let at = 0;
  for (const m of code.matchAll(new RegExp(KINDS[kind], "gm"))) {
    const [name] = Object.entries(m.groups!).find(([, v]) => v !== undefined)!;
    out += `${escape(code.slice(at, m.index))}<span class="hljs-${name}">${escape(m[0])}</span>`;
    at = m.index + m[0].length;
  }
  return out + escape(code.slice(at));
};
/** Colours every block below `root` that says its language; `data-language` does so without a label on the block. */
export function colors(root: ParentNode) {
  for (const code of root.querySelectorAll<HTMLElementTagNameMap["bk-code"]>(
    "bk-code:is([language], [data-language])",
  )) {
    const language = code.dataset.language ?? code.language;
    if (language && KINDS[language] && code.html === undefined) {
      code.html = colored(code.textContent.replace(/^\n+|\s+$/g, ""), language);
    }
  }
}
