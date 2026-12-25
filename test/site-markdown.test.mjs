/** The pages of the site as Markdown: nothing that a reader needs is lost, and nothing of the page's machinery is left. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { toMarkdown } from "../scripts/site-markdown.mjs";

const markdown = (html) => toMarkdown(html, (to) => `https://x.test/${to}`);

test("headings, text, lists, tables and code of a page", () => {
  const page = `<bk-page-section heading="Wires" level="1" description="From pin to pin.">
      <nav aria-label="On this page"><a href="#use">Use</a></nav>
      <p>Write <code>pins</code> &amp; <a href="wires.html#at">at</a>.</p>
      <ol><li>First</li><li>Then <strong>this</strong></li></ol>
    </bk-page-section>
    <bk-page-section id="use" heading="Options"><bk-accordion><bk-accordion-item heading="More">
      <bk-table><table><thead><tr><th>Option</th><th>Example</th></tr></thead>
      <tbody><tr><th scope="row"><code>a|b</code></th><td><bk-code variant="plain">"at": [1, 2]</bk-code></td></tr></tbody></table></bk-table>
      <bk-code language="json">{
  "a": "&lt;b&gt;"
}</bk-code></bk-accordion-item></bk-accordion></bk-page-section>`;
  assert.equal(
    markdown(page),
    `# Wires

From pin to pin.

Write \`pins\` & [at](https://x.test/wires.html#at).

1. First
2. Then **this**

## Options

### More

| Option | Example |
| --- | --- |
| \`a\\|b\` | \`"at": [1, 2]\` |

\`\`\`json
{
  "a": "<b>"
}
\`\`\`
`,
  );
});

test("a picture comes once, and what only a browser needs is left out", () => {
  const page = `<style>p { color: red }</style><script>1 < 2</script>
    <img class="on-light" src="a-light.jpg" alt="A hook"><img class="on-dark" src="a-dark.jpg" alt="A hook">
    <video muted></video><button type="button">Play</button><svg viewBox="0 0 1 1"><path d="M0 0"/></svg>
    <bk-button icon="edit">Acts here</bk-button><!-- a note -->`;
  assert.equal(markdown(page), "![A hook](https://x.test/a-light.jpg)\n");
});

test("numbered steps with a heading become sections, cards a list of links", () => {
  const page = `<ol><li><h2>Install</h2><p>Run it.</p></li><li><h2>Draft</h2></li></ol>
    <bk-card heading="Glue" href="glue.html"><div slot="media"><img src="g.jpg" alt=""></div><span>Where it goes.</span></bk-card>
    <bk-card heading="Wires" href="wires.html"></bk-card>`;
  assert.equal(
    markdown(page),
    `## 1. Install

Run it.

## 2. Draft

- [Glue](https://x.test/glue.html): Where it goes.
- [Wires](https://x.test/wires.html)
`,
  );
});

test("a page that is not well formed stops the build", () => {
  assert.throws(() => markdown("<div><p>Open</div>"), /<\/div> closes <p>/);
  assert.throws(() => markdown("<div>Open"), /<div> stays open/);
});
