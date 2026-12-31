# The format of guide.json

A guide is a folder with a `guide.json` and the model files that it names. This page explains every key of version 1.

## A complete guide

Two parts and one step:

```json
{
  "format": "assembly-guide",
  "version": 1,
  "title": "Shelf Hook",
  "parts": {
    "plate": { "name": "Plate", "file": "plate.stl", "color": "#3f6f8f" },
    "screw": { "name": "Screw 4 × 20", "file": "screw.stl", "kind": "bought" }
  },
  "steps": [
    {
      "title": "Screw the plate on",
      "text": "Hold the plate against the shelf and drive the screw in.",
      "notes": [{ "kind": "warning", "text": "Do not overtighten." }],
      "view": { "turn": 35, "tilt": 20 },
      "moves": [
        { "what": "plate", "from": [0, -40, 0] },
        { "what": "screw", "from": [0, -45, 0], "end": "screw" }
      ]
    }
  ]
}
```

- **The model files show the finished product**, each part in its place. A step only says where a part comes from.
- **Files** are `.stl`, `.3mf` or `.glb`, with a path relative to `guide.json`, inside the folder.
- **Units** are millimetres. The player converts a `.3mf` with a different unit and a `.glb`, which is in metres. An `.stl` has no
  unit; its numbers are taken as millimetres.
- **Directions**: x goes to the right, y to the back, z up. `"up": "y"` turns files in which y is up. All numbers in `guide.json`
  stay with z up.
- **Texts** are a string, or one string for each language: `{ "en": "Hook", "de": "Haken" }`.
- **Keys that begin with `x-`** are free for your own tools, such as `"x-editor": { "zoom": 2 }`. `check` accepts them. A program that writes a
  guide must keep them.
- **Unknown keys** are an error in `check`. The player ignores them, so a new guide also plays in an older player.

A zipped folder with `guide.json` at the top is a *packed guide*. It can unpack to 512 MB at most. A guide loads only its own files: a
`.glb` that needs a texture or a buffer from a different address is refused.

[Write a guide](AUTHORING.md) says how to write a good guide. The [JSON schema](schema/guide-v1.schema.json) is the exact definition.

## The guide

| key | |
|---|---|
| `format`, `version` | always `"assembly-guide"` and `1` |
| `title` | the name of the product; required |
| `intro` | the text of the first page |
| `model` | a `.3mf` or `.glb`; each object with a name in it is a part |
| `up` | `"y"` if y is up in the files |
| `leave` | objects in `model` that are no parts of this guide: `["Fixture"]` |
| `parts` | what `model` does not contain or say, see [a part](#a-part) |
| `groups` | parts that move together: `{ "head": { "name": "Head", "parts": ["shell", "lock"] } }`. A group can contain groups, and can have [`down`](#the-side-a-part-lies-on) |
| `supplies` | what the reader needs besides the parts: `[{ "name": "Superglue" }, { "name": "Screw", "count": 2 }]` |
| `wires` | wires that belong to a part, such as the one of a USB plug, see [wires](#wires) |
| `steps` | at least one [step](#a-step); required |
| `variants`, `changes`, `points` | one guide for several [sizes](#sizes) |
| `choices` | where the reader decides, see [choices](#choices) |
| `outline` | `"new"` draws an [outline](#an-outline-around-new-parts) around the parts that are new in a step |
| `finish` | what the [last page](#the-end) says and shows |

## A part

A part has a key that you select, and the steps use this key:

```json
{
  "format": "assembly-guide",
  "version": 1,
  "title": "Case",
  "model": "case.glb",
  "leave": ["Fixture"],
  "parts": {
    "shell": { "object": "Body.003", "name": "Shell" },
    "shelf": { "box": [[0, 0, -18], [300, 200, 0]], "kind": "context" }
  },
  "steps": [{ "title": "Put the lid on", "moves": [{ "what": "shell", "from": [0, 0, 40] }, { "what": "Lid", "from": [0, 0, 40] }] }]
}
```

| key | |
|---|---|
| `file` | the file of this part |
| `object` | the name of the object in `file` or in `model`, if it is not the key |
| `box` | a block from corner to corner in place of a file: `[[0, 0, 0], [60, 18, 60]]` |
| `name` | what the reader sees in place of the key. Parts with the same name are listed once, with their number |
| `color` | `#rrggbb`. Without it, the colour of the file |
| `kind` | `part`, `bought` for screws and other hardware, `context` for what is not part of the product, such as a shelf |
| `optional` | `true` for a part that only some readers need. It can end beside the product |
| `explode` | the side from which the part comes at the end. Without it, the side from which it came in the steps |
| `down` | the side on which the part lies on the first page, see [the side a part lies on](#the-side-a-part-lies-on) |
| `pins` | where wires go, see [wires](#wires) |
| `print` | only for [Bambu Studio](docs/bambu-studio.md): the name of the object in the print file, `*` for any characters. You need it only if other printed parts have the same shape |

### Names in a model file

With `model`, each object in the file is a part under its own name, letter by letter: `"Table top"`, `"Leg.001"`. `npx assembly-guide parts guide`
lists the names.

- In a `.glb` it is the name of the node. A node without a name takes the name of its mesh, or the name of the node that contains it.
- In a `.3mf` it is the name of the object. A piece without a name belongs to the object that contains it.
- An `.stl` contains one part and no name. The key in `parts` is its name.
- **Objects with the same name are one part** and move together. Give them different names if they go in one by one.
- **`object` gives an object a different name.** In the example, `Body.003` is now `shell`, and there is no part `Body.003`. If `parts` also has an
  entry `Body.003`, there are two parts.

### The side a part lies on

```json
{
  "format": "assembly-guide",
  "version": 1,
  "title": "Cart",
  "model": "cart.glb",
  "parts": { "cover": { "down": [1, 0, 0] } },
  "groups": { "axle": { "parts": ["rod", "wheel"], "down": [0, 0, -1] } },
  "steps": [{ "title": "Put it together", "moves": [{ "what": "axle", "from": [0, 0, -40] }, { "what": "cover", "from": [0, 0, 40] }] }]
}
```

The first page shows all parts on a table. By itself, each part lies on its largest flat side. If two sides are about equally
large, the closed one is down and the open one is up. A part without a flat side, such as a screw, lies on its long side.

If a different side is right, write `down`. It is a direction in the finished product: the side of the part that looks that way
there is on the table. `[1, 0, 0]` is its right side, `[0, 0, -1]` its lower side. The small picture of a part in the lists does
not show this side either.

Parts that move only as a group lie on the table as one piece. Then `down` of the group applies. Without it, `down` of the first
of its parts that has one applies, or else the largest flat side of the whole piece.

## A step

```
{
  "title": "Turn the hook in",
  "text": "Push the hook in on its side, then turn it a quarter until it clicks.",
  "notes": [{ "kind": "warning", "text": "Do not turn it further: the stop breaks." }],
  "marks": [{ "on": "hook", "at": [0, -26, 20], "text": "This end points up" }],
  "view": { "turn": 35, "tilt": 20 },
  "moves": [{ "what": "hook", "from": [0, -50, 0] }]
}
```

| key | |
|---|---|
| `title` | what the reader does; required |
| `text` | one to three sentences |
| `notes` | a list of texts, or of `{ "kind": "tip" \| "warning", "text": … }` |
| `moves` | the [movements](#a-movement), one after the other. A step without movements is a page with a picture and a text |
| `view` | the [camera](#views-and-poses). Without it, the camera stays where it is |
| `show` | all parts that the reader sees, those that move too. Without it, all parts until now and those that move. A `context` part that nothing moves must be named here once |
| `through` | parts that are transparent, so that the reader sees what happens inside |
| `marks` | labels at a place on a part: `[{ "on": "hook", "at": [0, -26, 20], "text": "This end up" }]` |
| `set` | puts a part in a different position before the step begins: `{ "bolt": [0, 5.5, 0] }` |
| `chapter` | a [chapter](#chapters) begins with this step |
| `for`, `not` | the [sizes](#sizes) or [ways](#choices) that have this step |
| `id` | a name for the step, which stays when the steps change places: `"lid"` |

**Three keys depend on the steps before.** Before you move or delete a step, write out the `show` and `view` that change with it.

- `show`: without it, a step shows what earlier steps have brought.
- `view`: without it, the camera has its last position, also from a movement of an earlier step.
- `set`: a part stays in this position until a movement brings it to its place.

**An `id`** starts with a letter and contains letters, digits, `-` and `_`. Each one occurs once in the guide. The commands `look` and `film`
accept it: `--step lid`. The reader does not see it.

### Where a step starts

Start with the case upside down. Press the pad onto its underside, then turn the case over. Save this as `guide.json`
to try it without model files:

```json
{
  "format": "assembly-guide",
  "version": 1,
  "title": "Fit the pad",
  "parts": {
    "case": { "box": [[0, 0, 4], [60, 40, 14]] },
    "pad": { "box": [[5, 5, 0], [55, 35, 4]] }
  },
  "groups": { "unit": { "parts": ["case", "pad"] } },
  "steps": [
    {
      "title": "Press the pad on",
      "text": "Lay the case upside down. Centre the adhesive pad and press it flat.",
      "show": ["case", "pad"],
      "set": { "unit": { "turn": { "axis": [0, 1, 0], "degrees": 180, "at": [30, 20, 7] } } },
      "moves": [{ "what": "pad", "from": [0, 0, -20] }]
    },
    {
      "title": "Turn the case over",
      "text": "Turn the case over and check that it sits flat on the pad.",
      "moves": [{ "what": "unit", "from": { "turn": { "axis": [0, 1, 0], "degrees": 180, "at": [30, 20, 7] } } }]
    }
  ]
}
```

- **Keep what stays.** Each step inherits the end of the last one. Leave unchanged positions out.
- **Place what waits.** `set` changes the starting pose without animation. It does not make parts visible.
  Here `show` includes the case, and `set` turns the whole group. The pad moves with the group, so its
  offset of −20 mm along the finished case's z axis puts it 20 mm above its seat.
- **Describe what moves.** A moving part waits at the start of its first movement from the beginning of the step.
  Its movement takes precedence over `set` for the same name. In step 2 the group's `from` matches its previous
  position. Both parts turn together and end at their model positions.

**A base that is already in place.** For a plate with one pin, start with `"show": ["plate", "pin"]`,
`"set": { "plate": [0, 0, 0] }` and `"moves": [{ "what": "pin", "from": [0, 0, 30] }]`.
The parts list includes the plate and the pin. Only the pin moves.

This works at the start of each assembly. Name the base part or group in both `show` and `set`. It must be new
and the only stationary part of the assembly in this step. Other parts move into place. Leave the base where it
is in the steps that follow.

### Views and poses

A **view** is the camera: `{ "turn": 35, "tilt": 20 }`.

| key | |
|---|---|
| `turn` | degrees around the product: 0 is its front, 90 its right side |
| `tilt` | degrees above the ground |
| `on` | parts that fill the picture: `["lid"]` |
| `zoom` | 2 is twice as near |

A **pose** is a position of a part, seen from its place in the finished product. `[0, 0, 0]` is that place, `[0, 0, 50]` is 50 mm above it.
A pose with a turn:

```
{ "move": [0, 0, 50], "turn": { "axis": [0, 0, 1], "degrees": 90, "at": [10, 0, 0] } }
```

`axis` is a direction and `at` is a point on the axis; without `at` it is `[0, 0, 0]`. 720 degrees are two turns. The
[legs](#in-stages-legs) of a movement turn about one axis. On a [path](#around-corners-path) each pose can have its own.

## A movement

An entry in `moves` brings one part to its place:

```json
{ "what": "lid", "from": [0, 0, 60] }
```

| key | |
|---|---|
| `what` | the part or group that moves |
| `from` | one [straight movement](#straight-from): where it begins |
| `legs` | several [stages](#in-stages-legs), one after the other |
| `path` | one [movement around corners](#around-corners-path) |
| `bend` | a [part that bends](#a-part-that-bends) |
| `wire` | in place of `what`: a [wire](#wires) |
| `with` | what moves at the same time, each with its own `from`, `legs`, `path` or `bend` |
| `again` | the same with [equal parts](#many-equal-parts), one after the other |
| `end` | what the reader notices when the part is there: [`click`, `glue`, `screw` or a text](#when-the-part-is-there-end) |
| `glue` | [where the glue goes](#glue) |
| `cut` | this part is [cut off](#cut) before it moves |
| `view` | the camera from this movement on |
| `seconds` | how long it takes. Without it, the player calculates it |
| `for`, `not` | the [sizes](#sizes) or [ways](#choices) that have this movement |

A movement has exactly one of `from`, `legs`, `path` and `bend`. The next step finds each part where this step leaves it. When a group moves, its
parts move with it.

### Straight: from

`from` is the [pose](#views-and-poses) where the part starts. It goes to its place in one line. `[0, 0, 60]` is 60 mm above its place, `[0, -40, 0]` is
40 mm in front of it.

### In stages: legs

Each leg says how far the part goes in this stage, in the direction in which it moves. The last leg ends at the place of the part. The player
calculates where the first one begins.

```json
{ "what": "drawer", "end": "click", "legs": [
  { "by": [0, 0, -40], "do": "insert" },
  { "by": [0, -6, 0], "do": "push" }
] }
```

| key | |
|---|---|
| `by` | how far it moves |
| `turn` | how far it turns: `{ "axis": [0, 0, 1], "degrees": 90 }`. A leg has `by`, `turn` or both |
| `do` | the word at the arrow: `insert`, `push`, `pull`, `press`, `turn`, `lift`, or a text of your own |
| `view`, `seconds` | the camera from this stage on, and how long the stage takes |

The part goes through all stages without a stop, and it goes round the corners between them. The last stage is always straight, so the part
goes into its hole as you wrote it. The part stops between two stages only if

- the second stage has a `view`, because the camera moves first,
- the second stage goes back to where the first one came from,
- something else moves along [with](#a-movement) it on a different way.

### Around corners: path

`path` is a list of [poses](#views-and-poses). The part goes through them in one movement and stays at the last one.

```json
{ "what": "bolt", "path": [{ "move": [0, 0, 80], "do": "lift" }, { "move": [40, 0, 80], "do": "insert" }, [40, 0, 0], [0, 0, 0]] }
```

`do` is the word at the arrow until a later pose has a different one. The last pose has no `do`.

Each pose can turn about an axis of its own. This leg lies on its side, is turned on the floor and then stands up:

```json
{ "what": "leg", "path": [
  { "move": [200, 0, 20], "turn": { "axis": [0, 1, 0], "degrees": 90 } },
  { "move": [200, 0, 60], "turn": { "axis": [1, 0, 0], "degrees": 90 } },
  [0, 0, 60],
  [0, 0, 0]
] }
```

- **The same axis**: the part turns from one angle to the other. From 720 to 0 degrees it turns twice.
- **Different axes**: the part turns the short way from one pose to the other, never more than half a turn. The point `at` of the later pose
  goes in a straight line.
- **Exactly half a turn between different axes** is as short one way as the other. Then the part turns counter-clockwise, seen from
  above. If the axis of this half turn is level, it is seen from the back; if the axis goes from left to right, from the right.
- `[0, 0, 1]` and `[0, 0, -1]` are different axes. Write turns about one line with the same axis, and use negative degrees.

A player older than version 0.1.0-alpha.4 does not open a guide with different axes in one `path`.

### When the part is there: end

| `end` | |
|---|---|
| `click` | the part stops just before its place, then it snaps in |
| `screw` | the screw is tight |
| `glue` | the glue goes on before the part comes |
| a text | the text is shown at the part: `"end": "Flush"` |

### Many equal parts

`again` lists the parts that go in after the first one:

```json
{ "what": "dowel 1", "from": [0, 0, 40], "end": "Halfway", "again": [
  "dowel 2",
  "dowel 3",
  { "what": "dowel 4", "from": [0, 0, -40], "view": { "turn": 30, "tilt": -20 } }
] }
```

The player shows the first part slowly and the others quickly, with a count: "3 / 4". In the PDF, all arrows are in one picture.

- A **name** alone moves like the first part.
- A part from a **different side** has its own `from`, `legs`, `path` or `bend`. A part that turns or bends always needs its own.
- `view` is the camera from this part on.
- `end` is for all of them. `glue` goes on all parts first, then the parts follow.
- `seconds` is the time of the first part.

## Glue

With `"end": "glue"` the player first shows the glue, then the part, then that the reader presses it on.

| the guide says | the reader sees |
|---|---|
| `"end": "glue"` alone | **the whole face** is covered. The player finds the flat face on which the part lies |
| `glue.at` | **drops**, one at each place, and their number |
| `glue.line` | **a line**, from its first point to its last |

Two drops, then hold for half a minute:

```json
{ "what": "top", "from": [0, 0, 100], "end": "glue", "glue": {
  "at": [[-183, 0, 465], [183, 0, 465]],
  "hold": 30
} }
```

| key | |
|---|---|
| `on` | the part or group that gets the glue. Without it, the part on which the moved part goes |
| `at` | the places of the drops, for all parts that the movement brings |
| `line` | the points of one thin line. Not together with `at` |
| `hold` | how many seconds to hold the part |

You can leave out every key. Give the places in the finished product, on the face of the part that gets the glue. Where the player finds no two
flat faces, the reader sees only the word "Glue", and `check` says so.

## Cut

`cut` is for a part that is cut off first: the rest of a sheet round a pad, the end of a strip. A knife draws a line, then the part
goes away on its `path`.

```json
{ "what": "offcut", "cut": true, "path": [[0, 0, 0], [0, 0, 40]] }
```

The model has the piece and the waste as two parts that touch. A [group](#the-guide) of both is the sheet:

```
"groups": { "sheet": { "name": "Felt sheet", "parts": ["pad", "offcut"] } }
```

Until the cut, the reader sees one sheet without a line in it, also on the first page and in the list of parts.

| the guide says | the reader sees |
|---|---|
| `"cut": true` | the line where the part and the rest of its sheet meet, on the flat side that the reader sees |
| `"cut": { "line": [[30, -14, 14], [30, 0, 28]] }` | a line along these points. Needed on a round side, where the player finds none |

- The part always needs a `path` that begins in its place and leads away. `cut` does not go together with `again` or `"end": "glue"`.
- The waste is gone at the end of its path, and later steps do not show it. If a later step or `finish.add` names the part, it stays.
- The two parts may be up to 0.5 mm apart, for what the knife takes away. The gap is not seen before the cut.

Where the player finds no line, the part goes away without one, and `check` says so. The complete example is in
[test/fixtures/cut-out](https://github.com/benjaminkott/interactive-assembly-guide/blob/main/test/fixtures/cut-out/guide.json).

## A part that bends

`bend` is for a part that changes its shape: a strip around a box, a roller in a bent groove.

```json
{ "what": "strap", "end": "glue", "bend": {
  "line": [[0, -20, 0], [0, -20, 10], [0, 20, 10], [0, 20, 0]],
  "from": [
    { "line": [[0, -30, 10], [0, 30, 10]], "move": [0, 0, 30], "do": "insert" },
    { "line": [[0, -30, 10], [0, 30, 10]] }
  ]
} }
```

`line` is the line along which the finished part lies, corner by corner. `from` lists the shapes before, the first one first.

| key | |
|---|---|
| `line` | the finished line, on the inner side of the part. All lines of one bend are in one plane |
| `round` | the radius of the corners. Without it, 0 |
| `from[].line` | a different line with the same length, such as a straight one while the part is flat. Without it, the finished line |
| `from[].slide` | how far the part still is from its place, along the line, in the direction of its last point |
| `from[].move` | how far the whole part is from its place |
| `from[].do`, `from[].seconds` | the word and the time until the next shape. The word `bend` is possible here too |

One shape before is enough for a movement that flows: the player finds the shapes between. It stops at every shape that `from` lists.

A ring ends at the point where it began: write that point first and last.

The part keeps its length. It bends only where the model has edges across it: a long face without edges stays straight.

## Wires

A wire goes from pin to pin. It needs no model: the player draws it with its plugs.

```json
{
  "format": "assembly-guide",
  "version": 1,
  "title": "A sensor on its board",
  "parts": {
    "board": { "name": "Board", "box": [[0, 0, 0], [50, 25, 2]],
      "pins": [{ "names": ["3V3", "GND", "IO21", "IO22"], "at": [5, 22, 4], "by": [2.54, 0, 0] }] },
    "sensor": { "name": "Sensor", "box": [[0, 60, 0], [15, 75, 2]],
      "pins": [{ "names": ["VIN", "GND"], "at": [5, 62, 4], "by": [2.54, 0, 0] }] }
  },
  "steps": [
    { "title": "Put the boards down", "moves": [{ "what": "board", "from": [0, 0, 30], "with": [{ "what": "sensor", "from": [0, 0, 30] }] }] },
    { "title": "Connect the power", "moves": [
      { "wire": { "from": "board.3V3", "to": "sensor.VIN", "color": "red" } },
      { "wire": { "from": "board.GND", "to": "sensor.GND", "color": "black" } }
    ] }
  ]
}
```

`pins` of a part, one entry for each row:

| key | |
|---|---|
| `names` | what is printed at the pins, in their order. If a name occurs twice, add a number that the reader does not see: `"GND#2"` |
| `at` | the first pin, where the plug sits, in the finished product. For a socket, the middle of its hole |
| `by` | the distance from each pin to the next. Needed for more than one pin |
| `out` | the direction in which a plug comes off. Without it, up |
| `kind` | `pin`: the plug goes over it. `socket`: the plug goes into it. `bare`: a screw terminal or a solder pad, no plug. `fixed`: the wire is always attached to this part. Without it, `pin` |

`wire` of a movement:

| key | |
|---|---|
| `from`, `to` | `part.pin`. The plug at `from` goes on first. `[x, y, z]` is an end outside the picture |
| `color` | `black`, `brown`, `red`, `orange`, `yellow`, `green`, `blue`, `violet`, `grey` or `white` |
| `name` | the name in the list of parts. Without it, "Jumper wire" |
| `via` | points through which the wire goes. Without it, the player finds a way around the parts |
| `length` | the length with the plugs. A longer wire makes a larger bow. Not together with `via` |
| `thick` | the thickness. Without it, 1.4 |

- A wire stays in the later steps and follows its parts. The player, the PDF and the Markdown file have a table of all wires.
- Wires that go on together are in `with`. A movement with `wire` has no `from`, `legs`, `path`, `bend`, `end` or `again`.
- The camera finds a side from which both pins are seen. A `view` of the movement or of the step replaces it.
- **A plug with its own housing**, such as a USB plug, is a part with a movement. Its wire is an entry in the `wires` of the guide and begins at a
  `fixed` pin of the plug.

`check` names a pin that does not exist, a pin with two plugs, a wire that is too short, `length` together with `via`, and a pin more than 3 mm away from
its part. **It does not check the circuit.** Try the wiring before you publish it.

## Sizes

One guide can be for several sizes of a product. `variants` names them. The first one is shown if nobody selects a different one.

```json
{
  "format": "assembly-guide",
  "version": 1,
  "title": "Case",
  "variants": ["5x3", "5x5", "2x2"],
  "model": "case_{variant}.3mf",
  "points": { "hinge": [0, 70, 21] },
  "changes": [
    { "for": ["*x5"], "points": { "hinge": [0, 112, 21] } },
    { "for": ["2x2"], "without": ["Clip 2"], "points": { "hinge": [0, 49, 21] } }
  ],
  "steps": [
    { "title": "Put the lid on", "moves": [{ "what": "Lid", "from": [0, 0, 40] }] },
    { "title": "Glue the feet in", "for": ["2x2"] }
  ]
}
```

- `{variant}` in `model` and `file` is the name of the size.
- **`for` and `not`** connect something to sizes: a step, a movement, a mark, a note, a supply, a part or a change. `*` is for any characters.
- **`points`** gives a place a name. You can write the name in place of `[x, y, z]` everywhere: `"at": "hinge"`.
- **`changes`** says what is different: `points`, `title`, `intro`, or `parts`, such as `{ "parts": { "Screws": { "name": "One screw" } } }`. A later
  change replaces an earlier one.
- **`without`** names parts and groups that these sizes do not have. Their movements and marks go too, and a step that was only about them.

## Choices

The guide asks the reader and continues with their answer: screws or adhesive strips, with the tray or without.

```json
{
  "format": "assembly-guide",
  "version": 1,
  "title": "Key rail",
  "model": "key-rail.3mf",
  "choices": [
    { "title": "How do you put it on the wall?", "ways": [
      { "name": "screws", "title": "Screws", "text": "Holds more", "parts": ["Screws"] },
      { "name": "strips", "title": "Adhesive strips", "text": "No holes", "parts": ["Strips"] } ] },
    { "title": "With the letter tray?", "ways": [
      { "name": "tray", "title": "With the tray", "parts": ["Tray"] } ] }
  ],
  "supplies": [{ "name": "Screwdriver", "for": ["screws"] }],
  "steps": [
    { "title": "Screw it on", "moves": [{ "what": "Screws", "from": [0, -30, 0], "end": "screw" }] },
    { "title": "Clean the wall", "for": ["strips"] },
    { "title": "Stick it on", "moves": [{ "what": "Strips", "from": [0, -30, 0], "end": "glue" }] },
    { "title": "Hang the tray in", "moves": [{ "what": "Tray", "from": [0, 0, 40] }] }
  ]
}
```

| key of a way | |
|---|---|
| `name` | for `for` and `not`, and for your page: `<assembly-guide choices="strips,no tray">`. No comma and no `*` |
| `title`, `text` | what the reader selects, and a short sentence that helps |
| `parts` | the parts and groups that only this way needs |

- **`parts` is usually sufficient.** Steps that are only about the parts of a different way are left out.
- **`for` and `not`** also accept the name of a way, for what has no parts: a tool, a note, a step with only a text. With sizes and ways together, both
  must fit: `"for": ["5x*", "pins"]`. Two ways of the same choice mean "one or the other".
- **One way alone is yes or no.** The player adds "Leave it out". In `for` this is `"no tray"`.
- **The first way is the usual one.** Videos and pictures show it.
- **Numbers**: write the steps of one choice one after the other. They have the same number for all readers, `2` or `2.1` and `2.2`.
- A step can need two choices: `"for": ["strips", "tray"]`. It then belongs to the choice that is later in `choices`.
- At least one step must be there with every answer.
- A size without the parts of a way does not offer this way. `changes` are only for sizes.

## Chapters

A long guide can have chapters, each with its own list of parts. A step begins a chapter with `chapter`. The chapter ends before the next step that has one.

```json
{
  "format": "assembly-guide", "version": 1, "title": "Harbour", "model": "harbour.3mf",
  "groups": { "boat": { "name": "Boat", "parts": ["Hull", "Cabin", "Mast"] } },
  "steps": [
    { "chapter": "The quay", "title": "Lay the stones", "moves": [{ "what": "Stones", "from": [0, 0, 40] }] },
    { "title": "Put the ladder on", "moves": [{ "what": "Ladder", "from": [0, -30, 0] }] },
    { "chapter": { "title": "The boat", "text": "You build it on its own.", "makes": "boat" },
      "title": "Put the cabin on the hull", "moves": [{ "what": "Hull", "from": [-60, 0, 0] }, { "what": "Cabin", "from": [0, 0, 30] }] },
    { "title": "Put the mast in", "moves": [{ "what": "Mast", "from": [0, 0, 60] }] },
    { "title": "Put the boat beside the quay", "moves": [{ "what": "boat", "from": [0, -80, 0] }] }
  ]
}
```

| key of a chapter | |
|---|---|
| `title` | what the reader builds. `"chapter": "The quay"` is short for `"chapter": { "title": "The quay" }` |
| `text` | the text of its first page |
| `makes` | a group that is built on its own. The reader sees only its parts until a step moves the group to its place, or until the chapter ends |
| `for`, `not` | the sizes or ways that have this chapter |

- If a guide has chapters, its first step begins the first one.
- The player adds two pages to each chapter: its parts, and what was built.
- Steps are counted in their chapter: "3 / 14". The address is `#chapter-2-step-3`.
- A chapter keeps its number, also if the reader's answer leaves a different chapter out.
- Keep a chapter under 25 steps.

## The end

After the last step the parts come together and the product turns once. The player does this by itself. `finish` adds to it, and every key is optional:

```json
{
  "format": "assembly-guide",
  "version": 1,
  "title": "Key rail",
  "model": "key-rail.3mf",
  "parts": { "Keys": { "kind": "context" }, "Letters": { "kind": "context" } },
  "steps": [{ "title": "Hang it up", "moves": [{ "what": "Rail", "from": [0, -60, 0] }] }],
  "finish": {
    "text": "Hang up your keys.",
    "view": { "turn": 30, "tilt": 15 },
    "add": ["Keys", { "what": "Letters", "for": ["tray"] }],
    "through": ["Letters"]
  },
  "choices": [{ "title": "With the tray?", "ways": [{ "name": "tray", "title": "With the tray" }] }]
}
```

| key | |
|---|---|
| `title`, `text` | what the last page says. Without a title, "Done" |
| `view` | the camera, as in a step |
| `add` | things that show the product in use: bottles in a rack, keys on their hooks. They are usually `context` parts and are only on this page |
| `through` | parts that are transparent, as in a step |

## An outline around new parts

`"outline": "new"` is for building bricks and similar parts. The new parts of each step have a coloured outline, as in printed brick instructions:

```json
{
  "format": "assembly-guide",
  "version": 1,
  "title": "Wall",
  "model": "wall.glb",
  "outline": "new",
  "steps": [
    { "title": "First layer", "moves": [{ "what": "Brick 1", "from": [0, 0, 20] }] },
    { "title": "Second layer", "moves": [
      { "what": "Brick 2", "from": [0, 0, 20], "with": [{ "what": "Brick 3", "from": [0, 0, 20] }, { "what": "Brick 4", "from": [0, 0, 20] }] }
    ] }
  ]
}
```

- It is for the whole guide, and also in the PDF, the video and the pictures of `look`.
- Parts that touch have one outline. Wires have none.
- If a step begins with nothing on the table and has several movements, the first one brings the base. The base has no outline.
- Parts that come at the same time have one arrow, and `check` accepts more than two at once.

## Names with two meanings

`check` refuses these, because the guide could mean two different things:

- **A point with the name of a pin**: `"points": { "board.GND": … }`, where `board` has a pin `GND`.
- **A pin that two parts could have**: `a.b.c` is the pin `b.c` of `a`, or the pin `c` of `a.b`. Give one part a different name.
- **Two groups that share some of their parts and are both away from their place at the same time.** Move them one after the other, or put one group into
  the other.
