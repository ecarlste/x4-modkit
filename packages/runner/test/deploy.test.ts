import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { describe, expect, test } from "vitest";
import { runner, startGame, startRunner, until } from "./helpers.ts";
import { LOG_HEADER, readSummary, setup } from "./run-setup.ts";
import { testsDoc } from "./tests-xml-cases.ts";

/** The fake game's name here: an X4* one, so `clean` sees it running. */
const X4_EXE_NAME = "X4_nonsteam.exe";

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
  killGame(game.started().pid);
  await until(() => !alive(game.started().pid), "the game to die");
}

/**
 * SIGKILLs the killed run's game. On POSIX it outlives the runner, orphaned. On
 * Windows it is usually gone already: libuv puts every child it spawns in a job
 * object that kills them when the parent dies, so the game died with the runner.
 */
function killGame(pid: number) {
  try {
    process.kill(pid, "SIGKILL");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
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
    await using s = await setup(X4_EXE_NAME);
    await playthroughCopy(s.deployed);
    const before = tree(s.deployed);
    const game = await s.script({ snapshot: { md: join(s.deployed, "md", "mymod.xml"), stash: join(s.install.path, "x4modkit.stash") } });

    const result = await runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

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
    await using s = await setup(X4_EXE_NAME);
    await playthroughCopy(s.deployed);
    const before = tree(s.deployed);
    await killedRun(s);
    expect(existsSync(join(s.install.path, "x4modkit.deploy.json"))).toBe(true);
    const game = await s.script({ snapshot: { md: join(s.deployed, "md", "mymod.xml") } });

    const result = await runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_STALE: "0.6", X4_FAKE_GAME_SCRIPT: game.path } });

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


  test.skipIf(process.platform === "win32").each(["SIGINT", "SIGTERM"] as const)(
    "on %s kills the game, removes the deploy, restores the stash, deletes the manifest and lets the lock go",
    async (signal) => {
      await using s = await setup(X4_EXE_NAME);
      await playthroughCopy(s.deployed);
      const before = tree(s.deployed);
      const game = await s.script({ steps: [{ log: LOG_HEADER }, { log: "[General] 0.00 started" }, { hang: true }] });

      const run = startRunner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });
      await until(() => existsSync(join(s.profile, "debuglog.txt")), "the game to start");
      process.kill(run.pid, signal);
      const result = await run.done;

      expect(result.code).toBeNull();
      expect(alive(game.started().pid)).toBe(false);
      expect(tree(s.deployed)).toEqual(before);
      expect(existsSync(join(s.install.path, "x4modkit.deploy.json"))).toBe(false);
      expect(existsSync(join(s.install.path, "x4modkit.stash"))).toBe(false);
      expect(existsSync(join(s.install.path, "game.lock"))).toBe(false);
    },
  );

  test('deploys the repo\'s test extension with enabled="0" forced in its content.xml, switched on only in the test profile; the mod keeps its own', async () => {
    await using s = await setup(X4_EXE_NAME);
    const modContent = '<?xml version="1.0" encoding="utf-8"?>\n<content id="mymod" version="100" name="mymod" enabled="1">\n  <dependency id="ego_dlc_split"/>\n</content>\n';
    await writeFile(join(s.mod, "content.xml"), modContent);
    const tests = join(s.mod, "tests", "mymod_tests");
    await mkdir(join(tests, "md"), { recursive: true });
    await writeFile(
      join(tests, "content.xml"),
      '<?xml version="1.0" encoding="utf-8"?>\n<!-- <content enabled="1"> -->\n<content id="mymod_tests" name="My tests" enabled = \'true\' version="100">\n  <dependency id="mymod"/>\n</content>\n',
    );
    await writeFile(join(tests, "tests.xml"), testsDoc(`<tier name="fast" gamestart="mymod_test_start"/>\n  <test id="t" cue="md.T.Run" tiers="fast"><limit timing="default" value="1min"/></test>`));
    await writeFile(join(tests, "md", "tests.xml"), '<mdscript name="T"/>\n');
    const deployedTests = join(s.install.path, "extensions", "mymod_tests");
    const game = await s.script({
      snapshot: {
        mod: join(s.deployed, "content.xml"),
        nested: join(s.deployed, "tests", "mymod_tests"),
        tests: join(deployedTests, "content.xml"),
        testsMd: join(deployedTests, "md", "tests.xml"),
        marker: join(deployedTests, ".x4modkit-deploy"),
        profile: join(s.profile, "content.xml"),
      },
    });

    const result = await runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.stderr).not.toContain("x4-mod-runner:");
    expect(result.code).toBe(0);
    const { snapshot } = game.started();
    expect(snapshot.mod).toBe(modContent);
    expect(snapshot.nested).toBeNull();
    expect(snapshot.tests).toBe(
      '<?xml version="1.0" encoding="utf-8"?>\n<!-- <content enabled="1"> -->\n<content id="mymod_tests" name="My tests" enabled="0" version="100">\n  <dependency id="mymod"/>\n</content>\n',
    );
    expect(snapshot.testsMd).toBe('<mdscript name="T"/>\n');
    expect(snapshot.marker).toMatch(/^\d{8}-\d{6}\n$/);
    expect(snapshot.profile).toContain('<extension id="mymod_tests" enabled="true"/>');
    expect(existsSync(deployedTests)).toBe(false);
  });
});

describe("clean", () => {
  test("undoes a killed run's leftover deploy without a run, and says what it did", async () => {
    await using s = await setup(X4_EXE_NAME);
    await playthroughCopy(s.deployed);
    const before = tree(s.deployed);
    await killedRun(s);

    const result = await runner(["clean"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_STALE: "0.6" } });

    expect(result.stderr).not.toContain("x4-mod-runner:");
    expect(result.code).toBe(0);
    expect(tree(s.deployed)).toEqual(before);
    expect(existsSync(join(s.install.path, "x4modkit.deploy.json"))).toBe(false);
    expect(existsSync(join(s.install.path, "x4modkit.stash"))).toBe(false);
    expect(result.stdout).toContain("Undid a leftover deploy");
    expect(result.stdout).toContain(`Removed ${s.deployed}`);
    expect(result.stdout).toContain(`Restored ${s.deployed}`);
    expect(existsSync(join(s.install.path, "game.lock"))).toBe(false);
  });

  test("with no leftover deploy, says so and exits 0", async () => {
    await using s = await setup(X4_EXE_NAME);

    const result = await runner(["clean"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("No leftover deploy");
  });

  test("leaves alone, and reports, a folder the manifest lists that doesn't carry the run's marker", async () => {
    await using s = await setup(X4_EXE_NAME);
    await playthroughCopy(s.deployed);
    await killedRun(s);
    // Someone put their own copy where the killed run's deploy was.
    rmSync(s.deployed, { recursive: true });
    await mkdir(s.deployed);
    await writeFile(join(s.deployed, "content.xml"), "mine");
    const mine = tree(s.deployed);

    const result = await runner(["clean"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_STALE: "0.6" } });

    expect(result.code).toBe(0);
    expect(tree(s.deployed)).toEqual(mine);
    expect(result.stdout).toContain(`Left alone: ${s.deployed} is listed in the manifest but carries no .x4modkit-deploy marker`);
    expect(result.stdout).toContain(`can't go back to ${s.deployed}`);
    const [stashed] = readdirSync(join(s.install.path, "x4modkit.stash"));
    expect(readFileSync(join(s.install.path, "x4modkit.stash", stashed!, "mymod", "md", "mymod.xml"), "utf8")).toBe("<mdscript name=\"MyMod\" old=\"1\"/>\n");
  });

  test("refuses, exit 2, while X4 runs: it may be the dead run's game, still using the deploy", async () => {
    await using s = await setup(X4_EXE_NAME);
    await killedRun(s);
    await using game = await startGame(join(s.install.path, X4_EXE_NAME), s.cwd.path);

    const result = await runner(["clean"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_STALE: "0.6" } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`X4 is running: `);
    expect(result.stderr).toContain(`(pid ${game.pid})`);
    expect(existsSync(join(s.install.path, "x4modkit.deploy.json"))).toBe(true);
  });
});
