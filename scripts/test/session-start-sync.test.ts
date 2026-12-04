import { execFileSync, spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { mkdtempDisposable, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, test } from "vitest";

const hook = join(import.meta.dirname, "../../.claude/hooks/session-start-sync.sh").replaceAll("\\", "/");

// On Windows, `bash` on PATH may be the WSL launcher, so run the bash that ships with Git.
const bash =
  process.platform === "win32"
    ? join(execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim(), "../../../bin/bash.exe")
    : "bash";

const env = {
  ...process.env,
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
};

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "commit.gpgsign=false", ...args], { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

async function commit(cwd: string, files: Record<string, string>, message: string) {
  for (const [file, text] of Object.entries(files)) {
    await mkdir(dirname(join(cwd, file)), { recursive: true });
    await writeFile(join(cwd, file), text);
  }
  git(cwd, "add", ".");
  git(cwd, "commit", "-q", "-m", message);
}

/**
 * A bare origin, the main checkout cloned from it with one worktree under .claude/worktrees/,
 * and a second clone (`pusher`) that stands in for merged PRs landing on origin/main.
 */
async function repos(tmp: string) {
  // The long form of the temp path (not Windows 8.3 short names), as git reports worktree paths.
  const root = realpathSync.native(tmp);
  const origin = join(root, "origin.git");
  const main = join(root, "main");
  const pusher = join(root, "pusher");
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "clone", "-q", origin, main);
  await commit(main, { ".gitignore": ".claude/worktrees/\n", "AGENTS.md": "rules v1\n" }, "init");
  git(main, "push", "-q", "origin", "main");
  git(root, "clone", "-q", origin, pusher);
  const worktree = join(main, ".claude/worktrees/wt");
  git(main, "worktree", "add", "-q", worktree, "-b", "wt", "origin/main");
  return { origin, main, pusher, worktree };
}

/** Runs the hook as Claude Code does, with the session's checkout as the project dir. */
function runHook(projectDir: string) {
  const started = Date.now();
  const result = spawnSync(bash, [hook], { cwd: projectDir, env: { ...env, CLAUDE_PROJECT_DIR: projectDir }, encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, seconds: (Date.now() - started) / 1000 };
}

describe("SessionStart hook", () => {
  test("brings a clean main checkout on a stale branch onto main at origin/main, keeping the branch", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-hook-"));
    const { main, pusher, worktree } = await repos(dir.path);
    git(main, "switch", "-q", "-c", "stale");
    await commit(main, { "stale.txt": "x\n" }, "stale work");
    const staleHead = git(main, "rev-parse", "HEAD");
    await commit(pusher, { "merged.txt": "y\n" }, "merged PR");
    git(pusher, "push", "-q", "origin", "main");

    const { status } = runHook(worktree);

    expect(status).toBe(0);
    expect(git(main, "branch", "--show-current")).toBe("main");
    expect(git(main, "rev-parse", "HEAD")).toBe(git(pusher, "rev-parse", "HEAD"));
    expect(git(main, "rev-parse", "stale")).toBe(staleHead);
  });

  test("leaves a main checkout with uncommitted files untouched, and names the files", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-hook-"));
    const { main, pusher, worktree } = await repos(dir.path);
    git(main, "switch", "-q", "-c", "stale");
    const staleHead = git(main, "rev-parse", "HEAD");
    await writeFile(join(main, "AGENTS.md"), "half-edited\n");
    await writeFile(join(main, "notes.txt"), "scratch\n");
    await commit(pusher, { "merged.txt": "y\n" }, "merged PR");
    git(pusher, "push", "-q", "origin", "main");

    const { status, stdout } = runHook(worktree);

    expect(status).toBe(0);
    expect(git(main, "branch", "--show-current")).toBe("stale");
    expect(git(main, "rev-parse", "HEAD")).toBe(staleHead);
    expect(git(main, "status", "--porcelain")).toBe("M AGENTS.md\n?? notes.txt");
    expect(stdout).toContain("AGENTS.md");
    expect(stdout).toContain("notes.txt");
    expect(stdout).toMatch(/ask the user/i);
  });

  test.each(["main checkout", "worktree"] as const)("tells a session in the %s to reread the rules the update changed", async (where) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-hook-"));
    const { main, pusher, worktree } = await repos(dir.path);
    await commit(pusher, { "AGENTS.md": "rules v2\n", ".claude/hooks/x.sh": "echo\n", "src.ts": "\n" }, "new rules");
    git(pusher, "push", "-q", "origin", "main");

    const { stdout } = runHook(where === "worktree" ? worktree : main);

    expect(stdout).toMatch(/reread/i);
    expect(stdout).toContain("AGENTS.md");
    expect(stdout).toContain(".claude/hooks/x.sh");
    expect(stdout).not.toContain("src.ts");
  });

  test("says nothing about rereading when the update leaves the rules alone", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-hook-"));
    const { main, pusher } = await repos(dir.path);
    await commit(pusher, { "src.ts": "\n" }, "code only");
    git(pusher, "push", "-q", "origin", "main");

    const { stdout } = runHook(main);

    expect(git(main, "rev-parse", "HEAD")).toBe(git(pusher, "rev-parse", "HEAD"));
    expect(stdout).not.toMatch(/reread/i);
  });

  test("reports a switch blocked by another session's lock, and still exits 0", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-hook-"));
    const { main, pusher, worktree } = await repos(dir.path);
    git(main, "switch", "-q", "-c", "stale");
    await commit(pusher, { "merged.txt": "y\n" }, "merged PR");
    git(pusher, "push", "-q", "origin", "main");
    await writeFile(join(main, ".git/index.lock"), "");

    const { status, stdout, seconds } = runHook(worktree);

    expect(status).toBe(0);
    expect(seconds).toBeLessThan(15);
    expect(git(main, "branch", "--show-current")).toBe("stale");
    expect(stdout).toMatch(/could not switch the main checkout/i);
  });

  test("reports a local main that has diverged from origin/main, and still exits 0", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-hook-"));
    const { main, pusher, worktree } = await repos(dir.path);
    await commit(main, { "local.txt": "l\n" }, "local only");
    const localHead = git(main, "rev-parse", "HEAD");
    await commit(pusher, { "merged.txt": "y\n" }, "merged PR");
    git(pusher, "push", "-q", "origin", "main");

    const { status, stdout, seconds } = runHook(worktree);

    expect(status).toBe(0);
    expect(seconds).toBeLessThan(15);
    expect(git(main, "rev-parse", "HEAD")).toBe(localHead);
    expect(stdout).toMatch(/could not fast-forward the main checkout/i);
  });

  test("leaves a detached main checkout alone when no branch holds its commit, so the commit isn't stranded", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-hook-"));
    const { main, pusher, worktree } = await repos(dir.path);
    git(main, "switch", "-q", "--detach");
    await commit(main, { "loose.txt": "l\n" }, "on no branch");
    const looseHead = git(main, "rev-parse", "HEAD");
    await commit(pusher, { "merged.txt": "y\n" }, "merged PR");
    git(pusher, "push", "-q", "origin", "main");

    const { status, stdout } = runHook(worktree);

    expect(status).toBe(0);
    expect(git(main, "rev-parse", "HEAD")).toBe(looseHead);
    expect(stdout).toMatch(/detached HEAD/);
    expect(stdout).toContain(looseHead.slice(0, 7));
  });

  test("switches a detached main checkout whose commit a branch already holds", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-hook-"));
    const { main, pusher, worktree } = await repos(dir.path);
    git(main, "switch", "-q", "--detach");
    await commit(pusher, { "merged.txt": "y\n" }, "merged PR");
    git(pusher, "push", "-q", "origin", "main");

    runHook(worktree);

    expect(git(main, "branch", "--show-current")).toBe("main");
    expect(git(main, "rev-parse", "HEAD")).toBe(git(pusher, "rev-parse", "HEAD"));
  });
});
