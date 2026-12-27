import assert from "node:assert/strict";
import { test } from "node:test";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { Matrix4, Quaternion, Vector3 } from "three";
import { NotThisProduct, bambuGuide } from "../dist/bambu.js";
import { parseGuide } from "../dist/format.js";
import { partList } from "./bambu-studio.mjs";

/** A wedge: no turn but its own lays it on itself. */
const wedge = ([l, w, h], at = [0, 0, 0], turn = (p) => p) => ({
  points: [
    [0, 0, 0],
    [l, 0, 0],
    [l, w, 0],
    [0, w, 0],
    [0, 0, h],
    [0, w * 0.6, h],
  ].map((p) => turn(p).map((x, i) => x + at[i])),
  faces: [
    [0, 2, 1],
    [0, 3, 2],
    [0, 1, 4],
    [1, 2, 5],
    [1, 5, 4],
    [2, 3, 5],
    [3, 0, 4],
    [3, 4, 5],
  ],
});
const both = (...all) =>
  all.reduce((a, b) => ({
    points: [...a.points, ...b.points],
    faces: [...a.faces, ...b.faces.map((f) => f.map((v) => v + a.points.length))],
  }));
const mesh = ({ points, faces }, extra = "") =>
  `<mesh><vertices>${points.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join("")}</vertices><triangles>${faces.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"${extra}/>`).join("")}</triangles></mesh>`;
const lying = ([x, y, z]) => [x, -z, y];
const A = [30, 20, 12];
const B = [9, 7, 5];
const model = (parts) =>
  zipSync({
    "3D/3dmodel.model": strToU8(
      `<model><resources>${Object.entries(parts)
        .map(([n, m], i) => `<object id="${i + 1}" name="${n}" type="model">${mesh(m)}</object>`)
        .join("")}</resources></model>`,
    ),
  });
/** Plates as Bambu Studio saves them: object 2 is the base, object 4 both pins in one mesh, moved inside the object. */
const plates = (base = A) =>
  zipSync({
    "3D/3dmodel.model": strToU8(
      `<model><resources><object id="2" type="model"><components><component p:path="/3D/Objects/a.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components></object><object id="4" type="model"><components><component p:path="/3D/Objects/b.model" objectid="3" p:UUID="x" transform="1 0 0 0 1 0 0 0 1 5 0 0"/></components></object></resources><build/></model>`,
    ),
    "3D/Objects/a.model": strToU8(`<model><object id="1" type="model">${mesh(wedge(base))}</object></model>`),
    "3D/Objects/b.model": strToU8(
      `<model><object id="3" type="model">${mesh(both(wedge(B, [0, 0, 0], lying), wedge(B, [40, 0, 0], lying)), ' paint_color="4"')}</object></model>`,
    ),
    "Metadata/model_settings.config": strToU8(
      `<config><object id="2"><part id="1" subtype="normal_part" uuid="base"><metadata key="name" value="Base"/></part></object><object id="4"><part id="3" subtype="normal_part" uuid="pins"><metadata key="name" value="Pins"/></part></object></config>`,
    ),
  });
const product = {
  base: wedge(A),
  "pin, left": wedge(B, [2, 2, 40]),
  "pin, right": wedge(B, [15, 2, 40]),
  screw: wedge([3, 3, 3], [0, 0, 60]),
};
const guide = parseGuide({
  format: "assembly-guide",
  version: 1,
  title: "T",
  model: "m.3mf",
  parts: { "pin, left": { name: "Pin" }, "pin, right": { name: "Pin" }, screw: { kind: "bought" } },
  steps: [
    {
      title: "Pins in",
      text: "Press.",
      show: ["base", "pin, left", "pin, right"],
      moves: [
        {
          what: "pin, left",
          from: [0, 0, 30],
          with: [{ what: "pin, right", from: { turn: { axis: [0, 0, 1], degrees: 360 } } }],
        },
      ],
    },
    { title: "Done", moves: [{ what: "screw", from: [0, 0, 9] }] },
  ],
});
const read = (files, name) => JSON.parse(strFromU8(files[name]));

test("every printed part lies where the product has it, in every step", () => {
  const made = bambuGuide(plates(), guide, model(product));
  const files = unzipSync(made.file);
  const nodes = read(files, "Metadata/assembly_model.json").nodes;
  const steps = read(files, "Metadata/assembly_step.json").items;
  const settings = strFromU8(files["Metadata/model_settings.config"]);
  assert.deepEqual(nodes.map((n) => n.name).sort(), ["Pin 1", "Pin 2", "base"]);
  // As Bambu Studio loads it: a volume's own mesh, its middle on the origin, then the pose.
  const load = (leaf, pose = leaf.assemble_transform) => {
    const id = new RegExp(`<part id="(\\d+)"[^>]*uuid="${leaf.volume}"`).exec(settings)[1];
    const xml = Object.entries(files)
      .filter(([n]) => n.includes("Objects"))
      .map(([, b]) => new RegExp(`<object id="${id}"[\\s\\S]*?</object>`).exec(strFromU8(b))?.[0])
      .find(Boolean);
    const p = [...xml.matchAll(/<vertex x="([^"]*)" y="([^"]*)" z="([^"]*)"/g)].map((m) => m.slice(1).map(Number));
    const mid = [0, 1, 2].map((i) => (Math.min(...p.map((q) => q[i])) + Math.max(...p.map((q) => q[i]))) / 2);
    const m = new Matrix4().set(...pose);
    return p
      .map((q) =>
        new Vector3(...q.map((x, i) => x - mid[i]))
          .applyMatrix4(m)
          .toArray()
          .map((x) => Math.round(x * 100) / 100 + 0)
          .join(),
      )
      .sort();
  };
  const own = (n, by = [0, 0, 0]) =>
    product[n].points.map((p) => p.map((x, i) => Math.round((x + by[i]) * 100) / 100 + 0).join()).sort();
  const pins = nodes.filter((n) => n.name.startsWith("Pin")).map((n) => load(n.nodes[0]));
  assert.deepEqual(load(nodes.find((n) => n.name === "base").nodes[0]), own("base"));
  assert.deepEqual(pins.map(String).sort(), [own("pin, left"), own("pin, right")].map(String).sort());
  const [start] = steps[0].keyframes;
  const pose = (frame, i) =>
    load(nodes[i].nodes[0], frame.volume_transformations.find((v) => v.object_id === i).transformation);
  const left = nodes.findIndex((n) => String(load(n.nodes[0])) === String(own("pin, left")));
  assert.deepEqual(pose(start, left), own("pin, left", [0, 0, 30]));
  assert.deepEqual(pose(steps[0].keyframes.at(-1), left), own("pin, left"));
  assert.ok(steps[0].keyframes.length >= 4, "a whole turn is cut");
  assert.deepEqual(
    steps[0].keyframes.map((k) => k.id),
    [1, ...steps[0].keyframes.slice(1, -1).map((_, i) => i + 2), 0],
  );
  assert.ok(
    steps.every((s) => !s.is_final_assembly),
    "a part first seen in the last step counts too",
  );
  assert.equal(steps.at(-1).children.length, 3);
});
/** The model as other programs write it: meshes at the origin, and the file says where they go. */
const placedModel = () => {
  const at = (x, y, z, mirror = 1) => `transform='${mirror} 0 0 0 1 0 0 0 1 ${x} ${y} ${z}'`;
  // The left pin is there in a mirror, and turned back by its place; the right one is a piece of a piece.
  const pin = wedge(B);
  const mirrored = {
    points: pin.points.map(([x, y, z]) => [-x, y, z]),
    faces: pin.faces.map(([a, b, c]) => [a, c, b]),
  };
  const objects = [
    `<object id='1' name='base' type='model'>${mesh(wedge(A)).replaceAll('"', "'")}</object>`,
    `<object id='2' name='pin, left' type='model'>${mesh(mirrored)}</object>`,
    `<object id='3' type='model'>${mesh(pin)}</object>`,
    `<object id='4' type='model'><components><component objectid='3' ${at(10, 0, 0)}/></components></object>`,
    `<object id='5' name='pin, right' type='model'><components><component objectid='4' ${at(0, 2, 0)}/></components></object>`,
    `<object id='6' name='screw' type='model'>${mesh(wedge([3, 3, 3]))}</object>`,
    `<object id='7' name='base' type='model'>${mesh(wedge([99, 99, 99]))}</object>`,
  ];
  const items = [
    "<item objectid='1'/>",
    `<item objectid='2' ${at(2, 2, 40, -1)}/>`,
    `<item objectid='5' ${at(5, 0, 40)}/>`,
    `<item objectid='6' ${at(0, 0, 60)}/>`,
  ];
  return zipSync({
    "_rels/.rels": strToU8(
      "<Relationships><Relationship Target='/Metadata/plate_1.png' Id='p' Type='http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail'/><Relationship Target='/3D/main.model' Id='r' Type='http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel'/></Relationships>",
    ),
    "3D/a.model": strToU8("<model unit='inch'><resources/><build/></model>"),
    "3D/main.model": strToU8(
      `<model unit='millimeter'><resources>${objects.join("")}</resources><build>${items.join("")}</build></model>`,
    ),
  });
};
test("a part stands where the model file puts it, not where its mesh does", () => {
  const steps = (file) => {
    const files = unzipSync(bambuGuide(plates(), guide, file).file);
    const ids = new Map();
    return ["Metadata/assembly_model.json", "Metadata/assembly_step.json"].map((name) =>
      strFromU8(files[name]).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, (id) => {
        ids.set(id, ids.get(id) ?? `id ${ids.size}`);
        return ids.get(id);
      }),
    );
  };
  assert.deepEqual(steps(placedModel()), steps(model(product)));
});
test("an object that the model lays out twice is wanted twice, one it does not lay out is no part", () => {
  const file = (items) =>
    zipSync({
      "3D/3dmodel.model": strToU8(
        `<model><resources><object id="1" name="base">${mesh(wedge(A))}</object><object id="2" name="pin">${mesh(wedge(B))}</object></resources><build><item objectid="1"/>${items}</build></model>`,
      ),
    });
  const own = parseGuide({
    format: "assembly-guide",
    version: 1,
    title: "T",
    model: "m.3mf",
    steps: [{ title: "Pins in", show: ["base", "pin"] }],
  });
  const pins =
    '<item objectid="2" transform="1 0 0 0 1 0 0 0 1 2 2 40"/><item objectid="2" transform="1 0 0 0 1 0 0 0 1 15 2 40"/>';
  const files = unzipSync(bambuGuide(plates(), own, file(pins)).file);
  const leaves = read(files, "Metadata/assembly_model.json").nodes.flatMap((n) => n.nodes ?? [n]);
  const middles = leaves.map((n) => [3, 7, 11].map((i) => Math.round(n.assemble_transform[i] * 10) / 10).join());
  assert.ok(middles.includes("6.5,5.5,42.5") && middles.includes("19.5,5.5,42.5"), middles.join(" | "));
  assert.throws(() => bambuGuide(plates(), own, file("")), NotThisProduct);
});
test("a path about several axes keeps all its poses, and no frame turns so far that another way round is as short", () => {
  const about = (axis, degrees, move) => ({ move, turn: { axis, degrees } });
  // From half a turn about x to half a turn about y it is half a turn about z.
  const path = [
    about([1, 0, 0], 180, [0, 0, 60]),
    about([0, 1, 0], 180, [0, 0, 40]),
    about([0, 0, 1], 90, [0, 0, 20]),
    [0, 0, 0],
  ];
  const frames = drawn({ moves: [{ what: "pin, left", path }] });
  const [last] = frames.slice(-1);
  const turned = (frame, i) => {
    const [m, home] = [frame, last].map((f) => new Matrix4().set(...f.volume_transformations[i].transformation));
    return new Quaternion().setFromRotationMatrix(m.multiply(home.invert()));
  };
  const i = frames[0].volume_transformations.findIndex((_, k) => turned(frames[0], k).w < 0.9);
  assert.ok(i >= 0, "one of them is turned");
  const all = frames.map((f) => turned(f, i));
  for (const { turn } of path.slice(0, 3)) {
    const q = new Quaternion().setFromAxisAngle(new Vector3(...turn.axis), (turn.degrees * Math.PI) / 180);
    assert.ok(
      all.some((x) => x.angleTo(q) < 1e-3),
      `the pose turned about ${turn.axis}`,
    );
  }
  assert.ok(all.slice(1).every((q, k) => q.angleTo(all[k]) < (121 * Math.PI) / 180));
  // The frame in the middle of the half turn says which way round.
  const half = new Quaternion()
    .setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI));
  assert.ok(all.some((x) => x.angleTo(half) < 1e-3));
});
test("two bodies of one mesh become two volumes and keep their paint", () => {
  const files = unzipSync(bambuGuide(plates(), guide, model(product)).file);
  const xml = strFromU8(files["3D/Objects/b.model"]);
  assert.equal([...xml.matchAll(/<object /g)].length, 2);
  assert.equal([...xml.matchAll(/paint_color="4"/g)].length, 16);
  assert.equal([...strFromU8(files["3D/3dmodel.model"]).matchAll(/<component /g)].length, 3);
});
test("plates of another size are refused", () => {
  assert.throws(
    () => bambuGuide(plates([33, 20, 12]), guide, model(product)),
    (e) => e instanceof NotThisProduct && /"base" is on no plate/.test(e.message),
  );
});
test("a model without one of the guide's parts is another product", () => {
  const { screw: _, ...rest } = product;
  assert.throws(
    () => bambuGuide(plates(), guide, model(rest)),
    (e) => e instanceof NotThisProduct && /no "screw"/.test(e.message),
  );
});

const step = (extra) =>
  parseGuide({
    format: "assembly-guide",
    version: 1,
    title: "T",
    model: "m.3mf",
    parts: { "pin, left": { name: "Pin" }, "pin, right": { name: "Pin" }, screw: { kind: "bought", name: "Screw" } },
    supplies: [{ name: "Glue stick" }],
    steps: [
      {
        title: "Pins in",
        text: "Press.",
        show: ["base", "pin, left", "pin, right", "screw"],
        view: { turn: 30, tilt: 20 },
        ...extra,
      },
    ],
  });
const drawn = (extra, language) =>
  read(unzipSync(bambuGuide(plates(), step(extra), model(product), language).file), "Metadata/assembly_step.json")
    .items[0].keyframes;
const words = (frame) => frame.assembly_note.text_labels.map((l) => l.text);
const down = { what: "pin, left", from: [0, 0, 30] };

test("text, warnings and tips come over, each for itself", () => {
  const [first, last] = drawn({
    notes: ["Nose to the front", { kind: "tip", text: "Goes by hand" }, { kind: "warning", text: "Breaks when bent" }],
    moves: [down],
  });
  const notes = first.assembly_note.text_labels;
  assert.deepEqual(notes.map((l) => l.text).slice(0, 4), [
    "You also need: Glue stick",
    "Press.",
    "Breaks when bent",
    "Nose to the front\nGoes by hand\nNot in the picture: Screw",
  ]);
  assert.equal(new Set(notes.slice(1, 4).map((l) => String(l.background_color))).size, 3, "each kind has its colour");
  assert.deepEqual(words(last).slice(0, 3), [
    "Press.",
    "Breaks when bent",
    "Nose to the front\nGoes by hand\nNot in the picture: Screw",
  ]);
});
test("cables are not drawn, and the step says so with each one from pin to pin", () => {
  const g = parseGuide({
    format: "assembly-guide",
    version: 1,
    title: "T",
    model: "m.3mf",
    parts: {
      base: { name: "Base", pins: [{ names: ["3V3", "GND", "GND#2"], at: [0, 0, 12], by: [2.54, 0, 0] }] },
      "pin, left": { name: "Pin", pins: [{ names: ["VIN"], at: [2, 2, 45] }] },
      screw: { kind: "bought" },
    },
    steps: [
      { title: "All", text: "Press.", show: ["base", "pin, left", "pin, right"], moves: [down] },
      {
        title: "Power",
        text: "Connect.",
        moves: [
          { wire: { from: "base.3V3", to: "pin, left.VIN", color: "red" } },
          { wire: { from: "base.GND#2", to: [90, 0, 0], color: "black" } },
        ],
      },
    ],
  });
  const made = bambuGuide(plates(), g, model(product));
  const text = read(unzipSync(made.file), "Metadata/assembly_step.json").items.map((i) =>
    words(i.keyframes.at(-1)).join("\n"),
  );
  assert.equal(made.wires, 2);
  assert.doesNotMatch(text[0], /wires/);
  assert.match(text[1], /The wires are not in the picture/);
  assert.match(text[1], /Base\s·\s3V3\s→\sPin\s·\sVIN\s\(red\)/);
  assert.match(text[1], /Base\s·\sGND\s→/);
  assert.doesNotMatch(text[1], /#2/);
});
test("glue, a click and a screw are Bambu Studio's own signs, on the part they are about", () => {
  for (const [end, sign, word] of [
    ["glue", "glue", "Glue"],
    ["click", "clip", "Click"],
    ["screw", "screw", "Screw in"],
  ]) {
    for (const frame of drawn({ moves: [{ ...down, end }] })) {
      const [note, ...more] = frame.assembly_note.arrow_svgs;
      assert.equal(more.length, 0);
      assert.equal(note.svg_name, sign);
      assert.ok(words(frame).includes(word));
      assert.equal(note.rays.length, 1);
      assert.deepEqual(
        note.rays[0].bound_volumes.map(
          ([o, v]) => frame.volume_transformations.find((t) => t.object_id === o && t.volume_idx === v).volume_name,
        ),
        ["Pin"],
      );
      assert.equal(
        words(frame).some((t) => t.includes("You need glue")),
        end === "glue",
      );
    }
  }
  assert.deepEqual(
    drawn({ moves: [{ ...down, end: "Nose first" }] }).map((f) => [
      f.assembly_note.arrow_svgs.length,
      words(f).includes("Nose first"),
    ]),
    [
      [0, true],
      [0, true],
    ],
  );
});
test("a cut is not drawn: the waste is on no plate, and a line names its sheet", () => {
  const made = bambuGuide(
    plates(),
    parseGuide({
      ...guide,
      parts: { ...guide.parts, screw: { name: "Offcut" } },
      groups: { sheet: { name: "Felt sheet", parts: ["base", "screw"] } },
      steps: [
        {
          title: "Cut",
          text: "Cut.",
          show: ["sheet"],
          moves: [
            {
              what: "screw",
              cut: true,
              path: [
                [0, 0, 0],
                [0, 0, 30],
              ],
            },
          ],
        },
        {
          title: "Pins",
          moves: [{ what: "pin, left", from: [0, 0, 9], with: [{ what: "pin, right", from: [0, 0, 9] }] }],
        },
      ],
    }),
    model(product),
  );
  const { items } = read(unzipSync(made.file), "Metadata/assembly_step.json");
  assert.ok(!made.parts.includes("screw"));
  assert.match(JSON.stringify(items[0]), /Not in the picture: Felt sheet/);
  assert.equal(items[0].keyframes.length, 1);
  assert.equal(items[0].children.length, 1);
});
test("a way has its arrow and its word, and the arrow's head is where the part goes", () => {
  const [first, last] = drawn({
    moves: [{ what: "pin, left", legs: [{ by: [0, 0, -30], do: "push" }], end: "click" }],
  });
  const [arrow] = first.assembly_note.plain_arrows;
  assert.ok(words(first).includes("Push · Click"));
  assert.ok(arrow.arrow_end_offset[1] < -50, "the tail stands over the head");
  assert.equal(last.assembly_note.plain_arrows.length, 0);
  assert.ok(words(last).includes("Click"));
  assert.ok(
    drawn({ moves: [{ what: "pin, left", legs: [{ by: [0, 0, -30], do: "push" }] }] }, "de").some((f) =>
      words(f).includes("Schieben"),
    ),
  );
});
test("equal parts have a picture each, with their count", () => {
  const own = parseGuide({
    ...guide,
    steps: [
      { title: "Pins in", text: "Press.", moves: [{ what: "pin, left", from: [0, 0, 30], again: ["pin, right"] }] },
    ],
  });
  const item = read(unzipSync(bambuGuide(plates(), own, model(product)).file), "Metadata/assembly_step.json").items[0];
  const counts = item.keyframes
    .map((f) => words(f).find((t) => /\d\s\/\s\d/.test(t)))
    .filter(Boolean)
    .map((t) => t.replace(/\s/g, ""));
  assert.deepEqual([...new Set(counts)], ["1/2", "2/2"]);
});
test("a turn says how far and which way round", () => {
  const turned = (degrees, tilt) =>
    words(
      drawn({
        view: { turn: 0, tilt },
        moves: [{ what: "pin, left", legs: [{ turn: { axis: [0, 0, 1], degrees } }] }],
      })[0],
    ).at(-1);
  assert.equal(turned(90, 60), "Turn 90° counterclockwise");
  assert.equal(turned(-90, 60), "Turn 90° clockwise");
  assert.equal(turned(90, -60), "Turn 90° clockwise");
});
test("a mark is a circle at its place with its words", () => {
  const {
    circle_notes: [circle],
    text_labels,
  } = drawn({ marks: [{ on: "base", text: "Flat side" }] })[0].assembly_note;
  assert.deepEqual(circle.pos_offset, [-18, -18], "round the middle of the part");
  assert.equal(text_labels.at(-1).text, "Flat side");
  assert.deepEqual(text_labels.at(-1).bound_volumes, circle.bound_volumes);
});
test("what is behind something is not pointed at, and what has two bodies is pointed at twice", () => {
  const both = { ...down, with: [{ what: "pin, right", from: [0, 0, 30] }], end: "glue" };
  assert.equal(drawn({ view: { turn: 0, tilt: 60 }, moves: [both] })[0].assembly_note.arrow_svgs[0].rays.length, 2);
  assert.equal(drawn({ view: { turn: 90, tilt: 0 }, moves: [both] })[0].assembly_note.arrow_svgs[0].rays.length, 1);
});
test("Bambu Studio credits every part with the steps the guide gives it, whatever numbers it hands out", () => {
  const files = unzipSync(bambuGuide(plates(), guide, model(product)).file);
  const nodes = read(files, "Metadata/assembly_model.json");
  const steps = read(files, "Metadata/assembly_step.json");
  const told = nodes.nodes.map((n) => ({ name: n.name, steps: [1, 2] }));
  for (let first = 1; first < 3000; first++) {
    assert.deepEqual(partList(nodes, steps, first), told, `first number ${first}`);
  }
  // The control: with numbers of our own, some start hands a step to another part.
  const numbered = {
    ...steps,
    items: steps.items.map((i) => ({
      ...i,
      children: i.children.slice(1).map((c) => ({ ...c, object_id: 1001 + c.object_idx })),
    })),
  };
  const right = JSON.stringify(partList(nodes, numbered, 1));
  assert.ok(
    Array.from({ length: 3000 }, (_, f) => f + 1).some((f) => JSON.stringify(partList(nodes, numbered, f)) !== right),
  );
});

/** A third object on the plates, a wedge of its own size: another way to fill the same place. */
const SPARE = [22, 11, 6];
const more = (name = "Insert (small cards)") => {
  const f = unzipSync(plates());
  const put = (n, from, to) => {
    f[n] = strToU8(strFromU8(f[n]).replace(from, to));
  };
  put(
    "3D/3dmodel.model",
    "</resources>",
    `<object id="6" type="model"><components><component p:path="/3D/Objects/c.model" objectid="5" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components></object></resources>`,
  );
  f["3D/Objects/c.model"] = strToU8(`<model><object id="5" type="model">${mesh(wedge(SPARE))}</object></model>`);
  put(
    "Metadata/model_settings.config",
    "</config>",
    `<object id="6"><metadata key="name" value="${name}"/><part id="5" subtype="normal_part" uuid="spare"><metadata key="name" value="x"/></part></object></config>`,
  );
  return zipSync(f);
};
const counts = (made) => {
  const f = unzipSync(made.file);
  return {
    plates: [...strFromU8(f["3D/3dmodel.model"]).matchAll(/<object /g)].length,
    list: partList(read(f, "Metadata/assembly_model.json"), read(f, "Metadata/assembly_step.json"), 1),
  };
};
test("what the guide leaves out on the plates is named", () => {
  assert.deepEqual(bambuGuide(plates(), guide, model(product)).left, []);
  assert.deepEqual(bambuGuide(more("A &amp; B"), guide, model(product)).left, ["A & B"]);
});
test("a small part beside a large one in the same object is found, a wrong one keeps the object out", () => {
  const kit = (small) => {
    const f = unzipSync(plates());
    f["3D/Objects/a.model"] = strToU8(
      `<model><object id="1" type="model">${mesh(both(wedge(A), wedge(small, [50, 0, 0], lying)))}</object></model>`,
    );
    return zipSync(f);
  };
  const KEY = [6, 5, 4];
  const small = parseGuide({ ...guide, steps: [{ title: "All", show: ["base", "key", "pin, left", "pin, right"] }] });
  const whole = model({ ...product, key: wedge(KEY, [1, 1, 12]) });
  const made = bambuGuide(kit(KEY), small, whole);
  assert.deepEqual(made.left, []);
  assert.deepEqual([...made.parts].sort(), ["base", "key", "pin, left", "pin, right"]);
  assert.throws(
    () => bambuGuide(kit([6, 5, 3]), small, whole),
    (e) => e instanceof NotThisProduct && /"base" is on no plate/.test(e.message),
  );
});
test("what the product has more often than the plates is the same volume again, and is named with its number", () => {
  const three = parseGuide({
    ...guide,
    steps: [
      {
        title: "All",
        show: ["base", "pin, left", "pin, right", "one", "two", "three"],
        moves: [{ what: "two", from: [0, 0, 30] }],
      },
    ],
  });
  const made = bambuGuide(
    more("Spare"),
    three,
    model({
      ...product,
      one: wedge(SPARE, [1, 1, 12]),
      two: wedge(SPARE, [1, 1, 30]),
      three: wedge(SPARE, [20, 1, 30], lying),
    }),
  );
  const { plates: objects, list } = counts(made);
  const files = unzipSync(made.file);
  assert.deepEqual(made.copies, [{ name: "Spare", count: 3 }]);
  assert.equal(objects, 3, "the plates stay as they are");
  assert.ok(list.every((p) => p.steps.length));
  const nodes = read(files, "Metadata/assembly_model.json").nodes;
  const same = ["one", "two", "three"].map((n) => nodes.find((x) => x.name === n).nodes[0]);
  assert.deepEqual(
    same.map((n) => n.volume),
    ["spare", "spare", "spare"],
  );
  assert.equal(new Set(same.map((n) => String(n.assemble_transform))).size, 3);
  const start = read(files, "Metadata/assembly_step.json").items[0].keyframes[0].volume_transformations;
  const z = (n) => start.find((v) => v.object_id === nodes.findIndex((x) => x.name === n)).transformation[11];
  assert.equal(z("two") - z("one"), 48, "only the one that moves is up");
  // Bambu Studio shows a volume once in an object: copies in one part are objects of their own.
  const one = parseGuide({
    ...guide,
    parts: { ...guide.parts, spares: { name: "Spare" } },
    steps: [{ title: "All", show: ["base", "pin, left", "pin, right", "spares"] }],
  });
  const split = read(
    unzipSync(
      bambuGuide(
        more("Spare"),
        one,
        model({ ...product, spares: both(wedge(SPARE, [1, 1, 12]), wedge(SPARE, [1, 1, 30])) }),
      ).file,
    ),
    "Metadata/assembly_model.json",
  ).nodes;
  assert.deepEqual(
    split.map((n) => [n.name, n.nodes.length]).filter(([n]) => n.startsWith("Spare")),
    [
      ["Spare 1", 1],
      ["Spare 2", 1],
    ],
  );
  assert.deepEqual(bambuGuide(plates(), guide, model(product)).copies, []);
});
test("an optional part comes from a file of its own, and is finished in the place it fills", () => {
  const extra = parseGuide({
    ...guide,
    parts: { ...guide.parts, spare: { file: "extras.3mf", object: "small: insert", name: "Insert" } },
    steps: [
      guide.steps[0],
      {
        title: "Optional",
        show: ["base", "spare"],
        moves: [
          {
            what: "spare",
            path: [
              [60, 0, 0],
              [0, 0, 30],
              [0, 0, 0],
              [60, 0, 0],
            ],
          },
        ],
      },
    ],
  });
  const made = bambuGuide(more(), extra, model(product), "en", {
    "extras.3mf": model({ "large: insert": wedge(B), "small: insert": wedge(SPARE, [1, 1, 12]) }),
  });
  const { plates: objects, list } = counts(made);
  const nodes = read(unzipSync(made.file), "Metadata/assembly_model.json").nodes;
  assert.deepEqual(made.left, []);
  assert.equal(objects, 3);
  assert.ok(
    list.every((p) => p.steps.length),
    "none is Unassembled",
  );
  assert.deepEqual(
    [3, 7, 11].map((i) => nodes.find((n) => n.name === "Insert").nodes[0].assemble_transform[i]),
    [1 + 11, 1 + 5.5, 12 + 3],
  );
  assert.throws(() => bambuGuide(more(), extra, model(product)), /extras.3mf is not there/);
});
test("of two printed bodies of one shape each part gets the one it asks for", () => {
  const twice = (() => {
    const f = unzipSync(more("Spare, red"));
    const put = (n, from, to) => {
      f[n] = strToU8(strFromU8(f[n]).replace(from, to));
    };
    put(
      "3D/3dmodel.model",
      "</resources>",
      `<object id="8" type="model"><components><component p:path="/3D/Objects/d.model" objectid="7" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components></object></resources>`,
    );
    f["3D/Objects/d.model"] = strToU8(`<model><object id="7" type="model">${mesh(wedge(SPARE))}</object></model>`);
    put(
      "Metadata/model_settings.config",
      "</config>",
      `<object id="8"><metadata key="name" value="Spare, blue"/><part id="7" subtype="normal_part" uuid="blue"><metadata key="name" value="x"/></part></object></config>`,
    );
    return zipSync(f);
  })();
  for (const [colour, uuid] of [
    ["red", "spare"],
    ["blue", "blue"],
  ]) {
    const two = parseGuide({
      ...guide,
      parts: { ...guide.parts, one: {}, other: { print: `*${colour}` } },
      steps: [guide.steps[0], { title: "Both", show: ["base", "one", "other"] }],
    });
    const made = bambuGuide(
      twice,
      two,
      model({ ...product, one: wedge(SPARE, [1, 1, 12]), other: wedge(SPARE, [1, 1, 30]) }),
    );
    assert.deepEqual(made.left, []);
    assert.equal(
      read(unzipSync(made.file), "Metadata/assembly_model.json").nodes.find((n) => n.name === "other").nodes[0].volume,
      uuid,
    );
  }
});
test("a part to choose that stands out of the product is beside it when finished, one that fits is in its place", () => {
  const finished = (at) => {
    const extra = parseGuide({
      ...guide,
      parts: { ...guide.parts, spare: { file: "extras.3mf", object: "spare", name: "Insert", optional: true } },
      steps: [
        guide.steps[0],
        {
          title: "Optional",
          show: ["base", "spare"],
          moves: [
            {
              what: "spare",
              path: [
                [60, 0, 0],
                [0, 0, 0],
                [60, 0, 0],
              ],
            },
          ],
        },
      ],
    });
    const made = bambuGuide(more(), extra, model(product), "en", { "extras.3mf": model({ spare: wedge(SPARE, at) }) });
    return read(unzipSync(made.file), "Metadata/assembly_model.json").nodes.find((n) => n.name === "Insert").nodes[0]
      .assemble_transform[3];
  };
  assert.equal(finished([1, 1, 2]), 12);
  assert.equal(finished([1, 1, 80]), 12 + 60);
});
test("while a step plays, its labels keep off each other in a small and in a large window", () => {
  // Bambu Studio then draws the product as large as camera_zoom says and stretches the notes' anchors with the window.
  const tall = model({ ...product, "pin, left": wedge(B, [2, 2, 12]), "pin, right": wedge(B, [15, 2, 12]) });
  const extra = { moves: [{ what: "pin, left", from: [0, 0, 60], end: "click" }], notes: ["Nose to the front"] };
  const frames = read(unzipSync(bambuGuide(plates(), step(extra), tall).file), "Metadata/assembly_step.json").items[0]
    .keyframes;
  for (const frame of frames) {
    const { view_matrix: v, projection_matrix: p, volume_transformations, assembly_note } = frame;
    for (const [width, height] of [
      [1280, 750],
      [1920, 1000],
      [2560, 1350],
      [1920, 1530],
    ]) {
      const boxes = assembly_note.text_labels
        .filter((l) => l.text)
        .map((l) => {
          const at = l.bound_volumes.map(
            ([o, i]) => volume_transformations.find((t) => t.object_id === o && t.volume_idx === i).transformation,
          );
          assert.equal(at.length, 1);
          const seen = (row) => v[row] * at[0][3] + v[row + 1] * at[0][7] + v[row + 2] * at[0][11] + v[row + 3];
          const left = (seen(0) * p[0] * width) / 2 + l.pos_offset[0];
          const top = (-seen(4) * p[5] * height) / 2 + l.pos_offset[1];
          return { text: l.text, left, top, right: left + l.size[0], bottom: top + l.size[1] };
        });
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          assert.ok(
            a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
            `${width}x${height}: "${a.text}" lies on "${b.text}"`,
          );
        }
      }
    }
  }
});
test("a wide label keeps its number in every picture, so Bambu Studio leaves its lines alone", () => {
  const steps = read(
    unzipSync(
      bambuGuide(
        plates(),
        parseGuide({
          ...guide,
          intro: "Hello.",
          steps: [
            { ...guide.steps[0], notes: ["One.", "Two."] },
            { ...guide.steps[1], text: "Turn.", notes: [{ kind: "warning", text: "Mind." }, "Three."] },
          ],
        }),
        model(product),
      ).file,
    ),
    "Metadata/assembly_step.json",
  ).items;
  const widths = steps.flatMap((s) => s.keyframes).map((k) => k.assembly_note.text_labels.map((l) => l.size[0]));
  const wide = widths.map((w) => w.filter((x) => x === 480).length);
  assert.equal(new Set(wide).size, 1);
  assert.ok(wide[0] >= 3);
  assert.ok(widths.every((w) => w.slice(0, wide[0]).every((x) => x === 480)));
});
test("the steps of all ways follow each other, each named after its way, with the parts that way has", () => {
  const own = parseGuide({
    ...guide,
    choices: [
      {
        title: "Which pin?",
        ways: [
          { name: "l", title: "Left", parts: ["pin, left"] },
          { name: "r", title: "Right", parts: ["pin, right"] },
        ],
      },
    ],
    supplies: [
      { name: "Cloth", for: ["r"] },
      { name: "Oil", not: ["r"] },
    ],
    steps: [
      { title: "Base", text: "Lay it down.", show: ["base"] },
      { title: "Push it", moves: [{ what: "pin, left", from: [0, 0, 30] }] },
      { title: "Press it", moves: [{ what: "pin, right", from: [0, 0, 30] }] },
      { title: "Look" },
    ],
  });
  const made = bambuGuide(plates(), own, model(product));
  const { items } = read(unzipSync(made.file), "Metadata/assembly_step.json");
  assert.equal(made.steps, 4);
  assert.deepEqual(
    items.map((i) => i.name),
    ["Base", "2 A (Left): Push it", "2 B (Right): Press it", "Look"],
  );
  assert.deepEqual(
    items.map((i) => i.children.map((c) => c.object_idx).length),
    [1, 2, 2, 2],
  );
  assert.notDeepEqual(items[1].children, items[2].children);
  assert.match(JSON.stringify(items[0]), /Cloth \(Right\), Oil \(Left\)/);
  // A step that takes two answers says the other one too.
  const two = parseGuide({
    ...guide,
    choices: [...own.choices, { title: "Oil it?", ways: [{ name: "oil", title: "With oil" }] }],
    steps: [...own.steps, { title: "Oil it", for: ["r", "oil"], show: ["base"] }],
  });
  assert.equal(
    read(unzipSync(bambuGuide(plates(), two, model(product)).file), "Metadata/assembly_step.json").items.at(-1).name,
    "Oil it (optional) (Only with: Right)",
  );
});
test("a guide with chapters: every step has both numbers, the first one its chapter's name, and what is built alone is alone", () => {
  const own = parseGuide({
    ...guide,
    groups: { pair: { parts: ["pin, left", "pin, right"] } },
    steps: [
      { chapter: "The base", title: "Lay it down", text: "Flat.", show: ["base"] },
      { chapter: { title: "The pins", makes: "pair" }, title: "One", moves: [{ what: "pin, left", from: [0, 0, 30] }] },
      { title: "Two", moves: [{ what: "pin, right", from: [0, 0, 30] }] },
      { title: "Put them in", moves: [{ what: "pair", from: [0, 0, 60] }] },
    ],
  });
  const { items } = read(unzipSync(bambuGuide(plates(), own, model(product)).file), "Metadata/assembly_step.json");
  assert.deepEqual(
    items.map((i) => i.name),
    ["1.1 The base: Lay it down", "2.1 The pins: One", "2.2 Two", "2.3 Put them in"],
  );
  assert.deepEqual(
    items.map((i) => i.children.length),
    [1, 1, 2, 3],
  );
});
test("the finished product has the first way of each choice alone, and each step stands in its own way's", () => {
  const own = parseGuide({
    ...guide,
    choices: [
      {
        title: "Which pin?",
        ways: [
          { name: "l", title: "Left", parts: ["pin, left"] },
          { name: "r", title: "Right", parts: ["pin, right"] },
        ],
      },
    ],
    steps: [
      { title: "Push it", show: ["base", "pin, left"], moves: [{ what: "pin, left", from: [0, 0, 30] }] },
      { title: "Press it", show: ["base", "pin, right"], moves: [{ what: "pin, right", from: [0, 0, 30] }] },
      { title: "Turn the base", show: ["base"], for: ["r"] },
    ],
  });
  const files = (g) => unzipSync(bambuGuide(plates(), parseGuide(g), model(product)).file);
  const f = files(own);
  const nodesOf = (f) => read(f, "Metadata/assembly_model.json").nodes;
  const nodes = nodesOf(f);
  // The pins are 9 x 7 x 5 and stand at x 2 and 15, y 2, z 40 to 45; the base is 20 deep and 12 high.
  const middles = (nodes) =>
    Object.fromEntries(nodes.map((n) => [n.name, [3, 7, 11].map((i) => n.nodes[0].assemble_transform[i])]));
  const at = middles(nodes);
  assert.deepEqual(at["Pin Left"], [6.5, 5.5, 42.5]);
  assert.ok(at["Pin Right"][1] - 3.5 > 20, "the other way's pin is behind the product and does not touch it");
  assert.equal(at["Pin Right"][2], 2.5, "and on the same floor");
  const { items } = read(f, "Metadata/assembly_step.json");
  const inSight = items.map((i) =>
    i.keyframes
      .at(-1)
      .volume_transformations.filter((v) => v.transformation[11] > -100)
      .map((v) => [nodes[v.object_id].name, ...[3, 7, 11].map((k) => v.transformation[k])].join(" "))
      .sort(),
  );
  assert.deepEqual(inSight, [
    ["Pin Left 6.5 5.5 42.5", "base 15 10 6"],
    ["Pin Right 19.5 5.5 42.5", "base 15 10 6"],
    ["Pin Right 19.5 5.5 42.5", "base 15 10 6"],
  ]);
  // A way that can be left out is in its place in the finished product.
  const one = files({
    ...own,
    choices: [{ title: "Pins?", ways: [{ name: "p", title: "Pins", parts: ["pin, left"] }] }],
    steps: own.steps.slice(0, 2),
  });
  assert.deepEqual(
    Object.values(middles(nodesOf(one)))
      .map((m) => m[1])
      .sort(),
    [10, 5.5, 5.5],
  );
});
test("parts of one name are called after their way, and have a number only where that is equal too", () => {
  const names = (parts, ways) =>
    read(
      unzipSync(
        bambuGuide(
          plates(),
          parseGuide({
            ...guide,
            parts,
            choices: [{ title: "Which?", ways }],
            steps: [
              { title: "Base", show: ["base"] },
              { title: "One", moves: [{ what: "pin, left", from: [0, 0, 30] }] },
              { title: "Two", moves: [{ what: "pin, right", from: [0, 0, 30] }] },
            ],
          }),
          model(product),
        ).file,
      ),
      "Metadata/assembly_model.json",
    )
      .nodes.map((n) => n.name)
      .sort();
  const pins = guide.parts;
  const left = { name: "l", title: "Left", parts: ["pin, left"] };
  const right = { name: "r", title: "Right", parts: ["pin, right"] };
  assert.deepEqual(names(pins, [left, right]), ["Pin Left", "Pin Right", "base"]);
  assert.deepEqual(
    names(pins, [
      { ...left, parts: ["pin, left", "pin, right"] },
      { name: "none", title: "None" },
    ]),
    ["Pin Left 1", "Pin Left 2", "base"],
  );
  assert.deepEqual(names({ ...pins, "pin, right": { name: "Peg" } }, [left, right]), ["Peg", "Pin", "base"]);
  assert.deepEqual(names({ ...pins, base: { name: "Pin Left" } }, [left, right]), ["Pin", "Pin Left", "Pin Right"]);
});
