import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test } from "vitest";
import { PUBLISHED_SCHEMAS } from "../scripts/schemas.ts";

const require = createRequire(import.meta.url);

test.each(Object.keys(PUBLISHED_SCHEMAS))(
  "x4-mod-runner/schemas/%s is published and matches the TS types (npm run schemas -w packages/runner)",
  (file) => {
    const published = JSON.parse(readFileSync(require.resolve(`x4-mod-runner/schemas/${file}`), "utf8"));

    expect(published).toEqual(PUBLISHED_SCHEMAS[file]);
  },
);
