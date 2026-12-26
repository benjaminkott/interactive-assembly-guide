/** What the site shows beside the sections of the docs: the page, the section's id, the pictures. The Markdown files know nothing of it. */
const pictures = (kind: string, ...all: [name: string, alt: string, title: string, text: string][]) =>
  `<div class="moves small ${kind}">${all.map(([name, alt, title, text]) => `<figure><!-- picture: ${name} | ${alt} --><figcaption><b>${title}</b>${text}</figcaption></figure>`).join("")}</div>`;
/** A picture with numbers in it, and what each one is. */
const numbers = (name: string, alt: string, ...all: [code: string, text: string][]) =>
  `<figure class="numbers"><!-- picture: ${name} | ${alt} --><figcaption><ol>${all.map(([code, text]) => `<li><code>${code}</code> ${text}</li>`).join("")}</ol></figcaption></figure>`;
const axes = `<figure class="axes"><!-- drawing: axes --></figure>`;
/** What the player adds before the first step, at a choice and after the last step. */
const around = `<div class="moves small"><figure><!-- picture: table | The parts of a key rail on a table --><figcaption><b>First: all parts</b>On the table, to tick off.</figcaption></figure><figure><!-- loop: choose | The guide asks: screws or adhesive strips. A finger takes the strips --><figcaption><b>At a choice</b>Each way shows its first step.</figcaption></figure><figure><!-- loop: end | The parts come together, then keys and letters are on the rail --><figcaption><b>At the end</b>The parts come together and the product turns.</figcaption></figure></div>`;
const stepKeys = numbers(
  "keys-step",
  "A step in the player, with the numbers 1 to 4",
  ["title", "what is done"],
  ["text", "how, in one to three sentences"],
  ["notes", "what is easily done wrong"],
  ["marks", "a few words at a place"],
);
const ownLook = pictures(
  "two",
  ["served", "The player with the orange accent of this site", "As it is on this site", ""],
  [
    "own-look",
    "The same step with green buttons and arrows, square corners and a warm background",
    "With your own colours",
    "",
  ],
);
const sizes = pictures(
  "wide-narrow",
  ["served", "A wide player: the text stands beside the model", "Wide", "The text stands beside the model."],
  ["narrow", "A narrow player: the text stands below the model", "As on a phone", "The text stands below it."],
);
/** By page and by the id of a heading; "" is what comes before the first heading. The pictures stand after the text of the section, with `first` after its first paragraph. */
/** What stands beside a section; `first` puts it after the first paragraph. */
export interface Demo {
  show: string;
  first?: boolean;
}
export const demos: Record<string, Record<string, Demo>> = {
  "authoring.html": {
    directions: { show: axes, first: true },
    "before-it-is-done": {
      show: '<figure class="sheet"><!-- picture: look | What the command look draws of one step: the beginning, the way and the end --></figure>',
      first: true,
    },
  },
  "format.html": {
    "the-guide": {
      show: numbers(
        "keys-guide",
        "The overview in the player, with the numbers 1 to 4",
        ["title", "the name of the product"],
        ["intro", "a sentence or two about it"],
        ["parts", "each with its name and a picture that the player draws"],
        ["supplies", "what else is needed"],
      ),
    },
  },
  "format-movements.html": {
    cut: {
      show: `<div class="moves small"><figure><!-- loop: cut | A knife cuts a felt pad out of a sheet along a template, and the rest of the sheet goes away --><figcaption><b>Cut out</b>The knife runs along the template. Then the rest of the sheet goes away.</figcaption></figure></div>`,
      first: true,
    },
  },
  "format-steps.html": {
    "": { show: stepKeys },
    "views-and-poses": {
      show: pictures(
        "four",
        ["view-front", "The hook from its front", '<code>"turn": 0</code>', "the front"],
        ["view-corner", "The hook from its front and right", '<code>"turn": 35</code>', "a little from the right"],
        ["view-side", "The hook from its right side", '<code>"turn": 90</code>', "the right side"],
        ["view-above", "The hook from above", '<code>"tilt": 65</code>', "from above; the others have 20"],
      ),
      first: true,
    },
  },
  "player.html": { size: { show: sizes }, colours: { show: ownLook } },
  "player-reader.html": { "": { show: around } },
  "sheet-and-film.html": {
    "": {
      show: `<div class="moves small two"><figure><a href="media/side-table.pdf"><!-- picture: sheet-4 | A page of the PDF with two steps --></a><figcaption><b>The PDF</b><a href="media/side-table.pdf">Open the whole PDF</a></figcaption></figure><figure><!-- loop: film | A step of the side table as a video, with its number and title above --><figcaption><b>The video</b>One step of it.</figcaption></figure></div>`,
      first: true,
    },
    "a-qr-code-on-the-pdf": {
      show: '<figure class="sheet"><!-- picture: code | The top of the first page: the title, and a code to scan beside it --></figure>',
    },
  },
  "get-started-details.html": {
    "each-part-in-its-place": {
      show: pictures(
        "two whole",
        [
          "view-corner",
          "The hook, the plate and the screws put together",
          "Correct",
          "Put together, as in the finished product.",
        ],
        ["laid", "The same parts lying flat beside each other", "Not correct", "The parts as they are printed."],
      ),
    },
  },
};
