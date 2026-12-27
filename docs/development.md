# Working on the package

```sh
npm install
npm run example          # the tipper truck, on http://localhost:4173
npm test                 # builds and runs all tests; the player's run in Chrome
```

You need Node 22.18 or newer: it runs the TypeScript files in `scripts/` as they are. `npm run typecheck` checks their types,
after a build.

`GUIDE_SHOTS=<folder> npm test` keeps pictures. Each run takes a free port, so two worktrees can test
at the same time. Each one draws in a browser without a graphics card, which keeps several processor cores busy.

A test that needs Chrome takes it from `test/browser.mjs`, which also builds a guide as one page and clears it away again.

CI also plays a few guides in Firefox and WebKit, the engine of Safari: steps, choices, a 3MF, a lost picture and the text
without 3D. To run this check after `npm run build` on a Linux computer without a display:

```sh
npx playwright install --with-deps firefox webkit
LIBGL_ALWAYS_SOFTWARE=1 xvfb-run -a node --test test/player-browsers.mjs
```

With a display, run `node --test test/player-browsers.mjs` after installing the browsers.

## Changing the format

The schema is generated from `src/format.ts` by `npm run schema` and checked in; a test compares the two and asks for a
description of every key. Within version 1 a guide that was valid stays valid and means the same: new keys are optional,
and a player that does not know them leaves them out. Anything else is version 2, in a schema file of its own.

There is one exception, made while this was an alpha version: the poses of a `path` may turn about different axes since
0.1.0-alpha.4, and an older player does not open such a guide.

A key that takes a place uses the schema's own `vector`. That marks it, and a point's name works there without another line
of code.

## The stage

`src/stage.ts` draws the 3D picture. The player is built on it, and so is the [editor](#the-visual-editor). It is `stage.js` of the package, but
internal: it may change with every version.

```js
const planner = new Planner(parts);                              // parts: what loadParts gave
const stage = new Stage(element, { parts, plan: planner.plan(guide), accent, ink, calm: false });
stage.resize();
stage.hold(2, 1.5);                                              // the third step, after 1.5 seconds
stage.update(planner.plan(changed));                             // loads nothing, and the camera stays
```

Nothing moves by itself: call `stage.tick(seconds)` for every frame. What was made in one update belongs to that guide, so
do not keep steps or parts of `stage.timeline` over an update.

The stage writes no words and draws no arrows. It hands their places to `stage.drawn`, and `Over` in `src/over.ts` draws them,
for the player and for the editor. `stage.seen()` gives the view the hand has turned the picture to, as `view` in a guide.

## The visual editor

The site builds the visual editor as a separate page in `site/dist/editor`. The player and npm package do not include it.
To run just the editor locally, use the following command.

```bash
npm run editor:serve      # http://localhost:8090/
```

Open a folder, or an example: `http://localhost:8090/?example=side-table`. Chrome and Edge save into the folder. Other
browsers save as a download.

| In `src/editor/` | |
|---|---|
| `text.ts` `history.ts` | change single values in the text of guide.json, and go back to the exact text |
| `steps.ts` `shows.ts` `ways.ts` `words.ts` | what can be changed, each as text in, text out |
| `room.ts` `sweep.ts` | what the shapes say: which side is free, and what a part runs through on its way |
| `check.ts` `remedy.ts` | the hints: what is wrong with a step, and one change that solves it |
| `work.ts` | the guide that is worked on; it knows no page |
| `folder.ts` `keeper.ts` `first.ts` `draft.ts` | open, save, notice other programs, draft |
| `picture.ts` `handles.ts` | the picture, and the handles that change a movement |
| `route.ts` | a movement as a start, stops and an end: `from`, `legs` and `path` read and written alike |
| `hand.ts` `places.ts` `build.ts` | building by hand: a part in the hand, the places where it fits, and what letting go writes |
| `again.ts` | the same again: equal parts follow the first one, and the other side is built like the first side |
| `cutting.ts` | what can be cut off, what that writes, and the sheet that piece and waste were before |
| `floor.ts` `thumbs.ts` | how a step begins and ends, and the small pictures of it |
| `joined.ts` | what is joined when a step ends, and the names of joined parts |
| `app.ts` and the `-pane` files | the page |

Five rules hold it together:

- **The text is the truth.** Every change makes a new text, and the picture is planned from it. What the editor does not know
  stays as it is written. `kept.ts` names it in the page, with a way to its lines.
- **A hint is true, or it is not there.** It is about what the picture shows. A change is offered only after it was tried and
  the hint was gone with it. A right guide opens without a hint.
- **A hand never waits.** While a part is dragged only the picture knows where it is. It is written and planned once, when the
  hand lets go.
- **What is done stays as it is.** Before a part comes in or goes out, the change is tried: the steps before have to show what
  they showed. If they do not, the editor says so and changes nothing.
- **Whatever a drag can do, a key can do.** The page has to work with the keyboard alone.

## Check a file for Bambu Studio

`node scripts/bambu-preview.ts <file.3mf> <folder> 1600x1000 1280x800` draws every picture from the written file, with
Bambu Studio's panels, and names each note that lies on the product or under a panel. It follows Bambu Studio's source
(2.9.2) and does not run it.

`node scripts/bambu-studio.ts <file.3mf> <folder>` opens the file in Bambu Studio itself, on a virtual screen, without a
network and with settings of its own, and takes pictures: `list-<n>.png` the part list with the steps each part is credited
with, `whole.png` the overall preview, `step-<n>.png` each step at its last frame. Look at these before a file goes out:
which part belongs to which step, what stands round a step and how a text is broken is seen only there. Once before,
`--setup` puts the official release (2.9.2, checksum compared) into `~/.local/share/bambu-studio-test`, about 650 MB; it
needs Ubuntu 24.04 with `Xvfb`, `ffmpeg` and `unshare`, and no `sudo`.

One run of this script at a time: a second one waits.

## The example models

```sh
npm run models                   # makes every model of the examples and the site anew
npm run models -- side-table     # one of them alone
```

Each model is drawn by a script. `scripts/models.ts` lists the names and which script makes which model. They share the
solids in `scripts/solids.ts`; bought parts come from `scripts/hardware`.

The same script always writes the same file. If `git status` shows a model you did not mean to change, look for the cause
before you commit it.

## The logo

The logo is drawn in `site/brand/source.svg`: three paths, `light`, `shadow` (the part that arrives) and `dark`. After a
change of its shape or its colours, this makes all files anew:

```sh
node scripts/logo.ts
```

The colours are at the top of that script. On the site and in the wordmarks the mark stands free; only the icons have a
tile. The site draws `source.svg` itself: its colours, and the accent that goes with them, are in `site/bk.css`.

## The site

```sh
npm run site:serve               # builds it from site/ and the Markdown files, on http://localhost:4174
npm run site:media               # draws every picture and loop of it anew; takes minutes
npm run site:media -- click      # one of them alone
npm run site:shots               # takes pictures of every built page, into test-results/shots
```

The pictures and loops come from the guides in `examples/` and `site/demos/`, and lie in `site/media`. Which step makes
which loop is in `scripts/site-loops.ts`. After a change of such a guide, `npm run site` names the loops to draw again.
The small models of `site/demos` are made by `npm run models -- demos prepare`. Drawing needs Chrome and `ffmpeg`.

`site:shots` shows what you built: run `npm run site` first. It takes page names, `--only light,dark,phone`, `--at "css
selector"`, `--out folder` and `--url` for a site that already runs; errors on a page make it fail. A page too tall for one
picture comes in numbered parts.

A page of `site/` names what it shows in a comment: `<!-- loop: click | what one sees -->`, and `picture:` or `step:` in the
same way. `<!-- json: wires parts.lamp steps.0 -->` shows these pieces of `site/demos/wires/guide.json`, and
`<!-- drawing: pins -->` puts in `site/drawings/pins.svg`. The docs pages come from the Markdown files. `DOCS` in `scripts/site.ts` says which sections of a file make which page; a link to a section finds its page.
Which picture stands beside which section is in `site/demos.ts`; the Markdown files know nothing of it.

**A new page for a feature** is one file, `site/features/<id>.html`, and its line in `site/features.ts`. The menu, the
footer, the start page and the links between the pages follow from that. Its card on the start page shows
`feature-<id>` from `site/media`, a still picture of 16 by 9; `npm run site:media -- features` draws them all.

`wires.html` is the pattern. A page has these sections, in this order, and about five screens at 1440 x 900:

1. The name, one sentence, `<!-- sections -->` for the links to all sections with an `id`, and the player at full width.
2. **When to use it**: two or three short paragraphs.
3. **Prepare the model**: what the file contains, what the player draws, and numbered steps beside a drawing.
4. **Write it**: two or three numbered instructions, then the code at full width. A special case is a closed entry below.
5. **Options**: tables with the name, what it does, and an example on one line. The options that everybody needs are open;
   the others are in closed entries, "More options for …".
6. **Common problems**: closed entries. The line is the problem in plain words; inside are the message and what to do.

A section that has only text puts its heading at the left and the text at the right: `layout="split"`. A section with a
player, code, a table or closed entries never does. Closed entries stand in `<bk-surface padding="none"><bk-accordion
multiple>`. A table has `surface`; inside a closed entry it has `flush` instead.

Each page has its own test, such as `test/site-feature-wires.test.mjs`. With `test/feature-page.mjs` it compares the
messages on the page with those of `check`, and reads every example of the options with the format.

**A new example** is a folder in `examples/` and its entry in `site/examples.ts`: the name, one sentence, and what it shows
at which step. The build makes its page from that, `example-<id>.html`, with the player and the pieces of its `guide.json`. The
list of examples and the page "Try it" follow. `npm run site:media -- finished` draws its picture. Bought parts such as
screws and plugs come from finished files, see [scripts/hardware](https://github.com/benjaminkott/interactive-assembly-guide/blob/main/scripts/hardware/README.md).

Each page is also there as Markdown, beside it: `wires.html` and `wires.md`. `scripts/site-markdown.ts` makes it
from the finished page, so there is nothing to write twice. `llms.txt` leads AI agents to these files.

`npm run site` stops at a link inside the site that leads nowhere.

GitHub Pages publishes it on every push to `main`.

## A new version

The version is in `package.json`, nowhere else by hand. The site shows it on every page.

```sh
npm version prerelease --no-git-tag-version   # also writes it into the install commands
npm run build && npm pack
```

In [CHANGELOG.md](../CHANGELOG.md), rename `## Unreleased` to the new version. After the commit is on `main`, make a release on
GitHub with the tag `v<version>` and the packed file: the install commands lead to it.
