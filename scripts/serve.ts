/** The built site over HTTP, for `site.mjs --serve` and `site-shots.mjs`. */
import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, resolve, sep } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
  ".jpg": "image/jpeg",
  ".glb": "model/gltf-binary",
  ".mp4": "video/mp4",
  ".pdf": "application/pdf",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".xml": "application/xml",
};

/** Serves the folder `dir` on this machine only; port 0 takes a free one. */
export function serve(dir: string, port: number): Server {
  const root = resolve(dir);
  return createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    const file = resolve(root, `.${path === "/" ? "/index.html" : path}`);
    if (!file.startsWith(root + sep) || !existsSync(file) || !extname(file)) {
      return res.writeHead(404).end("not found");
    }
    const body = readFileSync(file);
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
    const type = { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "accept-ranges": "bytes" };
    if (!range) {
      return res.writeHead(200, type).end(body);
    }
    const from = Number(range[1]);
    const to = Math.min(range[2] ? Number(range[2]) : body.length - 1, body.length - 1);
    res
      .writeHead(206, {
        ...type,
        "content-range": `bytes ${from}-${to}/${body.length}`,
        "content-length": to - from + 1,
      })
      .end(body.subarray(from, to + 1));
  }).listen(port, "127.0.0.1");
}
