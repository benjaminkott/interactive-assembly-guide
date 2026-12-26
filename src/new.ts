/** From model files to a first guide: the commands `new` and `step`. */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { objectNames, unnamedObjects } from "./archive.js";
import { bodiesOf } from "./bodies.js";
import { whole as uncut } from "./broken.js";
import { draft, written } from "./draft.js";
import { glbOf, modelFiles, partFiles, plainGuide } from "./first.js";
import { FILE, GuideError, type Guide } from "./format.js";
import { unnamed } from "./remarks.js";
import { keep } from "./keep.js";
import { readStep } from "./step.js";

const some = (all: string[]) =>
  all.length > 6 ? `${all.slice(0, 5).join(", ")} and ${all.length - 5} more` : all.join(", ");

/** Turns a STEP file into a GLB and says what was in it. Returns the number of parts. */
export async function convert(file: string, out: string, up?: "y" | "z"): Promise<number> {
  if (!/\.(step|stp)$/i.test(file) || !existsSync(file)) {
    throw new GuideError([existsSync(file) ? `${file} is no .step or .stp file` : `${file} does not exist`]);
  }
  keep([file], [out], "the STEP file itself");
  const made = await readStep(readFileSync(file), up ? { up } : {});
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(out, made.glb);
  console.log(`${out}: ${made.parts.length} parts, ${made.shapes} different ones`);
  if (made.products.length) {
    console.log(
      `  kept together, as each is one product in the file: ${some(made.products.map((p) => `${p.id} (${p.parts.length} pieces)`))}`,
    );
  }
  if (made.unnamed.length) {
    console.log(
      `! ${made.unnamed.length} without a name in the file: ${some(made.unnamed)}; give the parts names in your CAD program, or in guide.json`,
    );
  }
  if (made.missing.length) {
    console.log(
      `! faces that could not be read, so these parts have holes: ${some(made.missing.map((m) => `${m.id} (${m.faces})`))}`,
    );
  }
  if (made.left.length) {
    console.log(`! left out: ${some(made.left)}`);
  }
  if (made.parts.length === 1) {
    console.log(
      `! the file holds one solid, "${made.parts[0]}": if that is the whole product, its parts are fused; export the assembly with its parts instead`,
    );
  }
  return made.parts.length;
}

/** Refuses files whose names a guide cannot hold, each with a name that is free. */
function usable(files: string[], all: string[]): void {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: they are among what is kept out
  const odd = /[\\:?#\u0000-\u001f\u2028\u2029]/g;
  const taken = new Set(all.map((f) => f.toLowerCase()));
  const wrong = files.filter((f) => !FILE.is.test(glbOf(f)));
  if (!wrong.length) {
    return;
  }
  throw new GuideError(
    wrong.map((f) => {
      const kind = extname(f);
      const stem = basename(f, kind).replace(odd, "").replace(/\s+/g, " ").trim() || "part";
      let free = `${stem}${kind}`;
      for (let i = 2; taken.has(free.toLowerCase()); i++) {
        free = `${stem}-${i}${kind}`;
      }
      taken.add(free.toLowerCase());
      const signs = [...new Set(f.match(odd))].map((c) => JSON.stringify(c)).join(" and ");
      return `${JSON.stringify(f)} cannot be in a guide, as its name has ${signs} in it: rename it, for example to "${free}"`;
    }),
  );
}

/** The first guide.json: drafted from the shapes, or, `plain`, one step with every part. */
export async function begin(
  folder: string,
  schemaFile: string,
  options: { plain: boolean; up?: "y" | "z" },
): Promise<void> {
  const path = join(folder, "guide.json");
  if (existsSync(path)) {
    throw new GuideError([`${path} is there already`]);
  }
  if (!existsSync(folder)) {
    throw new GuideError([`${folder} does not exist`]);
  }
  if (!statSync(folder).isDirectory()) {
    throw new GuideError([`${folder} is a file: new takes the folder it is in`]);
  }
  const all = readdirSync(folder);
  const { stl, whole, step } = modelFiles(all);
  if (whole.length > 1) {
    throw new GuideError([`${folder} has ${whole.join(" and ")}: keep the one of the assembled product`]);
  }
  if (!stl.length && !whole.length) {
    throw new GuideError([`${folder} has no .stl, .3mf, .glb or .step`]);
  }
  usable([...stl, ...whole], all);
  for (const file of [...stl, ...(step ? [] : whole)]) {
    uncut(file, readFileSync(join(folder, file)));
  }
  const model = step ? glbOf(whole[0]!) : whole[0];
  if (step && (await convert(join(folder, whole[0]!), join(folder, model!), options.up)) < 2) {
    throw new GuideError([`no guide was written: it needs the parts one by one`]);
  }
  const schema = relative(resolve(folder), schemaFile).split(sep).join("/");
  const title = basename(resolve(folder));
  const files = partFiles(stl);
  const save = (guide: Guide, text: (g: object) => string) => {
    writeFileSync(path, text({ ...(schema.includes("node_modules/") && { $schema: schema }), ...guide }));
    console.log(path);
    for (const remark of unnamed([guide], (f) => unnamedObjects(readFileSync(join(folder, f))))) {
      console.log(`! ${remark}`);
    }
  };
  const plain = (): void =>
    save(
      plainGuide(title, model, files, [
        ...Object.keys(files),
        ...(model ? objectNames(readFileSync(join(folder, model))).filter(Boolean) : []),
      ]),
      (g) => `${JSON.stringify(g, null, 2)}\n`,
    );
  if (options.plain) {
    return plain();
  }
  const bodies = (
    await Promise.all([...stl, ...(model ? [model] : [])].map(async (f) => bodiesOf(f, readFileSync(join(folder, f)))))
  ).flat();
  if (bodies.length < 2) {
    plain();
    return console.log(
      bodies.length
        ? "! there is only one part, so no order was drafted"
        : "! the files hold no part with a name, so no order was drafted",
    );
  }
  const made = draft(bodies, { title, model, files });
  save(made.guide, written);
  for (const n of made.notes) {
    console.log(n.startsWith("!") ? n : `  ${n}`);
  }
  console.log(
    "  This is a draft from the shapes alone. Look at every step (assembly-guide look), then correct the order, the ways and the words.",
  );
}
