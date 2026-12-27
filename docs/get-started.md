# Get started

[Open the editor](https://benjaminkott.github.io/interactive-assembly-guide/editor/index.html) to create a guide without installing anything. For a first look,
[edit the shelf hook](https://benjaminkott.github.io/interactive-assembly-guide/editor/index.html?example=shelf-hook).

To build a web page from your own files, start in the project folder with Node 22 or newer and a `guide` folder containing your models.

```sh
npm install --save-dev --allow-remote=root https://github.com/benjaminkott/interactive-assembly-guide/releases/download/v0.1.0-alpha.9/bk2k-interactive-assembly-guide-0.1.0-alpha.9.tgz playwright-core
npx assembly-guide new guide        # drafts guide/guide.json from the model files in guide/
npx assembly-guide serve guide      # shows it on http://localhost:4173
```

## Install

This is an alpha version, and it is not on npm yet. This command installs it from GitHub:

```sh
npm install --save-dev --allow-remote=root https://github.com/benjaminkott/interactive-assembly-guide/releases/download/v0.1.0-alpha.9/bk2k-interactive-assembly-guide-0.1.0-alpha.9.tgz playwright-core
```

npm 12 installs from an address only with `--allow-remote=root`; a later `npm ci` needs it, too.

You need Node 22 or newer. Run the install command in the folder of your project. If it has no `package.json`, run
`npm init -y` first.

`playwright-core` and Chrome are only for the commands that draw: `parts`, `look`, `sheet`, `film` and `markdown`.

## Try the shelf hook

[Open the shelf hook in your browser](https://benjaminkott.github.io/interactive-assembly-guide/try.html#shelf-hook).
You can do this before installing anything.

1. In `guide.json`, change “Screw the plate on” to “Attach the plate”. Keep the quotation marks.
2. Open **Player** and go to the first step. Check that the new title appears next to the step number.
3. Choose **Save guide.json** to download the changed text. The model files stay on the site.

The package includes the original guide and its four models. To make an offline copy, run:

```sh
npx assembly-guide check node_modules/@bk2k/interactive-assembly-guide/examples/shelf-hook
npx assembly-guide build node_modules/@bk2k/interactive-assembly-guide/examples/shelf-hook --single hook.html
```

Open `hook.html` in your browser. Turn the plate and step through the assembly. The page works offline.

## The model files

Put the model files in one folder. `guide.json` goes into the same folder:

```
guide/
  guide.json
  plate.stl
  hook.stl
```

The player reads `.stl`, `.3mf` and `.glb`. The command changes a STEP file into a `.glb` first.

### Each part in its place

The files show the **finished** product, all in the same coordinate system. The print plates of a 3D print are not correct: there the
parts lie flat. Export the assembled model from your CAD program.

### A STEP file

Put the STEP file of the assembly in an empty folder and run `new`:

```sh
npx assembly-guide new guide          # guide/ contains chair.step
```

```
guide/chair.glb: 36 parts, 12 different ones
guide/guide.json
  36 parts in 14 steps, beginning with "Seat rail"
```

Each solid is now a part with its name and colour from the CAD program. The guide needs only the `.glb`, not the STEP file.

| problem | what to do |
|---|---|
| The product lies on its back | y is up in the file: add `--up y` |
| "one solid" | the parts are fused: export the assembly, not one body |
| "without a name" | name the parts in the CAD program, or write a `name` in `guide.json` |
| "faces that could not be read" | the part has a hole: export the file again as AP214 or AP242 |

The command cannot read solids made of blocks and balls (CSG). It shows layers and hidden parts too. Round shapes are exact to about 0.1 mm.

## The draft

`new` writes the first `guide.json`: the parts, and an order and movements to begin with. It uses only the shapes. The draft plays
immediately, but it is not a finished guide. Look at each step, and correct what is wrong:

- It tries straight movements first. For a lug in a slot it can also suggest a quarter turn. If it finds no free way, it says so:
  `! no way out was found for "Pin"`.
- It knows no glue, no tools and no reasons.

`new guide --plain` lists the parts in one step and drafts no order.

### Which file is which part

Each entry in `parts` has a key, the file and the name that the reader sees. A step uses the key:

```json
{
  "format": "assembly-guide",
  "version": 1,
  "title": "Shelf Hook",
  "parts": {
    "plate": { "name": "Plate", "file": "plate.stl", "color": "#3f6f8f" },
    "hook": { "name": "Hook", "file": "hook.stl", "color": "#e0b04a" }
  },
  "steps": [
    {
      "title": "Put the hook in",
      "text": "Push the hook into the slot of the plate.",
      "show": ["plate", "hook"],
      "moves": [{ "what": "hook", "from": [0, -40, 0] }]
    }
  ]
}
```

If one `.3mf` or `.glb` contains all parts, write `"model": "drawer.3mf"` in place of `parts`. Each named object in the file is then a part.

## Correct the draft

Write the titles and texts, and correct the order and the movements. [Write a guide](../AUTHORING.md) explains how.
[The format](../FORMAT.md) has every key. Then check the guide and look at it:

```sh
npx assembly-guide parts guide                   # each part with its place and size
npx assembly-guide check guide                   # what is missing or cannot be correct
npx assembly-guide look guide --out pictures     # a sheet of pictures for each step
```

### Where to start each step

For the shelf hook, `new` starts with the plate in place. Both screws go in, then the hook. The plate is on
the first step’s parts list. Each new subassembly also starts with its base in place.

If the case needs to lie upside down so you can attach a pad, start the first step with it upside down.
Use `set` for that position and `show` for the parts in view. Give the pad a movement. The next step keeps
the result. Only add a step to turn the case over if the reader needs to do that.

[Try the two-step example](../FORMAT.md#where-a-step-starts) with no model files.

### When a part needs to turn

The shelf hook fits through the slot on its side. The draft can suggest a quarter turn when only one direction
appears clear. Check the fit and the direction on the parts. A draft can miss a small stop or a tight spot.

Here is the finished move for `hook` in step 2. It starts farther out and adds a click at the end:

```json
{
  "what": "hook",
  "legs": [
    { "by": [0, 50, 0], "do": "insert" },
    { "turn": { "axis": [0, 1, 0], "degrees": -90 }, "do": "turn" }
  ],
  "end": "click"
}
```

The first leg pushes the hook in by 50 mm. The second turns it a quarter turn. Run `npx assembly-guide check guide`
again and replay the step. Once the hook clears the slot, update the instructions and remove the draft warning for
that move. The dimensions and axis here are specific to this model.

### Working with an AI agent

An AI agent can do this work. Add this line to the instructions of your agent:

> Before you write or change a guide.json, run `npx assembly-guide instructions` and follow it.

The package also contains an agent skill. Copy the folder `skills/assembly-instructions` from
`node_modules/@bk2k/interactive-assembly-guide` to the folder in which your agent looks for skills.

## Publish the guide

```sh
npx assembly-guide build guide --out site              # a folder for any web server
npx assembly-guide build guide --single guide.html     # one file that opens without a server
```

You can also put the player [into your own page](embedding.md), or make a [PDF and a video](sheet-and-film.md).

## The visual editor

[Open the editor](https://benjaminkott.github.io/interactive-assembly-guide/editor/index.html) in a window at least 720 pixels wide. Choose **Open a folder**.
Start with a STEP, GLB or 3MF file of the assembly, or one STL per part. The editor opens an existing `guide.json`
or drafts a guide from the models. Your files stay on your computer.

1. Select a step. Give it a short title and explain how to tell when the part is in place.
2. Choose **Preview** and play the steps in order. Check that each part can move into place.
3. Choose **Save** or **Download**. Keep `guide.json` and any generated GLB file beside the models.
   To share a page that includes the models, [build a single HTML file](#publish-the-guide).

To run the editor from source instead, use Git and Node 22.18 or newer.

```sh
git clone https://github.com/benjaminkott/interactive-assembly-guide.git
cd interactive-assembly-guide
npm ci
npm run editor:serve
```

Open [the shelf hook](http://localhost:8090/?example=shelf-hook) to practise, or
[open the editor](http://localhost:8090/) and choose your own folder. Chrome and Edge can save changes directly
to your folder. In other browsers, save the download beside your model files as `guide.json`.
Press Ctrl+C in the terminal to stop the server.

## Examples

They are in [examples/](../examples):

| example | what it shows |
|---|---|
| `shelf-hook` | STL files, screws and a turn |
| `side-table` | flat-pack furniture from one GLB: dowels, screws and cam locks |
| `key-rail` | choices: screws or adhesive strips, with the letter tray or without |
| `tipper-truck` | a printed toy from a 3MF: parts that bend, a bed that tips |
| `toy-harbour` | chapters: a quay, a boat, a lighthouse and an optional crane |
| `brick-house` | 93 bricks in 18 steps, with an outline around the new ones |
| `esp32-sensor` | wires: a sensor on an ESP32 board |
