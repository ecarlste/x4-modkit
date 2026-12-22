// An internal seam (docs/agents/codebase.md): the Windows side's choice between its native process
// list and `tasklist`, with both swapped in, so no test runs a real Windows command for it (#256).
import { mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import type { PathHost } from "x4-modkit";
import { windowsSide } from "../src/process.ts";
import type { WindowsProcess } from "../src/win32-processes.ts";
import { tempDir } from "./helpers.ts";

const TASKLIST = '"X4_nonsteam.exe","4242","Console","1","1,234,567 K"\n';

describe("the Windows side's X4 probe", () => {
  test("on Windows, answers from the native process list and never runs tasklist", () => {
    let ranTasklist = false;
    const side = windowsSide("C:\\X4\\X4.exe", { kind: "windows" }, {
      listProcesses: () => [
        { name: "explorer.exe", pid: 10, path: "C:\\Windows\\explorer.exe" },
        { name: "X4.exe", pid: 20, path: "C:\\X4\\X4.exe" },
        { name: "x4_nonsteam.exe", pid: 30, path: "D:\\Other\\x4_nonsteam.exe" },
        { name: "notX4.exe", pid: 40, path: "C:\\X4\\notX4.exe" },
      ],
      tasklist: () => {
        ranTasklist = true;
        return TASKLIST;
      },
    });

    expect(side.running()).toEqual([
      { name: "X4.exe", pid: 20 },
      { name: "x4_nonsteam.exe", pid: 30 },
    ]);
    expect(ranTasklist).toBe(false);
  });

  test("on Windows, falls back to tasklist when the native process list can't be read", () => {
    const side = windowsSide("C:\\X4\\X4.exe", { kind: "windows" }, { listProcesses: () => undefined, tasklist: () => TASKLIST });

    expect(side.running()).toEqual([{ name: "X4_nonsteam.exe", pid: 4242 }]);
  });

  test("on WSL, runs tasklist and never reads a native process list", () => {
    let listed = false;
    const side = windowsSide("/mnt/c/X4/X4.exe", { kind: "wsl", automountRoot: "/mnt/" }, {
      listProcesses: () => {
        listed = true;
        return [];
      },
      tasklist: () => TASKLIST,
    });

    expect(side.running()).toEqual([{ name: "X4_nonsteam.exe", pid: 4242 }]);
    expect(listed).toBe(false);
  });

  test("answers undefined when neither can be read", () => {
    const side = windowsSide("C:\\X4\\X4.exe", { kind: "windows" }, { listProcesses: () => undefined, tasklist: () => undefined });

    expect(side.running()).toBeUndefined();
  });
});

// X4_MOD_RUNNER_PROBE_FOLDER, which gives each runner test only its own fake game (#296).
describe("the Windows side's X4 probe narrowed to a folder", () => {
  /** Two installs whose folder names share a prefix, and made-up processes in and around them. */
  async function processes() {
    const dir = await tempDir();
    const install = join(dir.path, "x4");
    const sibling = join(dir.path, "x4-other");
    const nested = join(install, "bin", "deep");
    await mkdir(nested, { recursive: true });
    await mkdir(sibling);
    const listed = [
      { name: "X4.exe", pid: 1, path: join(install, "X4.exe") },
      { name: "x4_nonsteam.exe", pid: 2, path: join(nested, "x4_nonsteam.exe") },
      { name: "X4.exe", pid: 3, path: join(sibling, "X4.exe") },
      { name: "X4.exe", pid: 4, path: join(dir.path, "X4.exe") },
      { name: "notX4.exe", pid: 5, path: join(install, "notX4.exe") },
    ];
    return { dir, install, listed, [Symbol.asyncDispose]: () => dir[Symbol.asyncDispose]() };
  }

  /** The pids that count as a running X4 with the setting at `folder`. */
  function counted(listed: WindowsProcess[] | undefined, folder: string | undefined, host: PathHost = { kind: "windows" }) {
    const side = windowsSide("X4.exe", host, { listProcesses: () => listed, tasklist: () => TASKLIST }, { X4_MOD_RUNNER_PROBE_FOLDER: folder });
    return side.running()?.map((p) => p.pid);
  }

  test("counts only an X4* process whose executable is inside the folder, at any depth", async () => {
    await using s = await processes();

    expect(counted(s.listed, s.install)).toEqual([1, 2]);
  });

  test("counts every X4* process, wherever its executable is, when unset or empty", async () => {
    await using s = await processes();

    expect(counted(s.listed, undefined)).toEqual([1, 2, 3, 4]);
    expect(counted(s.listed, "")).toEqual([1, 2, 3, 4]);
  });

  test("counts every X4* process when the setting names no folder", async () => {
    await using s = await processes();
    const file = join(s.dir.path, "a-file");
    await writeFile(file, "");

    expect(counted(s.listed, join(s.dir.path, "missing"))).toEqual([1, 2, 3, 4]);
    expect(counted(s.listed, file)).toEqual([1, 2, 3, 4]);
  });

  test("counts a process whose own folder can't be resolved", async () => {
    await using s = await processes();

    expect(counted([{ name: "X4.exe", pid: 6, path: join(s.dir.path, "missing", "X4.exe") }], s.install)).toEqual([6]);
  });

  test("compares resolved paths: a folder named through a link is the folder itself", async () => {
    await using s = await processes();
    const alias = join(s.dir.path, "alias");
    await symlink(s.install, alias, "junction");

    expect(counted(s.listed, alias)).toEqual([1, 2]);
  });

  test.runIf(process.platform === "win32")("compares paths without regard to case", async () => {
    await using s = await processes();

    expect(counted(s.listed, s.install.toUpperCase())).toEqual([1, 2]);
  });

  test("is ignored by the tasklist fallback and on WSL, which have no paths", async () => {
    await using s = await processes();

    expect(counted(undefined, s.install)).toEqual([4242]);
    expect(counted(s.listed, s.install, { kind: "wsl", automountRoot: "/mnt/" })).toEqual([4242]);
  });
});
