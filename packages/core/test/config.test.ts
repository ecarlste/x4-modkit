import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

  test("an x4.env above the repo root is not read", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-config-"));
    const repo = join(tmp.path, "repo");
    await mkdir(join(repo, ".git"), { recursive: true });
    await writeFile(join(tmp.path, "x4.env"), "X4_PATH=/outside/x4\n");

    const config = resolveConfig(repo, { env: {} });

    expect(config.keys.X4_PATH).toBeUndefined();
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

function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("expected a throw");
}
