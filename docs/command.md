# The command

`assembly-guide` drafts, checks, shows, builds, prints and films a guide.

```sh
npx assembly-guide check my-guide                       # where the package is installed
npx @bk2k/interactive-assembly-guide check my-guide     # without an install
```

`<folder>` contains `guide.json` and its model files. The command sends nothing to the internet. `iag` is a short name for `assembly-guide`.

`parts`, `look`, `sheet`, `film` and `markdown` need Chrome and `playwright-core`, see [Install](get-started.md#install). All other commands need only
Node 22 or newer.

## Write a guide

```sh
assembly-guide instructions                  # how to write a guide, for people and AI agents
assembly-guide schema                        # the format as a JSON schema
assembly-guide new   <folder>                # drafts guide.json from the model files
assembly-guide new   <folder> --plain        # lists the parts in one step, drafts no order
assembly-guide step  <file.step> --out <glb> # changes a STEP file into a GLB
assembly-guide parts <folder>                # each part with its place and size
assembly-guide check <folder>                # errors (✖) and probable mistakes (!)
assembly-guide look  <folder> --out <dir>    # a sheet of pictures for each step
```

- `new` reads `.stl`, `.3mf`, `.glb` and `.step` files.
- `new` and `step` accept `--up y`, for a STEP file in which y is up.

## Show a guide

```sh
assembly-guide serve <folder> [--port 4173]   # on this computer; reload the page after a change
assembly-guide build <folder> --out <dir>     # a folder for any web server
assembly-guide build <folder> --single <file> # one .html file that opens without a server
assembly-guide pack  <folder> --out <file>    # one file for <assembly-guide src="…">
```

## Make a PDF, a video or a text

```sh
assembly-guide sheet    <folder> --out guide.pdf     # A4 to print; .html is possible too
assembly-guide film     <folder> --out guide.mp4     # .webm is possible too
assembly-guide markdown <folder> --out guide.md      # a text with pictures
assembly-guide bambu    <folder> --into print.3mf --out print-with-guide.3mf
```

See [PDF and video](sheet-and-film.md) and [Bambu Studio](bambu-studio.md).

## Options

| option | commands | |
|---|---|---|
| `--step <n>` | `look`, `film` | one step. `end` is the last page, `0` the first page, and the [`id`](../FORMAT.md#a-step) of a step is possible too |
| `--chapter <n>` | `look`, `sheet`, `film`, `markdown` | one [chapter](../FORMAT.md#chapters). `--step` then counts in this chapter |
| `--variant <name>` | all that read a guide | one [size](../FORMAT.md#sizes). Without it, the first one |
| `--choose <way,way>` | `look`, `film` | the [ways](../FORMAT.md#choices) to show: `--choose strips,"no tray"`. Without it, the first way of each choice |
| `--lang <language>` | `sheet`, `film`, `markdown`, `bambu` | the language of the texts |
| `--size <shape>` | `film` | `wide` (1920x1080, the usual one), `tall` (1080x1920), `portrait` (1080x1350), `square` (1080x1080), or numbers: `--size 1280x720`. See [For YouTube, Shorts and Instagram](sheet-and-film.md#for-youtube-shorts-and-instagram) |
| `--pieces` | `film` | one file of each page, beside `--out` and named after the step |
| `--no-bar` | `film` | no title bar |
| `--no-opening` | `film` | the video begins with the parts, not with the finished product and the name of the guide |
| `--no-brand` | `film` | no "Powered by Interactive Assembly Guide" at the start and at the end |
| `--opening`, `--brand` | `film --pieces` | the two for pieces, which have neither without these options |
| `--link <address>` | `sheet` | a QR code for this address |
| `--no-pictures` | `markdown` | the text only |

## What check looks at

`check` looks at all sizes and at all ways of all choices. A message says where the mistake is, and in which size:

```
✖ 5x5: steps.3.show.0: "Clip 3" is neither a part nor a group
```

`steps.3` is the fourth step: the numbers in a message begin with 0. If the model files of a size are not there, `check` says that it did not look at
them. The files of the first size must be there. With `--variant`, it looks at the files of that size only.
