import { spawnSync } from "node:child_process";

/** Runs a git command in `cwd` and returns its trimmed stdout, or `undefined` when git fails (outside a repo, say). */
export function git(cwd: string, ...args: string[]): string | undefined {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  return result.status === 0 ? result.stdout.trim() : undefined;
}
