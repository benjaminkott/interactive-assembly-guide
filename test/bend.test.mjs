import assert from "node:assert/strict";
import { test } from "node:test";
import { BufferAttribute } from "three";
import { range } from "../dist/bend.js";
import { parseGuide } from "../dist/format.js";
import { remarks } from "../dist/remarks.js";
import { Timeline } from "../dist/timeline.js";

const guide = (move, before = []) =>
  parseGuide({
    format: "assembly-guide",
    version: 1,
    title: "T",
    steps: [...before, { title: "x", text: "y", moves: [move] }],
  });
const plan = (bend) => new Timeline(guide({ what: "a", bend }), new Set(["a"]), 100);
/** Where points of the finished part are at `time`. */
function at(t, time, points) {
  const stand = t.matrices(0, time).get("a");
  const flat = new Float32Array(points.flat());
  if (!stand.bent) {
    return points;
  }
  const c = stand.bent.bend.coords(new BufferAttribute(flat, 3));
  const to = new Float32Array(flat.length);
  stand.bent.bend.apply(stand.bent, c, range(c), to);
  return points.map((_, i) => [...to.slice(3 * i, 3 * i + 3)].map((v, k) => v + stand.elements[12 + k]));
}
const close = (a, b, by = 0.02) =>
  a.forEach((p, i) =>
    p.forEach((v, k) => assert.ok(Math.abs(v - b[i][k]) < by, `${JSON.stringify(a)} is not ${JSON.stringify(b)}`)),
  );
// A bridge of 10 up, 20 across, 10 down; points on it, and one 1 outside its top.
const bridge = [
  [0, -10, 0],
  [0, -10, 10],
  [0, 10, 10],
  [0, 10, 0],
];
const points = [
  [3, -10, 0],
  [3, -10, 10],
  [3, 0, 11],
  [3, 10, 10],
  [3, 10, 0],
];

test("a strip starts flat, keeps its length and ends bent in its place", () => {
  const t = plan({
    line: bridge,
    from: [
      {
        line: [
          [0, -20, 10],
          [0, 20, 10],
        ],
        move: [0, 0, 30],
      },
      {
        line: [
          [0, -20, 10],
          [0, 20, 10],
        ],
      },
    ],
  });
  const [one, two] = t.steps[0].runs[0].ways[0].stretches;
  const from = t.steps[0].runs[0].from;
  const flat = [
    [3, -20, 10],
    [3, -10, 10],
    [3, 0, 11],
    [3, 10, 10],
    [3, 20, 10],
  ];
  close(
    at(t, 0, points),
    flat.map(([x, y, z]) => [x, y, z + 30]),
  );
  close(at(t, from + one.to, points), flat);
  assert.deepEqual(at(t, 99, points), points);
  const mid = at(t, from + (two.from + two.to) / 2, points);
  const d = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  assert.ok(Math.abs(d(mid[0], mid[1]) - 10) < 0.02);
  assert.ok(mid[0][2] < 9 && mid[0][2] > 1);
  close([mid[2]], [points[2]]);
  assert.ok(Math.abs(mid[0][1] + mid[4][1]) < 0.02, "both ends alike");
  assert.equal(one.do, undefined);
  assert.equal(two.do, "bend");
});
test("a band that closes to a ring lies flat with both ends whole", () => {
  // A square ring of 40 a side, its joint in a corner; the points lie 1 outside, close to the joint on either side.
  const ring = [
    [0, 0, 0],
    [0, 40, 0],
    [0, 40, 40],
    [0, 0, 40],
    [0, 0, 0],
  ];
  const line = [
    [0, 0, 0],
    [0, 160, 0],
  ];
  const t = plan({ line: ring, from: [{ line }] });
  close(
    at(t, 0, [
      [3, 0.5, -1],
      [3, 39, -1],
      [3, -1, 39],
      [3, -1, 0.5],
    ]),
    [
      [3, 0.5, -1],
      [3, 39, -1],
      [3, 121, -1],
      [3, 159.5, -1],
    ],
  );
});
test("a part bends at an even pace", () => {
  const line = [
    [0, -20, 10],
    [0, 20, 10],
  ];
  const t = plan({ line: bridge, from: [{ line, seconds: 2 }] });
  const { from } = t.steps[0].runs[0];
  // The end's direction tells how far it is: 90 degrees in 2 s, never faster than 1.6 times the average.
  const turned = Array.from({ length: 21 }, (_, i) => {
    const [a, b] = at(t, from + i / 10, points);
    return (Math.atan2(b[2] - a[2], b[1] - a[1]) * 180) / Math.PI;
  });
  const steps = turned.slice(1).map((v, i) => v - turned[i]);
  assert.ok(steps.every((d) => d > 0));
  assert.ok(Math.max(...steps) < (1.6 * 90) / 20, `${Math.max(...steps)}`);
});
test("a roller runs along its line, straight beyond the end", () => {
  const t = plan({
    line: [
      [0, 0, 0],
      [0, 0, 20],
      [0, 30, 20],
    ],
    from: [{ slide: 40 }],
  });
  close(
    at(t, 0, [
      [0, 0, 0],
      [0, 0, 5],
      [0, -1, 0],
    ]),
    [
      [0, 20, 20],
      [0, 25, 20],
      [0, 20, 21],
    ],
  );
});
test("a rounded corner is as long as its arc", () => {
  const t = plan({
    line: [
      [0, 0, 0],
      [0, 0, 20],
      [0, 30, 20],
    ],
    round: 10,
    from: [{ slide: 10 + 5 * Math.PI }],
  });
  close(at(t, 0, [[0, 0, 0]]), [[0, 10, 20]]);
});
/** These guides only show what they need: that the parts have not come is not what is tested. */
const about = (...args) => remarks(...args).filter((p) => !p.message.includes("without having come"));

test("lines that cannot bend are refused, a jump is found", () => {
  assert.throws(
    () =>
      plan({
        line: [
          [0, 0, 0],
          [0, 0, 9],
        ],
        from: [{ slide: 4 }],
      }),
    /all straight/,
  );
  assert.throws(
    () =>
      plan({
        line: bridge,
        from: [
          {
            line: [
              [0, -20, 10],
              [5, 20, 10],
            ],
          },
        ],
      }),
    /one plane/,
  );
  assert.throws(
    () => guide({ what: "a", from: [0, 0, 1], bend: { line: bridge, from: [{ slide: 4 }] } }),
    /exactly one/,
  );
  const move = { what: "a", bend: { line: bridge, from: [{ slide: 4 }] } };
  const parts = new Set(["a", "b"]);
  assert.deepEqual(about(guide(move, [{ title: "w", show: ["b"] }]), parts), []);
  assert.match(remarks(guide(move, [{ title: "w", show: ["a", "b"] }]), parts).join(), /jumps to .*another shape/);
});
test("a part that bends once more begins where it was", () => {
  const into = { what: "a", bend: { line: bridge, from: [{ slide: 4 }] } };
  const again = (first) => ({ what: "a", bend: { line: bridge, from: [first, { slide: 4 }] } });
  const said = (move) => {
    const steps = [{ title: "w", text: "y", show: ["a", "b"], moves: [into] }];
    return about(guide(move, steps), new Set(["a", "b"])).join("\n");
  };
  assert.equal(said(again({})), "");
  assert.equal(said(again({ line: bridge, slide: 0 })), "");
  assert.match(said(again({ slide: 2 })), /jumps to .*another shape/);
  assert.match(said(again({ move: [0, 0, 5] })), /jumps to \[0, 0, 5\];/);
});
