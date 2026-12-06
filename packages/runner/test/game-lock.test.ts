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
});
