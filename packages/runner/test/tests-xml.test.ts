import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { fakeInstall } from "x4-modkit/testing";
import { addFakeGame, repo, runner } from "./helpers.ts";
import { INVALID_CASES, VALID_CASES } from "./tests-xml-cases.ts";

/** A fake install with the fake game, a profile root, and a repo to run from. */
async function setup() {
  const install = await fakeInstall();
  const cwd = await repo();
  const profileRoot = join(cwd.path, "profiles");
  await mkdir(profileRoot);
  await addFakeGame(install.path, "X4_nonsteam.exe");
  return {
    cwd,
    env: { X4_PATH: install.path, X4_PROFILE_ROOT: profileRoot },
    async [Symbol.asyncDispose]() {
      await cwd[Symbol.asyncDispose]();
      await install[Symbol.asyncDispose]();
    },
  };
}

/** Writes a test extension (its `content.xml` and `tests.xml`) two folders down in the repo, and returns its folder. */
async function testExtension(repoPath: string, testsXml: string, content = `<content id="mymod_tests" name="My tests" version="100" enabled="0"/>`) {
  const folder = join(repoPath, "tests", "game", "mymod_tests");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "content.xml"), content);
  await writeFile(join(folder, "tests.xml"), testsXml);
  return folder;
}

const VALID = `<?xml version="1.0" encoding="utf-8"?>
<tests marker="[mymod-test]">
  <ready limit="1min"/>
  <tier name="fast" gamestart="mymod_test_start"/>
  <tier name="slow" gamestart="mymod_test_start" timing="real" hold="long"/>
  <test id="capture" cue="md.MyMod_Tests.Capture" tiers="fast slow">
    <limit timing="default" value="2min"/>
    <limit timing="real" value="20min"/>
    <param name="faction" value="faction.pirate"/>
  </test>
  <test id="dogfight" cue="md.MyMod_Tests.Dogfight" tiers="fast" speed="realtime">
    <limit timing="default" value="30s"/>
  </test>
  <test id="real only" cue="md.MyMod_Tests.Capture" tiers="fast slow">
    <limit timing="real" value="10min"/>
  </test>
</tests>
`;

describe("preflight on a test extension's tests.xml", () => {
  test("reports each tier's kill limit at 1×: launch, ready limit, settle, the tests' limits at its timing, 3 s a test, margin", async () => {
    await using s = await setup();
    const folder = await testExtension(s.cwd.path, VALID);

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(`Test extension:  ${folder}`);
    // fast: 60 + 60 + 5 + (120 + 30 + 0, no limit for default) + 3 × 3 + 60 = 344 s
    expect(result.stdout).toMatch(/Tier fast:\s+3 tests on gamestart mymod_test_start, timing default; kill limit 5min 44s,/);
    // slow: 60 + 60 + 5 + (1200 + 600) + 3 × 2 + 60 = 1991 s
    expect(result.stdout).toMatch(/Tier slow:\s+2 tests on gamestart mymod_test_start, timing real; kill limit 33min 11s,/);
  });

  test("reports each tier's hold estimate, seta limits at ⅙ plus deploy and cleanup, against the default 5min budget", async () => {
    await using s = await setup();
    await testExtension(s.cwd.path, VALID);

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(0);
    // fast: 60 + 60 + 5 + (120 / 6 + 30 realtime) + 3 × 3 + 60 + 30 deploy and cleanup = 274 s
    expect(result.stdout).toMatch(/Tier fast:.*, hold estimate 4min 34s of the 5min budget$/m);
    // slow: 60 + 60 + 5 + (1200 / 6 + 600 / 6) + 3 × 2 + 60 + 30 = 521 s, over budget but hold="long"
    expect(result.stdout).toMatch(/Tier slow:.*, hold estimate 8min 41s \(hold="long": no budget\)$/m);
    expect(result.stdout).not.toContain("Warning");
  });

  test("warns, and still passes, when a tier's hold estimate is over X4_GAME_LOCK_BUDGET", async () => {
    await using s = await setup();
    await testExtension(s.cwd.path, VALID);

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_BUDGET: "4min" } });

    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(/Tier fast:.*, hold estimate 4min 34s of the 4min budget$/m);
    expect(result.stdout).toContain(
      "Warning: tier fast's hold estimate, 4min 34s, is over the 4min budget (X4_GAME_LOCK_BUDGET). A tier is one launch and one hold: move slow tests out of it.",
    );
    expect(result.stdout).not.toContain("tier slow's hold estimate");
    expect(result.stdout).toContain("Preflight passed");
  });

  test("refuses an X4_GAME_LOCK_BUDGET that isn't a duration", async () => {
    await using s = await setup();

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_BUDGET: "five" } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`X4_GAME_LOCK_BUDGET must be a duration such as 5min, not "five"`);
  });

  test("refuses an X4_GAME_LOCK_BUDGET that isn't a duration as settings resolve, before joining the game lock's line", async () => {
    await using s = await setup();
    await mkdir(join(s.env.X4_PATH, "game.queue"));
    await writeFile(join(s.env.X4_PATH, "game.queue", "000001"), "token=other\nwhat=run\n");

    const result = await runner(["run", "--tier", "fast"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_BUDGET: "five", X4_GAME_LOCK_WAIT: "0" } });

    expect(result.code).toBe(2);
    expect(result.stderr).toBe(`x4-mod-runner: X4_GAME_LOCK_BUDGET must be a duration such as 5min, not "five"\n`);
  });
});

describe("finding the test extension", () => {
  test("reports none when no folder in the repo holds both content.xml and tests.xml", async () => {
    await using s = await setup();
    await mkdir(join(s.cwd.path, "mod"));
    await writeFile(join(s.cwd.path, "mod", "content.xml"), `<content id="mymod" enabled="1"/>`);

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Test extension:  none found");
  });

  test("finds it from a folder inside the repo", async () => {
    await using s = await setup();
    const folder = await testExtension(s.cwd.path, VALID);

    const result = await runner(["preflight"], { cwd: join(s.cwd.path, "tests"), env: s.env });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain(`Test extension:  ${folder}`);
  });

  test("refuses two test extensions in one repo, naming both", async () => {
    await using s = await setup();
    const first = await testExtension(s.cwd.path, VALID);
    const second = join(s.cwd.path, "other_tests");
    await mkdir(second);
    await writeFile(join(second, "content.xml"), `<content id="other_tests" enabled="0"/>`);
    await writeFile(join(second, "tests.xml"), VALID);

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`More than one test extension in the repo`);
    expect(result.stderr).toContain(first);
    expect(result.stderr).toContain(second);
  });
});

describe("the test extension's source content.xml", () => {
  test.each(["true", "1"])('warns, and still passes, when it says enabled="%s"', async (enabled) => {
    await using s = await setup();
    const folder = await testExtension(s.cwd.path, VALID, `<content id="mymod_tests" name="My tests" version="100" enabled="${enabled}"/>`);

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain(
      `Warning: ${join(folder, "content.xml")} says enabled="${enabled}": switched on in every profile, a leftover copy takes over the main menu. Set enabled="0"; the runner switches it on in the test profile only.`,
    );
  });
});

describe("preflight refuses an invalid tests.xml with exit 2, naming the problem", () => {
  test.each(INVALID_CASES)("$name", async ({ xml, problem }) => {
    await using s = await setup();
    const folder = await testExtension(s.cwd.path, xml);

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`Invalid ${join(folder, "tests.xml")}: ${problem}`);
  });

  test.each(VALID_CASES)("but not a valid one: $name", async ({ xml }) => {
    await using s = await setup();
    await testExtension(s.cwd.path, xml);

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
  });
});
