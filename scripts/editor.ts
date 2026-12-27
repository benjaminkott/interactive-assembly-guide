/** Builds the visual editor into editor/dist; --serve shows it. The site builds the same page in its editor folder. */
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { type BuildOptions, build } from "esbuild";
import { licences } from "./licences.ts";
import { serve } from "./serve.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
export async function editor(out = `${root}editor/dist`, home = false) {
  rmSync(out, { recursive: true, force: true });
  const shared: BuildOptions = {
    absWorkingDir: root,
    outdir: out,
    bundle: true,
    minify: true,
    target: "es2024",
    legalComments: "none",
    logLevel: "warning",
  };
  const [app] = await Promise.all([
    build({
      ...shared,
      entryPoints: { app: "src/editor/app.ts", "draft-worker": "src/editor/draft-worker.ts" },
      metafile: true,
      splitting: true,
      format: "esm",
    }),
    build({
      ...shared,
      entryPoints: { editor: "editor/editor.css" },
      loader: { ".woff2": "file", ".woff": "file", ".svg": "file" },
      assetNames: "assets/[name]-[hash]",
    }),
  ]);
  writeFileSync(`${out}/third-party-licenses.txt`, licences(app.metafile, { fonts: true }));
  const page = readFileSync(`${root}editor/index.html`, "utf8");
  writeFileSync(`${out}/index.html`, home ? page.replace("<guide-editor>", '<guide-editor home="../">') : page);
  cpSync(`${root}logo.svg`, `${out}/logo.svg`);
  cpSync(`${root}site/public/favicon.svg`, `${out}/favicon.svg`);
  mkdirSync(`${out}/media`);
  for (const file of readdirSync(`${root}site/media`).filter((f) => f.startsWith("finished-"))) {
    cpSync(`${root}site/media/${file}`, `${out}/media/${file}`);
  }
  cpSync(`${root}examples`, `${out}/examples`, { recursive: true });
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]!).href) {
  const out = await editor();
  if (process.argv.includes("--serve")) {
    const server = serve(out, Number(process.env.PORT ?? 8090));
    server.on("listening", () =>
      console.log(
        `${basename(root)}: the guide editor is on http://localhost:${(server.address() as AddressInfo).port}/`,
      ),
    );
  } else {
    console.log("editor/dist is built");
  }
}
