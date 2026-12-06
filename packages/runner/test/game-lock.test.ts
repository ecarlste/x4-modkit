import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { fakeInstall } from "x4-modkit/testing";
import { addFakeGame, repo, runner } from "./helpers.ts";

/** A fake install where preflight passes, and a repo to run from. Lock waits are short. */
async function setup() {
  const install = await fakeInstall();
  const cwd = await repo();
  const profileRoot = join(cwd.path, "profiles");
  await mkdir(profileRoot);
  await addFakeGame(install.path, "X4_nonsteam.exe");
  return {
    install,
    cwd,
    lock: join(install.path, "game.lock"),
    queue: join(install.path, "game.queue"),
    env: { X4_PATH: install.path, X4_PROFILE_ROOT: profileRoot, X4_GAME_LOCK_POLL: "0.05" },
    async [Symbol.asyncDispose]() {
      await cwd[Symbol.asyncDispose]();
      await install[Symbol.asyncDispose]();
    },
  };
}

/** A lock or ticket exactly as pirates' `game-lock.sh` writes it. */
function piratesLock(fields: { token?: string; what?: string; pid?: number; beat?: number } = {}): string {
  return [
    `token=${fields.token ?? "4242-1234567-1764000000"}`,
    `what=${fields.what ?? "game-test"}`,
    "repo=x4-pirates-life-mod",
    "branch=main",
    `pid=${fields.pid ?? 4242}`,
    "host=wsl",
    "started=2026-11-11T09:00:00Z",
    `heartbeat=${fields.beat ?? 0} 2026-11-11T09:00:00Z`,
    "",
  ].join("\n");
}

const PIRATES_HOLDER = "game-test (x4-pirates-life-mod, main), pid 4242 on wsl, since 2026-11-11T09:00:00Z";

function tickets(queue: string): string[] {
  return existsSync(queue) ? readdirSync(queue).filter((name) => /^\d{6}$/.test(name)) : [];
}

describe("the game lock", () => {
  test("preflight waiting past X4_GAME_LOCK_WAIT exits 2, naming the holder, and leaves the line", async () => {
    await using s = await setup();
    await writeFile(s.lock, piratesLock());

    const result = runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_WAIT: "0.3" } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`The game lock (${s.lock}) isn't yours yet: held by ${PIRATES_HOLDER}`);
    expect(result.stdout).not.toContain("Preflight passed");
    expect(readFileSync(s.lock, "utf8")).toBe(piratesLock());
    expect(tickets(s.queue)).toEqual([]);
  });

  test("preflight on a missing install exits 2 without creating the lock or the line", async () => {
    await using s = await setup();
    const missing = join(s.install.path, "not-there");

    const result = runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_PATH: missing } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`X4 install folder not found: ${missing}`);
    expect(existsSync(missing)).toBe(false);
  });

  test("lock says the lock is free and nobody is waiting", async () => {
    await using s = await setup();

    const result = runner(["lock"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe(`The game lock (${s.lock}) is free, nobody waiting`);
  });

  test("lock shows the holder and the line, first in line first, changing nothing", async () => {
    await using s = await setup();
    await writeFile(s.lock, piratesLock());
    await mkdir(s.queue);
    await writeFile(join(s.queue, "000003"), piratesLock({ what: "deploy", pid: 7 }));
    await writeFile(join(s.queue, "000002"), piratesLock({ what: "manual", pid: 6 }));

    const result = runner(["lock"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(0);
    const lines = result.stdout.trim().split("\n");
    expect(lines[0]).toMatch(new RegExp(`^The game lock \\(${escape(s.lock)}\\) is held by ${escape(PIRATES_HOLDER)}: for \\d+ d \\d+ h, last heartbeat \\d+ d \\d+ h ago$`));
    expect(lines[1]).toBe("In line: 2 waiting, first in line first");
    expect(lines[2]).toMatch(/^ {2}1\. manual \(x4-pirates-life-mod, main\), pid 6 on wsl, since 2026-11-11T09:00:00Z: waiting /);
    expect(lines[3]).toMatch(/^ {2}2\. deploy \(x4-pirates-life-mod, main\), pid 7 on wsl, since 2026-11-11T09:00:00Z: waiting /);
    expect(readFileSync(s.lock, "utf8")).toBe(piratesLock());
    expect(tickets(s.queue).sort()).toEqual(["000002", "000003"]);
  });

  test("lock names an empty lock file as such, and when it will be taken over", async () => {
    await using s = await setup();
    await writeFile(s.lock, "");

    const result = runner(["lock"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(
      new RegExp(`The game lock \\(${escape(s.lock)}\\) is an empty lock file, unchanged for \\d+ s: the first in line takes it over once it has been unchanged for 60 s`),
    );
    expect(result.stdout).toContain("In line: nobody waiting");
  });
});

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
