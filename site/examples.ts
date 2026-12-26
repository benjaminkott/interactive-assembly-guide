/**
 * The examples of the site, in their order. `id` is the folder in examples/, the page is example-<id>.html and the picture
 * `finished-<id>` in site/media. `line` is the sentence on its card and below its title, `about` the text for search engines.
 * `shows` are the rows of its table: a feature of features.ts, what the reader sees, and the address of the page in the
 * player that shows it, "" for the first one. `open` is the step of guide.json that is open at the start, from 1 on.
 */
export interface Example {
  id: string;
  name: string;
  line: string;
  about: string;
  open: number;
  shows: [feature: string | [name: string, href: string], text: string, at: string][];
}
export const EXAMPLES: Example[] = [
  {
    id: "side-table",
    name: "Side table",
    line: "A small table with dowels, screws, cam locks and glue.",
    about: "A 3D assembly guide for a side table with a shelf: dowels, screws, cam locks and glue, in eleven steps.",
    open: 11,
    shows: [
      ["movements", "The dowels go in one after the other. The player counts them.", "step-1"],
      ["screws", "The Allen key screws turn into the legs.", "step-3"],
      ["movements", "Each cam turns a third of a turn and locks the joint.", "step-9"],
      ["glue", "The player shows four drops of glue. Then the top goes on.", "step-11"],
      ["print", "The first page has a button for the PDF and a button for the video.", ""],
    ],
  },
  {
    id: "key-rail",
    name: "Key rail",
    line: "A rail that holds keys on the wall. The reader selects screws or adhesive strips.",
    about: "A 3D assembly guide with choices: a key rail that goes on the wall with screws or with adhesive strips.",
    open: 3,
    shows: [
      ["movements", "The pegs go into the rail one after the other.", "step-1"],
      [
        "choices",
        "The reader selects screws or adhesive strips. The guide shows only the steps for this selection.",
        "step-2",
      ],
      ["choices", "The letter tray is optional. The reader can leave it out.", "step-3"],
      [
        ["The end", "format-chapters.html#the-end"],
        "After the last step, the player adds the keys and the letters.",
        "step-end",
      ],
    ],
  },
  {
    id: "toy-harbour",
    name: "Toy harbour",
    line: "A wooden toy with a boat, a lighthouse and a crane, in four chapters.",
    about: "A 3D assembly guide in chapters: a toy harbour with a quay, a boat, a lighthouse and an optional crane.",
    open: 4,
    shows: [
      ["chapters", "The first page lists the four chapters. The reader can stop after each one.", ""],
      ["chapters", "The boat is a separate assembly. The player shows only its parts.", "chapter-2"],
      ["choices", "The reader selects one of two roofs for the lighthouse.", "chapter-3-step-4"],
      ["choices", "The crane is optional. It is a complete chapter.", "chapter-4"],
      ["glue", "The player shows the glue before the cabin goes on.", "chapter-2-step-1"],
    ],
  },
  {
    id: "brick-house",
    name: "Brick house",
    line: "A small house of 93 building bricks, layer by layer, in three chapters.",
    about: "A 3D assembly guide like the booklet of a brick set: walls, a roof and a garden from 93 building bricks.",
    open: 14,
    shows: [
      ["chapters", "The first page lists the three chapters and all bricks.", ""],
      ["movements", "The new bricks of a step go down together. A blue outline shows them.", "chapter-1-step-6"],
      ["chapters", "The roof is a separate assembly. The player shows only its bricks.", "chapter-2"],
      ["movements", "The roof goes on the house in one piece.", "chapter-2-step-5"],
      ["print", "The first page has a button for the PDF and a button for the video.", ""],
    ],
  },
  {
    id: "esp32-sensor",
    name: "Weather sensor",
    line: "A sensor and a controller board in a case, connected with four wires.",
    about: "A 3D assembly guide with wiring: an ESP32 board, a BME280 sensor, four wires from pin to pin and a case.",
    open: 3,
    shows: [
      ["wires", "Two wires connect the power. The player shows the names of the pins.", "step-3"],
      ["wires", "Two more wires connect the data lines. The first page has a table of all four wires.", "step-4"],
      ["wires", "The USB plug is a part with a wire. The wire follows the plug.", "step-6"],
      ["movements", "The boards and the hood go straight down into place.", "step-1"],
    ],
  },
  {
    id: "shelf-hook",
    name: "Shelf hook",
    line: "A plate, a hook and two screws. This is the shortest example.",
    about: "A short 3D assembly guide from STL files: a plate, two screws and a hook that turns until it clicks.",
    open: 2,
    shows: [
      ["prepare", "Each part has its own STL file. The shelf has no file: it is a box in the guide.", ""],
      ["screws", "Two screws go in one after the other. An arrow shows the direction.", "step-1"],
      ["movements", "The hook goes in, then turns until it clicks. A label shows which end points up.", "step-2"],
    ],
  },
  {
    id: "tipper-truck",
    name: "Tipper truck",
    line: "A 3D-printed toy with a band that bends and a bed that tips.",
    about:
      "A 3D assembly guide for a printed toy: a band that bends, a tarp in grooves, parts that click, a bed that tips.",
    open: 8,
    shows: [
      ["prepare", "All parts are in one 3MF file.", ""],
      ["bending", "A flat band bends over the roof of the cab.", "step-3"],
      ["bending", "The tarp goes through two grooves and bends around a corner.", "step-6"],
      ["glue", "The player shows the faces that need a thin film of glue.", "step-4"],
      ["movements", "The cab goes down, then to the front until it clicks.", "step-8"],
      ["movements", "The bed tips and the tailgate opens at the same time.", "step-12"],
    ],
  },
];
