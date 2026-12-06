// Packs workspace packages for the packed-tarball smoke tests. `npm pack` runs each package's
// prepack build, which empties and rewrites its dist/, so two test files packing core at once
// could tar a half-written dist/. A lock folder in the temp dir makes them take turns.
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const LOCK = join(tmpdir(), "x4-modkit-pack.lock");
/** A lock older than this was left by a killed test run. */
const STALE_MS = 10 * 60_000;

/** Runs npm in `cwd` and returns its stdout, or throws with its output. */
export function npm(cwd: string, args: string[]): string {
  const result = spawnSync("npm", args, { cwd, encoding: "utf8", shell: process.platform === "win32" });
  if (result.status !== 0) throw new Error(`npm ${args.join(" ")} failed:\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
}

/** Packs the named workspaces of the repo at `root` into `destination` and returns the tarball paths. */
export async function packWorkspaces(root: string, destination: string, workspaces: string[]): Promise<string[]> {
  for (;;) {
    try {
      mkdirSync(LOCK);
      break;
    } catch {
      try {
        if (Date.now() - statSync(LOCK).mtimeMs > STALE_MS) rmSync(LOCK, { recursive: true, force: true });
      } catch {
        // Released meanwhile.
      }
      await sleep(250);
    }
  }
  try {
    npm(root, ["pack", "--silent", "--pack-destination", destination, ...workspaces.flatMap((w) => ["-w", w])]);
  } finally {
    rmSync(LOCK, { recursive: true, force: true });
  }
  return readdirSync(destination).map((name) => join(destination, name));
}
