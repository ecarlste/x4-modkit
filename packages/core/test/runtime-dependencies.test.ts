import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test } from "vitest";

const require = createRequire(import.meta.url);

// Spec #37 (docs/spec/x4-modkit-core-and-mcp.md) fixes core's runtime dependencies.
const SPEC_LINE =
  "Core's runtime dependencies are saxes (parsing) and npm `xpath` (fallback evaluator). xmldom and fast-xml-parser are not used.";

test("core's runtime dependencies are exactly saxes and xpath", () => {
  const pkg = JSON.parse(readFileSync(require.resolve("x4-modkit/package.json"), "utf8")) as {
    dependencies?: Record<string, string>;
  };

  expect(
    Object.keys(pkg.dependencies ?? {}).sort(),
    `Spec #37 says: "${SPEC_LINE}" Either amend the spec and ADR 0001, or bring core's "dependencies" back to saxes and xpath (an added dependency can move to peerDependencies, devDependencies, or another package).`,
  ).toEqual(["saxes", "xpath"]);
});
