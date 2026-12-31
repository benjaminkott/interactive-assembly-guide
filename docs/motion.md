# A guide in Blender or another 3D program

```sh
npx assembly-guide motion guide --out guide.glb
```

This writes the whole guide as one animated file. You open it in Blender and give it your own light and materials.

## Open it in Blender

1. Set the frame rate of the scene to 30, or to your `--fps`. Do this before you import the file.
2. Choose File > Import > glTF 2.0 and select `guide.glb`.
3. Set the end of the scene to the last frame. The command says how many frames there are.
4. Select the object `Camera` and choose View > Cameras > Set Active Object as Camera.

Every part is an object with its name from the guide, its colour and its true size. The camera moves as in the player.
A part that bends has shape keys.

Some things are different from the player, because a `.glb` cannot say them:

- Parts appear and disappear at once. They do not fade.
- Parts that are see-through in the player are solid.
- The texts, the labels and the times of the steps are not in the file.
- In `--size tall` the model is in the middle of the picture. It does not stay clear of the edges where the apps have their buttons.

Glue, cables and the knife of a cut are not in the file yet. The command says so if the guide has them.

## The same as data for a script

```sh
npx assembly-guide motion guide --out motion
```

If `--out` is a folder, you get all of it as data, also what a `.glb` cannot say. This writes two files into the folder `motion`:

- `motion.json` has the pages with their texts, the parts, and where to find the numbers.
- `motion.bin` has the numbers: the meshes, the movements and the camera.

The command needs Chrome and `playwright-core`, see [Install](get-started.md#install). Glue, cables and the
knife of a cut are not in these files either.

## Options

- `--fps 25` sets the pictures per second, from 1 to 240. Without it, there are 30.
- `--size tall` sets the shape of the picture that the camera is for. It takes the same values [as for a video](sheet-and-film.md#for-youtube-shorts-and-instagram).
- `--variant`, `--choose`, `--chapter`, `--step` and `--lang` work [as for a video](command.md#options).

## motion.json

| key | |
|---|---|
| `format`, `version` | `"assembly-guide-motion"` and `1` |
| `title`, `text`, `language` | what the guide is called, its first text, and the language of all texts |
| `choices` | the ways that are shown |
| `unit`, `up` | `"mm"` and `"z"` |
| `fps`, `frames` | pictures per second, and how many there are. The first frame is 0 |
| `size` | `width` and `height` of the picture in pixels |
| `binary` | the name of the file with the numbers |
| `camera` | [keys](#numbers-and-keys) with 12 numbers, see [The camera](#the-camera) |
| `groups` | each group of the guide with its parts |
| `parts` | see [Parts](#parts) |
| `pages` | see [Pages](#pages) |
| `missing` | what the guide has and the files do not: `"glue"`, `"cables"`, `"cuts"` |

## Numbers and keys

A block of numbers is written like this:

```json
{ "at": 1200, "length": 36, "type": "f32" }
```

It begins at byte 1200 of `motion.bin` and has 36 numbers. Each number has four bytes, little-endian: `f32` is a float, `u32` and `i32`
are whole numbers.

What changes has keys: a block `frames` and a block `values`. A value counts from its frame until the frame of the next key. There is no
movement between two keys, because every picture in which something changes has its own key.

## Parts

Parts that no picture shows are not in the list.

| key | |
|---|---|
| `name`, `label` | the name in the guide, and the name that the reader sees |
| `kind` | `part`, `bought` (such as a screw) or `context` (not part of the product) |
| `color` | `"#rrggbb"` |
| `mesh` | `points` with three numbers each, `triangles` with three points each. The part stands in its place in the finished product |
| `matrix` | keys with 12 numbers: the upper three rows of a 4x4 matrix, row by row. It moves the part from its place in the finished product to where it is now. Groups are in it already |
| `opacity` | keys with one number: 0 is hidden, 1 is solid. The first key is at frame 0 |
| `shape` | only if the part changes its shape, see below |

The first key of `matrix` and `shape` is at the frame in which the part is seen first.

A part that bends has `shape`, and so has a part whose loose pieces lie apart on the table. `shapes` has `count` shapes one after the other,
each with as many points as `mesh`, in the same order. A value is the number of a shape, or -1 for the mesh itself. The matrix comes after the shape.

## The camera

The 12 numbers are:

1. three for where the camera is,
2. three for the point it looks at,
3. three for the direction that is up in the picture,
4. the angle from the lower to the upper edge of the picture, in degrees,
5. two for the shift, to the right and up. 0.1 is a tenth of the width or of the height.

The shift is not 0 where the model stays clear of the edges, as in `--size tall`. In Blender, `shift_x` and `shift_y` both count in the longer
side of the picture (with the sensor fit `AUTO`). So multiply the shift to the right by `width / max(width, height)`, and the shift up by
`height / max(width, height)`.

## Pages

| key | |
|---|---|
| `page` | the number of the page, 0 for the first one |
| `kind` | `overview`, `chapter`, `step`, `chapter-end` or `finish` |
| `number`, `chapter` | the number of the step that the reader sees, and the number of its chapter or `null` |
| `title`, `text`, `notes` | the texts. A note has `text`, and `warning` is true or false |
| `start`, `end` | the first frame and the last one. Each page stands still for a moment before the next one |
| `cut` | true if the picture jumps at the start of the page. You can fade there |
| `moves`, `parts` | the names that the guide moves here, and all parts these stand for |
| `through` | the parts that are see-through. Their `opacity` is below 1 |
| `moments` | what happens, for sounds and markers |
| `marks` | the labels that point at a part, such as "Notch" |

A mark has `on` (the name in the guide), `part` (the part it moves with), `at`, `text`, and `start` and `end`, the first and the last frame that
show it. `at` is its place in the finished product in millimetres. The `matrix` of the part brings it to where it is now.

A moment has `kind`, `start`, `end`, `what` (the name in the guide) and `parts`. `word` is there if the guide has its own word for it.

| `kind` | |
|---|---|
| `move`, `insert`, `push`, `pull`, `press`, `turn`, `lift`, `bend` | a part is on its way |
| `click`, `glue`, `screw`, `in-place` | the way ends, and how. `start` and `end` are the same frame |
| `apply-glue`, `cut`, `cable` | the time for what is not in the files yet |
| `together`, `added`, `round` | the last page: the product is complete, what shows it in use appears, the product turns once |
