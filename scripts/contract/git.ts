import { execFileSync } from "node:child_process";

/** Runs git in `cwd` and returns stdout, trimmed. Throws on a non-zero exit. */
export function git(cwd: string, ...args: string[]): string {
  return gitRaw(cwd, ...args).trim();
}

function gitRaw(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 256 * 1024 * 1024 });
}

/** The latest release tag (`vX.Y.Z`) reachable from `rev`, or undefined when there is none. */
export function lastReleaseTag(cwd: string, rev = "HEAD"): string | undefined {
  try {
    return git(cwd, "describe", "--tags", "--abbrev=0", "--match", "v[0-9]*.[0-9]*.[0-9]*", rev) || undefined;
  } catch {
    return undefined;
  }
}

/** Every file under `dir` at `ref`, by path relative to `dir`. */
export function filesAt(cwd: string, ref: string, dir: string): Map<string, string> {
  const files = new Map<string, string>();
  const listed = git(cwd, "ls-tree", "-r", "--name-only", ref, "--", `${dir}/`);
  for (const path of listed.split("\n").filter(Boolean)) {
    files.set(path.slice(dir.length + 1), gitRaw(cwd, "show", `${ref}:${path}`).replaceAll("\r\n", "\n"));
  }
  return files;
}
