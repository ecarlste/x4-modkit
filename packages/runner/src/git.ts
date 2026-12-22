import { spawnSync } from "node:child_process";

/** Runs a git command in `cwd` with `env` as its environment and returns its trimmed stdout, or `undefined` when git fails (outside a repo, say). */
export function git(cwd: string, env: Record<string, string | undefined>, ...args: string[]): string | undefined {
  const result = spawnSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  return result.status === 0 ? result.stdout.trim() : undefined;
}
