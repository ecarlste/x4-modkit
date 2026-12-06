// The opt-in real-game project (`npm run test:real-game`): runs the fixture's tiny test extension on the real launchable
// install the config names, through the CLI. It launches X4, so it never runs in `npm test` or CI.
import { spawn } from "node:child_process";
import { join } from "node:path";
import { test } from "vitest";
import { resolveConfig } from "x4-modkit";
import type { CliResult } from "../helpers.ts";
import { expectRealGameRun, fixtureRepo, installSnapshot, TIER } from "./real-game.ts";

const BIN = join(import.meta.dirname, "../../src/bin.ts");

/**
 * The install and runner keys, resolved from this checkout as the CLI would
 * (arguments, environment, `x4.env`, the main checkout's, the user's), to
 * hand to a run started in the fixture's temp repo, where no `x4.env` is.
 */
function realGameConfig(): { install: string; env: Record<string, string> } {
  const config = resolveConfig(process.cwd());
  const install = config.keys.X4_PATH?.value;
  if (!install) {
    throw new Error(
      "The real-game project needs X4_PATH: the game folder of a launchable X4 install (8.00 NoSteam). " +
        `Set it in the environment, or in one of: ${config.searched.join(", ")}. See x4.env.example.`,
    );
  }
  const env: Record<string, string> = { X4_PATH: install };
  for (const [key, value] of Object.entries(config.runnerKeys ?? {})) if (value) env[key] = value.value;
  return { install, env };
}

/** Runs the CLI from source, passing its progress through as it comes, and resolves when it exits. */
function runLive(args: string[], cwd: string, env: Record<string, string>): Promise<CliResult> {
  const child = spawn(process.execPath, ["--conditions=x4-modkit-source", BIN, ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    stdout += chunk;
    process.stdout.write(chunk);
  });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    stderr += chunk;
    process.stderr.write(chunk);
  });
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => resolve({ code, stdout, stderr }));
  });
}

test(`run --tier ${TIER} of the tiny test extension ends normally on the real install, with its PASS, FAIL, SKIP and Info, and leaves the install as it was`, async () => {
  const { install, env } = realGameConfig();
  await using repo = await fixtureRepo();
  const before = installSnapshot(install);

  const result = await runLive(["run", "--tier", TIER], repo.path, { ...env, X4_MOD_PATH: repo.mod });

  expectRealGameRun(result, install, before);
});
