import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    /** The built fake game executable. Link it into a test's own folder with `addFakeGame`. */
    fakeGame: string;
    /**
     * A folder of stand-ins for the Windows commands the runner calls through
     * WSL interop, each failing at once; `""` on Windows. `runner` puts it first
     * on PATH (#197).
     */
    windowsStubs: string;
  }
}

const SOURCE = join(import.meta.dirname, "fake-game/game.ts");
// In the temp folder, so tests can hard-link it into their fake installs (same volume).
const CACHE = join(tmpdir(), "x4-mod-runner-test");

export default function setup(project: TestProject): void {
  project.provide("fakeGame", buildFakeGame());
  project.provide("windowsStubs", process.platform === "win32" ? "" : buildWindowsStubs());
}

/** Every Windows command `runWindows` (`src/windows.ts`) is called with; `windows-stubs.test.ts` checks none is missing. */
const WINDOWS_COMMANDS = ["tasklist", "taskkill", "reg", "cmd"];

/**
 * Writes a failing stub of each Windows command the runner runs, by the name
 * WSL finds it under, once. A real one through WSL interop takes seconds
 * (10 s for `tasklist.exe` on some machines), past a test's timeout.
 */
function buildWindowsStubs(): string {
  const stubs = WINDOWS_COMMANDS.map((name) => ({
    file: `${name}.exe`,
    body: `#!/bin/sh\necho "${name}.exe: stubbed by the runner tests; pass interop: true to runner() for the real one" >&2\nexit 1\n`,
  }));
  const dir = join(CACHE, `windows-stubs-${hash(JSON.stringify(stubs))}`);
  buildOnce(dir, join(dir, stubs[0]!.file), (work) => {
    for (const { file, body } of stubs) writeFileSync(join(work, file), body, { mode: 0o755 });
  });
  return dir;
}

/**
 * Builds the fake game into a Node single executable application once, cached
 * by its source and the Node version, and returns its path.
 */
function buildFakeGame(): string {
  const source = readFileSync(SOURCE, "utf8");
  const dir = join(CACHE, `fake-game-${hash(source + process.version + process.platform)}`);
  const exe = join(dir, "fake-game.exe");
  buildOnce(dir, exe, (work) => {
    writeFileSync(join(work, "game.mjs"), stripTypeScriptTypes(source));
    const config = { main: "game.mjs", mainFormat: "module", output: "fake-game.exe", disableExperimentalSEAWarning: true };
    writeFileSync(join(work, "sea.json"), JSON.stringify(config));
    const built = spawnSync(process.execPath, ["--build-sea", "sea.json"], { cwd: work, encoding: "utf8" });
    if (built.status !== 0) throw new Error(`building the fake game failed:\n${built.stdout}\n${built.stderr}`);
  });
  return exe;
}

/**
 * Fills `dir` with `fill` unless `done` exists. Built aside and renamed in, so
 * a concurrent run never sees it half built.
 */
function buildOnce(dir: string, done: string, fill: (work: string) => void): void {
  if (existsSync(done)) return;
  const work = `${dir}.${process.pid}`;
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  fill(work);
  try {
    renameSync(work, dir);
  } catch (error) {
    if (!existsSync(done)) throw error;
    rmSync(work, { recursive: true, force: true });
  }
}

function hash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}
