// An internal seam (docs/agents/codebase.md): the Windows side's choice between its native process
// list and `tasklist`, with both swapped in, so no test runs a real Windows command for it (#256).
import { describe, expect, test } from "vitest";
import { windowsSide } from "../src/process.ts";

const TASKLIST = '"X4_nonsteam.exe","4242","Console","1","1,234,567 K"\n';

describe("the Windows side's X4 probe", () => {
  test("on Windows, answers from the native process list and never runs tasklist", () => {
    let ranTasklist = false;
    const side = windowsSide("C:\\X4\\X4.exe", { kind: "windows" }, {
      listProcesses: () => [
        { name: "explorer.exe", pid: 10 },
        { name: "X4.exe", pid: 20 },
        { name: "x4_nonsteam.exe", pid: 30 },
        { name: "notX4.exe", pid: 40 },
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
