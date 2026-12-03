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
    ],
  },
});
