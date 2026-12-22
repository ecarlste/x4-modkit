import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { currentPathHost } from "x4-modkit";
import { fakeInstall } from "x4-modkit/testing";
import { addFakeGame, repo, runner, startGame, tempDir } from "./helpers.ts";

const host = currentPathHost().kind;

/** A fake install with the fake game as its NoSteam exe, a profile root, and a repo to run from. */
async function setup(options: { version?: string; exe?: string | false } = {}) {
  const install = await fakeInstall(options.version ? { version: options.version } : {});
  const cwd = await repo();
  const profileRoot = join(cwd.path, "profiles");
  await mkdir(profileRoot);
  const exe = options.exe === false ? undefined : await addFakeGame(install.path, options.exe ?? "X4_nonsteam.exe");
  return {
    install,
    cwd,
    exe,
    profileRoot,
    env: { X4_PATH: install.path, X4_PROFILE_ROOT: profileRoot },
    async [Symbol.asyncDispose]() {
      await cwd[Symbol.asyncDispose]();
      await install[Symbol.asyncDispose]();
    },
  };
}

describe("preflight", () => {
  test("passes with exit 0 when a run could start, and reports the install, game version and defaults", async () => {
    await using s = await setup();

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(`X4_EXE:          ${s.exe}`);
    expect(result.stdout).toContain("Game version:    8.00 (version.dat 800)");
    expect(result.stdout).toContain("Test profile:    90000101");
    expect(result.stdout).toContain("Leftover deploy: none");
    expect(result.stdout).toContain("Preflight passed");
  });

  test("defaults X4_EXE to X4.exe in the install when there is no X4_nonsteam.exe", async () => {
    await using s = await setup({ exe: "X4.exe" });

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain(`X4_EXE:          ${join(s.install.path, "X4.exe")}`);
  });

  test("refuses a missing X4_EXE with exit 2, naming its path", async () => {
    await using s = await setup({ exe: false });

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`X4_EXE not found: ${join(s.install.path, "X4.exe")}`);
  });

  test("refuses a missing X4_EXE set in x4.env by its path, never by its name", async () => {
    await using s = await setup({ exe: false });
    const exe = join(s.install.path, "Elsewhere.exe");
    await writeFile(join(s.cwd.path, "x4.env"), `X4_EXE=${exe}\n`);

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`X4_EXE not found: ${exe}`);
  });

  // #197: a real tasklist.exe through WSL interop takes seconds, so a test that doesn't opt in gets stubs that fail at once.
  test.runIf(host === "wsl")("on WSL, runner() without interop gets failing Windows command stubs, so preflight's probe fails at once", async () => {
    await using s = await setup({ exe: false });

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain("Couldn't check for a running X4 (tasklist failed)");
  });

  test("refuses a missing profile root with exit 2, saying to set X4_PROFILE_ROOT", async () => {
    await using s = await setup();
    const missing = join(s.cwd.path, "no-profiles");

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_PROFILE_ROOT: missing } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`Profile root not found: ${missing}. Set X4_PROFILE_ROOT`);
  });

  test("refuses while X4 is running, naming the process and leaving it alone", async () => {
    await using s = await setup();
    await using game = await startGame(s.exe!, s.cwd.path);

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`X4 is running: X4_nonsteam.exe (pid ${game.pid})`);
    // On Windows the probe loads node:ffi, whose ExperimentalWarning the runner keeps quiet (#256).
    expect(result.stderr).not.toContain("ExperimentalWarning");
    expect(() => process.kill(game.pid, 0)).not.toThrow();
  });

  // What lets the runner's test files, and two worktrees' suites, run side by side on Windows (#296).
  test("passes while another test's fake X4 runs from its own install", async () => {
    await using s = await setup();
    await using other = await setup();
    await using _game = await startGame(other.exe!, other.cwd.path);

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
  });

  test("refuses an X4_EXE this platform can't launch", async () => {
    await using s = await setup({ exe: false });
    const exe = join(s.install.path, "X4.exe");
    await writeFile(exe, "not a program");
    await chmod(exe, 0o644);

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(2);
    expect(result.stderr).toMatch(/X4_EXE is not (executable on this platform|a Windows executable)/);
    expect(result.stderr).toContain(exe);
  });

  test.runIf(host === "posix")("refuses a Windows executable on plain POSIX, where a real X4 isn't supported", async () => {
    await using s = await setup({ exe: false });
    const exe = join(s.install.path, "X4.exe");
    await writeFile(exe, "MZ\x90\x00");
    await chmod(exe, 0o755);

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`X4_EXE is a Windows executable, which can't be launched on this platform`);
  });

  test("refuses a test profile id that isn't numeric", async () => {
    await using s = await setup();

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_TEST_PROFILE_ID: "tests" } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`X4_TEST_PROFILE_ID must be a number, not "tests"`);
  });

  test("reports any game version, with no version gate", async () => {
    await using s = await setup({ version: "900" });

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Game version:    9.00 (version.dat 900)");
  });

  test("reports a leftover deploy and leaves its manifest as found", async () => {
    await using s = await setup();
    const manifest = join(s.install.path, "x4modkit.deploy.json");
    const text = JSON.stringify({ runId: "20261205-213000", deployed: ["extensions/mod"], stashed: [] });
    await writeFile(manifest, text);

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain(`Leftover deploy: ${manifest} (run 20261205-213000), left as found`);
    expect(await readFile(manifest, "utf8")).toBe(text);
  });

  test("reports the run archive default under the state folder", async () => {
    await using s = await setup();
    await using state = await tempDir();

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, XDG_STATE_HOME: state.path, LOCALAPPDATA: state.path } });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain(`Run archive:     ${join(state.path, "x4-modkit", "runs")}`);
  });

  test.runIf(host !== "posix")("defaults the profile root to Documents, as Windows resolves it, plus Egosoft\\X4", async () => {
    await using s = await setup();

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { X4_PATH: s.install.path }, interop: true });

    const root = /Profile root:\s+(.+)/.exec(result.stdout + result.stderr)?.[1];
    expect(root).toMatch(/[\\/]Egosoft[\\/]X4$/);
    expect(root).not.toBe("(unknown)");
  });

  test.runIf(host === "posix")("refuses with no profile root on plain POSIX, saying to set X4_PROFILE_ROOT", async () => {
    await using s = await setup();

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { X4_PATH: s.install.path } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain("Set X4_PROFILE_ROOT");
  });

  test("exits 2 when X4_PATH isn't set", async () => {
    await using cwd = await repo();

    const result = await runner(["preflight"], { cwd: cwd.path });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain("X4_PATH is not set");
  });
});

describe("the CLI", () => {
  test("exits 2 for an unknown command or flag", async () => {
    await using cwd = await repo();

    expect((await runner(["launch-it"], { cwd: cwd.path })).code).toBe(2);
    expect((await runner(["preflight", "--nope"], { cwd: cwd.path })).code).toBe(2);
  });
});
