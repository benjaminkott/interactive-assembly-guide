# Changelog

What changed for people who use the package, newest first. An alpha version can still change the format and the commands.

## Unreleased

- A part goes to its place in one flowing movement. Between two stages it no longer stops, and it goes round the corners of its way. The last
  stage stays straight. A movement with stages is a little shorter than before. Bends still stop at each shape.
- Where a part first turns and then goes straight on, it keeps its pace and slows down between the two. The pace jumped there.
- What is turned over on the table is taken up for it, turned and laid down in one movement. It went through the table before, or hovered
  over its shadow.
- A guide no longer stops with an error when an arrow loses its place while the camera moves.
- New command `motion`: it writes the guide as an animated `.glb` for Blender, or as data for a script. See
  [A guide in Blender or another 3D program](docs/motion.md).
- Parts that stand at a slant in the product lie on the floor, on the first page and in the steps. They hovered over their shadows.
- Browser tabs show the guide mark on a transparent background. It adapts to light and dark themes.

- Bambu Studio: in a guide with choices the overall preview shows the first way of each choice, with the parts of the other ways
  behind it. They were all inside each other. Round a step only the parts of its own way are seen.
- Bambu Studio: parts of the same name that belong to different ways are called after their way, "Insert Duo", and no longer "Insert 2".
- Bambu Studio: while a step plays in a large window, a label no longer starts on top of the instruction text.

## 0.1.0-alpha.9

- New for programs that draw a guide by themselves: `poses.js` says which parts there are and where each one is at any moment of a step,
  also for parts that bend. It needs three.js, but neither the player nor a browser. See
  [Draw a guide in your own program](docs/embedding.md#draw-a-guide-in-your-own-program).
- The player shows the same model of a 3MF as `check` reads, also when the file holds several models or its main model has an unusual
  name or place. Some of these files did not open, or showed another model.
- The player keeps the parts of a 3MF apart when objects in several of its models have the same number. It drew one in place of the
  other, and `check` did not say so.
- Mirrored parts of a GLB or 3MF are no longer drawn inside out. A GLB that keeps its positions between other values or as whole
  numbers (`KHR_mesh_quantization`) is drawn in its true shape, size and place.
- Editor: what you type stays in its field until the guide has it. A text in two languages no longer jumps to the other one when you
  empty it, and no letters vanish from names or guide.json while the page is drawn again. “Undo” in a name is the field's own.
- Editor: “Save” first takes over what you typed in guide.json. Text that cannot be read is not called saved, and it waits in its step
  while you look at another one. Windows line ends stay as they are.
- In the visual editor a part that goes to another step stays in the sizes and choices that its movement, its step and its chapter
  are for, and takes its cut along. Where that is not possible the editor says why. "Turn like a screw" and "Cut it off first" can
  always be switched off without losing a word or a camera, and a changed movement keeps the keys of other tools, which begin with `x-`.
- Editor: "Turn like a screw" keeps the word, the camera, the time and the keys of other tools when you switch it on. They stay with the
  way to the hole, for equal parts too. Switched off again, the two stages become the one they were, and the start does not shift.
- Editor: when another program changes the guide while you drag the start or a stop of a movement, the editor lets go of it. The
  movement no longer lands on another part.
- Editor: a model made from a STEP file is saved with the guide also after “Keep my changes”, and stays usable after a download.
- Editor: steps, picture and text stay together while model files load. A change you make meanwhile is kept. If a file is missing,
  for example after “Undo”, the editor says so and leaves the guide as it is.
- Editor: a folder that cannot be opened is named, also while another guide is open. “Save” replaces a guide.json that the editor
  cannot read.
- A part that bends rolls round at an even pace. It no longer starts slowly and rushes through the middle.
- A band that closes to a ring keeps its shape at both ends. Points beside the joint went with the wrong end and were pulled out of
  the band.
- New drafts start each assembly with its base in place. The first step lists the base and shows only the parts that go onto it moving.
- STEP parts with no reference direction now keep their intended orientation instead of turning a quarter turn on import.
- `check` no longer warns of a second plug when several wires come out of one `fixed` pin, as at a cable harness. Nothing is plugged in
  there. Two plugs on one pin are still named.
- `check` points out when `set` and the first movement of the same part or group give different starting positions.
- `new` can suggest inserting a lug sideways and turning it a quarter turn, as on the shelf hook. Check the fit and direction on the parts.
- When looking for a quarter turn, `new` skips distant parts and reuses the same view of the fixed parts at every angle.
- The installed package includes the README images, changelog and contribution guide.
- When a draft moves a part through another, `new` points to the step and move to correct. The warning in the guide names both parts.
- A command no longer writes over the files of the guide it reads, such as `build guide --out .` beside the folder `guide`. It stops
  before it writes anything.
- Model files with an ending in capitals, such as `plate.STL`, work in every command, not only in `check`.
- `new` drafts a guide when a part is perfectly flat. It crashed before.
- `new` names a file that a guide cannot use, such as `Plate #2.stl`, and suggests another name. Before, it wrote a guide that `check`
  refused.
- `sheet` leaves room for the chapters when it checks the length of `--link`. A very long address made it crash on a guide with chapters.
- TypeScript projects can import the player in strict mode without installing the types for three.js separately.
- The package includes all four model files for the shelf hook. You can try the commands with it before making your own guide.
- A part that a group names twice, itself and through another group, moves once with it. It went twice as far, or turned twice.
- A reader of `de-DE` sees a text that is given in `de-AT`. The controls were German already, but the text was English.
- `check` names the step and movement of a `bend` whose lines are all straight, do not lie in one plane or have no length. A line without
  length stopped the player with an error that said nothing.
- A size can give a part a `file` in place of its `box`, or a `box` in place of its `file`. The box was shown in both cases.
- `check` no longer misses a language in parts and groups that are called `text`, `name`, `title` or `intro`.
- `bambu` puts each part where the 3MF of the model places it. Before, it ignored the places in the file, so parts could end up in one
  spot. It also reads objects put together from others, takes an object twice that is laid out twice, and leaves out what is not laid out.
- `check` looks at the movements of a guide whose 3MF places its objects or puts them together from others. It skipped them before.
- `check`, `new` and `bambu` read a 3MF whose main model has another name than `3dmodel.model`, and one with attributes in single quotes.
- A part that is cut off stays whenever a later step names it, also in `set`, `through`, a mark, a view, the glue or at the end of a wire.
  It was gone unless a later step showed or moved it.
- An option that a command does not take is an error, such as `check guide --varient 5x5` or `sheet guide --step 1`. It was passed over
  without a word, and the command did something else. So is a missing value, or a second folder. `--help` works after every command.
- A port in use, a missing file, an empty or cut-off model file or an impossible `--size` is told in one sentence. The command crashed
  before, or `check` passed the guide. A video has from 16 to 8192 pixels a side.
- The player draws again after the browser has taken its picture away, for instance on a page with very many players. One that is
  removed right after it was added or changed no longer goes on in the background.
- A new `lang` changes the words in the picture at once, also while the guide is paused.
- In Firefox the picture no longer vanishes when a page switches `bare` on while the guide is shown.
- An address that leads from a question back to the page before it opens that page.
- In a browser that cannot show 3D the player says so in the reader's language and shows the whole guide as text, with its choices, parts
  and steps. Before, there was only an error in English.

## 0.1.0-alpha.8

- The bought parts of the examples are drawn to the sizes that are sold, and the holes fit them: chipboard screws, a wall plug, dowels,
  furniture screws, cams and M4 screws. The weather sensor has true boards, an ESP32 with 2 x 15 pins and a BME280 with four, a true
  USB-C plug and a case that fits them. The coat rail is of metal now, with tapped holes.
- The small picture of a screw shows the end the tool goes into, and a part with `down` is not seen from the side it lies on. Equal
  parts have the same colour from whichever side they are seen.
- `new` also knows a thumb screw with a wide, flat head by its shape, if its thread is modelled, and lets a thread cut into the wood.
- The soft light in the picture comes from above, no longer from the back: the front of a model is brighter, its underside a little
  darker.
- On a phone the title of a step is a little smaller.

## 0.1.0-alpha.7

- On the first page the parts lie on their largest flat side, as they come off a printer: a wheel on its face, not on its
  round edge. `down` on a part or a group says it where another side is right. [How it works](FORMAT.md#the-side-a-part-lies-on)
- The parts on the first page are in the order of the steps, from the back left to the front right. Equal parts are together
  in straight rows.
- The model follows the pointer at once when you turn it, also on a slow computer, where it lagged far behind before. Turning
  also takes less work.
- The model can be moved too: with the right or the middle mouse button, with Shift and the left one, with two fingers, or
  with Shift and the arrow keys. `0` brings back the view of the step.
- The ring that shows that the model has the focus is round at the corners and closed at the bottom. It appears for the
  keyboard only, not after a click.
- The small picture of a part shows the same side in the light and in the dark look, and more screws show the hole for the tool.
- [How to write a guide](AUTHORING.md#a-sequence-that-is-easy-to-follow) says how to tell the work well: what comes first, what to
  show once only, and where to take time.
- The screws of the shelf hook and of the coat rail have a real thread and a hole for the tool, and the USB cable of the
  weather sensor has a real USB-C plug that fits the socket on its board.
- The screws of the key rail, the side table, the footstool and the cabinet light look real too, in the sizes they are sold in. So do
  the wall plugs, the cams and their bolts, and the cams stand upright on the first page.
- `new` also knows a screw whose thread is really modelled, not only one drawn as a smooth rod.
- The editor no longer says that a real screw or wall plug is blocked by what holds it: a thread cuts in, ribs squeeze in, and a wall
  needs no hole in the model.
- A step can show how something is cut out or cut off: `cut` on the waste draws the line with a knife, and until then piece and
  waste are one sheet. [How it works](FORMAT.md#cut)
- The editor can do this too: “Cut it off first” at the movement of a part that has an edge in common with another one.

## 0.1.0-alpha.6

- The title, the line of steps and the controls of the player are now at the bottom of the picture. The slider for the
  movement is in the line, at the current step.
- A switch "Guide | All steps" shows a list of every step; a click on a row goes there. The download button is beside it.
- The whole player works by keys, and a screen reader hears each page once. Home and End no longer turn to the first and
  the last page, but go through the list. [All keys](docs/player.md#keys)
- Words at the model are no longer cut off or written over each other, and cover less of the model.
- The pictures of a question show each way whole, for as long as it moves.
- The arrow for a turn goes round the part in a wider bow, so that a small screw stays in sight.
- `check` no longer stops with an error when the model files of a later size are not there. It says that it did not look at them.

## 0.1.0-alpha.5

- The player has a download button in its title bar, on every page, instead of buttons far down on the first one.
- `exports="pdf"` and `exports="video"` offer only that one.
- The video begins with the finished product and the name of the guide; then the product comes apart into its parts.
  `--no-opening` leaves this out.
- "Powered by Interactive Assembly Guide" stands at the start and at the end of the video. `--no-brand` leaves it out.

## 0.1.0-alpha.4

- Each pose of a `path` can turn about an axis of its own. A player older than 0.1.0-alpha.4 does not open such a guide.
- The video is ready for YouTube, Shorts and Instagram: 1920x1080 instead of 1280x720, and `--size tall`, `portrait` and
  `square`. Words and arrows are as large in every size, each picture is shown for the same time, and nothing that moves is
  cut off. `tall` keeps clear of the buttons of the apps.
- `film --pieces` writes one file for each step, and `--no-bar` leaves out the title bar, for a video of your own.
- The video button of the player asks for the shape: wide or tall.

## 0.1.0-alpha.3

The first public version: the format, the player, the command with its checks, PDF and video, and the converter to Bambu
Studio.
