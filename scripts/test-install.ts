// The opt-in real-install tests (packages/core/test/install/): never part of `npm test` or CI.
//
//   npm run test:install                        check against the install at X4_PATH
//   npm run test:install -- --update-digests    rewrite the committed digests for this install's versions
//   npm run test:install -- --log <debuglog>    also compare with one launch's debug log (default X4_LOG)
//
// Any other argument goes to Vitest (a test file filter, `-t <name>`).
import { spawnSync } from "node:child_process";

const env: NodeJS.ProcessEnv = { ...process.env, X4_MODKIT_INSTALL: "1", CI: "1" };
const vitestArgs: string[] = [];
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--update-digests") env.X4_MODKIT_UPDATE_DIGESTS = "1";
  else if (args[i] === "--log" && args[i + 1] !== undefined) env.X4_LOG = args[++i];
  else vitestArgs.push(args[i]!);
}

const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const run = spawnSync(npx, ["vitest", "run", "--project", "install", ...vitestArgs], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env,
});
process.exit(run.status ?? 1);
