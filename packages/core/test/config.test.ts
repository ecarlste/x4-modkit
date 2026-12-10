import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, test } from "vitest";
import { isModkitError, ModkitError, requireConfigKey, resolveConfig } from "x4-modkit";

describe("resolveConfig", () => {
  test("a key given as an argument comes from the argument", async () => {
    await using repo = await mkdtempDisposable(join(tmpdir(), "x4-config-"));

    const config = resolveConfig(repo.path, { args: { X4_PATH: "/games/x4" }, env: {} });

    expect(config.keys.X4_PATH).toEqual({ value: "/games/x4", source: { kind: "argument" } });
  });

  test("a key in the environment comes from the environment, and an argument beats it", async () => {
    await using repo = await mkdtempDisposable(join(tmpdir(), "x4-config-"));

    const config = resolveConfig(repo.path, {
      args: { X4_PATH: "/games/x4" },
      env: { X4_PATH: "/env/x4", X4_LOG: "/env/debug.log" },
    });

    expect(config.keys.X4_PATH).toEqual({ value: "/games/x4", source: { kind: "argument" } });
    expect(config.keys.X4_LOG).toEqual({ value: "/env/debug.log", source: { kind: "environment" } });
  });

  test("the repo's x4.env is found from a subfolder, and the environment beats it", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    const repo = join(tmp.path, "repo");
    const sub = join(repo, "src", "deep");
    await mkdir(join(repo, ".git"), { recursive: true });
    await mkdir(sub, { recursive: true });
    const envFile = join(repo, "x4.env");
    await writeFile(
      envFile,
      ["# my install", "X4_PATH=/file/x4", 'X4_MOD_PATH="/file/my mod"', "X4_LOG=/file/debug.log", ""].join("\n"),
    );

    const config = resolveConfig(sub, { env: { X4_LOG: "/env/debug.log" } });

    expect(config.keys).toEqual({
      X4_PATH: { value: "/file/x4", source: { kind: "repo-file", path: envFile } },
      X4_MOD_PATH: { value: "/file/my mod", source: { kind: "repo-file", path: envFile } },
      X4_LOG: { value: "/env/debug.log", source: { kind: "environment" } },
    });
  });

  test("a relative path resolves against its x4.env's folder (the worktree root for the main checkout's), or for an argument or the environment against cwd", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    const { main, worktree } = await makeWorktree(tmp.path);
    const sub = join(worktree, "src");
    await writeFile(join(worktree, "x4.env"), "X4_MOD_PATH=patch/mod\nX4_LOG=../logs/debug.log\nX4_TEST_PROFILE_ID=4242\n");
    await writeFile(join(main, "x4.env"), "X4_RUN_ARCHIVE=runs\n");

    const config = resolveConfig(sub, {
      args: { X4_PATH: "games/x4" },
      env: { X4_EXE: "./X4.exe", X4_PROFILE_ROOT: "/abs/profiles" },
    });

    expect(config.keys.X4_MOD_PATH?.value).toBe(join(worktree, "patch", "mod"));
    expect(config.keys.X4_LOG?.value).toBe(join(dirname(worktree), "logs", "debug.log"));
    expect(config.keys.X4_PATH?.value).toBe(join(sub, "games", "x4"));
    expect(config.runnerKeys?.X4_EXE?.value).toBe(join(sub, "X4.exe"));
    expect(config.runnerKeys?.X4_PROFILE_ROOT?.value).toBe("/abs/profiles");
    // The main checkout's x4.env stands in for the worktree's own: its relative paths are the worktree's.
    expect(config.runnerKeys?.X4_RUN_ARCHIVE?.value).toBe(join(worktree, "runs"));
    expect(config.runnerKeys?.X4_TEST_PROFILE_ID?.value).toBe("4242");
  });

  test.each([
    ["a Windows path host", { kind: "windows" } as const],
    ["a posix path host", { kind: "posix" } as const],
  ])("with %s, a path resolves on the running system: an absolute one is kept, a relative one joins cwd", async (_, pathHost) => {
    await using repo = await mkdtempDisposable(join(tmpdir(), "x4-config-"));

    const config = resolveConfig(repo.path, { env: { X4_PATH: repo.path, X4_MOD_PATH: "patch/mod" }, pathHost });

    expect(config.keys.X4_PATH?.value).toBe(repo.path);
    expect(config.keys.X4_MOD_PATH?.value).toBe(join(repo.path, "patch", "mod"));
  });

  test("an x4.env above the repo root is not read", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    const repo = join(tmp.path, "repo");
    await mkdir(join(repo, ".git"), { recursive: true });
    await writeFile(join(tmp.path, "x4.env"), "X4_PATH=/outside/x4\n");

    const config = resolveConfig(repo, { env: {} });

    expect(config.keys.X4_PATH).toBeUndefined();
  });
});

describe("resolveConfig in a worktree", () => {
  test("a worktree reads the main checkout's x4.env, and its own x4.env beats it", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    const { main, worktree } = await makeWorktree(tmp.path);
    const mainFile = join(main, "x4.env");
    await writeFile(mainFile, "X4_PATH=/main/x4\nX4_LOG=/main/debug.log\n");
    await writeFile(join(worktree, "x4.env"), "X4_LOG=/worktree/debug.log\n");

    const config = resolveConfig(join(worktree, "src"), { env: {} });

    expect(config.keys.X4_PATH).toEqual({ value: "/main/x4", source: { kind: "main-checkout-file", path: mainFile } });
    expect(config.keys.X4_LOG).toEqual({
      value: "/worktree/debug.log",
      source: { kind: "repo-file", path: join(worktree, "x4.env") },
    });
    expect(config.searched).toEqual([join(worktree, "src", "x4.env"), join(worktree, "x4.env"), mainFile]);
  });

  test("a .git file without a commondir (a submodule) adds no source", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    const sub = join(tmp.path, "sub");
    const gitdir = join(tmp.path, "parent", ".git", "modules", "sub");
    await mkdir(gitdir, { recursive: true });
    await mkdir(sub);
    await writeFile(join(sub, ".git"), `gitdir: ${gitdir}\n`);

    const config = resolveConfig(sub, { env: {} });

    expect(config.searched).toEqual([join(sub, "x4.env")]);
  });

  test("outside a repo the main checkout source is skipped", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));

    const config = resolveConfig(tmp.path, { env: {} });

    expect(config.keys).toEqual({});
  });
});

describe("resolveConfig per-user file", () => {
  test("the per-user file under XDG_CONFIG_HOME is read last", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    const repo = join(tmp.path, "repo");
    await mkdir(join(repo, ".git"), { recursive: true });
    const userFile = join(tmp.path, "xdg", "x4-modkit", "x4.env");
    await mkdir(dirname(userFile), { recursive: true });
    await writeFile(userFile, "X4_PATH=/user/x4\n");

    const config = resolveConfig(repo, { env: { XDG_CONFIG_HOME: join(tmp.path, "xdg") } });

    expect(config.keys.X4_PATH).toEqual({ value: "/user/x4", source: { kind: "user-file", path: userFile } });
    expect(config.searched).toEqual([join(repo, "x4.env"), userFile]);
  });

  test("without XDG_CONFIG_HOME the per-user file is under ~/.config", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    const userFile = join(tmp.path, "home", ".config", "x4-modkit", "x4.env");
    await mkdir(dirname(userFile), { recursive: true });
    await writeFile(userFile, "X4_LOG=/user/debug.log\n");

    const config = resolveConfig(tmp.path, { env: { HOME: join(tmp.path, "home") } });

    expect(config.keys.X4_LOG).toEqual({ value: "/user/debug.log", source: { kind: "user-file", path: userFile } });
  });

  test("full precedence: argument > environment > repo x4.env > main checkout x4.env > per-user file", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    const { main, worktree } = await makeWorktree(tmp.path);
    const userFile = join(tmp.path, "xdg", "x4-modkit", "x4.env");
    await mkdir(dirname(userFile), { recursive: true });
    const all = (layer: string) => `X4_PATH=/${layer}/x4\nX4_MOD_PATH=/${layer}/mod\nX4_LOG=/${layer}/log\n`;
    await writeFile(userFile, all("user"));
    await writeFile(join(main, "x4.env"), all("main"));
    await writeFile(join(worktree, "x4.env"), "X4_PATH=/repo/x4\nX4_MOD_PATH=/repo/mod\n");
    const env = { XDG_CONFIG_HOME: join(tmp.path, "xdg"), X4_PATH: "/env/x4" };

    const byLayer = (args: Record<string, string>) => resolveConfig(worktree, { args, env }).keys;
    const full = byLayer({ X4_PATH: "/arg/x4" });
    const withoutArg = byLayer({});

    expect(full.X4_PATH?.source.kind).toBe("argument");
    expect(withoutArg.X4_PATH?.source.kind).toBe("environment");
    expect(withoutArg.X4_MOD_PATH?.source.kind).toBe("repo-file");
    expect(withoutArg.X4_LOG?.source.kind).toBe("main-checkout-file");

    await writeFile(join(main, "x4.env"), "");
    expect(byLayer({}).X4_LOG).toEqual({ value: "/user/log", source: { kind: "user-file", path: userFile } });
  });
});

describe("resolveConfig runner keys", () => {
  const runnerKeys = [
    "X4_EXE",
    "X4_PROFILE_ROOT",
    "X4_TEST_PROFILE_ID",
    "X4_RUN_ARCHIVE",
    "X4_GAME_LOCK_WAIT",
    "X4_GAME_LOCK_STALE",
    "X4_GAME_LOCK_POLL",
    "X4_GAME_LOCK_BUDGET",
  ] as const;

  test.for(runnerKeys)("%s resolves from every source with the usual precedence", async (key) => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    const { main, worktree } = await makeWorktree(tmp.path);
    const repoFile = join(worktree, "x4.env");
    const mainFile = join(main, "x4.env");
    const userFile = join(tmp.path, "xdg", "x4-modkit", "x4.env");
    await mkdir(dirname(userFile), { recursive: true });
    const xdg = { XDG_CONFIG_HOME: join(tmp.path, "xdg") };
    const resolveKey = (args: Record<string, string>, env: Record<string, string>) =>
      resolveConfig(worktree, { runnerArgs: args, env: { ...xdg, ...env } }).runnerKeys?.[key];

    await writeFile(userFile, `${key}=/user\n`);
    expect(resolveKey({}, {})).toEqual({ value: "/user", source: { kind: "user-file", path: userFile } });
    await writeFile(mainFile, `${key}=/main\n`);
    expect(resolveKey({}, {})).toEqual({ value: "/main", source: { kind: "main-checkout-file", path: mainFile } });
    await writeFile(repoFile, `${key}=/repo\n`);
    expect(resolveKey({}, {})).toEqual({ value: "/repo", source: { kind: "repo-file", path: repoFile } });
    expect(resolveKey({}, { [key]: "/env" })).toEqual({ value: "/env", source: { kind: "environment" } });
    expect(resolveKey({ [key]: "/arg" }, { [key]: "/env" })).toEqual({ value: "/arg", source: { kind: "argument" } });
  });

  test("a runner key left unset everywhere is absent, not defaulted", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await mkdir(join(tmp.path, ".git"));

    const config = resolveConfig(tmp.path, { env: {} });

    expect(config.runnerKeys).toEqual({});
  });

  test("a runner key is not one of the core keys", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));

    const config = resolveConfig(tmp.path, { env: { X4_EXE: "/games/x4/X4.exe" } });

    expect(config.keys).toEqual({});
  });

  test("a runner path key is made native for the path host", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));

    const config = resolveConfig(tmp.path, {
      env: { X4_EXE: "E:\\Games\\X4\\X4_nonsteam.exe", X4_TEST_PROFILE_ID: "4242" },
      pathHost: { kind: "wsl", automountRoot: "/mnt/" },
    });

    expect(config.runnerKeys?.X4_EXE?.value).toBe("/mnt/e/Games/X4/X4_nonsteam.exe");
    expect(config.runnerKeys?.X4_TEST_PROFILE_ID?.value).toBe("4242");
  });
});

describe("resolveConfig X4_MOD_PATH discovery", () => {
  test("the single content.xml at the repo root makes the root the mod folder", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await mkdir(join(tmp.path, ".git"));
    await mkdir(join(tmp.path, "src"));
    await writeFile(join(tmp.path, "content.xml"), "<content/>");

    const config = resolveConfig(join(tmp.path, "src"), { env: {} });

    expect(config.keys.X4_MOD_PATH).toEqual({
      value: tmp.path,
      source: { kind: "content-xml", path: join(tmp.path, "content.xml") },
    });
  });

  test("the single content.xml one folder down makes that folder the mod folder", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await mkdir(join(tmp.path, ".git"));
    await mkdir(join(tmp.path, "mod", "deeper"), { recursive: true });
    await writeFile(join(tmp.path, "mod", "content.xml"), "<content/>");
    await writeFile(join(tmp.path, "mod", "deeper", "content.xml"), "<content/>");

    const config = resolveConfig(tmp.path, { env: {} });

    expect(config.keys.X4_MOD_PATH?.value).toBe(join(tmp.path, "mod"));
  });

  test("an X4_MOD_PATH from any config file beats discovery", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await mkdir(join(tmp.path, ".git"));
    await writeFile(join(tmp.path, "content.xml"), "<content/>");
    const userFile = join(tmp.path, "xdg", "x4-modkit", "x4.env");
    await mkdir(dirname(userFile), { recursive: true });
    await writeFile(userFile, "X4_MOD_PATH=/user/mod\n");

    const config = resolveConfig(tmp.path, { env: { XDG_CONFIG_HOME: join(tmp.path, "xdg") } });

    expect(config.keys.X4_MOD_PATH?.value).toBe("/user/mod");
  });

  test("no content.xml leaves X4_MOD_PATH missing", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await mkdir(join(tmp.path, ".git"));

    const config = resolveConfig(tmp.path, { env: {} });

    expect(isModkitError(catchError(() => requireConfigKey(config, "X4_MOD_PATH")), "config-missing-key")).toBe(true);
  });

  test("several content.xml files are an error naming each", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await mkdir(join(tmp.path, ".git"));
    await mkdir(join(tmp.path, "a"));
    await mkdir(join(tmp.path, "b"));
    await writeFile(join(tmp.path, "a", "content.xml"), "<content/>");
    await writeFile(join(tmp.path, "b", "content.xml"), "<content/>");

    const config = resolveConfig(tmp.path, { env: {} });
    const thrown = catchError(() => requireConfigKey(config, "X4_MOD_PATH"));

    expect(config.keys.X4_MOD_PATH).toBeUndefined();
    if (!isModkitError(thrown, "config-ambiguous-mod-path")) throw new Error("expected config-ambiguous-mod-path");
    expect(thrown.details).toEqual({
      candidates: [join(tmp.path, "a", "content.xml"), join(tmp.path, "b", "content.xml")],
    });
  });
});

describe("resolveConfig finding the mod and its test extension", () => {
  /** A repo with `.git` and an empty `content.xml` in each folder given, plus `tests.xml` in each test extension. */
  async function layout(root: string, mods: string[], testExtensions: string[] = []) {
    await mkdir(join(root, ".git"));
    for (const folder of [...mods, ...testExtensions]) {
      await mkdir(join(root, folder), { recursive: true });
      await writeFile(join(root, folder, "content.xml"), "<content/>");
    }
    for (const folder of testExtensions) await writeFile(join(root, folder, "tests.xml"), "<tests/>");
  }

  test("a mod nested two folders down is found when the root and one folder down hold none", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await layout(tmp.path, ["patch/hh_swi_patch"], ["checks/hh_swi_checks"]);

    const config = resolveConfig(tmp.path, { env: {} });

    expect(config.keys.X4_MOD_PATH).toEqual({
      value: join(tmp.path, "patch", "hh_swi_patch"),
      source: { kind: "content-xml", path: join(tmp.path, "patch", "hh_swi_patch", "content.xml") },
    });
    expect(config.modCandidates).toEqual([join(tmp.path, "patch", "hh_swi_patch", "content.xml")]);
    expect(config.testExtensions).toEqual([join(tmp.path, "checks", "hh_swi_checks")]);
  });

  test("a test extension is never a mod candidate", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await layout(tmp.path, ["mod"], ["tests"]);

    const config = resolveConfig(tmp.path, { env: {} });

    expect(config.keys.X4_MOD_PATH?.value).toBe(join(tmp.path, "mod"));
    expect(config.modCandidates).toEqual([join(tmp.path, "mod", "content.xml")]);
    expect(config.testExtensions).toEqual([join(tmp.path, "tests")]);
  });

  test("a repo with only a test extension has no mod", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await layout(tmp.path, [], ["tests/game/mymod_tests"]);

    const config = resolveConfig(tmp.path, { env: {} });

    expect(config.keys.X4_MOD_PATH).toBeUndefined();
    expect(config.modCandidates).toEqual([]);
    expect(config.testExtensions).toEqual([join(tmp.path, "tests", "game", "mymod_tests")]);
  });

  test("a mod at the root keeps it the mod folder however many content.xml files lie deeper", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await layout(tmp.path, [".", "test/fixtures/a", "test/fixtures/b"], ["tests/game/mymod_tests"]);

    const config = resolveConfig(tmp.path, { env: {} });

    expect(config.keys.X4_MOD_PATH?.value).toBe(tmp.path);
    expect(config.modCandidates).toEqual([join(tmp.path, "content.xml")]);
  });

  test("the deeper search goes down to four folders, skipping dot-folders and node_modules", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await layout(tmp.path, ["a/b/c/mod", "a/b/c/d/too_deep", ".hidden/x/mod", "node_modules/pkg/mod"]);

    const config = resolveConfig(tmp.path, { env: {} });

    expect(config.keys.X4_MOD_PATH?.value).toBe(join(tmp.path, "a", "b", "c", "mod"));
    expect(config.modCandidates).toEqual([join(tmp.path, "a", "b", "c", "mod", "content.xml")]);
  });

  test("two mods found by the deeper search are ambiguous", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await layout(tmp.path, ["x/one", "y/two"]);

    const config = resolveConfig(tmp.path, { env: {} });

    expect(config.keys.X4_MOD_PATH).toBeUndefined();
    expect(isModkitError(catchError(() => requireConfigKey(config, "X4_MOD_PATH")), "config-ambiguous-mod-path")).toBe(true);
  });

  test("the test extension is found even when X4_MOD_PATH is set, and with no repo from the working folder", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await mkdir(join(tmp.path, "tests"));
    await writeFile(join(tmp.path, "tests", "content.xml"), "<content/>");
    await writeFile(join(tmp.path, "tests", "tests.xml"), "<tests/>");

    const config = resolveConfig(tmp.path, { env: { X4_MOD_PATH: "/mods/mine" } });

    expect(config.keys.X4_MOD_PATH?.value).toBe("/mods/mine");
    expect(config.testExtensions).toEqual([join(tmp.path, "tests")]);
  });
});

describe("resolveConfig native paths", () => {
  test("every value from every source is made native for the path host", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await mkdir(join(tmp.path, ".git"));
    await writeFile(join(tmp.path, "x4.env"), "X4_LOG=C:\\Users\\me\\Documents\\Egosoft\\X4\\debug.log\n");
    const wsl = { kind: "wsl", automountRoot: "/mnt/" } as const;

    const config = resolveConfig(tmp.path, {
      args: { X4_MOD_PATH: "D:/mods/headhunter" },
      env: { X4_PATH: "E:\\Games\\X4" },
      pathHost: wsl,
    });

    expect(config.keys.X4_PATH?.value).toBe("/mnt/e/Games/X4");
    expect(config.keys.X4_MOD_PATH?.value).toBe("/mnt/d/mods/headhunter");
    expect(config.keys.X4_LOG?.value).toBe("/mnt/c/Users/me/Documents/Egosoft/X4/debug.log");
  });

  test("on Windows a WSL mount path from x4.env becomes a drive path", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    await mkdir(join(tmp.path, ".git"));
    await writeFile(join(tmp.path, "x4.env"), "X4_PATH=/mnt/e/Games/X4\n");

    const config = resolveConfig(tmp.path, { env: {}, pathHost: { kind: "windows" } });

    expect(config.keys.X4_PATH?.value).toBe("E:\\Games\\X4");
  });
});

describe("requireConfigKey", () => {
  test("returns a resolved key's value", async () => {
    await using repo = await mkdtempDisposable(join(tmpdir(), "x4-config-"));

    const config = resolveConfig(repo.path, { env: { X4_PATH: "/env/x4" } });

    expect(requireConfigKey(config, "X4_PATH")).toBe("/env/x4");
  });

  test("a missing key throws config-missing-key with the key and the files searched", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    const repo = join(tmp.path, "repo");
    const sub = join(repo, "sub");
    await mkdir(join(repo, ".git"), { recursive: true });
    await mkdir(sub);
    const config = resolveConfig(sub, { env: {} });

    const thrown = catchError(() => requireConfigKey(config, "X4_LOG"));

    expect(thrown).toBeInstanceOf(ModkitError);
    if (!isModkitError(thrown, "config-missing-key")) throw new Error("expected config-missing-key");
    expect(thrown.details).toEqual({ key: "X4_LOG", searched: [join(sub, "x4.env"), join(repo, "x4.env")] });
  });
});

/**
 * Lays out a main checkout and a linked worktree the way git does, with a
 * relative `gitdir` in the worktree's `.git` file and `commondir` = `../..`.
 */
async function makeWorktree(root: string) {
  const main = join(root, "main");
  const worktree = join(root, "wt");
  const gitdir = join(main, ".git", "worktrees", "wt");
  await mkdir(gitdir, { recursive: true });
  await mkdir(join(worktree, "src"), { recursive: true });
  await writeFile(join(gitdir, "commondir"), "../..\n");
  await writeFile(join(worktree, ".git"), "gitdir: ../main/.git/worktrees/wt\n");
  return { main, worktree };
}

function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("expected a throw");
}
