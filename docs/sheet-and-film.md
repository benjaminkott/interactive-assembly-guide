# PDF and video

The same guide as a PDF to print, as a video, and as a text with pictures. Use them where a page cannot show the player.

```sh
npx assembly-guide sheet guide --out guide.pdf      # A4 to print; .html is possible too
npx assembly-guide film guide --out guide.mp4       # .webm is possible too
npx assembly-guide markdown guide --out guide.md    # a text with pictures
```

These commands need Chrome and `playwright-core`, see [Install](get-started.md#install). They draw without a graphics card, so a video of a large model
can take many minutes. `--lang de` selects the language.

## The PDF

- The first page has all parts and a list to tick off. Then each step has a picture for the beginning of each movement, with its arrow, and one for its end.
- A step with glue has a picture that shows where the glue goes, and a cut has one with the whole line.
- A movement in several stages has one picture, with the arrow of its first stage. The text must say the others.
- Equal parts have all their arrows in one picture, with their number: "12 ×".
- With [choices](../FORMAT.md#choices), the PDF shows all ways, A and B side by side. A way that the reader can leave out is marked "Optional".
- With [chapters](../FORMAT.md#chapters), it begins with a list of them. Each chapter starts on a new page with its parts. `--chapter 2` makes a
  PDF of one chapter.
- The last picture is the finished product.

The typeface is Inter for Latin letters. Other letters use the fonts of your computer.

### A QR code on the PDF

```sh
npx assembly-guide sheet guide --out guide.pdf --link https://example.com/side-table/
```

The first page then has a QR code that opens this address, and each chapter has one that opens the guide there. Put the guide on the web
first: the folder from `build`, or your own page with the player. No service is used to draw the code.

Add `#step-3` to an address to open a step. This works on the pages from `build`, and where the player has the attribute `hash`.

## The video

- The video begins with the finished product beside the name of the guide. It turns a little, then it comes apart into its parts.
- Then the video plays all steps. A bar shows the step, such as "3 / 8", and its title.
- At the end the parts come together and the product turns once.
- `--size` sets the shape: `wide` (1920x1080, without the option too), `tall`, `portrait`, `square`, or numbers such as `1280x720`. Odd numbers are rounded
  down to even ones: `321x181` makes 320x180.
- At the start and at the end, a small line says "Powered by Interactive Assembly Guide".
- `--no-opening` begins with the parts, `--no-brand` leaves out the small line, `--no-bar` leaves out the title bar.
- `--step 3` makes a video of one step, `--step end` of the end, `--chapter 2` of one chapter.
- With choices, the video shows one way. `--choose strips` selects it.
- `--pieces` makes one file of each page.
- Everything that moves is in the picture. Where a view of the guide is too close for the shape, the camera of the video stands further off.

### For YouTube, Shorts and Instagram

```sh
npx assembly-guide film guide --out table.mp4                         # YouTube
npx assembly-guide film guide --out table-short.mp4 --size tall       # Shorts, Reels, TikTok
npx assembly-guide film guide --out table-post.mp4 --size portrait    # the Instagram feed
```

You can upload the `.mp4` file as it is.

| `--size` | pixels | for |
|---|---|---|
| `wide` | 1920x1080 | YouTube, a web page |
| `tall` | 1080x1920 | YouTube Shorts, Instagram Reels, TikTok |
| `portrait` | 1080x1350 | the Instagram feed |
| `square` | 1080x1080 | the Instagram feed |

- A Short is [at most three minutes long](https://support.google.com/youtube/answer/15424877). For a longer guide use `--chapter`, `--step`
  or `--pieces`.
- The video has no sound. Add music or your voice in the app or in a video editor.
- In `tall`, the apps put their buttons and texts over the edges of the video. The title bar, the labels and the model stay clear of
  them, so the video looks empty at the top and at the bottom. `--size 1080x1920` uses the whole picture.
- The free edges are those of [Google's template for Shorts](https://support.google.com/google-ads/answer/13547298) and of
  [Meta's guide for Reels](https://www.facebook.com/business/ads-guide/update/video/instagram-reels), both for advertisements.

### Pieces for your own video

```sh
npx assembly-guide film guide --out pieces/table.mp4 --pieces --no-bar
```

This writes one file for each page into the folder `pieces`:

```
pieces/table-00-overview.mp4
pieces/table-01-dowels-into-the-rails.mp4
pieces/table-02-join-rails-and-legs.mp4
…
pieces/table-12-finished.mp4
```

The files are in the order of the guide, so a video editor sorts them correctly. `--no-bar` leaves room for your own title.
With `--step` or `--chapter`, you get only these pieces.

Pieces have no opening and no line "Powered by". You can add them:

- `--opening` puts the opening at the start of the first piece, the overview. The other pieces stay as they are.
- `--brand` puts the line on the piece of the last page, and in the opening if you use `--opening` too.

## The text

`markdown` writes a text for a model page on Printables or MakerWorld, for a README or for a wiki.

- The file has the title, the parts, the tools, and the numbered steps with their texts and notes. It contains no HTML.
- The folder `guide-pictures` beside it has a picture of the parts, of each step and of the finished product. Keep the folder beside the file, or
  upload the pictures where you put the text.
- `--no-pictures` writes the text only.

## Let the reader make them

With the attribute `exports`, the player has a download button beside the switch "Guide | All steps", on every page. With `bare` there are no controls, so there is no button:

```html
<assembly-guide src="guide/guide.json" exports></assembly-guide>
```

The reader takes the guide on paper or as a PDF, as a wide video for YouTube, or as a tall one for Shorts and Reels. In a guide with chapters
they can take one chapter alone. You decide what is offered:

| | |
|---|---|
| `exports` | everything |
| `exports="pdf"` | paper and PDF, no video |
| `exports="video"` | videos, no PDF |
| no `exports` | no button |

The browser of the reader makes the files; nothing is uploaded.

The video needs a page with `https://`, or one on your own computer (`http://localhost`). A browser that cannot make videos does not
offer them; with `exports="video"` there is then no button. The player first tries a video of 1080 pixels on the shorter side, then one of 720. If neither works, it says so.
