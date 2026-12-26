/** The film as the apps want it: its sizes, the same time for every picture, and nothing cut off. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { chromium } from "@playwright/test";
import { ALL_FORMATS, BufferSource, EncodedPacketSink, Input } from "mediabunny";
import { isShape, ratioOf, scaled, SHAPES } from "../dist/film-size.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "guide-film-"));
const run = promisify(execFile);
const command = (...args) => run(process.execPath, [join(root, "dist/cli.js"), ...args]);
const hook = join(root, "examples/shelf-hook");
let browser;
before(async () => {
  const args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  browser = await chromium.launch({ channel: "chrome", args });
});
after(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true });
});

async function open(name) {
  const file = join(dir, `${name}.html`);
  await command("build", join(root, "examples", name), "--single", file);
  const page = await browser.newPage({ viewport: { width: 1200, height: 720 }, locale: "en-GB" });
  await page.goto(pathToFileURL(file).href);
  await page.locator("assembly-guide canvas").waitFor();
  return { page, guide: page.locator("assembly-guide") };
}
/** What a file says of its pictures. */
async function told(bytes) {
  const input = new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  const times = [];
  for await (const p of new EncodedPacketSink(track).packets()) {
    times.push([p.timestamp, p.duration]);
  }
  times.sort((a, b) => a[0] - b[0]);
  return { width: track.displayWidth, height: track.displayHeight, codec: track.codec, times };
}
const evenly = (times) =>
  times.every(([at, lasts], i) => Math.abs(at - i / 25) < 1e-3 && Math.abs(lasts - 1 / 25) < 1e-3);

test("the shapes have the pixels that the apps ask for, and one layout", () => {
  const pixels = Object.entries(SHAPES).map(([name, s]) => `${name} ${s.width}x${s.height} ${ratioOf(s)}`);
  assert.deepEqual(pixels, [
    "wide 1920x1080 1.5",
    "tall 1080x1920 1.5",
    "portrait 1080x1350 1.5",
    "square 1080x1080 1.5",
  ]);
  assert.equal(ratioOf({ width: 640, height: 360 }), 1, "a small film stays as it is");
  assert.deepEqual(scaled({ width: 321, height: 241 }), { width: 320, height: 240 });
  const small = scaled(SHAPES.tall, 1 / 1.5);
  assert.deepEqual([small.width, small.height, small.covered.top], [720, 1280, 192]);
  assert.ok(!isShape("toString"));
});
test("a piece for each page, each picture for the same time, the index first", async () => {
  const out = join(dir, "pieces/hook.mp4");
  await command("film", hook, "--out", out, "--pieces", "--no-bar", "--size", "240x320");
  const files = readdirSync(join(dir, "pieces")).sort();
  assert.deepEqual(files, [
    "hook-00-overview.mp4",
    "hook-01-screw-the-plate-on.mp4",
    "hook-02-turn-the-hook-in.mp4",
    "hook-03-finished.mp4",
  ]);
  for (const file of files) {
    const bytes = readFileSync(join(dir, "pieces", file));
    const film = await told(bytes);
    assert.deepEqual([film.width, film.height], [240, 320]);
    assert.ok(film.times.length > 24 && evenly(film.times), file);
    assert.ok(bytes.indexOf("moov") < bytes.indexOf("mdat"), file);
  }
});
test("a piece has no opening unless it is asked for", async () => {
  const length = async (name, ...more) => {
    const args = ["--step", "0", "--pieces", "--size", "240x320", ...more];
    await command("film", hook, "--out", join(dir, `${name}/hook.mp4`), ...args);
    const { times } = await told(readFileSync(join(dir, name, "hook-00-overview.mp4")));
    assert.ok(evenly(times), name);
    return times.length;
  };
  const [plain, opened] = await Promise.all([length("plain"), length("opened", "--opening")]);
  assert.equal(plain, 46, "the overview alone stands for a moment");
  assert.ok(opened > plain + 100);
});
test("the opening ends in the overview without a jump, and it and the brand can be left out", async () => {
  const { page, guide } = await open("shelf-hook");
  const films = await guide.evaluate(async (g) => {
    const film = async (options) => {
      const blob = await g.film({ width: 480, height: 270, format: "webm", ...options });
      const video = Object.assign(document.createElement("video"), { muted: true, src: URL.createObjectURL(blob) });
      await new Promise((done, fail) => Object.assign(video, { onloadeddata: done, onerror: fail }));
      const pen = Object.assign(document.createElement("canvas"), { width: 480, height: 270 }).getContext("2d", {
        willReadFrequently: true,
      });
      /** The grey of each pixel in the middle of a picture's time. */
      const at = async (picture) => {
        await new Promise((done) => {
          video.onseeked = done;
          video.currentTime = (picture + 0.5) / 25;
        });
        pen.drawImage(video, 0, 0);
        const { data } = pen.getImageData(0, 0, 480, 270);
        return Array.from({ length: 480 * 270 }, (_, i) => (data[4 * i] + data[4 * i + 1] + data[4 * i + 2]) / 3);
      };
      return { at, count: Math.round(video.duration * 25) };
    };
    const apart = (a, b) => a.reduce((sum, x, i) => sum + Math.abs(x - b[i]), 0) / a.length;
    /** Whether something dark stands where the brand line has its place. */
    const branded = (grey) => grey.some((x, i) => i % 480 < 150 && i >= 480 * 248 && x < 110);
    const drawn = (grey) => grey.filter((x, i) => i >= 480 * 45 && x < 225).length;
    const end = g.count + 1;
    const opened = await film({ steps: [0] });
    const bare = await film({ steps: [0], brand: false });
    const plain = await film({ steps: [0], opening: false });
    const last = await film({ steps: [end] });
    const without = await film({ steps: [end], brand: false });
    const seam = opened.count - plain.count;
    const around = [];
    for (let i = seam - 2; i < seam + 4; i++) {
      around.push(await opened.at(i));
    }
    const overview = await plain.at(20);
    const lastOf = (f) => f.at(f.count - 2);
    return {
      seam,
      steps: around.slice(1).map((p, i) => apart(p, around[i])),
      arrived: apart(around.at(-1), overview),
      moved: apart(await opened.at(0), overview),
      brand: {
        opened: branded(await opened.at(40)),
        bare: branded(await bare.at(40)),
        last: branded(await lastOf(last)),
        without: branded(await lastOf(without)),
      },
      larger: drawn(await lastOf(without)) / drawn(await lastOf(last)),
    };
  });
  assert.ok(films.seam > 100 && films.seam < 115, `the opening has ${films.seam} pictures`);
  assert.ok(Math.max(...films.steps) < 0.8, `from picture to picture: ${films.steps}`);
  assert.ok(films.arrived < 0.5 && films.moved > 5, `${films.arrived} ${films.moved}`);
  assert.deepEqual(films.brand, { opened: true, bare: false, last: true, without: false });
  assert.ok(films.larger > 1.03, `without the line the product is drawn larger: ${films.larger}`);
  await page.close();
});
test("the usual film has 1080 lines, and 720 where the browser cannot encode more", async () => {
  const { page, guide } = await open("shelf-hook");
  const films = await guide.evaluate(async (g) => {
    const bytes = async (options) => [
      ...new Uint8Array(await (await g.film({ steps: [0], opening: false, ...options })).arrayBuffer()),
    ];
    const full = await bytes({});
    const can = VideoEncoder.isConfigSupported;
    VideoEncoder.isConfigSupported = async (c) =>
      Math.min(c.width, c.height) > 720 ? { supported: false, config: c } : can.call(VideoEncoder, c);
    return { full, small: await bytes({ shape: "tall", smaller: true }) };
  });
  const full = await told(new Uint8Array(films.full));
  const small = await told(new Uint8Array(films.small));
  assert.deepEqual([full.width, full.height], [1920, 1080]);
  assert.deepEqual([small.width, small.height], [720, 1280]);
  assert.ok(evenly(full.times) && evenly(small.times));
  await page.close();
});
test("in a tall film nothing that moves is cut off", async () => {
  const { page, guide } = await open("side-table");
  const seen = await guide.evaluate(async (g) => {
    await g.ready();
    // The room that is left between the title bar and what the apps cover.
    const host = Object.assign(document.createElement("div"), {
      style: "position:fixed;left:0;top:0;width:549px;height:545px;opacity:0",
    });
    const twin = document.createElement("assembly-guide");
    twin.style.minHeight = "0";
    const beyond = { top: 0, right: 128, bottom: 448, left: 44 };
    Object.assign(twin, { bare: true, ratio: 0.1, calm: false, source: g.everything, beyond });
    host.append(twin);
    document.body.append(host);
    await twin.ready();
    const out = [];
    for (const step of [2, 7, 9, twin.count + 1]) {
      twin.step = step;
      await twin.updateComplete;
      twin.settle();
      const { stage } = twin;
      const { framing, timeline } = stage;
      const end = step > twin.count;
      let over = 0;
      let pictures = 0;
      stage.drawn = () => {
        if (framing.flying && !end) {
          return;
        }
        pictures++;
        const { time } = twin;
        const runs = timeline.steps[step - 1].runs.filter((r) => r.from <= time && r.to >= time);
        const moving = new Set(runs.flatMap((r) => r.ways.flatMap((w) => timeline.members(w.what))));
        const whole = end || (!framing.view.on && !("ball" in framing.view));
        for (const [name, { shown, box }] of stage.state(step - 1, time)) {
          for (let i = 0; shown && (whole || moving.has(name)) && i < 8; i++) {
            const pick = (axis, bit) => (i & bit ? box.max[axis] : box.min[axis]);
            const { x, y } = framing.share(box.min.clone().set(pick("x", 1), pick("y", 2), pick("z", 4)));
            over = Math.max(over, -x, x - 1, -y, y - 1);
          }
        }
      };
      while (twin.advance(0.2)) {
        // every fifth picture of the film
      }
      out.push({ step, over: Math.round(over * 1000) / 1000, some: pictures > 10 });
    }
    host.remove();
    return out;
  });
  assert.deepEqual(
    seen,
    [2, 7, 9, 12].map((step) => ({ step, over: 0, some: true })),
  );
  await page.close();
});
