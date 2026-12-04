import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, realpathSync } from "node:fs";
import { mkdtempDisposable, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { describe, expect, test } from "vitest";

const script = join(import.meta.dirname, "../merge-into-integration.sh").replaceAll("\\", "/");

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
  GIT_CONFIG_COUNT: "1",
  GIT_CONFIG_KEY_0: "commit.gpgsign",
  GIT_CONFIG_VALUE_0: "false",
};

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

async function commit(cwd: string, files: Record<string, string>, message: string) {
  for (const [file, text] of Object.entries(files)) {
    await mkdir(dirname(join(cwd, file)), { recursive: true });
    await writeFile(join(cwd, file), text);
  }
  git(cwd, "add", ".");
  git(cwd, "commit", "-q", "-m", message);
}

const integration = "feat/spec";

/**
 * A bare origin with main and the integration branch, the main checkout cloned from it, and a ticket branch
 * in its own worktree, based on the integration branch as an implementer's would be.
 * `npm` and `gh` are stubs on PATH that append each call, with the directory it ran in, to calls.log.
 */
async function repos(tmp: string) {
  // The long form of the temp path (not Windows 8.3 short names), as git reports worktree paths.
  const root = realpathSync.native(tmp);
  const origin = join(root, "origin.git");
  const main = join(root, "main");
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "clone", "-q", origin, main);
  await commit(main, { ".gitignore": ".claude/worktrees/\nnode_modules/\n", "package-lock.json": "v1\n", "a.txt": "a\n" }, "init");
  git(main, "push", "-q", "origin", "main", `main:${integration}`);
  const ticket = join(main, ".claude/worktrees/ticket-1");
  git(main, "worktree", "add", "-q", ticket, "-b", "ticket/1", `origin/${integration}`);
  const integrationWorktree = join(main, ".claude/worktrees", integration);

  const bin = join(root, "bin");
  const log = join(root, "calls.log");
  await mkdir(bin);
  for (const name of ["npm", "gh"]) {
    await writeFile(
      join(bin, name),
      [
        "#!/usr/bin/env bash",
        `echo "$PWD ${name} $*" >> "$STUB_LOG"`,
        // STUB_FAIL names a call ("npm run lint", "gh run watch") that exits 1.
        `case "${name} $*" in "$STUB_FAIL"*) [ -n "$STUB_FAIL" ] && exit 1 ;; esac`,
        `[ "${name} $1 $2" = "gh run list" ] && echo "\${STUB_RUN_ID-42}"`,
        "exit 0",
        "",
      ].join("\n"),
    );
    chmodSync(join(bin, name), 0o755);
  }

  /** Runs the script from `cwd` and returns its exit status, its output and the stub calls it made. */
  async function run(cwd: string, args: string[], stubEnv: Record<string, string> = {}) {
    await writeFile(log, "");
    const result = spawnSync(bash, [script, ...args], {
      cwd,
      env: { ...env, ...stubEnv, STUB_LOG: log, PATH: `${bin}${delimiter}${process.env.PATH}` },
      encoding: "utf8",
    });
    const calls = (await readFile(log, "utf8")).split("\n").filter(Boolean);
    return { status: result.status, output: result.stdout + result.stderr, calls };
  }

  return { origin, main, ticket, integrationWorktree, run };
}

describe("merge-into-integration.sh", () => {
  test("merges a clean branch into the integration branch, checks it in the integration worktree, and pushes", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-merge-"));
    const { origin, main, ticket, integrationWorktree, run } = await repos(dir.path);
    await commit(ticket, { "b.txt": "b\n" }, "ticket 1");
    const ticketHead = git(ticket, "rev-parse", "HEAD");

    const { status, output, calls } = await run(main, ["ticket/1", integration]);

    expect(status, output).toBe(0);
    const pushed = git(origin, "rev-parse", integration);
    expect(git(origin, "rev-list", "--parents", "-n", "1", pushed).split(" ")).toHaveLength(3);
    expect(git(origin, "rev-parse", `${pushed}^2`)).toBe(ticketHead);
    expect(calls.map((c) => c.split(" ").slice(1).join(" "))).toEqual([
      "npm ci",
      "npm run lint",
      "npm run typecheck",
      "npm test",
      "npm run contract",
      "npm run contract:replay",
    ]);
    // Git Bash reports $PWD as /c/..., so match the worktree's path below the main checkout.
    for (const call of calls) expect(call.split(" ")[0]).toMatch(/\/main\/\.claude\/worktrees\/feat\/spec$/);
    expect(git(integrationWorktree, "branch", "--show-current")).toBe(integration);
    expect(git(main, "branch", "--show-current")).toBe("main");
    expect(git(main, "status", "--porcelain")).toBe("");
  });

  test("stops on a conflict without pushing, leaving the conflict in the integration worktree to resolve", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-merge-"));
    const { origin, main, ticket, integrationWorktree, run } = await repos(dir.path);
    await commit(ticket, { "a.txt": "ticket\n" }, "ticket 1");
    await commit(main, { "a.txt": "other\n" }, "other ticket");
    git(main, "push", "-q", "origin", `HEAD:${integration}`);
    git(main, "reset", "-q", "--hard", "origin/main");
    const before = git(origin, "rev-parse", integration);

    const { status, output, calls } = await run(main, ["ticket/1", integration]);

    expect(status).not.toBe(0);
    expect(output).toMatch(/conflict.*\n.*a\.txt/i);
    expect(output).toContain(".claude/worktrees/feat/spec");
    expect(git(origin, "rev-parse", integration)).toBe(before);
    expect(git(integrationWorktree, "diff", "--name-only", "--diff-filter=U")).toBe("a.txt");
    expect(calls.filter((c) => c.includes("npm run"))).toEqual([]);
    expect(git(main, "branch", "--show-current")).toBe("main");
    expect(git(main, "status", "--porcelain")).toBe("");
  });

  test("a rerun after the conflict is resolved and committed checks and pushes the merge", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-merge-"));
    const { origin, main, ticket, integrationWorktree, run } = await repos(dir.path);
    await commit(ticket, { "a.txt": "ticket\n" }, "ticket 1");
    await commit(main, { "a.txt": "other\n" }, "other ticket");
    git(main, "push", "-q", "origin", `HEAD:${integration}`);
    git(main, "reset", "-q", "--hard", "origin/main");
    await run(main, ["ticket/1", integration]);
    await commit(integrationWorktree, { "a.txt": "both\n" }, "resolved");

    const { status, output, calls } = await run(main, ["ticket/1", integration]);

    expect(status, output).toBe(0);
    expect(git(origin, "rev-parse", integration)).toBe(git(integrationWorktree, "rev-parse", "HEAD"));
    expect(git(origin, "show", `${integration}:a.txt`)).toBe("both");
    expect(calls.map((c) => c.split(" ").slice(1).join(" "))).toContain("npm test");
  });

  test("a rerun before the conflict is resolved says the merge is still in progress", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-merge-"));
    const { main, ticket, run } = await repos(dir.path);
    await commit(ticket, { "a.txt": "ticket\n" }, "ticket 1");
    await commit(main, { "a.txt": "other\n" }, "other ticket");
    git(main, "push", "-q", "origin", `HEAD:${integration}`);
    git(main, "reset", "-q", "--hard", "origin/main");
    await run(main, ["ticket/1", integration]);

    const { status, output } = await run(main, ["ticket/1", integration]);

    expect(status).not.toBe(0);
    expect(output).toMatch(/merge is in progress/);
  });

  test("merges a branch that is only on origin", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-merge-"));
    const { origin, main, ticket, run } = await repos(dir.path);
    await commit(ticket, { "b.txt": "b\n" }, "ticket 1");
    const ticketHead = git(ticket, "rev-parse", "HEAD");
    git(ticket, "push", "-q", "origin", "HEAD:ticket/remote");

    const { status, output } = await run(main, ["ticket/remote", integration]);

    expect(status, output).toBe(0);
    expect(git(origin, "rev-parse", `${integration}^2`)).toBe(ticketHead);
  });

  test("rejects an unknown option", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-merge-"));
    const { main, run } = await repos(dir.path);

    const { status, output } = await run(main, ["--wait", "ticket/1"]);

    expect(status).not.toBe(0);
    expect(output).toMatch(/usage/);
  });

  test("refuses to push conflict markers the branch committed", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-merge-"));
    const { origin, main, ticket, run } = await repos(dir.path);
    await commit(ticket, { "b.txt": "<<<<<<< HEAD\nb\n=======\nc\n>>>>>>> other\n" }, "ticket 1");
    const before = git(origin, "rev-parse", integration);

    const { status, output } = await run(main, ["ticket/1", integration]);

    expect(status).not.toBe(0);
    expect(output).toMatch(/conflict markers/i);
    expect(output).toContain("b.txt");
    expect(git(origin, "rev-parse", integration)).toBe(before);
  });

  test("stops at the first failing check without pushing", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-merge-"));
    const { origin, main, ticket, run } = await repos(dir.path);
    await commit(ticket, { "b.txt": "b\n" }, "ticket 1");
    const before = git(origin, "rev-parse", integration);

    const { status, output, calls } = await run(main, ["ticket/1", integration], { STUB_FAIL: "npm run typecheck" });

    expect(status).not.toBe(0);
    expect(output).toMatch(/typecheck failed/);
    expect(calls.some((c) => c.endsWith("npm test"))).toBe(false);
    expect(git(origin, "rev-parse", integration)).toBe(before);
  });

  test("runs npm ci in an existing integration worktree only when the merge changes the lockfile", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-merge-"));
    const { main, ticket, run } = await repos(dir.path);
    const ran = (calls: string[]) => calls.some((c) => c.endsWith("npm ci"));
    await commit(ticket, { "b.txt": "b\n" }, "ticket 1");
    expect(ran((await run(main, ["ticket/1", integration])).calls)).toBe(true);

    await commit(ticket, { "c.txt": "c\n" }, "ticket 1, more");
    expect(ran((await run(main, ["ticket/1", integration])).calls)).toBe(false);

    await commit(ticket, { "package-lock.json": "v2\n" }, "ticket 1, a dependency");
    const { status, calls } = await run(main, ["ticket/1", integration]);
    expect(status).toBe(0);
    expect(ran(calls)).toBe(true);
  });

  test("refuses to merge into an integration worktree with uncommitted changes", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-merge-"));
    const { origin, main, ticket, integrationWorktree, run } = await repos(dir.path);
    await commit(ticket, { "b.txt": "b\n" }, "ticket 1");
    await run(main, ["ticket/1", integration]);
    await commit(ticket, { "c.txt": "c\n" }, "ticket 1, more");
    await writeFile(join(integrationWorktree, "a.txt"), "half-edited\n");
    const before = git(integrationWorktree, "rev-parse", "HEAD");

    const { status, output } = await run(main, ["ticket/1", integration]);

    expect(status).not.toBe(0);
    expect(output).toMatch(/uncommitted/);
    expect(git(integrationWorktree, "rev-parse", "HEAD")).toBe(before);
    expect(git(origin, "rev-parse", integration)).toBe(before);
  });

  test("refuses an integration branch checked out in the main checkout, leaving that checkout alone", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-merge-"));
    const { origin, main, ticket, run } = await repos(dir.path);
    await commit(ticket, { "b.txt": "b\n" }, "ticket 1");
    git(main, "switch", "-q", integration);
    const before = git(main, "rev-parse", "HEAD");

    const { status, output } = await run(ticket, ["ticket/1", integration]);

    expect(status).not.toBe(0);
    expect(output).toMatch(/main checkout/);
    expect(git(main, "branch", "--show-current")).toBe(integration);
    expect(git(main, "rev-parse", "HEAD")).toBe(before);
    expect(git(main, "status", "--porcelain")).toBe("");
    expect(git(origin, "rev-parse", integration)).toBe(before);
  });

  test("without an integration branch, merges into the branch's upstream", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-merge-"));
    const { origin, main, ticket, run } = await repos(dir.path);
    await commit(ticket, { "b.txt": "b\n" }, "ticket 1");

    const { status, output } = await run(ticket, ["ticket/1"]);

    expect(status, output).toBe(0);
    expect(git(origin, "rev-parse", `${integration}^2`)).toBe(git(ticket, "rev-parse", "HEAD"));
  });

  test("refuses to merge into main, which only takes PRs", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-merge-"));
    const { origin, main, run } = await repos(dir.path);
    const ticket = join(main, ".claude/worktrees/ticket-2");
    git(main, "worktree", "add", "-q", ticket, "-b", "ticket/2", "origin/main");
    await commit(ticket, { "b.txt": "b\n" }, "ticket 2");
    const before = git(origin, "rev-parse", "main");

    const { status, output } = await run(ticket, ["ticket/2"]);

    expect(status).not.toBe(0);
    expect(output).toMatch(/main/);
    expect(git(origin, "rev-parse", "main")).toBe(before);
  });

  test.each([
    ["passes", "", 0, /CI passed/],
    ["fails", "gh run watch", 1, /CI failed/],
  ] as const)("with --wait-ci, watches the pushed commit's CI run and reports when it %s", async (_, fail, expected, report) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-merge-"));
    const { origin, main, ticket, run } = await repos(dir.path);
    await commit(ticket, { "b.txt": "b\n" }, "ticket 1");

    const { status, output, calls } = await run(main, ["--wait-ci", "ticket/1", integration], { STUB_FAIL: fail });

    expect(status === 0 ? 0 : 1).toBe(expected);
    expect(output).toMatch(report);
    const pushed = git(origin, "rev-parse", integration);
    expect(calls.find((c) => c.includes("gh run list"))).toContain(`--commit ${pushed}`);
    expect(calls.find((c) => c.includes("gh run watch"))).toMatch(/gh run watch 42 /);
  });
});
