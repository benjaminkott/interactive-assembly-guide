# The player

The attributes, methods and events of the web component `<assembly-guide>`:

```html
<assembly-guide src="guide/guide.json" hash exports link="https://example.com/side-table/"></assembly-guide>
```

[Put the player on your own page](embedding.md) says how to load it.

## Attributes and properties

| name | |
|---|---|
| `src` | the address of a `guide.json`, or of a packed guide. `#id` is an element that contains a packed guide as base64 |
| `source` (property only) | a guide from your own data: `{ guide, read(file) }`, see [embedding](embedding.md#a-guide-from-your-own-data) |
| `variant` | one of the [sizes](../FORMAT.md#sizes) of the guide. Without it, the first one |
| `choices` | the answers to the [choices](../FORMAT.md#choices) of the guide: `"strips,no tray"`. The reader is asked about the others |
| `step` | the page: 0 is the overview, then the steps, then the end. With [chapters](../FORMAT.md#chapters), the first and last page of each chapter count too |
| `hash` | the address of your page contains the step: `#step-3`, `#step-3.2`, `#step-end`, or `#chapter-2`, `#chapter-2-step-3`, `#chapter-2-end`. A link with it opens this step |
| `bare` | the picture only, without texts and buttons |
| `exports` | a download button beside the switch "Guide \| All steps", for a PDF and a video. `exports="pdf"` or `exports="video"` offers only that one; without `exports` there is no button. With `bare` there are no controls, so no button either. A browser that cannot make videos [is offered none](sheet-and-film.md#let-the-reader-make-them) |
| `link` | the web address of the guide. The printed sheet has a QR code for it |
| `lang` | the language, see [languages](#languages) |

## Methods

| method | |
|---|---|
| `next()`, `previous()` | goes to the next or the previous page |
| `seek(share)` | goes to a moment of the step, from 0 to 1, and stops there |
| `toggle()` | plays or pauses |
| `ready()` | resolves when the guide is loaded, rejects with what is wrong |
| `print()` | opens the print dialog |
| `sheet()` | returns the HTML of the printed sheet |
| `film({ shape, width, height, bar, opening, brand, format, steps, smaller, progress, signal })` | returns the video as a `Blob`. `shape` is `"wide"`, `"tall"`, `"portrait"` or `"square"`; `width` and `height` are used instead of it. `bar: false` leaves out the title bar, `opening: false` the finished product at the start, `brand: false` the line "Powered by Interactive Assembly Guide". `format` is `"mp4"` or `"webm"`. For the others, see [below](#a-video-from-your-own-page) |

`print`, `sheet` and `film` accept one chapter: `sheet({ chapter: 2 })`.

### A video from your own page

```js
const player = document.querySelector("assembly-guide");
const video = await player.film({
  shape: "tall",
  steps: [0, 1, 2],
  smaller: true,
  progress: (share) => console.log(`${Math.round(share * 100)} %`),
});
```

| option | |
|---|---|
| `steps` | the numbers of the pages in the video. 0 is the overview, 1 the page after it, and the number after the last step is the end. Without it, all pages |
| `smaller` | `true` makes a video with 720 pixels on the shorter side if the browser cannot make the size that you want. Without it, `film` fails then |
| `progress` | a function that is called again and again with a number from 0 to 1: how much of the video is done |
| `signal` | the `signal` of an `AbortController`. Its `abort()` stops the work |

## Events

| event | |
|---|---|
| `step` | the page changed, see below |
| `choose` | the reader selected a way. `event.detail.way` is its name, `event.detail.ways` are the names for all choices |

`event.detail` of `step`:

| key | |
|---|---|
| `step` | the page, as in the attribute `step` |
| `number` | the number that the reader sees: `"3"`, `"3.2"`, `"end"`. It counts in the chapter: `"0"` is the first page of a chapter, `"end"` its last page |
| `chapter` | the number of the chapter. `null` on the overview and at the end |

## Without 3D

If the browser cannot show 3D (WebGL is missing or switched off), the reader gets the whole guide as text: one sentence that says why,
then the choices, the parts and all steps to scroll through. There are no pages then, so the event `step` does not fire. With `bare`
the player shows an error instead.

## Size

The player fills the width and height of its parent. It is at least 320 px high. Give the player or its parent a height:

```css
assembly-guide { height: 640px; }
```

## Colours

The player uses the design tokens of [@bk2k/ui](https://github.com/benjaminkott/bk2k-ui): accent, light and dark, corners, type and
spacing. The outline and the arrows in the 3D picture use the accent too.

```css
:root { --bk-accent: #15803d; }
```

Two properties are only for the player:

| property | |
|---|---|
| `--assembly-guide-stage-bg` | the background behind the model |
| `--assembly-guide-part-bg` | the background of the pictures of the parts |

A part has its own colour, but very dark and very light colours are changed a little, so that its shape can be seen.

## Languages

A guide can contain each text in several languages: `"title": { "en": "Hook", "de": "Haken" }`. The words of the player, such as Next and
Back, are there in English and German.

`lang` selects the language of both. Without it, the player uses the language of the page, then the language of the browser if the guide has
texts in it, then English.

For a different language, give the player its words:

```js
import { translate } from "@bk2k/interactive-assembly-guide";

translate("fr", { overview: "…", next: "…" });
```

A word that you leave out stays English. The type `Words` has all keys, see
[`src/words.ts`](https://github.com/benjaminkott/interactive-assembly-guide/blob/main/src/words.ts).

## Without a browser

These modules need no browser and no three.js. With them you can check a guide on a server:

| module | |
|---|---|
| `@bk2k/interactive-assembly-guide/format.js` | `parseGuide`, `unknownNames`, `guideFiles` |
| `@bk2k/interactive-assembly-guide/archive.js` | `openPacked`, `objectNames` |
| `@bk2k/interactive-assembly-guide/guide.schema.json` | the JSON schema of the format |

`@bk2k/interactive-assembly-guide/poses.js` needs no browser either, but three.js. `openPoses` says where each part is at a moment, see
[Draw a guide in your own program](embedding.md#draw-a-guide-in-your-own-program).

## What the reader can do

- **Overview**: the first page shows all parts at their true size and in their true number, with a list to tick off. The browser remembers
  the ticks.
- **Steps**: Next and Back, the arrow keys, or a click on the line at the bottom of the picture. Each piece of the line is a page; the slider in
  the current piece goes through the movement. Above the line stand the step, such as "3 / 8", and its title. Each step lists its parts; a click
  on a part marks it in the model.
- **All steps**: the switch "Guide | All steps" shows a list of every step, in chapters if the guide has them. A click on a row goes there.
- **Choices**: the guide asks and shows the first step of each way. A click or the letter (`A`, `B`) selects one. The reader can change the
  answer later.
- **Chapters**: the overview lists the chapters, with a tick on each one that is done. If `hash` or `link` is set, a reader who comes back finds
  "Go on where you were". A QR code there opens the same place on a phone.
- **End**: the parts come together and the finished product turns once.

### Turn, move and zoom the model

| input | on a page that scrolls | when the player fills the window |
|---|---|---|
| wheel | scrolls the page. With Ctrl or ⌘, or after a click on the model, it zooms | zooms |
| mouse | the left button turns the model; the right or the middle one moves it, and so does the left one with Shift or Ctrl | the same |
| one finger | sideways turns the model, up and down scrolls the page | turns the model |
| two fingers | move and zoom | the same |
| keys, when the model has the focus | arrow keys turn it, with Shift they move it, `+` and `-` zoom, `0` or `Home` goes back to the view of the step | the same |

### Keys

| key | where | what it does |
|---|---|---|
| Tab, Shift+Tab | everywhere | goes to the next or the previous control |
| →, ← | outside the controls below | next or previous page; the other way round on a page that runs from right to left |
| A, B, … | at a question, when the list is closed | selects this way |
| ←, → | on the switch | the guide or all steps |
| ↑, ↓ | in the list | previous or next row |
| Home, End | in the list | first or last row |
| Enter | in the list | goes to this step, chapter or question |
| arrow keys, Home, End | on the slider | go through the movement |
| arrow keys, Shift + arrow keys, `+` and `-`, `0` or Home | on the model | turn it, move it, zoom, go back to the view of the step |

### Accessibility

- A screen reader hears the number and the title when the step changes.
- If the browser is set to less motion, each step is shown finished and does not play.
- With forced colours, the lines of the steps keep an edge.
