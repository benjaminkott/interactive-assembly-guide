# PDF and video

The same guide as a PDF to print, as a video, and as a text with pictures. Use them where a page cannot show the player.

```sh
assembly-guide sheet    <folder> --out guide.pdf    # A4 to print; .html is possible too
assembly-guide film     <folder> --out guide.mp4    # .webm is possible too
assembly-guide markdown <folder> --out guide.md     # a text with pictures
```

These commands need Chrome and `playwright-core`, see [Install](get-started.md#install). They draw without a graphics card, so a video of a large model
can take many minutes. `--lang de` selects the language.

## The PDF

- The first page has all parts and a list to tick off. Then each step has a picture for the beginning of each movement, with its arrow, and one for its end.
- A step with glue has a picture that shows where the glue goes.
- A movement in several stages has one picture, with the arrow of its first stage. The text must say the others.
- Equal parts have all their arrows in one picture, with their number: "12 ×".
- With [choices](../FORMAT.md#choices), the PDF shows all ways, A and B side by side. A way that the reader can leave out is marked "Optional".
- With [chapters](../FORMAT.md#chapters), it begins with a list of them. Each chapter starts on a new page with its parts. `--chapter 2` makes a
  PDF of one chapter.
- The last picture is the finished product.

The typeface is Inter for Latin letters. Other letters use the fonts of your computer.

### A QR code on the PDF

```sh
assembly-guide sheet <folder> --out guide.pdf --link https://example.com/side-table/
```

The first page then has a QR code that opens this address, and each chapter has one that opens the guide there. Put the guide on the web
first: the folder from `build`, or your own page with the player. No service is used to draw the code.

Add `#step-3` to an address to open a step. This works on the pages from `build`, and where the player has the attribute `hash`.

## The video

- The video plays all steps. A bar shows the step, such as "3 / 8", and its title.
- At the end the parts come together and the product turns once.
- `--size 1080x1080` sets the width and height.
- `--step 3` makes a video of one step, `--step end` of the end, `--chapter 2` of one chapter.
- With choices, the video shows one way. `--choose strips` selects it.

## The text

`markdown` writes a text for a model page on Printables or MakerWorld, for a README or for a wiki.

- The file has the title, the parts, the tools, and the numbered steps with their texts and notes. It contains no HTML.
- The folder `guide-pictures` beside it has a picture of the parts, of each step and of the finished product. Keep the folder beside the file, or
  upload the pictures where you put the text.
- `--no-pictures` writes the text only.

## Let the reader make them

With the attribute `exports`, the player has two buttons on the first page, to print the guide and to save it as a video:

```html
<assembly-guide src="guide/guide.json" exports></assembly-guide>
```

The browser of the reader makes both files; nothing is uploaded. The video button needs an `https://` page and a browser that can encode
videos.
