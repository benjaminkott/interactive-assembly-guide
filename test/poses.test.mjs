import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { BoxGeometry, BufferAttribute, EdgesGeometry, Vector3 } from "three";
import { Bends, range } from "../dist/bend.js";
import { chosen, paged, picksOf, placesOf } from "../dist/choices.js";
import { loadParts, plain3mf } from "../dist/load.js";
import { Planner } from "../dist/planner.js";
import { openPoses } from "../dist/poses.js";
import { GuideError, resolveGuide } from "../dist/resolve.js";
import { packagesIn } from "../scripts/licences.ts";

/** A guide of this repository, its poses, and the timeline as the player plans it, with the pages of its chapters. */
async function both(folder) {
  const file = (name) => readFileSync(new URL(`../${folder}/${name}`, import.meta.url));
  const data = JSON.parse(file("guide.json"));
  const { guide } = resolveGuide(data, { ways: [] });
  const read = async (name) => file(name);
  const { guide: whole } = resolveGuide(data);
  const places = placesOf(whole);
  const { marks, ...own } = paged(chosen(whole, picksOf(whole), places), whole, places);
  const parts = await loadParts(whole, read, plain3mf);
  const { timeline } = new Planner(parts).plan(own.guide, marks);
  const pages = timeline.steps.flatMap((_, i) => (marks[i] === null ? [i] : []));
  return { guide, poses: await openPoses(guide, read), timeline, pages, parts };
}
const close = (a, b, by, what) => {
  assert.equal(a.length, b.length, what);
  const off = a.reduce((most, x, i) => Math.max(most, Math.abs(x - b[i])), 0);
  assert.ok(off < by, `${what}: ${off} off`);
};
/** Compares every part of a step with what the player draws at a time of it. */
function same({ poses, timeline, pages, parts }, step, share, time, gone = []) {
  const what = `step ${step} at ${share}`;
  const stands = timeline.matrices(pages[step - 1], time);
  const now = poses.at(step, share);
  const seen = [...timeline.steps[pages[step - 1]].visible].filter((n) => !gone.includes(n));
  assert.deepEqual([...now.keys()].sort(), seen.sort(), what);
  for (const [name, { matrix, bend }] of now) {
    const stand = stands.get(name);
    close(matrix.elements, stand.elements, 1e-6, `${what}, ${name}`);
    assert.equal(bend !== null, stand.bent !== null, `${what}, ${name} bends`);
    if (bend) {
      const { geometry } = parts.get(name);
      const own = poses.parts.get(name).geometry.clone();
      bend(own);
      const coords = stand.bent.bend.coords(geometry.getAttribute("position"));
      const to = new Float32Array(3 * coords.s.length);
      stand.bent.bend.apply(stand.bent, coords, range(coords), to);
      close(own.getAttribute("position").array, to, 1e-4, `${what}, the shape of ${name}`);
    }
  }
}
/** The time in the player at a share of a step: the moves one after the other, without what is between them. */
function timeAt({ runs }, share) {
  const own = runs.filter((r) => r.ways.length);
  let left = share * own.reduce((sum, r) => sum + r.to - r.from, 0);
  const run = own.find((r) => left < r.to - r.from || (left -= r.to - r.from) < 0);
  return run ? run.from + left : 0;
}

for (const [what, folder] of [
  ["groups in chapters", "examples/toy-harbour"],
  ["chapters and several moves in a step", "examples/brick-house"],
  ["choices", "examples/key-rail"],
  ["cables", "examples/esp32-sensor"],
  ["parts that bend, in a 3MF", "examples/tipper-truck"],
  ["a band folded over", "site/demos/band"],
  ["stages, turns and a click", "site/demos/moves"],
]) {
  test(`every part is where the player draws it: ${what}`, async () => {
    const all = await both(folder);
    assert.equal(all.pages.length, all.guide.steps.length);
    all.pages.forEach((page, i) => {
      same(all, i + 1, 0, 0);
      same(all, i + 1, 0.5, timeAt(all.timeline.steps[page], 0.5));
      same(all, i + 1, 1, Infinity);
    });
  });
}

test("what is cut off is there until its move has ended, and then it is gone", async () => {
  const all = await both("site/demos/cut");
  const { poses, timeline } = all;
  const [plan] = timeline.steps;
  same(all, 1, 0, 0);
  same(all, 1, 0.5, timeAt(plan, 0.5), timeAt(plan, 0.5) >= plan.runs[2].to ? ["offcut"] : []);
  same(all, 1, 1, Infinity, ["offcut"]);
  const lengths = plan.runs.map((r) => r.to - r.from);
  const total = lengths.reduce((a, b) => a + b);
  const cut = (lengths[0] + lengths[1] + lengths[2]) / total;
  same(all, 1, cut - 0.01, timeAt(plan, cut - 0.01));
  same(all, 1, cut + 0.01, timeAt(plan, cut + 0.01), ["offcut"]);
  assert.deepEqual(poses.moved(1), ["pad", "offcut", "template"]);
  assert.deepEqual([...poses.at(2, 0).keys()].sort(), ["pad", "tray"]);
  same(all, 2, 0.5, timeAt(timeline.steps[1], 0.5));
});

const box = (x) => ({
  box: [
    [x, 0, 0],
    [x + 10, 10, 10],
  ],
});
const small = () =>
  openPoses(
    resolveGuide({
      format: "assembly-guide",
      version: 1,
      title: "T",
      parts: { a: { ...box(0), color: "#112233" }, b: { ...box(20), kind: "bought" }, c: box(40) },
      groups: { pair: { parts: ["a", "b"] }, all: { parts: ["pair", "c"] } },
      steps: [
        {
          title: "x",
          moves: [
            { what: "a", from: [0, 0, 10], seconds: 1 },
            { what: "b", from: [0, 0, 20], seconds: 3 },
          ],
        },
        { title: "y", moves: [{ what: "pair", from: [0, 50, 0] }] },
        { title: "z", moves: [{ what: "c", from: [0, 0, 30] }] },
      ],
    }).guide,
    async () => assert.fail("no file is needed"),
  );
const spot = (pose) => new Vector3().setFromMatrixPosition(pose.matrix).toArray();

test("moves follow each other without a pause, and with names only theirs take time", async () => {
  const poses = await small();
  assert.deepEqual(spot(poses.at(1, 0).get("a")), [0, 0, 10]);
  close(spot(poses.at(1, 0.125).get("a")), [0, 0, 5], 1e-9, "half of the first second");
  assert.deepEqual(spot(poses.at(1, 0.125).get("b")), [0, 0, 20], "b still waits");
  close(spot(poses.at(1, 0.625).get("b")), [0, 0, 10], 1e-9, "a second and a half after a");
  close(spot(poses.at(1, 0.5, ["b"]).get("b")), [0, 0, 10], 1e-9, "b alone");
  assert.deepEqual([...poses.at(1, 0.5, ["b"]).keys()], ["b"]);
  close(spot(poses.at(2, 0.5, ["a"]).get("a")), [0, 25, 0], 1e-9, "a group carries its parts");
  assert.deepEqual(poses.at(2, 0.3, ["a"]).get("a"), poses.at(2, 0.3).get("a"));
  assert.deepEqual(poses.at(1, -1), poses.at(1, 0));
  assert.deepEqual(poses.at(1, 2), poses.at(1, 1));
});

test("parts, groups, and what a step moves", async () => {
  const poses = await small();
  assert.deepEqual(
    [...poses.parts].map(([name, { color, kind }]) => [name, color, kind]),
    [
      ["a", "#112233", "part"],
      ["b", "#b8b2a7", "bought"],
      ["c", "#b8b2a7", "part"],
    ],
  );
  assert.deepEqual(poses.members("all"), ["a", "b", "c"]);
  assert.deepEqual(poses.members("a"), ["a"]);
  assert.deepEqual(poses.members("nothing"), []);
  assert.deepEqual(poses.moved(1), ["a", "b"]);
  assert.deepEqual(poses.moved(2, ["b", "c"]), ["b"]);
  assert.deepEqual([...poses.at(2, 1).keys()], ["a", "b"], "c comes later");
  assert.equal(poses.at(2, 1, ["c"]).size, 0);
});

test("a wrong step, share or name is told, and so is a choice that is still open", async () => {
  const poses = await small();
  for (const step of [0, 4, 1.5, Number.NaN]) {
    assert.throws(() => poses.at(step, 0), RangeError);
    assert.throws(() => poses.moved(step), RangeError);
  }
  assert.throws(() => poses.at(1, Number.NaN), RangeError);
  assert.throws(() => poses.at(1, 0, ["nothing"]), /no part or group "nothing"/);
  assert.throws(() => poses.moved(1, ["nothing"]), RangeError);
  const data = JSON.parse(readFileSync(new URL("../examples/key-rail/guide.json", import.meta.url)));
  await assert.rejects(
    openPoses(resolveGuide(data).guide, async () => assert.fail("nothing is read")),
    GuideError,
  );
});

test("what is handed out is the caller's own, and nothing inner is on it", async () => {
  const poses = await small();
  const first = poses.at(1, 0);
  assert.deepEqual(Object.keys(first.get("a")), ["matrix", "bend"]);
  assert.deepEqual(Object.keys(first.get("a").matrix), ["elements"]);
  first.get("a").matrix.makeScale(9, 9, 9);
  first.delete("b");
  assert.deepEqual(spot(poses.at(1, 0).get("a")), [0, 0, 10]);
  assert.ok(poses.at(1, 0).has("b"));
});

test("a bend takes any geometry made from the part, with its normals", async () => {
  const line = [
    [0, 0, 0],
    [0, 0, 100],
  ];
  const flat = [
    [0, 0, 0],
    [100, 0, 0],
  ];
  const poses = await openPoses(
    resolveGuide({
      format: "assembly-guide",
      version: 1,
      title: "T",
      parts: {
        strip: {
          box: [
            [-1, 0, 0],
            [1, 10, 100],
          ],
        },
      },
      steps: [{ title: "x", moves: [{ what: "strip", bend: { line, from: [{ line: flat }] } }] }],
    }).guide,
    async () => assert.fail("no file is needed"),
  );
  const { geometry } = poses.parts.get("strip");
  const before = [...geometry.getAttribute("position").array];
  const { bend } = poses.at(1, 0).get("strip");
  const now = geometry.clone();
  bend(now);
  const { min, max } = now.boundingBox;
  close([...min.toArray(), ...max.toArray()], [0, 0, -1, 100, 10, 1], 1e-4, "it lies flat");
  assert.deepEqual([...geometry.getAttribute("position").array], before, "the part itself is as it was");
  // The box's first side looks along x when finished; flat it looks down.
  close(now.getAttribute("normal").array.slice(0, 3), [0, 0, -1], 1e-6, "normals turn with it");
  const edges = new EdgesGeometry(geometry);
  bend(edges);
  edges.computeBoundingBox();
  close(edges.boundingBox.max.toArray(), max.toArray(), 1e-4, "its edges lie with it");
  // A piece of the part goes where it is in the whole, also half way.
  const half = poses.at(1, 0.5).get("strip").bend;
  const whole = geometry.clone();
  half(whole);
  const piece = new BoxGeometry();
  piece.setAttribute("position", new BufferAttribute(Float32Array.from(before.slice(0, 6)), 3));
  piece.deleteAttribute("normal");
  piece.setIndex(null);
  half(piece);
  close(
    piece.getAttribute("position").array,
    whole.getAttribute("position").array.slice(0, 6),
    1e-4,
    "a piece of the part",
  );
  assert.equal(poses.at(1, 1).get("strip").bend, null);
});

test("one geometry is bent again and again from the finished shape, which is looked at once for each bend", async (t) => {
  const line = (...points) => ({ line: points.map(([x, z]) => [x, 0, z]) });
  const up = line([0, 0], [0, 100]);
  const strip = {
    what: "strip",
    bend: { ...up, from: [line([0, 0], [100, 0])] },
  };
  const other = { what: "strip", bend: { ...up, from: [line([0, 0], [0, 50], [50, 50])] } };
  const box = [
    [-1, 0, 0],
    [1, 10, 100],
  ];
  const poses = await openPoses(
    resolveGuide({
      format: "assembly-guide",
      version: 1,
      title: "T",
      parts: { strip: { box } },
      steps: [
        { title: "x", moves: [strip] },
        { title: "y", moves: [other] },
      ],
    }).guide,
    async () => assert.fail("no file is needed"),
  );
  const finished = poses.parts.get("strip").geometry;
  const before = finished.clone();
  const looked = t.mock.method(Bends.prototype, "coords");
  const seen = () => looked.mock.calls.filter((c) => c.arguments[0] === finished.getAttribute("position")).length;
  const array = (geometry, kind) => [...geometry.getAttribute(kind).array];
  // The room of the part is found with the first bend along each line.
  for (const step of [1, 2]) {
    poses.at(step, 0).get("strip").bend(finished.clone());
  }
  const rooms = seen();
  const own = finished.clone();
  const shapes = new Set();
  for (const [step, share] of [
    [1, 0],
    [2, 0.4],
    [1, 0.7],
    [2, 0],
    [1, 0.2],
    [1, 0],
  ]) {
    const { bend } = poses.at(step, share).get("strip");
    const fresh = finished.clone();
    bend(fresh);
    bend(own, finished);
    for (const kind of ["position", "normal"]) {
      assert.deepEqual(array(own, kind), array(fresh, kind), `${kind} at ${share} of step ${step}`);
      assert.deepEqual(array(finished, kind), array(before, kind), "the finished shape stays");
    }
    assert.deepEqual(own.boundingBox, fresh.boundingBox);
    shapes.add(array(own, "position").join());
  }
  assert.equal(shapes.size, 5, "the moments differ");
  assert.equal(seen() - rooms, 2, "once for each of the two bends");
});

test("a finished shape that does not fit the geometry is refused", async () => {
  const poses = await both("site/demos/band").then((all) => all.poses);
  const { bend } = poses.at(2, 0).get("band");
  const finished = poses.parts.get("band").geometry;
  const before = [...finished.getAttribute("position").array];
  assert.throws(() => bend(finished, finished), { name: "RangeError", message: /share their position/ });
  const shared = finished.clone().setAttribute("position", finished.getAttribute("position"));
  assert.throws(() => bend(shared, finished), RangeError);
  assert.throws(() => bend(new BoxGeometry(), finished), { name: "RangeError", message: /has 24: bend a clone/ });
  const lit = finished.clone();
  lit.computeVertexNormals();
  finished.deleteAttribute("normal");
  assert.throws(() => bend(lit, finished), { name: "RangeError", message: /no normal attribute/ });
  assert.deepEqual([...finished.getAttribute("position").array], before);
});

test("the built file needs only three and what the package brings itself", async () => {
  const { metafile } = await build({
    entryPoints: [new URL("../dist/poses.js", import.meta.url).pathname],
    bundle: true,
    write: false,
    format: "esm",
    outfile: "poses.js",
    metafile: true,
  });
  assert.deepEqual([...packagesIn(metafile)].sort(), ["fflate", "three", "zod"]);
  const own = Object.keys(metafile.inputs).filter((f) => !f.includes("node_modules"));
  for (const drawing of ["stage", "assembly-guide", "drawn-parts", "words"]) {
    assert.ok(!own.some((f) => f.endsWith(`/${drawing}.js`)), `${drawing}.js comes with it`);
  }
  const { exports } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url)));
  assert.deepEqual(exports["./poses.js"], { types: "./dist/poses.d.ts", default: "./dist/poses.js" });
});
