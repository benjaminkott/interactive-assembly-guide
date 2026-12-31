# Write an assembly guide

These are the instructions for the person or the AI agent that writes a `guide.json`. The reader of the guide stands at a
table with loose parts in their hands. They see one moving picture, a title and a few sentences for each step.

One step looks like this:

```json
{
  "format": "assembly-guide",
  "version": 1,
  "title": "Small case",
  "model": "case.glb",
  "steps": [
    {
      "title": "Put the lid on",
      "text": "Take the base and put it on the table. Lower the lid onto it, then push it to the front until it clicks.",
      "view": { "turn": 35, "tilt": 20 },
      "moves": [
        { "what": "Base", "from": [0, -90, 0] },
        { "what": "Lid", "end": "click", "legs": [{ "by": [0, 0, -36], "do": "insert" }, { "by": [0, -8, 0], "do": "push" }] }
      ]
    }
  ]
}
```

The package must be [installed](docs/get-started.md#install) in the project. In the commands below, `guide` is the folder with your model files.

**Look up each key before you use it.** A key that does not exist is an error. `FORMAT.md` explains all keys with examples; `npx assembly-guide schema`
prints the exact definition, which is long. `FORMAT.md` and the `guide.json` files of the examples are in the folder of the package,
`node_modules/@bk2k/interactive-assembly-guide`.

## The order of work

1. **Find out how the product goes together.** Look at the source of the model, its README and the shape of its joints, or ask the
   person who made it. For each joint you must know:
   - from which side the part comes, and if it moves on after that
   - what holds it
   - what must be in place before.

   The files alone do not always show how a joint works, or in which direction a part turns. Ask for what you cannot find out. A guide with a movement that the part cannot make is worse than no guide.
2. **Get the model files.** They show the *finished* product, each part in its place, all in one coordinate system. Use one 3MF,
   GLB or STEP file with named objects, or one STL file for each part. A print plate is not correct: there the parts lie flat.
   If the files are not like that, get the assembled product first.
3. **Make a draft**: `npx assembly-guide new guide` writes a first `guide.json`. It drafts an order and movements from the
   shapes alone. It tries straight movements and can suggest a quarter turn for a lug in a slot. Check the direction and clearance. It knows no glue or tools. A line
   with `!` names a part for which it found no free way. Compare each step with what you found out in 1. Write all titles and texts again, and put equal
   parts that it moves together `with` each other in `again`.
4. **Get the numbers**: `npx assembly-guide parts guide` lists each part with its place and size. Take the numbers for movements,
   views and marks from this list or from the source. Do not guess.
5. **Write the steps.**
6. **Check**: `npx assembly-guide check guide`. `✖` is an error. `!` is nearly always a mistake. Correct both until there are none.
7. **Look**: `npx assembly-guide look guide --out pictures` draws a sheet of pictures for each step. **Open every picture** and compare it with
   the [list at the end](#before-it-is-done). `check` does not see everything. Do 5 to 7 again until there is nothing left to correct.

`parts` and `look` need Chrome and the package `playwright-core`.

## Directions

All numbers are millimetres. x goes to the right, y to the back and z up. The front of the product faces -y. Thus "to the front"
is negative y and "down" is negative z. This is the same with `"up": "y"`, which only turns the files.

The files show the end, so a movement says how the part comes to its place. `[0, 0, 0]` is always the place of the part in the finished
product.

## Steps

- **One step is one thought**: a part and its twin, or a few parts that go on in the same way. Write one to three movements,
  at most five.
- **The order must be possible.** Do not close anything before its contents are in. Do first what is difficult to reach later.
- **A subassembly** has its own steps, with `show` for its parts only. Then move it as a group. A part that is seen beside parts that
  stay must not jump between two steps.
- **Start where the last step ended.** Describe only what changes. Use `set` once for a different starting pose,
  such as a case lying upside down. [Where each step starts](FORMAT.md#where-a-step-starts) shows a complete example.
- **Names**: `name` is what the reader sees in the list of parts, the key is for you. Give equal parts the same `name`; they are
  counted together. A bad name from a CAD program gets a key of your own: `"shell": { "object": "Body.003" }`. Name in `leave` the objects
  that are no parts of this guide.
- **`kind`**: write `"bought"` for screws and magnets. Write `"context"` for what is not part of the product, such as the shelf or the
  wall. Without a file, a context part is a `box`.
- **`supplies`** names glue, tools and all other things that are not parts: `[{ "name": "Screwdriver" }]`.
- **No step "Done"**: the player shows the end by itself. `finish` adds a last sentence, and `add` shows the product in use: keys on
  the hooks, bottles in the rack.

### Plan the starting position

For example, to stick a pad under a case, start with the case upside down and the pad above it. The first action is
to press the pad on. Show the reader turning the case over once the pad holds.

Before writing each step, answer three questions:

1. **What is already there?** Keep the position of each part that stays. If the reader sees the assembly turn,
   move its group. A change of camera needs only `view`.
2. **What is new?** Name it in the text. A moving part waits at the start of its first movement. Use `show` to
   include a stationary part, and `set` to give it a starting pose away from its finished position.
3. **What does the reader do?** Give each step a result they can check. If a step only puts the picture in order
   for the next one, put that setup in the next step. Keep real actions such as turning a heavy frame or checking a fit.

If parts are already out of place in the finished model, correct the model before drafting. An extra movement
would bring them back to the same wrong place.

### A sequence that is easy to follow

Tell the work as you would show it to a friend at the table. Before you write a movement, write the titles alone, one below the other.
They must tell the whole work without the pictures.

- **Say first what is built.** With several sizes, the first page names the size: write a `title` or an `intro` for each one in `changes`:
  "Counter with 3 digits". The parts on the table must be the parts of this size, in the correct number.
- **Explain a thing once.** The reader learned it the first time. The second time is one short step without the details; see
  [the same subassembly several times](#the-same-subassembly-several-times).
- **Give the time to what is difficult or new**, not to what comes often. The step where the product comes together is the one that the reader
  waits for. Do not put five parts into it: one step for the first part with its side and its direction, one for the others, one to
  close it.
- **Every step ends with something the reader can check**: it clicks, no gap is left, it turns.
- **End with the product in the hand.** The last step closes it. `finish` says what to try now: "Turn each wheel. It clicks from digit
  to digit."

A counter with three equal wheels, told in two ways:

| not like this | like this |
|---|---|
| 1. Fold a strip round a wheel | 1. Fold a strip round a wheel |
| 2. Press the cap on | 2. Press the cap on |
| 3. Build the other wheels: all movements of 1 and 2 again, for two wheels side by side | 3. Build two more wheels: they come in finished |
| 4. Put on the first wheels: housing, wheel, ring and wheel in one step | 4. Put the first wheel on: which side goes first, and what the hand feels |
| 5. Put on the other wheels | 5. Add a ring and a wheel, twice |
| 6. Close the lid | 6. Close the lid: seen from near, first the hook, then the click |

The left one shows the easy work twice, and hurries where the reader has questions.

### No part appears by itself

The reader must see which parts to take now. **Introduce each new part with a movement or place it ready with `set` and `show`.** Parts from earlier steps can stand there.

- **Start with the base in place.** For a plate and a pin, write `"show": ["plate", "pin"]` and
  `"set": { "plate": [0, 0, 0] }`. Move only the pin. The plate still appears in the parts list. Show the base
  moving when the reader actually needs to pick it up, turn it or fit it to another assembly.
- **The text names what to take**, also a small part: "Take the chassis, the long dark body, and put it on the table."
- **Start each part where nothing is in its way.** All parts of a step are there from its beginning, so two parts that wait on
  the same side need room between them.
- **A part that holds others** needs a movement that is easy to see: "Take the short pin. It holds the bed on the truck."
- **No `through` on a part in the step where it first comes.** The reader would not recognise it.
- **Look at the first page** (`look guide --step 0`). There all parts lie on the table, each on its largest flat side, in the order of the
  steps. A printed part must lie as it comes off the printer. If one lies on a different side, or is hard to recognise, write `down` on it: the
  side that lies on the table, as a direction in the finished product: `"cover": { "down": [1, 0, 0] }`.
- At the end, each part comes from where its first movement began. Give the base `"explode": [0, 0, 0]` in `parts`, so that it stays.

`check` allows a stationary base at the start of an assembly, parts placed beside it with `set`, and `context` or `optional` parts.

### Things lie on the floor

Nobody builds in the air. The parts lie on the table, and the next part goes onto what lies there. Show it like that, although
the files hold each part at its place in the finished product. The [side table](examples/side-table/guide.json) does this in every step.

- **Choose the position.** Put the largest flat side down, with the holes for the next parts up. Ask what stays there when the hand
  lets go, and if the tool can reach the place.
- **`set` puts a part or a group down.** It stays like that in the next steps. Write all movements with the numbers of the finished
  product; the player turns them with the group:

  ```
  "set": { "stool": { "turn": { "axis": [0, 1, 0], "degrees": 180, "at": [50, 30, 29] } } }
  ```

- **`at` decides where it stands.** To turn a product over, use its middle: the player takes it up, turns it and lays it down again. Nothing else
  may be in the picture for that. To tip it onto its feet, use the edge that stays on the floor.
- **Fasten it before you turn it.** What is only pushed together falls apart.
- **Turn it seldom, and show it.** This is a movement, from the position that `set` gave:

  ```json
  { "what": "stool", "from": { "turn": { "axis": [0, 1, 0], "degrees": 180, "at": [50, 30, 29] } } }
  ```

- **A large part that waits lies on the floor** beside the product, as it lies there in reality. It comes with a `path` or with `legs`
  that turn it, and `lift` as the first word. A small part can come from above: `"from": [0, 0, 50]`.
- **What hangs on a wall or stands on a shelf** is held by that. Add the wall as a `context` part, and name it in `show`: a part that no movement
  brings is not seen without it. `show` must also name all other parts of the step, those that move too:

  ```
  "parts": { "wall": { "kind": "context", "box": [[-60, 0, -60], [60, 18, 60]] } }
  "show": ["wall", "plate"]
  ```


`check` names a part that a step moves and leaves in the air. It does not name a part that waits there: look at the first
picture of each step.

## Which movement

| what the hands do | write |
|---|---|
| put it straight on or in | `"from": [0, 0, 40]`: it starts 40 above its place |
| insert it, push it, click | `legs`, one for each stage, and `"end": "click"` |
| insert it and turn it (a bayonet) | `legs`, the last one with `turn` |
| screw it in | one leg with `by` and `turn` together, and `"end": "screw"` |
| guide it round a corner | `path` |
| push a roller into a bent groove | `bend` with `slide` |
| bend a flat strip round an edge | `bend`, first with a straight `line` |
| open or close a slider that is there already | `from` where it stands open; or `path`, if it ends open |
| cut it out or cut it off | `cut` on the waste, and a `path` that leads it away |
| connect a wire | `wire`, from pin to pin |
| move two mirrored parts, one in each hand | the second one in `with` |
| do the same with equal parts: dowels, screws, feet | the first one in `what`, the others in `again` |
| put on a finished subassembly | a group in `what` |

**One thing moves at a time.** `with` is only for two mirrored parts, and for a mechanism whose parts move each other. Different parts, such
as bolts and dowels, are one movement each.

**How far away a part starts**: about its own length, in the direction it comes from. The reader must see it whole and apart from
all others. If it starts farther away, the picture becomes smaller.

**A part goes round what is in its way**, as in the hand. If `check` names a part that goes through another one, let it come from a different
side, or add a point to its `path`. `check` says nothing about a tight fit, a snap, or a soft part.

**`end` is what the reader notices**: `click` only where something snaps, `glue` where glue goes, `screw` for a screw that is tight, or a
short text such as `"Flush"`. Write the three words in small letters; `"Click"` is only a text. Leave `end` out for a part that is
only put down.

### Insert, push, click

This is the most common joint. Write two stages, not one slanted line:

```json
{
  "what": "cab",
  "legs": [
    { "by": [0, 0, -36], "do": "insert" },
    { "by": [0, -8, 0], "do": "push" }
  ],
  "end": "click"
}
```

`by` is the direction in which the part travels: here 36 down, then 8 to the front. The player calculates the start. Write the real
length of the push, also if it is only 3 mm. If the push is difficult to see, give this leg a `view` that is near.

### Screw in

```json
{ "what": "screw", "end": "screw", "legs": [
  { "by": [0, 25, 0], "do": "insert" },
  { "by": [0, 20, 0], "turn": { "axis": [0, -1, 0], "degrees": -1080, "at": [0, 0, 22] }, "do": "turn", "seconds": 2.5 }
] }
```

- `axis` points out of the head of the screw, to the reader. A usual screw then has negative `degrees`.
- `at` is a point in the middle of the screw.
- Three turns are sufficient.

### Turn

The player draws the arrow and says the direction and the angle. Thus the sign of `degrees` and the axis must be correct. Look
along the axis, not from its side. Say it in the text too: "Turn it clockwise until it clicks."

Push a hook in, then turn it a quarter (a bayonet):

```json
{ "what": "hook", "end": "click", "legs": [
  { "by": [0, 50, 0], "do": "insert" },
  { "turn": { "axis": [0, 1, 0], "degrees": -90, "at": [0, 0, 0] }, "do": "turn" }
] }
```

The PDF shows only the first arrow of a movement with several legs. The text must say the others.

### Many equal parts

Eight screws, four in front and four at the back. The first one is seen from near, then there are two calm views:

```json
{ "what": "screw 1", "from": [0, -40, 0], "end": "screw",
  "view": { "turn": 30, "tilt": 18, "on": ["screw 1"], "zoom": 0.4 },
  "again": [
    { "what": "screw 2", "from": [0, -40, 0], "view": { "turn": 30, "tilt": 18 } },
    "screw 3", "screw 4",
    { "what": "screw 5", "from": [0, 40, 0], "view": { "turn": 150, "tilt": 18 } },
    { "what": "screw 6", "from": [0, 40, 0] }, { "what": "screw 7", "from": [0, 40, 0] }, { "what": "screw 8", "from": [0, 40, 0] }
  ] }
```

- The first part is shown slowly, the others quickly and with a count.
- Sort them as a hand does: all of one side, then all of the other side.
- Do not write a `view` for each part. The camera would never rest.
- If a part that waits hides the holes, bring that part in the next step.

### The same subassembly several times

Three equal wheels, each made of a wheel, a strip and a cap. Show **one** from beginning to end, with all its details. Then one step brings in
the others, finished:

```
{ "title": "Build two more wheels",
  "text": "Do the same with the other two wheels: first the strip, then the cap. You need three in total.",
  "moves": [{ "what": "wheel 2", "from": [0, -90, 0], "again": ["wheel 3"] }] }
```

- `wheel 2` and `wheel 3` are `groups` with all their parts. They slide in as finished pieces, so the reader sees how many there must be.
- Say the number in the title or the text. With several sizes, write the step `for` each number.
- Do not play the movements of the first one again, also not faster or side by side.
- What is **different** about the others is a step of its own, or a note: a mirrored side, a different screw.
- Do this for two or more. If the second one is mirrored and easy to do wrong, show it too.

### Mirrored parts

Write one side in `what` and the other side in `with`. Do not make one group of both: then they have only one arrow.

### Glue

The picture and the text must say the same. There are three ways:

- **The whole face**: `"end": "glue"` alone, where two flat faces meet. The player finds the face. Text: "Spread a thin film of glue."
- **Drops**: `at` names their places. Text: "Put a drop of glue into each hole."
- **A line**: `line` names its points, for a long edge or a ring.

```json
{ "what": "badge", "from": [0, -30, 0], "end": "glue", "glue": { "on": "badge", "hold": 30 } }
```

`on` is the part that gets the glue, here the badge itself. `hold` is in seconds; write it only if the glue needs it. A part that is bent first
and then glued needs more than one movement: bend it without glue, lift it off, glue it on
([step 2 of the tipper truck](examples/tipper-truck/guide.json)).

### Cut out

Use `cut` where the reader cuts a part to its shape: foam along a template, a strip to its length. Do not use it for a part that comes in its
finished shape.

**The model** needs the piece and the waste as two parts:

- Both are in the place where they touch: the waste is the sheet with a hole that has the shape of the piece.
- They have the same thickness and the same `color`. A gap of up to 0.5 mm is allowed; none is better.
- A group of both is the sheet, with the name that the reader knows: "Felt sheet". Things that you buy have `"kind": "bought"`.
- A template lies on the sheet, exactly over the piece. It is not part of the group, and it has `"optional": true`, because it ends beside the product.

**The step** has four movements: the sheet comes, the template comes down, the waste is cut off, the template is lifted off and laid down.

```json
{ "what": "offcut", "cut": true, "path": [[0, 0, 0], [0, 0, 40]] }
```

Name the knife in `supplies`. The text says along what to cut: "Cut along the edge of the template, all the way round."
All keys: [Cut](FORMAT.md#cut).

### A part that bends

Show that it bends. The files hold it in its finished shape. `bend` says along which line it lies there, and which shapes it had
before. Take the line and its radius from the source. For a roller, the line starts at the end that goes in first, and the way in is a
second line with the real slant; if not, it goes through the wall. A flat line has the same length as the finished line.
Do not list shapes between flat and finished: the part stops at each. Give the bend `seconds`, about 3 for a strip that goes all the way round.

### Wires

A wire goes from pin to pin and needs no model:

```json
{ "wire": { "from": "esp32.3V3", "to": "bme280.VIN", "color": "red" } }
```

- **First give the parts their `pins`**, one entry for each row (FORMAT.md, "Wires"). Write the names as they are printed on the board, and name
  every pin of the row. Take the order from the pinout of the maker and the place from the model.
- One wire is one movement. Put two to four in a step: first power, then data.
- Put the boards in before the wires. Close the case after them.
- Say in a `warning` what must be off or unplugged.
- **The command and the player do not check the circuit.** Compare every wire with the documents of the maker, voltages too. Tell the owner
  what you could not verify.
- Leave `view` out: the camera finds a side from which both pins are seen. If you write a `view`, look at the result.

### Bricks and tiles

With building bricks, tiles or a mosaic, the reader asks only where each one goes. Write such a guide like the printed instructions of a
brick set ([brick house](examples/brick-house/guide.json)), with `"outline": "new"` in the guide:

```json
{ "what": "Brick 5", "from": [0, 0, 20], "with": [{ "what": "Brick 6", "from": [0, 0, 20] }, { "what": "Brick 7", "from": [0, 0, 20] }] }
```

- All new parts of a step come together, from a short distance above. The outline shows which ones are new.
- A part that sits on another new part comes in a second movement, and starts higher.
- Write 2 to 8 parts for each step, in one to three movements. Keep the camera until it cannot see the new parts.
- Do not use `outline` where the movement matters: a part that turns, clicks or goes in from one side, screws, glue.

## Camera

- **Look at the side from which the part comes**, a little from above: `tilt` 15 to 30. The reader cannot see a movement that goes straight to the
  camera. Look at it from 30 to 60 degrees beside it.
- **Keep the camera.** A step without a `view` does not change it. Change it only when the joint is on a different side.
- **Go near** for a short push or a small part: `"view": { "turn": 60, "tilt": 15, "on": ["lid"] }` on a movement or a leg. Name in `on` what
  the reader needs to recognise the place. Give the next step its own `view`, or the camera stays near.
- **`through`** shows what happens inside. Name only the part that is in the way, and only in that step.

## Words

- **Title**: what the reader does, in two to five words. "Put the lid on", not "Step 5" or "Lid assembly".
- **Text**: one to three short sentences to the reader: "Slide the lid in from the back until it clicks." Say from where, how far, and how
  they see that it is correct. Do not describe the picture. Do not repeat the title.
- **Notes**: what is easy to do wrong, and why. One thing for each note, at most two notes. `warning` is for what breaks or
  cannot be undone.
- **Marks**: a few words at a place on a part: "This side up". One or two for each step. `at` is a point in the finished product.
- One thing has one name in the whole guide, the name in the list of parts. Do not write part numbers, file names or jargon.
- With several languages, write every text in all of them, as a native speaker says it. `check` finds a missing one.

## Sizes, choices and chapters

Most guides need none of these. FORMAT.md has the keys and a complete example of each.

- **Several sizes** are one guide with `variants`. Give each place that moves with the size a name in `points`. Run `check` and `look`
  for each size: `--variant <name>`.
- **A choice for the reader**, such as screws or adhesive strips, is an entry in `choices`:

  ```
  "choices": [{ "title": "How do you put it on the wall?", "ways": [
    { "name": "screws", "title": "Screws", "text": "They hold more.", "parts": ["Screw 1", "Screw 2"] },
    { "name": "strips", "title": "Adhesive strips", "text": "No holes.", "parts": ["Strip 1", "Strip 2"] }] }]
  ```

  Ask only what changes the work. The first way is the usual one. If a step of one way also moves parts that all readers have, write `for` on
  it. Look at each way: `--choose strips`.
- **Chapters** are for a guide with more than about 30 steps. The step that begins a chapter names it:

  ```
  "chapter": { "title": "The boat", "text": "You build it on its own.", "makes": "boat" }
  ```

  A chapter has 5 to 20 steps and ends with something to look at. Its title names that thing: "The boat", not "Build the boat". `makes`
  names a group that is built on its own. Put the step that moves this group to its place in the same chapter.
- **Optional parts**, of which the reader uses only some, get one step before their place is closed. `set` puts them beside the product, and a `path`
  shows each one in and out again: `[beside, above, [0, 0, 0], above, beside]`. A `mark` says when to use it. If one does not fit the product as shown, write
  `"optional": true` on the part.

## Before it is done

Look at the pictures from `look`, one step after the other:

- [ ] The titles alone tell the whole work, and the first page says which size is built.
- [ ] On the first page every part lies as the reader has it in front of them, a printed one as it was printed.
- [ ] Nothing is explained twice. Equal subassemblies are built once, then come in finished.
- [ ] Every new part comes in with a movement, the base too, and the text says which part to take.
- [ ] At the beginning and at the end of each step, everything lies on the floor or on something.
- [ ] At the beginning, every part is seen whole. Nothing is inside another part.
- [ ] No part goes through solid material, or through a part that waits. `check` does not find all of these.
- [ ] One thing moves at a time, two only where both hands do it.
- [ ] Every stage of the real movement is there: first in, then forward.
- [ ] The arrow points where the hand pushes, and a turn goes in the correct direction.
- [ ] The joint is on the side that the camera sees, and near enough.
- [ ] `click`, `glue` and `screw` are where they really happen, and nowhere else.
- [ ] The glue is on the correct face of the correct part, and nothing hides it.
- [ ] Before a cut the sheet is one piece, on the first page too. The line runs where the knife goes, and the knife is in `supplies`.
- [ ] Every wire ends at the pin that its name says, and the names are the ones on the board.
- [ ] Text, picture and part names say the same.
- [ ] The last picture shows the finished product from its best side, with everything in its place.
- [ ] With choices: you looked at every way, and each one has all its steps.
- [ ] With chapters: `look --chapter 2 --step 0` shows all its parts, and `--step end` shows what was built.
- [ ] `check` prints no `✖` and no `!`.
