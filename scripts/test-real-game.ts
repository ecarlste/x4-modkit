// The opt-in real-game project (packages/runner/test/real-game/): never part of `npm test` or CI.
//
//   npm run test:real-game    launch X4 on the install at X4_PATH and run the tiny test extension's tier
//
// It uses the runner's config keys as a run would (X4_EXE, X4_PROFILE_ROOT, ...). Any other argument goes to Vitest.
import { spawnSync } from "node:child_process";

const env: NodeJS.ProcessEnv = { ...process.env, X4_MODKIT_REAL_GAME: "1", CI: "1" };
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const run = spawnSync(npx, ["vitest", "run", "--project", "real-game", ...process.argv.slice(2)], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env,
});
process.exit(run.status ?? 1);
