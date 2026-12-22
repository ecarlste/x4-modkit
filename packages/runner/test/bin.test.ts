// The other runner tests call `main` in-process (`runner` in helpers.ts). These start the real bin, for what only it does:
// ending each write with a newline, turning main's result into the process's exit code, and what Node itself prints.
import { describe, expect, test } from "vitest";
import { repo, runnerProcess } from "./helpers.ts";
import { setup } from "./run-setup.ts";

describe("the bin", () => {
  test("exits with the run's code, and ends its stdout and stderr with a newline", async () => {
    await using s = await setup();
    const game = await s.script({}, ["[=ERROR=] 1.00 Error in MD cue md.MyMod.Start: broken"]);

    const result = await runnerProcess(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code, result.stderr).toBe(1);
    expect(result.stdout).toMatch(/End reason: normal[^]*[^\n]\n$/);
    expect(result.stderr).toMatch(/[^\n]\n$/);
    // On Windows the probe loads node:ffi, whose ExperimentalWarning the runner keeps quiet (#256). Node
    // writes warnings to the process's stderr, which an in-process run doesn't collect.
    expect(result.stderr).not.toContain("ExperimentalWarning");
  });

  test("exits 2 for an unknown command", async () => {
    await using cwd = await repo();

    const result = await runnerProcess(["launch-it"], { cwd: cwd.path });

    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(/^x4-mod-runner: Unknown command: launch-it\n[^]*[^\n]\n$/);
  });
});
