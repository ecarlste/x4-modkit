import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { describe, expect, test } from "vitest";
import { runner, startRunner, until } from "./helpers.ts";
import { LOG_HEADER, readSummary, setup } from "./run-setup.ts";

/** Every file under `folder`, by its relative path, as bytes (base64). */
function tree(folder: string): Record<string, string> {
  const files: Record<string, string> = {};
  const visit = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) visit(path);
      else files[relative(folder, path)] = readFileSync(path).toString("base64");
    }
  };
  visit(folder);
  return files;
}

/** A playthrough's copy of the mod in the install's extensions\, older than the working tree. */
async function playthroughCopy(folder: string) {
  await mkdir(join(folder, "md"), { recursive: true });
  await writeFile(join(folder, "content.xml"), '<?xml version="1.0"?>\r\n<content id="mymod" version="90" enabled="1"/>\r\n');
  await writeFile(join(folder, "md", "mymod.xml"), "<mdscript name=\"MyMod\" old=\"1\"/>\n");
  await writeFile(join(folder, "ext_01.cat"), Buffer.from([0, 1, 2, 255, 254, 13, 10]));
  await mkdir(join(folder, "empty"));
}

/**
 * Starts `manual` on a game that hangs, then kills the runner and its game
 * with SIGKILL once the game is up: a run that never got to clean up.
 */
async function killedRun(s: Awaited<ReturnType<typeof setup>>) {
  const game = await s.script({ steps: [{ log: LOG_HEADER }, { log: "[General] 0.00 started" }, { hang: true }] });
  const run = startRunner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_STALE: "0.6", X4_FAKE_GAME_SCRIPT: game.path } });
  await until(() => existsSync(join(s.profile, "debuglog.txt")), "the game to start");
  process.kill(run.pid, "SIGKILL");
  await run.done;
  process.kill(game.started().pid, "SIGKILL");
  await until(() => !alive(game.started().pid), "the game to die");
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe("deploy", () => {
  test("stashes a playthrough's copy of the mod out of extensions\\ for the run and puts it back byte for byte", async () => {
    await using s = await setup();
    await playthroughCopy(s.deployed);
    const before = tree(s.deployed);
    const game = await s.script({ snapshot: { md: join(s.deployed, "md", "mymod.xml"), stash: join(s.install.path, "x4modkit.stash") } });

    const result = runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.stderr).not.toContain("x4-mod-runner:");
    expect(result.code).toBe(0);
    const { snapshot } = game.started();
    expect(snapshot.md).toBe("<mdscript name=\"MyMod\"/>\n");
    expect(snapshot.stash).toHaveLength(1);
    expect(tree(s.deployed)).toEqual(before);
    expect(existsSync(join(s.deployed, "empty"))).toBe(true);
    expect(existsSync(join(s.install.path, "x4modkit.stash"))).toBe(false);
  });

  test("the next manual run undoes a killed run's leftover deploy, says so and records it in its summary", async () => {
    await using s = await setup();
    await playthroughCopy(s.deployed);
    const before = tree(s.deployed);
    await killedRun(s);
    expect(existsSync(join(s.install.path, "x4modkit.deploy.json"))).toBe(true);
    const game = await s.script({ snapshot: { md: join(s.deployed, "md", "mymod.xml") } });

    const result = runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_STALE: "0.6", X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.stderr).not.toContain("x4-mod-runner:");
    expect(result.code).toBe(0);
    expect(game.started().snapshot.md).toBe("<mdscript name=\"MyMod\"/>\n");
    expect(tree(s.deployed)).toEqual(before);
    expect(existsSync(join(s.install.path, "x4modkit.deploy.json"))).toBe(false);
    expect(existsSync(join(s.install.path, "x4modkit.stash"))).toBe(false);
    expect(result.stderr).toContain(`Undid a leftover deploy`);
    expect(result.stderr).toContain(`Restored ${s.deployed}`);
    const [record] = readdirSync(join(s.archive, "mymod")).filter((id) => existsSync(join(s.archive, "mymod", id, "summary.json")));
    expect(readSummary(join(s.archive, "mymod", record!)).leftoverDeploy).toEqual({
      runId: expect.stringMatching(/^\d{8}-\d{6}$/),
      removed: [s.deployed],
      restored: [s.deployed],
      leftAlone: [],
    });
  });
});
