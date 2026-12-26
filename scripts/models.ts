/** Makes the models of the examples and the site anew: `npm run models`, or `npm run models -- side-table demos` for some of them. */
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** What can be made, and the script that makes it. */
const MODELS: Record<string, string> = {
  "brick-house": "example-brick-house.ts",
  "esp32-sensor": "example-wiring.ts",
  "key-rail": "example-key-rail.ts",
  "shelf-hook": "example-shelf-hook.ts",
  "side-table": "example-furniture.ts",
  "tipper-truck": "example-tipper-truck.ts",
  "toy-harbour": "example-toy-harbour.ts",
  // The small models in site/demos, and the footstool of the page "Prepare your model".
  demos: "site-demos.ts",
  prepare: "site-demo-prepare.ts",
};

const names = process.argv.slice(2);
const unknown = names.filter((name) => !Object.hasOwn(MODELS, name));
if (unknown.length) {
  console.error(`Unknown: ${unknown.join(", ")}. There are: ${Object.keys(MODELS).join(", ")}.`);
  process.exit(1);
}
for (const name of names.length ? names : Object.keys(MODELS)) {
  console.log(`== ${name}`);
  execFileSync(process.execPath, [fileURLToPath(new URL(MODELS[name], import.meta.url))], { stdio: "inherit" });
}
