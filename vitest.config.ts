import { defineConfig } from "vitest/config";

// Workspace packages export their TypeScript source under the
// "x4-modkit-source" condition, so tests run against src without a build.
const conditions = ["x4-modkit-source"];

export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "core", root: "./packages/core", include: ["test/**/*.test.ts"] },
      },
      {
        extends: true,
        test: { name: "mcp", root: "./packages/mcp", include: ["test/**/*.test.ts"] },
      },
      {
        // The behavioural contract tests: the release tag's copy is replayed against later code.
        extends: true,
        test: { name: "contract", root: "./contract/tests", include: ["**/*.test.ts"] },
      },
      {
        extends: true,
        test: { name: "scripts", root: "./scripts", include: ["test/**/*.test.ts"] },
      },
      // `npm run contract:replay` extracts the last release tag's contract tests here.
      ...(process.env.X4_MODKIT_REPLAY
        ? [{ extends: true, test: { name: "replay", root: "./contract/.replay", include: ["**/*.test.ts"] } }]
        : []),
    ],
  },
});
