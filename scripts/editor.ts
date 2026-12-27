/** Builds the visual editor into editor/dist; --serve shows it. It is a page of its own: neither the player nor the site contains it. */
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { type BuildOptions, build } from "esbuild";
import { serve } from "./serve.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
export async function editor(out = `${root}editor/dist`) {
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
  await Promise.all([
    build({
      ...shared,
      entryPoints: { app: "src/editor/app.ts", "draft-worker": "src/editor/draft-worker.ts" },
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
  cpSync(`${root}editor/index.html`, `${out}/index.html`);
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
