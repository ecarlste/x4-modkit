import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test } from "vitest";
import { ALLOWLIST_SCHEMA, CHECK_REPORT_SCHEMA, LOG_CHECK_REPORT_SCHEMA } from "x4-modkit";

const require = createRequire(import.meta.url);

test.each([
  ["allowlist.schema.json", ALLOWLIST_SCHEMA],
  ["check-report.schema.json", CHECK_REPORT_SCHEMA],
  ["log-check-report.schema.json", LOG_CHECK_REPORT_SCHEMA],
])("x4-modkit/schemas/%s is published and matches the TS types (npm run schemas -w packages/core)", (file, schema) => {
  const published = JSON.parse(readFileSync(require.resolve(`x4-modkit/schemas/${file}`), "utf8"));

  expect(published).toEqual(schema);
});
