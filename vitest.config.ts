import { defineConfig } from "vitest/config";

// Workspace packages export their TypeScript source under the
// "x4-modkit-source" condition, so tests run against src without a build.
const conditions = ["x4-modkit-source"];

// The runner test files that name a fake game X4* (`addFakeGame`, `startGame`, or a helper that calls them), and
// `process`, which tests the probe on made-up X4* process lists. A new file that names one goes here; any other runner
// test file lands in the parallel `runner` project by itself.
const RUNNER_X4_FILES = ["deploy", "game-lock", "packed-bin", "preflight", "process", "tests-xml"].map((name) => `test/${name}.test.ts`);

// Both runner projects run global-setup.ts, which builds the fake game (a Node single executable) only when it isn't
// built yet: the second project finds the first one's.
const runnerOptions = { root: "./packages/runner", globalSetup: ["test/global-setup.ts"] };

export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: {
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
        // The runner tests that never run a fake game named X4*: safe side by side. Its exe has another name, through
        // X4_EXE. `*.real-game.test.ts` launch the real game: the `real-game` project below, never plain `npm test`.
        test: { ...runnerOptions, name: "runner", include: ["test/**/*.test.ts"], exclude: ["**/*.real-game.test.ts", ...RUNNER_X4_FILES] },
      },
      {
        extends: true,
        // The runner tests that name a fake game X4*. On Windows the probe for a running X4 sees every X4* process, so
        // one file's running fake X4 would refuse another file's preflight: one file at a time there. Vitest starts a
        // project without file parallelism only after the parallel ones, so these never overlap `runner` either.
        test: { ...runnerOptions, name: "runner-x4", include: RUNNER_X4_FILES, fileParallelism: process.platform !== "win32" },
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
