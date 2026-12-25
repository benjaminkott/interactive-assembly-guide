/** Where a guide comes from and goes to: a folder of this computer, or an example of ours. Nothing is uploaded. */

/** The browsers that can write into a folder have these; TypeScript does not know them yet. */
declare global {
  interface Window {
    showDirectoryPicker?(options?: { id?: string; mode?: "read" | "readwrite" }): Promise<FileSystemDirectoryHandle>;
  }
  interface FileSystemHandle {
    queryPermission?(options: { mode: "read" | "readwrite" }): Promise<PermissionState>;
    requestPermission?(options: { mode: "read" | "readwrite" }): Promise<PermissionState>;
  }
  interface FileSystemDirectoryHandle {
    values(): AsyncIterable<FileSystemHandle>;
  }
}

export const GUIDE = "guide.json";
export interface Folder {
  readonly name: string;
  /** Whether saving goes into the folder; else it is a download. */
  readonly writes: boolean;
  /** The files at its top, by their names. */
  files(): Promise<string[]>;
  read(file: string): Promise<Uint8Array>;
  /** The guide as it is in the folder now; null when there is none. */
  guide(): Promise<string | null>;
  write(file: string, data: string | Uint8Array): Promise<void>;
}

/** With the mark some programs put before the first letter, so that it is still there after saving. */
const decode = (bytes: ArrayBuffer | Uint8Array): string => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
export const missing = (file: string): Error => new Error(`“${file}” is not in the folder.`);

/** A folder the browser may write into. */
export class OpenFolder implements Folder {
  readonly writes = true;
  constructor(private handle: FileSystemDirectoryHandle) {}
  get name(): string {
    return this.handle.name;
  }
  async files(): Promise<string[]> {
    const out: string[] = [];
    for await (const own of this.handle.values()) {
      if (own.kind === "file") {
        out.push(own.name);
      }
    }
    return out.sort();
  }
  private async file(path: string): Promise<File | null> {
    const parts = path.split("/");
    try {
      let at = this.handle;
      for (const part of parts.slice(0, -1)) {
        at = await at.getDirectoryHandle(part);
      }
      return await (await at.getFileHandle(parts.at(-1)!)).getFile();
    } catch (e) {
      if (e instanceof DOMException && (e.name === "NotFoundError" || e.name === "TypeMismatchError")) {
        return null;
      }
      throw e;
    }
  }
  async read(path: string): Promise<Uint8Array> {
    const own = await this.file(path);
    if (!own) {
      throw missing(path);
    }
    return new Uint8Array(await own.arrayBuffer());
  }
  async guide(): Promise<string | null> {
    const own = await this.file(GUIDE);
    return own && decode(await own.arrayBuffer());
  }
  async write(file: string, data: string | Uint8Array): Promise<void> {
    const mode = { mode: "readwrite" } as const;
    if (this.handle.queryPermission && (await this.handle.queryPermission(mode)) !== "granted") {
      if ((await this.handle.requestPermission!(mode)) !== "granted") {
        throw new Error("The browser has no permission to write into this folder.");
      }
    }
    // What is written goes to a file beside it first, and takes its place when all of it is there.
    const out = await (await this.handle.getFileHandle(file, { create: true })).createWritable();
    await out.write(data as FileSystemWriteChunkType);
    await out.close();
  }
}

export function download(name: string, data: string | Uint8Array): void {
  const type = name.endsWith(".json") ? "application/json" : "application/octet-stream";
  const a = Object.assign(document.createElement("a"), {
    href: URL.createObjectURL(new Blob([data as BlobPart], { type })),
    download: name.split("/").at(-1)!,
  });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** The files somebody picked, for a browser that only reads folders. */
export class PickedFolder implements Folder {
  readonly writes = false;
  readonly name: string;
  private all: Map<string, File>;
  constructor(files: Iterable<File>) {
    const all = [...files];
    this.name = all[0]?.webkitRelativePath.split("/")[0] || "guide";
    this.all = new Map(all.map((f) => [f.webkitRelativePath.split("/").slice(1).join("/") || f.name, f]));
  }
  files(): Promise<string[]> {
    return Promise.resolve([...this.all.keys()].filter((f) => !f.includes("/")).sort());
  }
  async read(path: string): Promise<Uint8Array> {
    const own = this.all.get(path);
    if (!own) {
      throw missing(path);
    }
    return new Uint8Array(await own.arrayBuffer());
  }
  async guide(): Promise<string | null> {
    const own = this.all.get(GUIDE);
    return own ? decode(await own.arrayBuffer()) : null;
  }
  write(file: string, data: string | Uint8Array): Promise<void> {
    download(file, data);
    return Promise.resolve();
  }
}

/** One of our examples, beside the page. */
export class ExampleFolder implements Folder {
  readonly writes = false;
  constructor(
    readonly name: string,
    private base: URL,
  ) {}
  files(): Promise<string[]> {
    return Promise.resolve([GUIDE]);
  }
  async read(path: string): Promise<Uint8Array> {
    const got = await fetch(new URL(path.split("/").map(encodeURIComponent).join("/"), this.base));
    if (!got.ok) {
      throw missing(path);
    }
    return new Uint8Array(await got.arrayBuffer());
  }
  async guide(): Promise<string | null> {
    return decode(await this.read(GUIDE));
  }
  write(file: string, data: string | Uint8Array): Promise<void> {
    download(file, data);
    return Promise.resolve();
  }
}
