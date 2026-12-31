<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/brand/wordmark-dark.svg">
  <img src="site/brand/wordmark-light.svg" alt="Interactive Assembly Guide" height="56">
</picture>

**3D assembly instructions, step by step, from your STL, STEP, 3MF or GLB files.** For makers who want other people to build their
project: 3D prints, kits, furniture, machines, electronics with wires. The guide is a web page on which the reader turns the
model and goes from step to step. It can also be a PDF or a video.

**[See it live](https://benjaminkott.github.io/interactive-assembly-guide/)** ·
[Examples](https://benjaminkott.github.io/interactive-assembly-guide/examples.html) ·
[Get started](https://benjaminkott.github.io/interactive-assembly-guide/get-started.html) ·
[Changes](CHANGELOG.md)

![The player at a step of a side table: one side moves into place along an arrow, beside it the step's text and the parts it needs](docs/media/player.jpg)

> **This is an alpha version.** The format and the commands can still change, and the package is not on npm yet.

## Quick start

[Try the shelf hook in your browser](https://benjaminkott.github.io/interactive-assembly-guide/try.html#shelf-hook).
In `guide.json`, change “Screw the plate on” to “Attach the plate”. Open **Player** and go to the first step to see your title.
You can also [run the visual editor locally](docs/get-started.md#the-visual-editor) to edit steps without writing JSON.

### Make a guide from your models

You need Node 22 or newer. Until the package is on npm, install it from GitHub:

```sh
npm install --save-dev --allow-remote=root https://github.com/benjaminkott/interactive-assembly-guide/releases/download/v0.1.0-alpha.9/bk2k-interactive-assembly-guide-0.1.0-alpha.9.tgz playwright-core
```

npm 12 installs from an address only with `--allow-remote=root`; a later `npm ci` needs it, too. `playwright-core` and Chrome are
only for the commands that draw pictures.

1. Put the model files in a folder, here `guide`. They show the finished product, each part in its place: one STL for each part, or one STEP, 3MF or
   GLB file with named parts.
2. `npx assembly-guide new guide` writes a draft: an order and movements to begin with, made from the shapes of the parts. It says where it found no free way for a part.
3. `npx assembly-guide serve guide` shows it on http://localhost:4173.
4. Open `guide/guide.json`. Write the texts, and check and correct the order and the movements, or let your AI agent do it.
5. `npx assembly-guide check guide` names mistakes. `npx assembly-guide look guide --out pictures` draws every step.
6. `npx assembly-guide build guide --single guide.html` makes one file that opens without a server.

[Get started](docs/get-started.md) explains each step.

## What a guide can show

- **Movements**: insert, push, turn, screw, click, glue, bend, one part after the other.
- **Parts**: a list to tick off, and a picture of the parts that each step needs.
- **Wires** from pin to pin, with the names on the board and a table. The command does not check the circuit.
- **Choices**: screws or adhesive strips. The guide asks, and shows only the steps for the answer.
- **Sizes**: one guide for all sizes of a product.
- **Chapters** for a long guide, each with its own list of parts.
- **Languages**: every text in as many as you write. The buttons are in English and German, and you can add others.

There are no accounts and no uploads. The player loads only the guide and its model files.

## What a guide looks like

`guide.json` is a text file. This one needs no model files, because its parts are blocks:

```json
{
  "format": "assembly-guide",
  "version": 1,
  "title": "Board on two blocks",
  "parts": {
    "left": { "name": "Block", "box": [[0, 0, 0], [20, 40, 30]] },
    "right": { "name": "Block", "box": [[80, 0, 0], [100, 40, 30]] },
    "board": { "name": "Board", "box": [[0, 0, 30], [100, 40, 36]] }
  },
  "steps": [
    {
      "title": "Put the blocks down",
      "text": "Take both blocks and put them on the table, one board length apart.",
      "moves": [{ "what": "left", "from": [-30, 0, 0], "with": [{ "what": "right", "from": [30, 0, 0] }] }]
    },
    {
      "title": "Put the board on",
      "text": "Put the board on both blocks.",
      "moves": [{ "what": "board", "from": [0, 0, 40] }]
    }
  ]
}
```

## Use it with an AI agent

`npx assembly-guide instructions` tells an agent how to write a guide, from the model files to the last check. Add this line to
its instructions, such as `AGENTS.md`:

> Before you write or change a guide.json, run `npx assembly-guide instructions` and follow it.

The package also contains an agent skill, `skills/assembly-instructions`. Copy that folder from
`node_modules/@bk2k/interactive-assembly-guide` to the folder in which your agent looks for skills.

## Put the player on your page

```html
<script type="module" src="assembly-guide.js"></script>
<assembly-guide src="guide/guide.json" style="height: 640px"></assembly-guide>
```

`assembly-guide.js` is a copy of `dist/standalone.js` and contains everything. With a bundler, write
`import "@bk2k/interactive-assembly-guide";`. [Embedding](docs/embedding.md) has examples for plain HTML, React, Vue and Svelte.

## Documentation

| | |
|---|---|
| [Get started](docs/get-started.md) | install, model files, draft, publish |
| [Write a guide](AUTHORING.md) | how to write a good guide; `instructions` prints this text |
| [The format](FORMAT.md) | every key of `guide.json`; also as a [JSON schema](schema/guide-v1.schema.json) |
| [The command](docs/command.md) | every command and option |
| [Embedding](docs/embedding.md) | the player on your own page |
| [The player](docs/player.md) | attributes, methods, events, colours, languages |
| [PDF and video](docs/sheet-and-film.md) | also a text with pictures for a model page |
| [Blender](docs/motion.md) | the guide as an animation for Blender and other 3D programs |
| [Bambu Studio](docs/bambu-studio.md) | an extra for 3D printing: the guide inside the print file |
| [Working on the package](docs/development.md) | tests, schema, logo, site |

## Similar tools

As their own descriptions say, read on 25 December 2026:

| | what it is for |
|---|---|
| [AverageArc/assembly-guide](https://github.com/AverageArc/assembly-guide) (Apache-2.0) | a different project with the same name: opens a STEP file in the browser, drafts the build order, prints a sheet and saves a read-only page |
| [Assembly](https://assembly-guide.dev) ([MIT](https://github.com/luiginotmario/assembly)) | manuals made by your coding agent through an MCP server, for electronics and prints, shared as a link |
| [3DStep](https://github.com/xbst/3DStep) (GPL-3.0, Python, beta) | step-by-step 3D instructions from STEP files, with a visual designer, as one HTML file |
| [ExplodeView](https://www.npmjs.com/package/explodeview) (BSL-1.1) | exploded views of STEP and other CAD assemblies with analysis tools; also exports step-by-step HTML |
| [Online 3D Viewer](https://github.com/kovacsv/Online3DViewer) (MIT) | viewing many 3D file formats, STL and 3MF too |
| [`<model-viewer>`](https://github.com/google/model-viewer) (Apache-2.0) | showing a glTF or GLB model on the web and in AR |
| [Bambu Studio](https://github.com/bambulab/BambuStudio/releases/tag/v02.08.00.50), from 2.8 | making assembly guides inside the slicer |

Use AverageArc's tool or 3DStep if you want to make the steps with the mouse. Use a viewer if you only want to show a model. Use this package if the
guide is a text file that a person or an agent writes, and if it must run on your own page.

## Help and contribute

Something does not work, or you have an idea? [Open an issue](https://github.com/benjaminkott/interactive-assembly-guide/issues/new/choose).
[CONTRIBUTING.md](CONTRIBUTING.md) says how to change the code.

## Licence

[Apache 2.0](LICENSE), the examples and their models too. You may use, change and share everything free of charge, also in a
product that you sell. If you pass it on or build something from it, keep the [NOTICE](NOTICE) with the name of the author, and
say which files you changed. The name of the project is not part of the licence.

The guides that you make are yours. A guide in one file contains the player, with its notices at the end of the file.

The player contains the work of others: [three.js](https://threejs.org) (MIT), [Lit](https://lit.dev) (BSD-3-Clause),
[Zod](https://zod.dev) (MIT), [fflate](https://github.com/101arrowz/fflate) (MIT), [earcut](https://github.com/mapbox/earcut) (ISC),
[Mediabunny](https://mediabunny.dev) (MPL-2.0), [@bk2k/ui](https://github.com/benjaminkott/bk2k-ui) (MIT) and
[Material Symbols](https://fonts.google.com/icons) (Apache-2.0). PDF and video are set in [Inter](https://rsms.me/inter/) (OFL-1.1).
Their licences are in `dist/THIRD-PARTY-LICENSES.txt` and at the end of `standalone.js`. Leave them there when you copy the file.

Bambu Studio, MakerWorld and Printables are names of their owners. This project does not belong to them, and they have not checked it.
