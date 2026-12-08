import { mkdir, mkdtempDisposable, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { connect } from "./helpers.ts";

const { version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

describe("config tool", () => {
  test("is listed as read-only with an output schema", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const { tools } = await mcp.client.listTools();
    const config = tools.find((t) => t.name === "config");

    expect(config?.annotations?.readOnlyHint).toBe(true);
    expect(config?.outputSchema).toBeDefined();
  });

  test("works with every key missing, naming them and the files searched", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await mkdir(join(tmp.path, ".git"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const result = await mcp.call("config");

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      server: { name: "x4-mod-mcp", version },
      keys: {},
      missing: ["X4_PATH", "X4_MOD_PATH", "X4_LOG"],
      searched: [join(tmp.path, "x4.env")],
      modCandidates: [],
      modSearched: [tmp.path],
      testExtensions: [],
    });
    const text = result.content.map((c) => ("text" in c ? c.text : "")).join("\n");
    expect(text).toContain(`No mod found: no content.xml in the 1 folder searched under ${tmp.path}`);
  });

  test("shows each resolved key and where it came from", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await mkdir(join(tmp.path, ".git"));
    const envFile = join(tmp.path, "x4.env");
    await writeFile(envFile, "X4_PATH=/file/x4\nX4_LOG=/file/debug.log\n");
    await using mcp = await connect({ cwd: tmp.path, env: { X4_LOG: "/env/debug.log" } });

    const result = await mcp.call("config");

    expect(result.structuredContent).toMatchObject({
      keys: {
        X4_PATH: { value: "/file/x4", source: { kind: "repo-file", path: envFile } },
        X4_LOG: { value: "/env/debug.log", source: { kind: "environment" } },
      },
      missing: ["X4_MOD_PATH"],
    });
  });
});

describe("config tool finding the mod and its test extension", () => {
  test("shows a nested mod's content.xml and the test extension, and the test extension is no candidate", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await mkdir(join(tmp.path, ".git"));
    const mod = join(tmp.path, "patch", "hh_swi_patch");
    const tests = join(tmp.path, "checks", "hh_swi_checks");
    await mkdir(mod, { recursive: true });
    await mkdir(tests, { recursive: true });
    await writeFile(join(mod, "content.xml"), "<content/>");
    await writeFile(join(tests, "content.xml"), "<content/>");
    await writeFile(join(tests, "tests.xml"), "<tests/>");
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const result = await mcp.call("config");

    expect(result.structuredContent).toMatchObject({
      keys: { X4_MOD_PATH: { value: mod, source: { kind: "content-xml", path: join(mod, "content.xml") } } },
      modCandidates: [join(mod, "content.xml")],
      modSearched: expect.arrayContaining([tmp.path, join(tmp.path, "patch"), mod, tests]),
      testExtensions: [tests],
    });
    const text = result.content.map((c) => ("text" in c ? c.text : "")).join("\n");
    expect(text).toContain(`X4_MOD_PATH=${mod} (from ${join(mod, "content.xml")})`);
    expect(text).toContain(`Test extension: ${tests} (stacked on the mod and judged by the checks)`);
  });
});

describe("config tool with runner keys", () => {
  test("reports the runner's keys like the others, but never as missing: the runner defaults them", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await mkdir(join(tmp.path, ".git"));
    const envFile = join(tmp.path, "x4.env");
    await writeFile(envFile, "X4_EXE=/games/x4/X4_nonsteam.exe\nX4_GAME_LOCK_BUDGET=10min\n");
    await using mcp = await connect({ cwd: tmp.path, env: { X4_TEST_PROFILE_ID: "4242" } });

    const result = await mcp.call("config");

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      keys: {
        X4_EXE: { value: "/games/x4/X4_nonsteam.exe", source: { kind: "repo-file", path: envFile } },
        X4_GAME_LOCK_BUDGET: { value: "10min", source: { kind: "repo-file", path: envFile } },
        X4_TEST_PROFILE_ID: { value: "4242", source: { kind: "environment" } },
      },
      missing: ["X4_PATH", "X4_MOD_PATH", "X4_LOG"],
    });
    const text = result.content.map((c) => ("text" in c ? c.text : "")).join("\n");
    expect(text).toContain("X4_TEST_PROFILE_ID=4242 (from environment)");
    expect(text).toContain("X4_RUN_ARCHIVE: unset (x4-mod-runner's default)");
  });
});

describe("config tool with discovered sources", () => {
  test("reports a per-user file source and a discovered mod folder", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await mkdir(join(tmp.path, ".git"));
    await mkdir(join(tmp.path, "mod"));
    await writeFile(join(tmp.path, "mod", "content.xml"), "<content/>");
    const userFile = join(tmp.path, "xdg", "x4-modkit", "x4.env");
    await mkdir(join(tmp.path, "xdg", "x4-modkit"), { recursive: true });
    await writeFile(userFile, "X4_PATH=/user/x4\n");
    await using mcp = await connect({ cwd: tmp.path, env: { XDG_CONFIG_HOME: join(tmp.path, "xdg") } });

    const result = await mcp.call("config");

    expect(result.structuredContent).toMatchObject({
      keys: {
        X4_PATH: { value: "/user/x4", source: { kind: "user-file", path: userFile } },
        X4_MOD_PATH: {
          value: join(tmp.path, "mod"),
          source: { kind: "content-xml", path: join(tmp.path, "mod", "content.xml") },
        },
      },
      missing: ["X4_LOG"],
      modCandidates: [join(tmp.path, "mod", "content.xml")],
    });
  });

  test("shows Windows paths as native paths on WSL", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({
      cwd: tmp.path,
      env: { X4_PATH: "E:\\Games\\X4" },
      pathHost: { kind: "wsl", automountRoot: "/mnt/" },
    });

    const result = await mcp.call("config");

    expect(result.structuredContent).toMatchObject({
      keys: { X4_PATH: { value: "/mnt/e/Games/X4", source: { kind: "environment" } } },
    });
  });

  test("names every content.xml when there are several", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await mkdir(join(tmp.path, ".git"));
    await writeFile(join(tmp.path, "content.xml"), "<content/>");
    await mkdir(join(tmp.path, "mod"));
    await writeFile(join(tmp.path, "mod", "content.xml"), "<content/>");
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const result = await mcp.call("config");

    expect(result.structuredContent).toMatchObject({
      missing: ["X4_PATH", "X4_MOD_PATH", "X4_LOG"],
      modCandidates: [join(tmp.path, "content.xml"), join(tmp.path, "mod", "content.xml")],
    });
  });
});
