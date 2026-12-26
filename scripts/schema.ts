/** Writes the JSON schema from src/format.ts. A change to it is a change to the format: see "Changing the format" in docs/development.md. */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { guideSchema } from "../dist/format.js";

/** The format as a JSON schema. An editor marks a misspelt key, but not a tool's own, which begins with x-. */
export function jsonSchema() {
  return z.toJSONSchema(guideSchema, {
    override: ({ jsonSchema: s }) => {
      if (s.properties && s.additionalProperties === false) {
        s.patternProperties = { "^x-": {} };
      }
    },
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(
    new URL("../schema/guide-v1.schema.json", import.meta.url),
    `${JSON.stringify(jsonSchema(), null, 2)}\n`,
  );
}
