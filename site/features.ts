/**
 * The features of the player, in the order of the menu: a name, one line, and where to read about it. A feature with a file
 * in site/features/, such as wires.html, has a page of its own; that page is in the menu, in the footer and on the start
 * page. `docs` is where the start page links as long as there is no page, `more`
 * the links at the end of the page.
 */
export interface Feature {
  id: string;
  name: string;
  line: string;
  /** What the links at the end are about, where that is not the name. */
  about?: string;
  docs?: string;
  more: [label: string, href: string][];
}
export const FEATURES: Feature[] = [
  {
    id: "prepare",
    name: "Prepare your model",
    line: "What your model files must contain.",
    about: "model files",
    more: [
      ["Install, files and parts", "get-started-details.html"],
      ["Names in a model file", "format.html#names-in-a-model-file"],
      ["Example: shelf hook, from STL files", "example-shelf-hook.html"],
    ],
  },
  {
    id: "movements",
    name: "Movements",
    line: "Push, turn and click parts into place.",
    more: [
      ["Prepare your model", "prepare.html"],
      ["All keys for movements", "format-movements.html"],
      ["Example: shelf hook", "example-shelf-hook.html"],
    ],
  },
  {
    id: "screws",
    name: "Screws",
    line: "Turn screws in, one or many.",
    more: [
      ["Prepare your model", "prepare.html"],
      ["How to write a screw", "authoring-movements.html#screw-in"],
      ["Example: shelf hook", "example-shelf-hook.html"],
    ],
  },
  {
    id: "glue",
    name: "Glue",
    line: "Show where the glue goes before the part.",
    more: [
      ["Prepare your model", "prepare.html"],
      ["All keys for glue", "format-movements.html#glue"],
      ["Example: side table", "example-side-table.html"],
    ],
  },
  {
    id: "wires",
    name: "Wires",
    line: "Connect two pins with a wire.",
    more: [
      ["Prepare your model", "prepare.html"],
      ["All keys for wires", "format-wires.html"],
      ["Example: weather sensor", "example-esp32-sensor.html"],
    ],
  },
  {
    id: "bending",
    name: "Bending parts",
    line: "Bend a flat part around an edge.",
    more: [
      ["Prepare your model", "prepare.html"],
      ["All keys for a bend", "format-movements.html#a-part-that-bends"],
      ["Example: tipper truck", "example-tipper-truck.html"],
    ],
  },
  {
    id: "cutting",
    name: "Cutting",
    line: "Cut a piece out of a sheet or to length.",
    more: [
      ["Prepare your model", "prepare.html"],
      ["All keys for a cut", "format-movements.html#cut"],
      ["How to write a cut", "authoring-movements.html#cut-out"],
    ],
  },
  {
    id: "choices",
    name: "Choices and sizes",
    line: "One guide for different parts and sizes.",
    more: [
      ["All keys for choices", "format-sizes.html#choices"],
      ["All keys for sizes", "format-sizes.html#sizes"],
      ["Example: key rail", "example-key-rail.html"],
    ],
  },
  {
    id: "chapters",
    name: "Chapters",
    line: "Divide a long guide into sections.",
    more: [
      ["All keys for chapters", "format-chapters.html#chapters"],
      ["Example: toy harbour", "example-toy-harbour.html"],
      ["Example: brick house", "example-brick-house.html"],
    ],
  },
  {
    id: "print",
    name: "PDF and video",
    line: "Make a PDF or a video from the guide.",
    more: [
      ["All about PDF and video", "sheet-and-film.html"],
      ["Example: shelf hook", "example-shelf-hook.html"],
    ],
  },
];
