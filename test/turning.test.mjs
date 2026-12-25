/** A path whose poses turn about different axes, and every guide that is there: its movements stay as they were. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { parseGuide } from "../dist/format.js";
import { angle, moments, Timeline } from "../dist/timeline.js";

const [X, Y, Z] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const turn = (axis, degrees, move = [0, 0, 0], at = [0, 0, 0]) => ({ move, turn: { axis, degrees, at } });
const plan = (path, more = {}) =>
  new Timeline(
    parseGuide({
      format: "assembly-guide",
      version: 1,
      title: "T",
      steps: [{ title: "x", moves: [{ what: "a", path, ...more }] }],
    }),
    new Set(["a"]),
    100,
  );
/** The pose as the format says it, worked out here once more. */
const pose = ({ move = [0, 0, 0], turn: t = { axis: Z, degrees: 0 } }) => {
  const at = new Matrix4().makeTranslation(...(t.at ?? [0, 0, 0]));
  const r = new Matrix4().makeRotationAxis(new Vector3(...t.axis).normalize(), MathUtils.degToRad(t.degrees));
  return new Matrix4()
    .makeTranslation(...move)
    .multiply(at)
    .multiply(r)
    .multiply(at.clone().invert());
};
const near = (a, b, text) =>
  a.elements.forEach((x, i) => assert.ok(Math.abs(x - b.elements[i]) < 1e-5, `${text}: ${a.elements} / ${b.elements}`));
const rotation = (m) => new Quaternion().setFromRotationMatrix(m);
/** The run, its stretches, and where the part stands when it has a share of a piece behind it. */
const way = (t) => {
  const [run] = t.steps[0].runs;
  const { stretches } = run.ways[0];
  const stand = (piece, share) => t.matrices(0, run.from + t.reaches(stretches[0], piece, share)).get("a");
  return { run, stretches, stand };
};

test("a part goes through poses about different axes, and is turned the short way between them", () => {
  const path = [
    turn(X, 90, [50, 0, 20], [3, 4, 5]),
    turn(Y, 90, [20, 9, 30], [1, 2, 0]),
    turn([1, 1, 0], 40, [0, 0, 30]),
    [0, 0, 0],
  ];
  const { stand, stretches } = way(plan(path));
  const poses = path.map((p) => pose(Array.isArray(p) ? { move: p } : p));
  poses.slice(1).forEach((m, i) => {
    near(stand(i, 0), poses[i], `pose ${i}`);
    near(stand(i, 1), m, `pose ${i + 1}`);
    const [a, half, b] = [rotation(poses[i]), rotation(stand(i, 0.5)), rotation(m)];
    assert.ok(Math.abs(a.angleTo(half) - a.angleTo(b) / 2) < 1e-4, "halfway round");
    assert.ok(Math.abs(stand(i, 0.5).determinant() - 1) < 1e-9);
    // The point its later pose turns about goes straight.
    const at = new Vector3(...(path[i + 1].turn?.at ?? path[i].turn.at));
    const [p, q, r] = [poses[i], stand(i, 0.5), m].map((x) => at.clone().applyMatrix4(x));
    assert.ok(q.distanceTo(p.add(r).multiplyScalar(0.5)) < 1e-4, "straight");
  });
  assert.equal(stretches[0].do, "turn", "the reader is told");
  assert.equal(angle(stretches[0]), 0, "about several axes there is no angle to tell");
});

test("about the same axis it goes round as often as the angles say, also where another axis follows", () => {
  const { stand, stretches } = way(plan([turn([0, 0, 2], 720, [0, 0, 50]), turn(Z, 90, [0, 0, 20]), turn(X, 90)]));
  assert.equal(stretches[0].pieces[0][1].degrees - stretches[0].pieces[0][0].degrees, -630);
  near(stand(0, 0.5), pose(turn(Z, 405, [0, 0, 35])), "halfway");
  // A pose without a turn stands on the axis of its neighbour, on either side.
  const both = way(plan([turn(X, 360, [0, 0, 50]), [0, 0, 20], turn(Z, 360)]));
  near(both.stand(0, 0.25), pose(turn(X, 270, [0, 0, 42.5])), "about x");
  near(both.stand(1, 0.25), pose(turn(Z, 90, [0, 0, 15])), "about z");
});

test("half a turn between two axes goes the way the format says, there and back", () => {
  // Between half a turn about one axis and half a turn about another one lies half a turn about the third.
  for (const [a, b, about] of [
    [X, Y, Z],
    [Y, X, Z],
    [X, Z, Y],
    [Z, X, Y],
    [Y, Z, X],
    [Z, Y, X],
  ]) {
    for (const [one, other] of [
      [180, 180],
      [-180, 180],
      [180, -180],
    ]) {
      const { stand } = way(plan([turn(a, one, [0, 0, 9]), turn(b, other)]));
      const half = pose(turn(about, 90, [0, 0, 4.5])).multiply(pose(turn(a, one)));
      near(stand(0, 0.5), half, `${a} ${one} to ${b} ${other}`);
    }
  }
  // An axis that is neither level nor upright counts as seen from above; the other way round is the same.
  const slant = new Vector3(0, 1, 1).normalize().toArray();
  const end = pose(turn(slant, 180)).multiply(pose(turn(X, 90)));
  const q = rotation(end);
  const line = new Vector3(q.x, q.y, q.z).normalize();
  const { stand } = way(plan([turn(X, 90), turn(line.toArray(), MathUtils.radToDeg(2 * Math.acos(q.w)))]));
  near(stand(0, 0.5), pose(turn(slant, 90)).multiply(pose(turn(X, 90))), "slanted");
});

test("what looks along a way sees every corner, and turns in small pieces", () => {
  const path = [turn(X, 90, [50, 0, 0]), turn(Y, 90, [50, 0, 0]), turn(Z, 170, [0, 0, 0]), [0, 0, 0]];
  const t = plan(path);
  const { run } = way(t);
  const all = moments(run, 100).map((s) => t.matrices(0, s).get("a"));
  for (const p of path) {
    const m = pose(Array.isArray(p) ? { move: p } : p);
    assert.ok(all.some((x) => x.elements.every((v, i) => Math.abs(v - m.elements[i]) < 1e-3)));
  }
  assert.ok(all.slice(1).every((m, i) => rotation(m).angleTo(rotation(all[i])) < MathUtils.degToRad(5.1)));
});

test("every guide that is there plans as before: about one axis, straight from angle to angle", () => {
  let seen = 0;
  for (const folder of ["../examples/", "../site/demos/"]) {
    for (const name of readdirSync(new URL(folder, import.meta.url))) {
      const raw = JSON.parse(readFileSync(new URL(`${folder}${name}/guide.json`, import.meta.url), "utf8"));
      const guides = (raw.variants ?? [undefined]).map((v) => parseGuide(raw, v));
      for (const guide of guides) {
        const parts = new Set();
        const add = (n) => (guide.groups?.[n] ? guide.groups[n].parts.forEach(add) : parts.add(n));
        guide.steps.forEach((s) =>
          s.moves?.forEach((m) => [m, ...(m.with ?? []), ...(m.again ?? [])].forEach((x) => x.what && add(x.what))),
        );
        const t = new Timeline(guide, parts, 100);
        for (const w of t.steps.flatMap((s) => s.runs).flatMap((r) => r.ways)) {
          for (const s of w.stretches) {
            assert.equal(s.pieces, undefined, name);
            s.lengths.forEach((_, i) => {
              const [a, b] = [s.places[i], s.places[i + 1]];
              const now = t.along(w, t.reaches(s, i, 0.5));
              if (!s.total || a.bent || b.bent) {
                return;
              }
              // As it was from the first version on: the angle and the way, each in a straight line.
              const k =
                a.move.distanceTo(b.move) > 1e-9
                  ? now.move.distanceTo(a.move) / a.move.distanceTo(b.move)
                  : (now.degrees - a.degrees) / (b.degrees - a.degrees || 1);
              assert.ok(now.move.distanceTo(a.move.clone().lerp(b.move, k)) < 1e-6, name);
              assert.ok(Math.abs(now.degrees - MathUtils.lerp(a.degrees, b.degrees, k)) < 1e-6, name);
              seen++;
            });
          }
        }
      }
    }
  }
  assert.ok(seen > 100);
});
