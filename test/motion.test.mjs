/** The guide as numbers: the parts are where the poses say, in the shape they have, and the files are what docs/motion.md says. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { promisify } from "node:util";
import { AnimationMixer, LoopOnce, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { openPoses } from "../dist/poses.js";
import { resolveGuide } from "../dist/resolve.js";
import { root } from "./browser.mjs";

const dir = mkdtempSync(join(tmpdir(), "guide-motion-"));
after(() => rmSync(dir, { recursive: true }));
const run = promisify(execFile);
const command = (...args) => run(process.execPath, [join(root, "dist/cli.js"), ...args]);

/** The files that the command writes, with a reader for their numbers. */
async function made(name, ...options) {
  const out = join(dir, `${name}${options.join("")}`);
  const { stdout } = await command("motion", join(root, "examples", name), "--out", out, ...options);
  const motion = JSON.parse(readFileSync(join(out, "motion.json"), "utf8"));
  const bytes = readFileSync(join(out, "motion.bin"));
  const read = ({ at, length, type }) => {
    assert.ok(at + 4 * length <= bytes.length, "a block lies in the file");
    const how = { f32: "readFloatLE", u32: "readUInt32LE", i32: "readInt32LE" }[type];
    return Array.from({ length }, (_, i) => bytes[how](at + 4 * i));
  };
  /** What keys say at a frame; undefined before the first one. */
  const at = ({ frames, values }, frame) => {
    const all = read(frames);
    const n = values.length / all.length;
    const i = all.findLastIndex((f) => f <= frame);
    return i < 0 ? undefined : read({ ...values, at: values.at + 4 * n * i, length: n });
  };
  return { motion, read, at, stdout };
}
const near = (a, b, by, what) =>
  a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < by, `${what}: ${x} is not ${b[i]}`));

test("at the end of each step every part is where the poses have it", async () => {
  const { motion, read, at } = await made("shelf-hook", "--fps", "10");
  assert.equal(motion.fps, 10);
  assert.deepEqual(motion.size, { width: 1920, height: 1080 });
  const folder = join(root, "examples/shelf-hook");
  const { guide } = resolveGuide(JSON.parse(readFileSync(join(folder, "guide.json"))), { ways: [] });
  const poses = await openPoses(guide, async (file) => readFileSync(join(folder, file)));
  let next = 0;
  for (const page of motion.pages) {
    assert.equal(page.start, next, "the pages follow each other without a gap");
    next = page.end + 1;
    for (const m of page.moments) {
      assert.ok(m.start >= page.start && m.start <= m.end && m.end <= page.end);
    }
    if (page.kind !== "step") {
      continue;
    }
    const now = poses.at(page.page, 1);
    for (const part of motion.parts) {
      const pose = now.get(part.name);
      assert.equal(at(part.opacity, page.end)[0] > 0, Boolean(pose), `${part.name} on page ${page.page}`);
      if (pose) {
        const e = pose.matrix.elements;
        const rows = [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => e[4 * c + r]));
        near(at(part.matrix, page.end), rows, 1e-3, `${part.name} on page ${page.page}`);
      }
    }
  }
  assert.equal(next, motion.frames);
  assert.deepEqual(
    motion.pages.map((p) => p.kind),
    ["overview", ...guide.steps.map(() => "step"), "finish"],
  );
  const last = motion.pages.at(-2);
  assert.deepEqual(last.marks, [
    { on: "hook", part: "hook", at: [0, -26, 20], text: "This end points up", start: last.start, end: last.end },
  ]);
  for (const { mesh, opacity } of motion.parts) {
    assert.equal(read(opacity.frames)[0], 0);
    assert.ok(Math.max(...read(mesh.triangles)) < mesh.points.length / 3);
  }
});
test("a shape has as many points as its mesh, and a guide says what is missing", async () => {
  const { motion, stdout } = await made("tipper-truck", "--step", "3", "--size", "tall", "--fps", "10");
  assert.equal(motion.pages.length, 1);
  assert.deepEqual(motion.size, { width: 1080, height: 1920 });
  assert.match(stdout, /1 pages, \d+ frames/);
  assert.deepEqual(motion.missing, ["glue"]);
  assert.ok(motion.pages[0].moments.some((m) => m.kind === "bend" && m.end > m.start));
  const bent = motion.parts.filter((p) => p.shape?.count > 5);
  assert.ok(bent.length, "a part changes its shape");
  for (const { shape, mesh } of bent) {
    assert.equal(shape.shapes.length, shape.count * mesh.points.length);
  }
});
test("a .glb has every part where the poses have it at the end of a step", async () => {
  const { motion } = await made("shelf-hook", "--fps", "10");
  const out = join(dir, "hook.glb");
  await command("motion", join(root, "examples/shelf-hook"), "--out", out, "--fps", "10");
  const bytes = readFileSync(out);
  const { scene, animations, cameras } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, "");
  assert.equal(cameras.length, 1);
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(animations[0]).setLoop(LoopOnce).play().clampWhenFinished = true;
  const folder = join(root, "examples/shelf-hook");
  const { guide } = resolveGuide(JSON.parse(readFileSync(join(folder, "guide.json"))), { ways: [] });
  const poses = await openPoses(guide, async (file) => readFileSync(join(folder, file)));
  const named = new Map(scene.children.map((o) => [o.userData.name ?? o.name, o]));
  for (const page of motion.pages.filter((p) => p.kind === "step")) {
    mixer.setTime(page.end / 10);
    scene.updateMatrixWorld(true);
    const now = poses.at(page.page, 1);
    for (const { name } of motion.parts) {
      const node = named.get(name);
      assert.equal(node.scale.x > 0.5, now.has(name), `${name} on page ${page.page}`);
      if (now.has(name)) {
        const [x, y, z] = new Vector3(10, 20, 30).applyMatrix4(now.get(name).matrix).toArray();
        const there = new Vector3(0.01, 0.03, -0.02).applyMatrix4(node.matrixWorld).toArray();
        near(there, [x / 1000, z / 1000, -y / 1000], 1e-5, `${name} on page ${page.page}`);
      }
    }
  }
});
test("a picture rate that cannot be is refused", async () => {
  for (const fps of ["0", "abc", "241"]) {
    await assert.rejects(command("motion", join(root, "examples/shelf-hook"), "--out", dir, "--fps", fps), {
      stderr: /--fps is a number from 1 to 240/,
    });
  }
});
