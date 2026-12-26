/** Which steps the site shows as loops. `still` is the moment, from 0 to 1, of the picture that stands for a loop. */
export const MEDIA = "site/media";
export interface Loop {
  guide: string;
  step: number;
  still?: number;
  /** Whose lines stand beside it, where that is not the step. */
  of?: string;
  /** Which of the ways to choose from. */
  take?: number;
  /** The seconds after which it ends. */
  cut?: number;
  /** The whole player instead of a step. */
  tour?: boolean;
  width?: number;
  height?: number;
}
/** How the film tells a guide, see `Thing` in site-reel.ts. */
export interface Told {
  lanes: (number | { after: number })[][][];
  skip?: string[];
  from?: Record<string, number>;
  turn?: number;
}
/** The times and the frame of the film. */
export interface Film {
  seconds: number;
  build: number;
  begin: number;
  fade: number;
  wait: number;
  tilt: number;
  swing: number;
  /** The part of the picture that a thing fills: left, top, right, bottom. */
  room: [left: number, top: number, right: number, bottom: number];
}
export const LOOPS: Record<string, Loop> = {
  push: { guide: "site/demos/shelf", step: 1, still: 0.3 },
  screw: { guide: "examples/shelf-hook", step: 1, still: 0.75 },
  click: { guide: "examples/shelf-hook", step: 2, still: 0.6 },
  bend: { guide: "site/demos/band", step: 2, still: 0.6 },
  again: { guide: "examples/side-table", step: 1, still: 0.3 },
  face: { guide: "site/demos/glue", step: 2, still: 0.4 },
  drops: { guide: "site/demos/glue", step: 3, still: 0.4 },
  line: { guide: "site/demos/glue", step: 4, still: 0.4 },
  cut: { guide: "site/demos/cut", step: 1, still: 0.45 },
  // Not a step (99 is the end, however many steps the ways taken have): the lines beside them are those of the key `of`. Without `cut` the end would go on for 16 seconds, in which the product turns once.
  choose: { guide: "examples/key-rail", step: 2, of: "choices.0", take: 1, still: 0.5 },
  end: { guide: "examples/key-rail", step: 99, of: "finish", cut: 5.3, still: 1 },
  // The whole player: the contents, the first chapter from its parts to its tick, and the contents again.
  chapters: { guide: "examples/toy-harbour", step: 0, tour: true },
};
/**
 * The film behind the claim of the start page, which site-reel.ts draws and explains: the guides in their order, with how
 * the film tells each. It ends as it begins, and its first picture is the still one.
 */
export const REEL: { width: number; height: number; things: Record<string, Told>; set: Film } = {
  width: 1920,
  height: 1080,
  things: {
    "tipper-truck": {
      // The chassis alone at first: its wheels come from where the cab and the bed are built then.
      lanes: [
        [[1, 2]],
        [
          [3, 4],
          [5, 6, 7],
        ],
        [[8]],
        [[9]],
        [[10]],
      ],
      skip: ["chassis with wheels"],
      turn: 40,
    },
    "brick-house": {
      lanes: [
        [
          [1, 2, 3, 4, 5, 6, 7, 8, 9],
          [{ after: 1 }, 10, 11, 12, 13],
        ],
        [[14]],
        [[15, 16, 17, 18]],
      ],
      turn: 28,
    },
    "toy-harbour": {
      lanes: [
        [
          [1, 2, 3],
          [4, 5, 6],
          [{ after: 1 }, 8, 9, 10, 11],
        ],
        [[7], [12, 13, 14]],
      ],
      turn: 26,
    },
    "side-table": {
      // Not the first step: its dowels are in the rails from the beginning.
      lanes: [
        [
          [2, 3],
          [{ after: 1 }, 4, 5],
        ],
        [[6, 7]],
        [[8]],
        [[9]],
        [[11]],
      ],
      skip: ["frame"],
      from: { "right-side": 2, shelf: 2, "front-rail": 2, "back-rail": 2, top: 2 },
      turn: 28,
    },
  },
  set: {
    seconds: 28,
    build: 5.7,
    begin: 0.9,
    fade: 0.5,
    wait: 0.1,
    tilt: 17,
    swing: 26,
    room: [0.515, 0.05, 0.975, 0.93],
  },
};
/** What else `npm run site:media` draws. */
export const ALL = {
  pictures: [
    "finished",
    "features",
    "parts",
    "draft",
    "served",
    "embedded",
    "sheet",
    "film",
    "look",
    "readme",
    "keys",
    "views",
    "laid",
    "own-look",
    "narrow",
    "code",
    "table",
    "sheet-ways",
    "print-sheet",
    "reel",
    "sharing",
  ],
};
