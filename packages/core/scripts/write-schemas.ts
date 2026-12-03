// Writes core's published JSON Schemas to packages/core/schemas/. Run with `npm run schemas -w packages/core`;
// a test fails when the committed files differ from what the TS types generate.
import { writeFileSync } from "node:fs";
import { PUBLISHED_SCHEMAS } from "../src/published-schemas.ts";

for (const [file, schema] of Object.entries(PUBLISHED_SCHEMAS)) {
  writeFileSync(new URL(`../schemas/${file}`, import.meta.url), `${JSON.stringify(schema, null, 2)}\n`);
}
