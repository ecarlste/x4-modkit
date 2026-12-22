import { defineConfig } from "vitest/config";

// Workspace packages export their TypeScript source under the
// "x4-modkit-source" condition, so tests run against src without a build.
const conditions = ["x4-modkit-source"];

export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: {
    // Git for Windows sets up translations at every start, about 25 ms a process, unless the locale is C. Every process
    // a test starts with the worker's environment inherits this, whatever locale the contributor has set.
    env: { LC_ALL: "C" },
    projects: [
      {
        extends: true,
        // `*.install.test.ts` need the real install: the `install` project below, never plain `npm test`.
        test: { name: "core", root: "./packages/core", include: ["test/**/*.test.ts"], exclude: ["**/*.install.test.ts"] },
      },
      {
        extends: true,
        test: { name: "mcp", root: "./packages/mcp", include: ["test/**/*.test.ts"] },
      },
      {
        extends: true,
        // Safe side by side, whatever a test names its fake game: `runner` in test/helpers.ts has each CLI run see only
        // the running X4 of its own fake install. global-setup.ts builds the fake game (a Node single executable) once.
        // `*.real-game.test.ts` launch the real game: the `real-game` project below, never plain `npm test`.
        test: {
          name: "runner",
          root: "./packages/runner",
          globalSetup: ["test/global-setup.ts"],
          include: ["test/**/*.test.ts"],
          exclude: ["**/*.real-game.test.ts"],
        },
      },
      {
        // The behavioural contract tests: the release tag's copy is replayed against later code.
        extends: true,
        test: { name: "contract", root: "./contract/tests", include: ["**/*.test.ts"] },
      },
      {
        extends: true,
        // release.test.ts spawns git dozens of times per test: 1-2 s on a Windows runner, over 5 s under load.
        test: { name: "scripts", root: "./scripts", include: ["test/**/*.test.ts"], testTimeout: 30_000 },
      },
      // `npm run test:install` (scripts/test-install.ts) runs the real-install tests. One module graph and one file at a
      // time, so the files share one stack and one merge of every shipped file; a full merge takes tens of seconds.
      ...(process.env.X4_MODKIT_INSTALL
        ? [
            {
              extends: true,
              test: {
                name: "install",
                root: "./packages/core",
                include: ["test/install/**/*.install.test.ts"],
                isolate: false,
                fileParallelism: false,
                testTimeout: 300_000,
                hookTimeout: 300_000,
              },
            },
          ]
        : []),
      // `npm run test:real-game` (scripts/test-real-game.ts) launches the real game on X4_PATH's install: one run of
      // the tiny test extension's tier, up to the runner's own kill limit.
      ...(process.env.X4_MODKIT_REAL_GAME
        ? [
            {
              extends: true,
              test: {
                name: "real-game",
                root: "./packages/runner",
                include: ["test/real-game/**/*.real-game.test.ts"],
                fileParallelism: false,
                testTimeout: 1_800_000,
              },
            },
          ]
        : []),
      // `npm run contract:replay` extracts the last release tag's contract tests here.
      ...(process.env.X4_MODKIT_REPLAY
        ? [{ extends: true, test: { name: "replay", root: "./contract/.replay", include: ["**/*.test.ts"] } }]
        : []),
    ],
  },
});
