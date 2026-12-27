# Bambu Studio

This is an extra for 3D printing. It writes your guide into a print file, as the assembly guide of Bambu Studio itself:

```sh
npx assembly-guide bambu guide --into print.3mf --out print-with-guide.3mf
```

You need Bambu Studio 2.8 or newer. Open the new file as a project and press **Overview**.

## Prepare the files

- `print.3mf` has the print plates and was saved by Bambu Studio. The plates do not change.
- The guide has a `model` with z up: the assembled product in the same size.
- The command finds each printed part on the plates by its shape. The names can be different.
- A part that the product has several times must be on the plates only once. The command says how many to print.
- The part on the plate must have its finished shape, without a brim in the model. A part that is printed flat and then bent needs a `bend` in the
  guide.

## What Bambu Studio shows

- The text of the step is above the picture; before the first step also the intro and the supplies. Warnings are below in red, tips in grey.
- A part that moves has an arrow and a word, such as "Push" or "Turn 90° clockwise". `glue`, `click` and `screw` have the signs that Bambu Studio has for
  them: Glue, Clip and Screw.
- A mark is a circle with its text.
- The notes stay beside the product on screens from about 1280 × 800 to 1920 × 1080. On a screen that is scaled to 150 % or more, long texts can
  break inside a word.
- While a step plays, Bambu Studio 2.9 draws the product in a fixed size, but moves the notes apart with the window. In a very
  large window an arrow can end a little below its place then. It is right again when the step stands still.

## What Bambu Studio cannot show

| in the guide | in Bambu Studio |
|---|---|
| bought parts and context parts | not in the picture; a line below names them |
| wires | not in the picture; the note names each one from pin to pin, with its colour |
| [a cut](../FORMAT.md#cut) | no line and no waste; a line below names the sheet. The text must say where to cut |
| a part that bends | flat, only in the step that bends it |
| [choices](../FORMAT.md#choices) | the steps of all ways, one after the other: "2 A (Screws): Put the plugs in". The overall preview shows the first way of each choice, with the parts of the other ways behind it. Parts with the same name are called after their way: "Insert Duo" |
| [chapters](../FORMAT.md#chapters) | no chapters; the name of the step has both numbers: "2.1 The boat: Put the cabin on the hull" |
| `through` | not transparent |
| `finish` | not there |

A printed object that is in no step is "Unassembled" in the list of parts. The command names each one. Give an optional part
[a step of its own](../AUTHORING.md#sizes-choices-and-chapters).

## Look at the file

Open the file in Bambu Studio and look at every step before you publish it.

## Use it as a function

`@bk2k/interactive-assembly-guide/bambu.js` has the function `bambuGuide(print, guide, model, language, files)`. `files` are the other model
files that the parts name. It needs three.js and no browser. It throws `NotThisProduct` if the model does not have a part of the guide, or if a printed
part is on no plate.

The result contains the file and:

| key | |
|---|---|
| `left` | the printed objects that are in no step |
| `copies` | `[{ name, count }]`: the objects that the product has more often than the plates, and how many it needs |
