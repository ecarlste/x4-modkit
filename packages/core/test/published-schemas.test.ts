import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test } from "vitest";
import { ALLOWLIST_SCHEMA, CHECK_REPORT_SCHEMA, LOG_CHECK_REPORT_SCHEMA } from "x4-modkit";
import { PUBLISHED_SCHEMAS } from "../scripts/schemas.ts";

const require = createRequire(import.meta.url);

test.each(Object.keys(PUBLISHED_SCHEMAS))(
  "x4-modkit/schemas/%s is published and matches the TS types (npm run schemas -w packages/core)",
  (file) => {
    const published = JSON.parse(readFileSync(require.resolve(`x4-modkit/schemas/${file}`), "utf8"));

    expect(published).toEqual(PUBLISHED_SCHEMAS[file]);
  },
);

test.each([
  ["allowlist.schema.json", ALLOWLIST_SCHEMA],
  ["check-report.schema.json", CHECK_REPORT_SCHEMA],
  ["log-check-report.schema.json", LOG_CHECK_REPORT_SCHEMA],
])("the exported constant for %s is the published file", (file, schema) => {
  expect(schema).toEqual(JSON.parse(readFileSync(require.resolve(`x4-modkit/schemas/${file}`), "utf8")));
});

test("the x4.env schema describes the runner's keys as strings", () => {
  const published = JSON.parse(readFileSync(require.resolve("x4-modkit/schemas/x4-env.schema.json"), "utf8"));
  const runnerKeys = [
    "X4_EXE",
    "X4_PROFILE_ROOT",
    "X4_TEST_PROFILE_ID",
    "X4_RUN_ARCHIVE",
    "X4_GAME_LOCK_WAIT",
    "X4_GAME_LOCK_STALE",
    "X4_GAME_LOCK_POLL",
    "X4_GAME_LOCK_BUDGET",
  ];

  for (const key of runnerKeys) {
    expect(published.properties[key]).toMatchObject({ type: "string", description: expect.any(String) });
  }
});
