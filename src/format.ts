/** The guide's file format. FORMAT.md explains it; the JSON schema is generated from here. */
import { z } from "zod";
import { placeOf, takenBy, variantOf } from "./variant.js";
import { unknownPins } from "./pins.js";
import { plain } from "./plain.js";
import { GuideError, Problem, type Path } from "./problem.js";

export { GuideError, Problem, type Path, type ProblemKind } from "./problem.js";

const without = <T extends object, K extends keyof T>(o: T, key: K): Omit<T, K> => {
  const { [key]: _, ...rest } = o;
  return rest;
};
const numbers = z.tuple([z.number(), z.number(), z.number()]);
declare const short: unique symbol;
/** A name that stands for something longer. Once parseGuide has read the guide, what it stands for is in its place. */
type Short = string & { readonly [short]: true };
const shorthand = z.string().min(1) as unknown as z.ZodType<Short, string>;
/**
 * Where a point's name may stand, marked in the schema itself: whoever adds a key with a place in it has to do no more.
 * "point": numbers or a name. "pin": the same for the end of a wire, where a name that is no point is a pin.
 */
export const places = z.registry<{ takes: "point" | "pin" /** what is wrong with [0, 0, 0] here */; zero?: string }>();
const vector = z
  .union([numbers, shorthand])
  .describe(
    "[x, y, z] in the files' unit, millimetres as a rule: x to the right, y to the back, z up. Or the name of one of the guide's points",
  )
  .meta({ id: "vector" })
  .register(places, { takes: "point" });
/** An axis has a direction. A point's name may turn out to be none, which shows once its numbers are known. */
const DIRECTION = "[0, 0, 0] is no direction: an axis needs a length";
const direction = vector
  .refine((v) => typeof v === "string" || v.some((x) => x !== 0), DIRECTION)
  .register(places, { takes: "point", zero: DIRECTION });
const variants = z.array(z.string().min(1)).min(1);
/** What binds a piece of the guide to some of its variants, or to a way the reader chooses. */
const bound = {
  for: variants
    .optional()
    .describe(
      'The variants it is for, by name; * stands for any characters: "5x*". Or the ways of a choice it is for. With both, both have to fit. Left out, all',
    ),
  not: variants.optional().describe("The variants or ways it is not for"),
};
const text = z
  .union([
    z.string().min(1),
    z
      .record(
        z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]+)*$/, "a language is written like en or de-AT"),
        z.string().min(1),
      )
      // abort: an empty object where an object may stand too is then held against that one.
      .refine((languages) => Object.keys(languages).length > 0, {
        message: 'a text has at least one language: { "en": "Hook" }',
        abort: true,
      })
      .meta({ minProperties: 1 }),
  ])
  .describe('A text, or one per language: { "en": "Hook", "de": "Haken" }')
  .meta({ id: "text" });
const color = z.string().regex(/^#[0-9a-f]{6}$/i, "a colour is written #rrggbb");
/** Relative and inside the guide's folder: a guide from elsewhere reaches nothing beside itself. */
export const FILE = {
  // Without characters that end a line: "." stops at them, and what comes after would not be looked at.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: they are what is kept out
  is: /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^\\:?#\u0000-\u001f\u2028\u2029]+\.(?:stl|3mf|glb)$/i,
  or: "a file is a relative path to .stl, .3mf or .glb inside the guide's folder",
};
/** A path that stays inside the folder, whatever its ending. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: as above
const INSIDE = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^\\:?#\u0000-\u001f\u2028\u2029]+$/;
const otherKind = (path: string): string =>
  `"${path}" is no model file a guide can use: it has to end in .stl, .3mf or .glb${
    /\.(step|stp)$/i.test(path)
      ? "; turn a STEP file into a .glb first: assembly-guide step <file.step> --out <file.glb>"
      : ""
  }`;
const file = z.string().regex(FILE.is, {
  error: ({ input }) =>
    typeof input === "string" && INSIDE.test(input) && !/\.(stl|3mf|glb)$/i.test(input) ? otherKind(input) : FILE.or,
});

const turn = z
  .strictObject({
    axis: direction.describe("The direction of the axis; seen against it, a positive angle runs counter-clockwise"),
    degrees: z.number().describe("The angle; more than 360 are several turns, as for a screw"),
    at: vector
      .optional()
      .describe(
        "A point on the axis, in the finished product; [0, 0, 0] if left out. For a screw: a point in its middle",
      ),
  })
  .meta({ id: "turn" });
const pose = z
  .union([
    vector,
    z.strictObject({
      move: vector.optional().describe("How far it is from its place"),
      turn: turn.optional().describe("How it is turned against its place"),
    }),
  ])
  .describe(
    "Where something is, seen from its place in the finished product: [0, 0, 0] is that place, [0, 0, 50] is 50 above it",
  )
  .meta({ id: "pose" });

const names = z.array(z.string()).min(1);
const view = z
  .strictObject({
    turn: z
      .number()
      .describe(
        "Degrees round the product: 0 looks at its front, 90 at its right side, 180 at its back, -90 at its left side",
      ),
    tilt: z
      .number()
      .min(-90)
      .max(90)
      .describe(
        "Degrees above the ground: 15 to 30 as a rule, 60 to look into something, below 0 to see its underside",
      ),
    on: names
      .optional()
      .describe(
        "Parts or groups that fill the picture, for a close-up; left out, everything the step shows and moves through",
      ),
    zoom: z.number().positive().optional().describe("1 fits, 2 is twice as near"),
  })
  .describe("Where the camera looks from")
  .meta({ id: "view" });

/** The words the player has of its own, in the reader's language: for `do`, for `do` in a bend, and for `end`. */
export const DOING = ["insert", "push", "pull", "press", "turn", "lift"] as const;
export const BENDING = [...DOING, "bend"] as const;
export const ENDING = ["click", "glue", "screw"] as const;
const leg = z
  .strictObject({
    by: vector
      .optional()
      .describe("How far this stage moves it, in the direction it really moves: [0, 0, -40] is 40 down"),
    turn: turn.optional().describe("How far this stage turns it"),
    do: z
      .union([z.enum(DOING), text])
      .optional()
      .describe("The word shown while it runs: one of the player's own, in the reader's language, or a text"),
    view: view.optional().describe("The camera from this stage on, such as a close-up for a short push"),
    seconds: z.number().positive().max(60).optional().describe("How long it takes; left out, worked out from the way"),
  })
  .refine((l) => l.by !== undefined || l.turn !== undefined, "a stage has by, turn or both");

const hasWord = (p: unknown): boolean => typeof p === "object" && p !== null && "do" in p && p.do !== undefined;
/** A pose on a path, which may say what the hands do from there on. */
const waypoint = z
  .union([
    vector,
    z.strictObject({
      move: vector.optional().describe("How far it is from its place"),
      turn: turn.optional().describe("How it is turned against its place"),
      do: z
        .union([z.enum(DOING), text])
        .optional()
        .describe(
          "The word shown on the way from here on, until a pose has another one: one of the player's own, in the reader's language, or a text",
        ),
    }),
  ])
  .describe("A pose on a path: like any other, and it may have the word for the way from here on")
  .meta({ id: "waypoint" });

const line = z.array(vector).min(2);
const bend = z
  .strictObject({
    line: line.describe(
      "The line the part lies along in the finished product, corner by corner: a roller's way from its front end on, a strip's inner side. All lines lie in one plane",
    ),
    round: z.number().nonnegative().optional().describe("The radius of the lines' corners; 0 if left out"),
    from: z
      .array(
        z.strictObject({
          line: line
            .optional()
            .describe(
              "The line it lies along here, point for point as long as the finished one: a straight one for a part that is still flat. Left out, the finished one. Beyond its last point a line goes on straight",
            ),
          slide: z
            .number()
            .optional()
            .describe("How far along the line it still is from its place, towards the line's last point"),
          move: vector.optional().describe("How far it is off as a whole"),
          do: z
            .union([z.enum(BENDING), text])
            .optional()
            .describe("The word shown on the way from here to the next shape"),
          seconds: z
            .number()
            .positive()
            .max(60)
            .optional()
            .describe("How long the way from here to the next shape takes"),
        }),
      )
      .min(1)
      .describe("Its shapes before the finished one, in order"),
  })
  .meta({ id: "bend" });

/** An end of a wire. A point's name may stand here too, as everywhere; what is no point is a pin. */
const pinned = z.union([z.string().min(1), numbers]).register(places, { takes: "pin" });
const wire = z
  .strictObject({
    ...bound,
    from: pinned.describe(
      'The pin it is put on first, as part.pin: "esp32.3V3". Or [x, y, z] for an end that leads out of the picture',
    ),
    to: pinned.describe("The pin at its other end, written the same way"),
    color: z
      .enum(["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"])
      .describe("Its colour. A word, because the reader is told it in words too"),
    name: text.optional().describe("What it is called in the parts list; left out: Jumper wire"),
    via: z
      .array(vector)
      .min(1)
      .optional()
      .describe("Points it runs through on its way, such as a clip. Left out, the player finds a way"),
    length: z
      .number()
      .positive()
      .optional()
      .describe("How long it is, with its plugs: it bows when that is more than its way"),
    thick: z.number().positive().optional().describe("How thick it is, 1.4 if left out"),
  })
  .meta({ id: "wire" });

const trackShape = {
  what: z.string().optional().describe("A part or a group"),
  wire: wire
    .omit({ for: true, not: true })
    .optional()
    .describe("In place of what: a wire that is put on, from pin to pin. It needs no model"),
  from: pose
    .optional()
    .describe(
      "One straight movement: where it comes from; it ends in its place. Exactly one of from, legs, path and bend",
    ),
  legs: z
    .array(leg)
    .min(1)
    .optional()
    .describe(
      "Stages one after the other, as the hands do them: insert, then push forward. The last one ends in its place; where the first begins follows from them",
    ),
  path: z
    .array(waypoint)
    .min(2)
    .refine(
      (all) => !hasWord(all.at(-1)),
      "nothing moves after the last pose, so it has no do; give it to the pose before",
    )
    .optional()
    .describe(
      "Every pose of one flowing movement round corners, or of one that ends somewhere other than its place: the last pose is where it stays. Each pose may turn about an axis of its own; between two axes the part turns the short way round",
    ),
  bend: bend
    .optional()
    .describe(
      "For a part that bends on its way: a roller fed round a corner, a strip printed flat and bent as it is glued on",
    ),
};
type Ways = {
  what?: unknown;
  wire?: unknown;
  from?: unknown;
  bend?: unknown;
  legs?: { turn?: z.infer<typeof turn> | undefined }[] | undefined;
  path?: z.infer<typeof pose>[] | undefined;
};
const oneWay = (t: Ways) =>
  [t.from, t.legs, t.path, t.bend].filter((w) => w !== undefined).length === (t.wire ? 0 : 1) &&
  (t.what === undefined) === (t.wire !== undefined);
const ONE_WAY = "a movement has what and exactly one of from, legs, path and bend; or a wire alone";
/** Legs add their angles up, which has a meaning about one axis only. The poses of a path each say it all. */
const oneAxis = (t: Ways) =>
  new Set(
    (t.legs ?? [])
      .map((l) => l.turn)
      .filter((x) => x !== undefined && x.degrees !== 0)
      .map((x) => JSON.stringify([x!.axis, x!.at ?? [0, 0, 0]])),
  ).size <= 1;
const ONE_AXIS = "the legs of a movement turn about one axis; write it as a path, whose poses may each have their own";

const glue = z
  .strictObject({
    on: z
      .string()
      .optional()
      .describe(
        "The part the glue is put on, or a group. Left out, what the part goes on. The part of this movement itself, when one puts the glue there: then every part that comes with it carries its own",
      ),
    at: z
      .array(vector)
      .min(1)
      .optional()
      .describe(
        "For drops: one at each of these places, for all the movement brings, in the finished product. The reader sees how many. With neither at nor line the whole face is glued, which the player finds by itself",
      ),
    line: line
      .optional()
      .describe("For a line: one thin line of glue along these points, drawn from the first to the last"),
    hold: z
      .number()
      .positive()
      .max(86400)
      .optional()
      .describe("Seconds to hold it once it is in place; the reader sees: Hold for 30 s"),
  })
  .refine((g) => !(g.at && g.line), "glue has at for drops or line for a line, not both")
  .meta({ id: "glue" });

const cut = z
  .union([
    z.literal(true),
    z.strictObject({
      line: line.describe(
        "The points of the cut, where the player does not find it: on a round side, or part of the way through",
      ),
    }),
  ])
  .meta({ id: "cut" });

const track = z.strictObject(trackShape).refine(oneWay, ONE_WAY).refine(oneAxis, ONE_AXIS);
/** One of the equal parts that follow. Once parseGuide has read the guide, a name alone has become a way of its own. */
const next = z
  .strictObject({
    ...without(trackShape, "wire"),
    view: view
      .optional()
      .describe(
        "The camera from this one on: where the first was seen from near, all the others, or the ones on another side",
      ),
  })
  .refine(
    (t) => oneWay(t),
    "a part that follows has what and exactly one of from, legs, path and bend; or give its name alone, for the same way",
  )
  .refine(oneAxis, ONE_AXIS);
const again = z.array(z.union([shorthand, next])).min(1);
const turns = (t: Ways) =>
  Boolean(t.bend) ||
  [...(t.legs ?? []).map((l) => l.turn), t.from, ...(t.path ?? [])].some(
    (x) => typeof x === "object" && x !== null && ("degrees" in x || "turn" in x),
  );

const move = z
  .strictObject({
    ...bound,
    ...trackShape,
    with: z
      .array(track)
      .optional()
      .describe("What moves at the same time, each on its own way: the second of two mirrored parts, one in each hand"),
    again: again
      .optional()
      .describe(
        "The same again with these equal parts, one after the other and quicker than the first, in the order a hand does them. A name alone goes the same way as what; a part with a way of its own is written like one in with. The reader sees a count: 3 / 12",
      ),
    end: z
      .union([z.enum(ENDING), text])
      .optional()
      .describe(
        "What happens on arrival. click: it meets resistance, snaps in and flashes. glue: before the part comes, the glue goes on in the picture. screw: it is tight. Or a text",
      ),
    glue: glue
      .optional()
      .describe(
        "For end glue: drops, a line or, without either, the whole face the part lies on; what carries the glue, and how long to hold",
      ),
    cut: cut
      .optional()
      .describe(
        "This part is cut off before it moves: true, and the player finds the line by itself, where the part meets the rest of its sheet. The path leads away from its place. What no later step names is waste and is gone at the end of it",
      ),
    view: view.optional().describe("The camera from this movement on, when the step's view does not show it"),
    seconds: z
      .number()
      .positive()
      .max(60)
      .optional()
      .describe("How long the whole movement takes; left out, worked out from the way"),
  })
  .refine(oneWay, ONE_WAY)
  .refine(oneAxis, ONE_AXIS)
  .refine((m) => !m.glue || m.end === "glue", {
    message: 'a movement with glue ends with it: "end": "glue"',
    path: ["glue"],
  })
  .refine((m) => !m.cut || (m.path !== undefined && !m.again && m.end !== "glue"), {
    message: "what is cut off leaves its place: give it a path from there, and neither again nor the end glue",
    path: ["cut"],
  })
  .refine((m) => (m.with ?? []).every((t) => !t.wire === !m.wire), {
    message: "wires go on with wires, parts with parts; make it two movements",
    path: ["with"],
  })
  .refine((m) => !m.wire || m.end === undefined, { message: "a wire has no end: its plugs say it", path: ["end"] })
  .refine((m) => !m.again || !m.wire, {
    message: "wires have names and colours of their own; make each a movement",
    path: ["again"],
  })
  .refine((m) => !turns(m) || !m.again?.some((t) => typeof t === "string"), {
    message:
      "a name alone goes the same way, and a turn or a bend has its own place for each part: give these parts what and legs",
    path: ["again"],
  });

const pins = z
  .strictObject({
    names: z
      .array(z.string().min(1))
      .min(1)
      .describe(
        'What is printed at the pins, in their order: ["3V3", "EN", "VP"]. A name that is there twice gets a number the reader does not see: "GND#2"',
      ),
    at: vector.describe(
      "Where the first pin comes out of its strip, in the finished product: the plug sits here. For a socket the middle of its hole",
    ),
    by: vector.optional().describe("How far each pin is from the one before: [2.54, 0, 0]. Needed for more than one"),
    out: vector.optional().describe("The way a plug is pulled off; up, [0, 0, 1], if left out"),
    kind: z
      .enum(["pin", "socket", "bare", "fixed"])
      .optional()
      .describe(
        "pin, if left out: a jumper's plug goes over it. socket: the plug goes into it. bare: a screw terminal or a pad, the wire has no plug there. fixed: the wire belongs to this part and comes out here, as at a plug that is a part",
      ),
  })
  .refine((p) => p.names.length === 1 || p.by !== undefined, "several pins need by, the way from one to the next")
  .meta({ id: "pins" });

const partShape = {
  name: text
    .optional()
    .describe("What the reader sees in place of the key; parts of one name are listed once, with their number"),
  file: file.optional().describe("Its own model file, relative to guide.json"),
  object: z
    .string()
    .optional()
    .describe(
      "The object's name in file, or in the guide's model, when it differs from the key. The object is then this part, and no part under its own name",
    ),
  box: z
    .tuple([vector, vector])
    .optional()
    .describe("A plain block from corner to corner in place of a file, for something there is no model of"),
  color: color.optional().describe("#rrggbb; left out, the file's own"),
  kind: z
    .enum(["part", "bought", "context"])
    .optional()
    .describe(
      "part: made for the product. bought: hardware, such as a screw. context: not the product's, such as a shelf or the cards in a box; it is not among the parts at the start",
    ),
  print: z
    .string()
    .min(1)
    .optional()
    .describe(
      "The name of the printed object it is, in the print file; * stands for any characters. Only needed when others on the plates have the same shape: the ring once more in another material",
    ),
  optional: z
    .boolean()
    .optional()
    .describe("One of several to choose from, or only for some: it may end beside the product instead of in its place"),
  pins: z.array(pins).min(1).optional().describe("Where wires go, one entry for each row of pins"),
  explode: vector
    .optional()
    .describe("The side it comes from when the parts come together at the end; left out, it follows the steps"),
  down: direction
    .optional()
    .describe(
      "The side it lies on when the parts are on the table, as a direction in the finished product: [1, 0, 0] lays it on its right side. Left out, its largest flat side",
    ),
};
const part = z
  .strictObject({ ...bound, ...partShape })
  .refine((p) => !(p.file && p.box), "a part has either file or box");

const mark = z.strictObject({
  ...bound,
  on: z.string().describe("The part or group it belongs to and moves with"),
  at: vector.optional().describe("The place it points at, in the finished product; left out, the middle of the part"),
  text: text.describe("A few words, such as: Nose to the front"),
});

const chapter = z
  .strictObject({
    title: text.describe("What is built in it: The boat"),
    text: text.optional().describe("What its first page says, beside its parts"),
    makes: z
      .string()
      .min(1)
      .optional()
      .describe(
        "The group that is built in it, on its own: only that is seen, until a step moves the group to where it belongs",
      ),
    ...bound,
  })
  .describe("Begins with this step and goes on to the next step that begins one. for and not bind all of its steps");
/** What a step's id looks like; not like the number of a step or one of the player's own addresses. */
const ID = /^(?!end$|start$|(?:step|chapter)-)[A-Za-z][A-Za-z0-9_-]*$/;
const step = z.strictObject({
  ...bound,
  id: z
    .string()
    .regex(ID, 'an id begins with a letter, goes on with letters, digits, - and _, and is not "end" or "step-3"')
    .optional()
    .describe(
      'A name for this step that stays when steps are added or change places, once in the guide: "lid". For links, tools and the command\'s --step; the reader does not see it',
    ),
  chapter: z
    .union([text, chapter])
    .optional()
    .describe(
      "A chapter begins with this step: its title, or more about it. A guide has chapters or none: its first step begins the first one. Steps are counted in their chapter",
    ),
  title: text.describe("What is done, in a few words: Hang the tailgate in"),
  text: text.optional().describe("One to three short sentences that tell the reader what to do with their hands"),
  notes: z
    .array(
      z.union([
        text,
        z.strictObject({
          kind: z
            .enum(["tip", "warning"])
            .optional()
            .describe("tip: helps. warning: what breaks or cannot be undone. Left out, a plain note"),
          text,
          ...bound,
        }),
      ]),
    )
    .optional()
    .describe("What is easily done wrong, one thing each"),
  show: names.optional().describe("What is seen; left out, everything seen so far and what this step moves"),
  through: names.optional().describe("Parts drawn see-through, so that what happens inside them is seen"),
  set: z
    .record(z.string(), pose)
    .optional()
    .describe(
      "Puts something elsewhere before the step begins, and it stays there: a bolt that is open while the lid goes on",
    ),
  view: view.optional().describe("The camera; left out, it stays where it is"),
  marks: z.array(mark).optional().describe("Labels in the picture that point at a place"),
  moves: z
    .array(move)
    .optional()
    .describe("What moves, one after the other; a step without movements is a picture with a text"),
});

const way = z.strictObject({
  name: z
    .string()
    .regex(/^[^,*]+$/, "a way's name has no comma and no *")
    .describe('Its name in for and not, and in the web address: "screws"'),
  title: text.describe("What the reader picks: Screw it to the wall"),
  text: text.optional().describe("One short sentence that helps to choose: Holds more, needs two holes"),
  parts: names
    .optional()
    .describe(
      "Parts and groups only this way needs. Moves, marks and steps that are only about them go when another way is taken; write a step for the way where that is not enough",
    ),
});
const choice = z.strictObject({
  title: text.describe("The question: How do you put it on the wall?"),
  text: text.optional().describe("A sentence on what it is about"),
  ways: z
    .array(way)
    .min(1)
    .describe(
      'The ways to go on, the usual one first. One alone is something the reader may leave out: the player asks yes or no, and "no" with its name is the other way: "no tray"',
    ),
});
const finish = z.strictObject({
  title: text.optional().describe("What the last picture is called; left out: Done"),
  text: text.optional().describe("What the reader is told at the end: hang up your keys"),
  view: view.optional().describe("Where the finished product is seen from; once round it goes in any case"),
  add: z
    .array(
      z.union([z.string().min(1), z.strictObject({ what: z.string().min(1).describe("A part or a group"), ...bound })]),
    )
    .min(1)
    .optional()
    .describe(
      "Things that come at the very end and show the product in use: bottles in a rack, keys on their hooks. As a rule parts of the kind context. They are in no list and no count",
    ),
  through: names.optional().describe("Parts drawn see-through at the end, such as the bottles in front of the rack"),
});

const change = z.strictObject({
  ...bound,
  without: names
    .optional()
    .describe(
      "Parts and groups these variants do not have. Moves, marks and steps that are only about them go with them",
    ),
  points: z.record(z.string(), numbers).optional().describe("Where points lie in these variants"),
  parts: z
    .record(z.string(), z.strictObject(partShape))
    .optional()
    .describe("What is different about parts: their name, their file"),
  title: text.optional().describe("The product's name in these variants"),
  intro: text.optional().describe("The overview's text in these variants"),
});

export const guideSchema = z
  .strictObject({
    $schema: z.string().optional().describe("Where this schema is, for editors"),
    format: z.literal("assembly-guide").describe("Says what this file is"),
    version: z.literal(1).describe("The version of this format"),
    title: text.describe("The product's name"),
    intro: text.optional().describe("What the first page says, beside the parts on the table"),
    up: z
      .enum(["y", "z"])
      .optional()
      .describe(
        "The axis that points up in the model files, z if left out; the numbers in this guide are z up in both cases",
      ),
    variants: variants
      .optional()
      .describe(
        "The sizes or kinds of the product this guide is for, by name. The first is shown when none is asked for. In model and file, {variant} stands for the name",
      ),
    changes: z
      .array(change)
      .optional()
      .describe("What is different in some of the variants; a later entry goes over an earlier one"),
    points: z
      .record(z.string(), numbers)
      .optional()
      .describe(
        'Places with a name, which any [x, y, z] in the guide may give instead of numbers: { "hinge": [0, 70, 21] }. changes moves them with the size',
      ),
    model: file
      .optional()
      .describe("A .3mf or .glb of the assembled product: every named object in it is a part under that name"),
    leave: z
      .array(z.string().min(1))
      .min(1)
      .optional()
      .describe(
        "Objects in model that are no parts of this guide, by their names there: a print fixture, a part for another guide. They are never seen",
      ),
    parts: z
      .record(z.string(), part)
      .optional()
      .describe(
        "The parts by their keys: those with files of their own, and what model does not say about its objects",
      ),
    groups: z
      .record(
        z.string(),
        z.strictObject({
          name: text.optional().describe("What the reader sees in place of the key"),
          parts: names.describe("Parts, or other groups"),
          down: direction
            .optional()
            .describe(
              "The side it lies on when its parts are on the table as one piece, as a direction in the finished product; it goes before what its parts say",
            ),
        }),
      )
      .optional()
      .describe(
        "Parts that move as one, such as a finished subassembly. A part may be in several groups; a group's movement carries whatever its parts do",
      ),
    wires: z
      .array(wire)
      .min(1)
      .optional()
      .describe(
        "Wires that belong to parts, such as the one of a USB plug: they are there with their parts and follow them. Wires the reader puts on are movements",
      ),
    supplies: z
      .array(
        z.strictObject({
          name: text.describe("What it is"),
          count: z.number().int().positive().optional().describe("How many"),
          ...bound,
        }),
      )
      .optional()
      .describe("What the reader needs besides the parts: glue, a screwdriver"),
    choices: z
      .array(choice)
      .min(1)
      .optional()
      .describe(
        "Where the reader decides how to go on. What is for one way names it in for; the steps for the ways of one choice stand one after the other and share one number",
      ),
    steps: z.array(step).min(1).describe("The steps in the order they are done"),
    outline: z
      .literal("new")
      .optional()
      .describe(
        "A line round the parts that a step brings, as in printed brick instructions: for guides where the place of a part matters and not the way there. Several parts may then come at the same time",
      ),
    finish: finish
      .optional()
      .describe(
        "The last picture, which the player adds by itself: the finished product, lit up with a tick, then once round",
      ),
  })
  .superRefine((g, context) => {
    const first = new Map<string, number>();
    g.steps.forEach(({ id }, i) => {
      if (id === undefined) {
        return;
      }
      if (first.has(id)) {
        context.addIssue({
          code: "custom",
          message: `"${id}" is the id of steps.${first.get(id)} already`,
          path: ["steps", i, "id"],
        });
      } else {
        first.set(id, i);
      }
    });
  })
  .refine((g) => !g.steps.some((s) => s.chapter !== undefined) || g.steps[0]!.chapter !== undefined, {
    message: "a chapter begins later, so the first step has to begin one too",
    path: ["steps", 0, "chapter"],
  })
  .describe(
    "A click-through 3D assembly guide. The model files hold the finished product, every part in its place; the steps say how it gets there.",
  );

/** A guide as it stands in the file: with names for points and for equal parts, sizes and what changes with them. */
export type WrittenGuide = z.infer<typeof guideSchema>;
/** The same without what is short for something else. */
type Plain<T> = T extends Short
  ? never
  : T extends string | number | boolean | null | undefined
    ? T
    : { [K in keyof T]: Plain<T[K]> };
/** A guide as parseGuide gives it, for one size: every place has numbers, every equal part its own way. */
export type Guide = Plain<WrittenGuide>;
export type GuideText = z.infer<typeof text>;
export type Pose = Plain<z.infer<typeof pose>>;
export type View = z.infer<typeof view>;
export type Move = Plain<z.infer<typeof move>>;
export type Track = Plain<z.infer<typeof track>>;
export type Bend = Plain<z.infer<typeof bend>>;
/** One of the equal parts that follow the first. */
export type Next = Plain<z.infer<typeof next>>;
export type Leg = Plain<z.infer<typeof leg>>;
export type Pins = Plain<z.infer<typeof pins>>;
export type Wire = Omit<Plain<z.infer<typeof wire>>, "for" | "not">;
export type Mark = Plain<z.infer<typeof mark>>;
export type Choice = z.infer<typeof choice>;
export type Way = z.infer<typeof way>;
export type Chapter = z.infer<typeof chapter>;
/** What a step says of the chapter it begins; null when it begins none. */
export const chapterOf = (step: Pick<Guide["steps"][number], "chapter">): Chapter | null =>
  step.chapter === undefined ? null : isChapter(step.chapter) ? step.chapter : { title: step.chapter };
const isChapter = (c: GuideText | Chapter): c is Chapter => typeof c === "object" && "title" in c;

type Issue = z.core.$ZodIssue;
const ways = (path: PropertyKey[]): Path => path.map((key) => (typeof key === "symbol" ? String(key) : key));

const noLanguage = (path: Path) =>
  new Problem(path, `"${String(path.at(-1))}" is no language: it is written like en or de-AT`, "key");

/** The keys an issue with `data` is about, when all that is wrong is keys the format does not know; else null. */
function strangers(issue: Issue, data: unknown, at: Path = []): Problem[] | null {
  const path = [...at, ...ways(issue.path)];
  if (issue.code === "unrecognized_keys") {
    return issue.keys.map((key) => stranger([...path, key]));
  }
  // The only keys that have to be written in some way are the languages of a text.
  if (issue.code === "invalid_key") {
    return [noLanguage(path)];
  }
  if (issue.code !== "invalid_union") {
    return null;
  }
  // One of the forms a value may have fits, but for such keys: the one with the fewest of them.
  const value = holder(data, [...path, ""]);
  const fitting = issue.errors.flatMap((form) => {
    const all = form.map((own) => strangers(own, data, path));
    // Something in which no key is a language is no text, but something else that is wrong elsewhere.
    const text = form.filter((own) => own.code === "invalid_key").length < Object.keys(value ?? {}).length;
    return all.length && text && all.every((keys) => keys !== null) ? [all.flat()] : [];
  });
  return fitting.sort((a, b) => a.length - b.length)[0] ?? null;
}

/** Whether a value is of another kind altogether than a form it may have: a list where a text stands. */
const other = (own: Issue): boolean =>
  !own.path.length &&
  (own.code === "invalid_type" ||
    own.code === "invalid_value" ||
    (own.code === "invalid_union" && own.errors.every((form) => form.some(other))));
/** How far a value is from a form: a key that is no language tells an object that is no text. */
const far = (form: Issue[]): number => form.reduce((n, own) => n + away(own), 0);
const away = (own: Issue): number =>
  other(own)
    ? Infinity
    : own.code === "invalid_key"
      ? 100
      : own.code !== "invalid_union"
        ? 1
        : // Inside a value, what none of a key's forms takes is one thing wrong, not another kind of value altogether.
          Math.min(...own.errors.map(far), own.path.length ? 1 : Infinity);
/** Whether a form asks for a key that is not there: of two forms as far off, it is the one that was meant. */
const lacks = (form: Issue[]): number => Number(form.some((own) => own.message.startsWith("is missing")));
/** An issue at the place it is about. Of the forms a value may have, the one it was meant to be is the one that fits it best. */
function faults(issue: Issue, at: Path = []): Problem[] {
  const path = [...at, ...ways(issue.path)];
  if (issue.code === "invalid_union") {
    const meant = issue.errors
      .filter((form) => form.length && far(form) < Infinity)
      .sort((a, b) => far(a) - far(b) || lacks(b) - lacks(a));
    if (meant.length) {
      return meant[0]!.flatMap((own) => faults(own, path));
    }
  }
  if (issue.code === "unrecognized_keys") {
    return issue.keys.map((key) => stranger([...path, key]));
  }
  return [issue.code === "invalid_key" ? noLanguage(path) : new Problem(path, issue.message, "format")];
}
const stranger = (path: Path) => new Problem(path, `the format has no key "${String(path.at(-1))}"`, "key");

/** Whether a key is free for tools: neither the player nor `check` says anything about it, and whatever writes a guide keeps it. */
const free = (key: Path[number] | undefined) => String(key).startsWith("x-");
const holder = (value: unknown, path: Path) =>
  path.slice(0, -1).reduce((own, key) => (own as Record<PropertyKey, unknown>)[key], value) as Record<
    PropertyKey,
    unknown
  >;

/** Reads a guide without the keys the format does not know, and says which those are. */
function read(data: unknown): { guide: WrittenGuide; unknown: Problem[] } {
  const unknown: Problem[] = [];
  let own = data;
  for (;;) {
    const result = guideSchema.safeParse(own, { error: plain });
    if (result.success) {
      return { guide: result.data, unknown };
    }
    const found = result.error.issues.flatMap((issue) => strangers(issue, own) ?? []);
    if (!found.length) {
      throw new GuideError([
        ...unknown.filter((p) => !free(p.path.at(-1))),
        ...result.error.issues.flatMap((issue) => faults(issue)),
      ]);
    }
    if (own === data) {
      own = structuredClone(data);
    }
    for (const { path } of found) {
      delete holder(own, path)[path.at(-1)!];
    }
    unknown.push(...found);
  }
}

/** The guide as it was written, without the keys the format does not know. */
export const readGuide = (data: unknown): WrittenGuide => read(data).guide;

/**
 * The guide for one of its variants, its first when none is named: without what is for others, and with numbers for the
 * points' names. Keys the format does not know are left out, so that a guide with a newer key still plays.
 */
export const parseGuide = (data: unknown, variant?: string): Guide => variantOf(readGuide(data), variant);

/** The same to be written into a file: the keys of tools, which begin with x-, are kept with what they stand at. */
export function guideToWrite(data: unknown, variant?: string): Guide {
  const { guide, unknown } = read(data);
  for (const { path } of unknown) {
    const key = path.at(-1)!;
    if (free(key)) {
      holder(guide, path)[key] = structuredClone(holder(data, path)[key]);
    }
  }
  return variantOf(guide, variant);
}

/** The keys the format does not know, by their place in the guide: misspelt, or newer than this version. Those that begin with x- are free for tools. */
export const unknownKeys = (data: unknown): Problem[] => read(data).unknown.filter((p) => !free(p.path.at(-1)));

/** The variants a guide is written for; none when it is for one product. */
export const variantsOf = (guide: Pick<Guide, "variants">): string[] => guide.variants ?? [];

/** The parts of a guide by their names, when its model has these objects: without those that are left out, or that are a part under another name. */
export function partNames(guide: Guide, objects: Iterable<string>): Set<string> {
  const own = guide.parts ?? {};
  const other = new Set([...(guide.leave ?? []), ...Object.values(own).map((p) => takenBy(p, guide.model))]);
  return new Set([...[...objects].filter((name) => name && !other.has(name)), ...Object.keys(own)]);
}

/** Every part and group a step names, each with its place in the step. The pins of its wires are in `wiresOf`. */
export function namesIn(step: Guide["steps"][number]): { name: string; path: Path }[] {
  const out: { name: string; path: Path }[] = [];
  const add = (name: string | undefined, ...path: Path) => name !== undefined && out.push({ name, path });
  const all = (names: string[] | undefined, ...path: Path) => names?.forEach((name, i) => add(name, ...path, i));
  const looks = (v: View | undefined, ...path: Path) => all(v?.on, ...path, "view", "on");
  add(chapterOf(step)?.makes, "chapter", "makes");
  all(step.show, "show");
  all(step.through, "through");
  step.marks?.forEach((m, k) => add(m.on, "marks", k, "on"));
  looks(step.view);
  Object.keys(step.set ?? {}).forEach((name) => add(name, "set", name));
  step.moves?.forEach((m, k) => {
    const move = ["moves", k];
    looks(m.view, ...move);
    add(m.glue?.on, ...move, "glue", "on");
    m.again?.forEach((t, n) => looks(t.view, ...move, "again", n));
    const tracks: [Track, Path][] = [
      [m, move],
      ...(m.with ?? []).map((t, n): [Track, Path] => [t, [...move, "with", n]]),
      ...(m.again ?? []).map((t, n): [Track, Path] => [t, [...move, "again", n]]),
    ];
    for (const [t, path] of tracks) {
      add(t.what, ...path, "what");
      t.legs?.forEach((l, n) => looks(l.view, ...path, "legs", n));
    }
  });
  return out;
}

/** Everything a guide refers to that does not exist. `objects` are the names in `model`. */
export function unknownNames(guide: Guide, objects: Iterable<string>): Problem[] {
  const parts = partNames(guide, objects);
  const groups = guide.groups ?? {};
  const problems: Problem[] = [];
  const wrong = (path: Path, message: string) => problems.push(new Problem(placeOf(guide, path), message, "name"));
  const known = (name: string, path: Path) => {
    if (!parts.has(name) && !Object.hasOwn(groups, name)) {
      const now = Object.keys(guide.parts ?? {}).find((id) => takenBy(guide.parts![id]!, guide.model) === name);
      wrong(
        path,
        now !== undefined
          ? `"${name}" is neither a part nor a group; that object is the part "${now}"`
          : guide.leave?.includes(name)
            ? `"${name}" is neither a part nor a group; it stands in leave`
            : `"${name}" is neither a part nor a group`,
      );
    }
  };
  const all = (names: string[] | undefined, path: Path) => names?.forEach((name, i) => known(name, [...path, i]));
  const looks = (v: View | undefined, path: Path) => all(v?.on, [...path, "view", "on"]);
  for (const [id, group] of Object.entries(groups)) {
    if (parts.has(id)) {
      wrong(["groups", id], "a part has the same name");
    }
    all(group.parts, ["groups", id, "parts"]);
    if (reaches(groups, id, id)) {
      wrong(["groups", id], "contains itself");
    }
  }
  guide.steps.forEach((step, i) => {
    for (const { name, path } of namesIn(step)) {
      const at = ["steps", i, ...path];
      if (path[0] !== "chapter") {
        known(name, at);
      } else if (!Object.hasOwn(groups, name)) {
        wrong(at, `"${name}" is no group`);
      }
    }
  });
  guide.choices?.forEach((c, i) => c.ways.forEach((w, k) => all(w.parts, ["choices", i, "ways", k, "parts"])));
  guide.finish?.add?.forEach((x, i) =>
    typeof x === "string" ? known(x, ["finish", "add", i]) : known(x.what, ["finish", "add", i, "what"]),
  );
  all(guide.finish?.through, ["finish", "through"]);
  looks(guide.finish?.view, ["finish"]);
  return [...problems, ...unknownPins(guide)];
}

function reaches(groups: NonNullable<Guide["groups"]>, from: string, to: string, seen = new Set<string>()): boolean {
  if (seen.has(from)) {
    return false;
  }
  seen.add(from);
  return (Object.hasOwn(groups, from) ? groups[from]!.parts : []).some((n) => n === to || reaches(groups, n, to, seen));
}

/** The files a guide needs, each once. */
export const guideFiles = (guide: Guide): string[] => [
  ...new Set([guide.model, ...Object.values(guide.parts ?? {}).map((p) => p.file)].filter((f) => f !== undefined)),
];

/** The languages a guide's texts are given in; none when all of them are plain. */
export function languages(guide: Guide): Set<string> {
  const texts = [
    guide.title,
    guide.intro,
    ...guide.steps.flatMap((s) => [s.title, s.text, chapterOf(s)?.title, chapterOf(s)?.text]),
    ...Object.values(guide.parts ?? {}).map((p) => p.name),
    ...(guide.choices ?? []).flatMap((c) => [c.title, c.text, ...c.ways.flatMap((w) => [w.title, w.text])]),
    guide.finish?.title,
    guide.finish?.text,
  ];
  return new Set(
    texts.flatMap((t) => (t && typeof t === "object" ? Object.keys(t) : [])).map((l) => l.split("-")[0]!.toLowerCase()),
  );
}
/** A text in the wanted language, else its base language, else that of another country, else English, else the first there is. */
export function say(value: GuideText | undefined, language: string): string {
  if (value === undefined || typeof value === "string") {
    return value ?? "";
  }
  const baseOf = (l: string) => l.split("-")[0]!.toLowerCase();
  const base = baseOf(language);
  const near = Object.keys(value).find((l) => baseOf(l) === base);
  return (
    value[language] ?? value[base] ?? (near === undefined ? value.en : value[near]) ?? Object.values(value)[0] ?? ""
  );
}
