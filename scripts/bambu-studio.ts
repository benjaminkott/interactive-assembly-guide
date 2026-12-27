/**
 * Opens a print file in Bambu Studio itself, unseen, and takes its pictures of the guide:
 *   node scripts/bambu-studio.ts <file.3mf> <folder> [--size 1920x1600] [--keep]
 * list-<n>.png is the part list with the steps each part is credited with, whole.png the overall preview,
 * step-<n>.png each step as it opens, at its last frame.
 *
 * Bambu Studio runs on a virtual screen, without a network, with settings of its own, and is ended afterwards. It is
 * looked for in BAMBU_STUDIO_TEST, ~/.local/share/bambu-studio-test if that is not set; `--setup` puts it there: the
 * official AppImage, unpacked, and the libraries the system lacks, unpacked too (Ubuntu, no sudo).
 */
import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { strFromU8, unzipSync } from "fflate";

const HOME = process.env.BAMBU_STUDIO_TEST ?? join(homedir(), ".local/share/bambu-studio-test");
const LIBS = "/usr/lib/x86_64-linux-gnu";
const VERSION = "02.09.02.65";
const RELEASE = {
  url: `https://github.com/bambulab/BambuStudio/releases/download/v${VERSION}/BambuStudio_ubuntu24.04-v${VERSION}-20261208142859.AppImage`,
  sha256: "7a94fed5e851157dd6ec18877a7657dd6d6407284c592736d3144555ed5bc04c",
};
const wait = (s: number) => new Promise((done) => setTimeout(done, s * 1000));
const sh = (command: string, cwd = HOME) =>
  execFileSync("bash", ["-ec", command], { cwd, stdio: ["ignore", "pipe", "inherit"] }).toString();

function setup() {
  mkdirSync(join(HOME, "lib"), { recursive: true });
  const image = join(HOME, "bambu-studio.AppImage");
  sh(`curl -fsSL -o '${image}' '${RELEASE.url}'`);
  const sum = createHash("sha256").update(readFileSync(image)).digest("hex");
  if (sum !== RELEASE.sha256) {
    rmSync(image);
    throw new Error(`the download has the wrong checksum: ${sum}`);
  }
  rmSync(join(HOME, "app"), { recursive: true, force: true });
  sh(`chmod +x '${image}'; '${image}' --appimage-extract >/dev/null`);
  renameSync(join(HOME, "squashfs-root"), join(HOME, "app"));
  rmSync(image);
  sh(
    'mkdir -p debs locale; cd debs; apt-get download libwebkit2gtk-4.1-0 libjavascriptcoregtk-4.1-0 >/dev/null; for d in *.deb; do dpkg -x "$d" ../lib; done; cd ..; rm -r debs; localedef -i en_US -f UTF-8 locale/en_US.UTF-8',
  );
}

const argv = process.argv.slice(2);
const flag = (name: string) => {
  const i = argv.indexOf(name);
  return i < 0 ? null : argv.splice(i, name === "--size" ? 2 : 1).at(-1);
};
const size = (flag("--size") ?? "1920x1600").split("x").map(Number);
const keep = flag("--keep");
const fresh = flag("--setup");
const [file, folder] = argv;
if (fresh) {
  setup();
  if (!file) {
    process.exit(0);
  }
}
if (!file || !folder) {
  console.error("node scripts/bambu-studio.ts <file.3mf> <folder> [--size 1920x1600] [--keep] | --setup");
  process.exit(2);
}
if (!existsSync(join(HOME, "app/bin/bambu-studio"))) {
  console.error(`no Bambu Studio in ${HOME}: run with --setup`);
  process.exit(2);
}
if (!process.env.BAMBU_STUDIO_APART) {
  // Everything runs in namespaces of its own: no network, and the web view's helpers, which have a fixed path, laid over the system's folder.
  // One at a time: a second run waits until the first has given the screen and the settings free.
  const run = spawnSync(
    "flock",
    [
      "-o",
      join(HOME, "lock"),
      "unshare",
      "-rmn",
      "sh",
      "-c",
      `mount -t overlay overlay -o "lowerdir=$1${LIBS}:${LIBS}" ${LIBS} && shift && exec "$@"`,
      "sh",
      join(HOME, "lib"),
      process.execPath,
      fileURLToPath(import.meta.url),
      ...process.argv.slice(2).filter((a) => a !== "--setup"),
    ],
    { stdio: "inherit", env: { ...process.env, BAMBU_STUDIO_APART: "1" } },
  );
  process.exit(run.status ?? 1);
}
const steps = JSON.parse(
  strFromU8(
    unzipSync(readFileSync(file))["Metadata/assembly_step.json"] ??
      (() => {
        throw new Error(`${file} has no guide`);
      })(),
  ),
).items;
const W = size[0];
const H = Math.max(size[1], 420 + Math.ceil(110.5 * steps.length)); // every step's card in sight
mkdirSync(folder, { recursive: true });

const settings = join(HOME, "home/.config/BambuStudio");
mkdirSync(settings, { recursive: true });
mkdirSync(join(HOME, "home/run"), { recursive: true, mode: 0o700 });
writeFileSync(
  join(settings, "BambuStudio.conf"),
  JSON.stringify({
    app: {
      language: "en_US",
      version: VERSION,
      single_instance: "false",
      installed_networking: "0",
      stealth_mode: "true",
      show_splash_screen: "false",
    },
    firstguide: { finish: "1", privacyuse: "false" },
  }),
);
const display = ":97";
const log = openSync(join(HOME, "log.txt"), "w");
const own: ChildProcess[] = [];
const x = (...a: (string | number)[]) =>
  execFileSync("python3", [join(fileURLToPath(import.meta.url), "../x11.py"), display, ...a.map(String)]).toString();
const windows = () =>
  x("wins")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [id, , , w, h, shown, ...name] = l.split(" ");
      return { id, w: Number(w), h: Number(h), shown: shown === "True", name: name.join(" ") };
    })
    .filter((w) => w.shown);
const shot = (name: string) =>
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-y",
    "-f",
    "x11grab",
    "-video_size",
    `${W}x${H}`,
    "-i",
    display,
    "-frames:v",
    "1",
    join(folder, name),
  ]);
/** What is seen between the panels, as a checksum. */
const stage = () =>
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "x11grab",
    "-draw_mouse",
    "0",
    "-video_size",
    `${W}x${H}`,
    "-i",
    display,
    "-frames:v",
    "1",
    "-vf",
    `crop=${W - 840}:${H - 140}:410:140`,
    "-f",
    "md5",
    "-",
  ]).toString();
let main: ReturnType<typeof windows>[number] | undefined;
/** Closes what lies over the window: some dialogs, as the one about new configurations, come up only after a while. */
async function clear() {
  let closed = false;
  for (let i = 0; i < 5; i++) {
    const over = windows().filter((w) => w.id !== main!.id);
    if (!over.length) {
      break;
    }
    x("focus", over.at(-1)!.id, "key", "Escape");
    closed = true;
    await wait(0.7);
  }
  return closed;
}
/**
 * Clicks and waits until the picture is another one than `before` and stands still: under load Bambu Studio is seconds
 * late. A dialog that came up may have got the click, so it is closed and the click done again.
 */
async function shown(what: string, at: [number, number], before?: string) {
  await clear();
  x("click", ...at);
  for (let last = "", from = Date.now(); Date.now() - from < 60e3; ) {
    await wait(0.7);
    if (await clear()) {
      x("click", ...at);
      last = "";
      continue;
    }
    const now = stage();
    if (now !== before && now === last) {
      return now;
    }
    last = now;
  }
  shot("failed.png");
  throw new Error(`${what} did not come up within a minute: ${join(folder, "failed.png")}`);
}
try {
  own.push(spawn("Xvfb", [display, "-screen", "0", `${W}x${H}x24`, "-nolisten", "tcp"], { stdio: "ignore" }));
  await wait(1);
  const env = {
    PATH: "/usr/bin:/bin",
    HOME: join(HOME, "home"),
    XDG_CONFIG_HOME: join(HOME, "home/.config"),
    XDG_RUNTIME_DIR: join(HOME, "home/run"),
    DISPLAY: display,
    GDK_BACKEND: "x11",
    NO_AT_BRIDGE: "1",
    LIBGL_ALWAYS_SOFTWARE: "1",
    GALLIUM_DRIVER: "llvmpipe",
    LP_NUM_THREADS: "4",
    WEBKIT_DISABLE_COMPOSITING_MODE: "1",
    LANG: "en_US.UTF-8",
    LOCPATH: join(HOME, "locale"),
    SSL_CERT_FILE: "/etc/ssl/certs/ca-certificates.crt",
    LD_LIBRARY_PATH: join(HOME, "app/bin"),
  };
  const studio = spawn("nice", ["-n", "19", join(HOME, "app/bin/bambu-studio"), resolve(file)], {
    env,
    stdio: ["ignore", log, log],
  });
  own.push(studio);
  const from = Date.now();
  while (!main) {
    await wait(1);
    if (studio.exitCode !== null || Date.now() - from > 90e3) {
      shot("failed.png");
      throw new Error(`Bambu Studio did not open the file: ${join(HOME, "log.txt")}, ${join(folder, "failed.png")}`);
    }
    main = windows().find((w) => w.w > 900 && w.name);
  }
  await wait(4);
  x("size", main.id, 0, 0, W, H);
  await wait(1);
  await clear();
  x("click", W - 80, 210);
  await wait(4);
  await clear();
  shot("list-1.png");
  x("wheel", W - 220, 500, 9);
  await wait(0.7);
  await clear();
  shot("list-2.png");
  x("wheel", W - 220, 500, 60);
  await wait(0.7);
  await clear();
  shot("list-3.png");
  let seen = await shown("The overall preview", [200, 178]);
  shot("whole.png");
  for (let i = 0; i < steps.length; i++) {
    seen = await shown(`Step ${i + 1}`, [200, Math.round(288 + 110.5 * i)], seen);
    shot(`step-${i + 1}.png`);
  }
  console.log(`${steps.length} steps and the part list: ${resolve(folder)}`);
} finally {
  if (!keep) {
    for (const p of own.reverse()) {
      p.kill();
    }
  }
}
