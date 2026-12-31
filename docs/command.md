# The command

`assembly-guide` drafts, checks, shows, builds, prints and films a guide.

```sh
npx assembly-guide check guide
```

[Install the package](get-started.md#install) first. In the examples, `guide` is the folder that contains `guide.json` and its model files. The command sends nothing to the internet. `iag` is a short name for `assembly-guide`.

`parts`, `look`, `sheet`, `film`, `motion` and `markdown` need Chrome and `playwright-core`, see [Install](get-started.md#install). All other commands need only
Node 22 or newer.

## Write a guide

```sh
npx assembly-guide instructions                       # how to write a guide, for people and AI agents
npx assembly-guide schema                             # the format as a JSON schema
npx assembly-guide new guide                          # drafts guide.json from the model files
npx assembly-guide new guide --plain                  # lists the parts in one step, drafts no order
npx assembly-guide step chair.step --out chair.glb    # changes a STEP file into a GLB
npx assembly-guide parts guide                        # each part with its place and size
npx assembly-guide check guide                        # errors (✖) and probable mistakes (!)
npx assembly-guide look guide --out pictures          # a sheet of pictures for each step
```

- `new` reads `.stl`, `.3mf`, `.glb` and `.step` files.
- `new` and `step` accept `--up y`, for a STEP file in which y is up.

## Show a guide

```sh
npx assembly-guide serve guide                        # on this computer; reload the page after a change
npx assembly-guide build guide --out site             # a folder for any web server
npx assembly-guide build guide --single guide.html    # one .html file that opens without a server
npx assembly-guide pack guide --out drawer.guide      # one file for <assembly-guide src="…">
```

`serve` shows the guide on http://localhost:4173. `--port 8080` selects a different port, `--port 0` any free one.

## Make a PDF, a video or a text

```sh
npx assembly-guide sheet guide --out guide.pdf      # A4 to print; .html is possible too
npx assembly-guide film guide --out guide.mp4       # .webm is possible too
npx assembly-guide markdown guide --out guide.md    # a text with pictures
npx assembly-guide motion guide --out guide.glb     # an animation for Blender
npx assembly-guide bambu guide --into print.3mf --out print-with-guide.3mf
```

See [PDF and video](sheet-and-film.md), [Blender and other 3D programs](motion.md) and [Bambu Studio](bambu-studio.md).

## Options

`--help` after any command shows all commands. An option that a command does not take is an error, and so is one without its value.

| option | commands | |
|---|---|---|
| `--step <n>` | `look`, `film`, `motion` | one step. `end` is the last page, `0` the first page, and the [`id`](../FORMAT.md#a-step) of a step is possible too |
| `--chapter <n>` | `look`, `sheet`, `film`, `motion`, `markdown` | one [chapter](../FORMAT.md#chapters). `--step` then counts in this chapter |
| `--variant <name>` | all that read a guide | one [size](../FORMAT.md#sizes). Without it, the first one; only `check` [looks at all sizes](#what-check-looks-at) |
| `--choose <way,way>` | `look`, `film`, `motion` | the [ways](../FORMAT.md#choices) to show: `--choose strips,"no tray"`. Without it, the first way of each choice |
| `--lang <language>` | `sheet`, `film`, `motion`, `markdown`, `bambu` | the language of the texts |
| `--size <shape>` | `film`, `motion` | `wide` (1920x1080, the usual one), `tall` (1080x1920), `portrait` (1080x1350), `square` (1080x1080), or numbers: `--size 1280x720`, from 16 to 8192 pixels a side. Odd numbers are rounded down to even ones: `321x181` makes 320x180. See [For YouTube, Shorts and Instagram](sheet-and-film.md#for-youtube-shorts-and-instagram) |
| `--fps <n>` | `motion` | pictures per second, from 1 to 240. Without it, 30 |
| `--pieces` | `film` | one file of each page, beside `--out` and named after the step |
| `--no-bar` | `film` | no title bar |
| `--no-opening` | `film` | the video begins with the parts, not with the finished product and the name of the guide |
| `--no-brand` | `film` | no "Powered by Interactive Assembly Guide" at the start and at the end |
| `--opening` | `film --pieces` | the piece of the overview begins with the finished product and the name of the guide. No other piece changes |
| `--brand` | `film --pieces` | "Powered by Interactive Assembly Guide" on the piece of the last page, and in the opening if you add `--opening` |
| `--link <address>` | `sheet` | a QR code for this address |
| `--no-pictures` | `markdown` | the text only |

## What check looks at

```sh
npx assembly-guide check guide                    # all sizes
npx assembly-guide check guide --variant 5x5      # the files and movements of the size 5x5
```

`check` looks at `guide.json` and the model files for all [sizes](../FORMAT.md#sizes), and at the ways of all choices. A message says where the
mistake is, and in which size:

```
✖ 5x5: steps.3.show.0: "Clip 3" is neither a part nor a group
```

`steps.3` is the fourth step: the numbers in a message begin with 0. If the model files of a size are not there, `check` says that it did not look at
them. The files of the first size must be there.

Steps and movements that play but look wrong, such as a part that jumps, are checked for the first size only. If your guide has
several sizes, run `check` once for each: `--variant 5x5` checks the movements of that size, and needs its files. Errors in `guide.json` are still named for all sizes.
