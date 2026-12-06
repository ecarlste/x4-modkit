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
  }
}

const SOURCE = join(import.meta.dirname, "fake-game/game.ts");
// In the temp folder, so tests can hard-link it into their fake installs (same volume).
const CACHE = join(tmpdir(), "x4-mod-runner-test");

/**
 * Builds the fake game into a Node single executable application once, cached
 * by its source and the Node version, and hands its path to the tests.
 */
export default function setup(project: TestProject): void {
  const source = readFileSync(SOURCE, "utf8");
  const key = createHash("sha256").update(source).update(process.version).update(process.platform).digest("hex").slice(0, 16);
  const dir = join(CACHE, `fake-game-${key}`);
  const exe = join(dir, "fake-game.exe");
  if (!existsSync(exe)) {
    // Built aside and renamed in, so a concurrent run never sees half an executable.
    const work = `${dir}.${process.pid}`;
    rmSync(work, { recursive: true, force: true });
    mkdirSync(work, { recursive: true });
    writeFileSync(join(work, "game.mjs"), stripTypeScriptTypes(source));
    const config = { main: "game.mjs", mainFormat: "module", output: "fake-game.exe", disableExperimentalSEAWarning: true };
    writeFileSync(join(work, "sea.json"), JSON.stringify(config));
    const built = spawnSync(process.execPath, ["--build-sea", "sea.json"], { cwd: work, encoding: "utf8" });
    if (built.status !== 0) throw new Error(`building the fake game failed:\n${built.stdout}\n${built.stderr}`);
    try {
      renameSync(work, dir);
    } catch (error) {
      if (!existsSync(exe)) throw error;
      rmSync(work, { recursive: true, force: true });
    }
  }
  project.provide("fakeGame", exe);
}
