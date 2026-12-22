import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { describe, expect, test } from "vitest";
import { fakeInstall } from "x4-modkit/testing";
import { setTimeout as sleep } from "node:timers/promises";
import { addFakeGame, repo, runner, startRunner, until } from "./helpers.ts";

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

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_WAIT: "0.3" } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`The game lock (${s.lock}) isn't yours yet: held by ${PIRATES_HOLDER}`);
    expect(result.stdout).not.toContain("Preflight passed");
    expect(readFileSync(s.lock, "utf8")).toBe(piratesLock());
    expect(tickets(s.queue)).toEqual([]);
  });

  test("preflight on a missing install exits 2 without creating the lock or the line", async () => {
    await using s = await setup();
    const missing = join(s.install.path, "not-there");

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_PATH: missing } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`X4 install folder not found: ${missing}`);
    expect(existsSync(missing)).toBe(false);
  });

  test("lock says the lock is free and nobody is waiting", async () => {
    await using s = await setup();

    const result = await runner(["lock"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe(`The game lock (${s.lock}) is free, nobody waiting`);
  });

  test("lock shows the holder and the line, first in line first, changing nothing", async () => {
    await using s = await setup();
    await writeFile(s.lock, piratesLock());
    await mkdir(s.queue);
    await writeFile(join(s.queue, "000003"), piratesLock({ what: "deploy", pid: 7 }));
    await writeFile(join(s.queue, "000002"), piratesLock({ what: "manual", pid: 6 }));

    const result = await runner(["lock"], { cwd: s.cwd.path, env: s.env });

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

    const result = await runner(["lock"], { cwd: s.cwd.path, env: s.env });

    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(
      new RegExp(`The game lock \\(${escape(s.lock)}\\) is an empty lock file, unchanged for \\d+ s: the first in line takes it over once it has been unchanged for 60 s`),
    );
    expect(result.stdout).toContain("In line: nobody waiting");
  });

  test("takes over a lock that stopped changing, as from a crashed run", async () => {
    await using s = await setup();
    await writeFile(s.lock, piratesLock());

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_STALE: "0.5", X4_GAME_LOCK_WAIT: "5" } });

    expect(result.code).toBe(0);
    expect(result.stderr).toContain(`Taking over the game lock: ${PIRATES_HOLDER} hasn't updated it for 0.5 s, so it looks crashed`);
    expect(result.stdout).toContain("Preflight passed");
    expect(existsSync(s.lock)).toBe(false);
  });

  test("pirates#245: takes over an empty lock that stopped changing, as from an interrupted write", async () => {
    await using s = await setup();
    await writeFile(s.lock, "");

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_STALE: "0.5", X4_GAME_LOCK_WAIT: "5" } });

    expect(result.code).toBe(0);
    expect(result.stderr).toContain("Taking over the game lock: an empty lock file hasn't updated it for 0.5 s");
    expect(existsSync(s.lock)).toBe(false);
  });

  test("names an empty lock as such while waiting for it", async () => {
    await using s = await setup();
    await writeFile(s.lock, "");

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_WAIT: "0.2" } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain("Waiting for the game lock: 1st in line; held by an empty lock file");
    expect(result.stderr).toContain(`The game lock (${s.lock}) isn't yours yet: held by an empty lock file.`);
  });

  test("keeps waiting on a lock whose holder keeps its heartbeat", async () => {
    await using s = await setup();
    await writeFile(s.lock, piratesLock());
    const waiter = startRunner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_STALE: "0.5", X4_GAME_LOCK_WAIT: "5" } });
    const beats = (async () => {
      for (let beat = 1; beat <= 15; beat++) {
        await sleep(100);
        await writeFile(s.lock, piratesLock({ beat }));
      }
      await rm(s.lock);
    })();

    await beats;
    const result = await waiter.done;

    expect(result.code).toBe(0);
    expect(result.stderr).not.toContain("Taking over");
    expect(result.stderr).toContain(`Waiting for the game lock: 1st in line; held by ${PIRATES_HOLDER}`);
  });

  test("two runs racing for one install: one holds the lock, the other waits in line and takes it on release", async () => {
    await using s = await setup();
    await writeFile(s.lock, piratesLock());
    const first = startRunner(["preflight"], { cwd: s.cwd.path, env: s.env });
    await until(() => tickets(s.queue).length === 1, "the first run's ticket");
    const second = startRunner(["preflight"], { cwd: s.cwd.path, env: s.env });
    await until(() => second.stderr().includes("Waiting for the game lock"), "the second run to wait");
    await rm(s.lock);
    const [a, b] = await Promise.all([first.done, second.done]);

    expect(a.code).toBe(0);
    expect(b.code).toBe(0);
    // The lock order shows in stderr, not in which process exits first: the first run releases the lock and only
    // then exits, so the second can take it and finish its preflight before the first's exit is seen.
    expect(a.stderr).toContain("Took the game lock; 1 waiting behind you; keep this run short");
    expect(b.stderr).toMatch(
      new RegExp(`Waiting for the game lock: 2nd in line, behind preflight \\(${escape(basename(s.cwd.path))}, -\\), pid ${first.pid} on (wsl|linux|windows), since \\S+Z; held by ${escape(PIRATES_HOLDER)}`),
    );
    expect(existsSync(s.lock)).toBe(false);
    expect(tickets(s.queue)).toEqual([]);
  });

  test("three runs started together each get the lock in turn and leave it free", async () => {
    await using s = await setup();

    const results = await Promise.all([1, 2, 3].map(() => startRunner(["preflight"], { cwd: s.cwd.path, env: s.env }).done));

    expect(results.map((r) => r.code)).toEqual([0, 0, 0]);
    expect(existsSync(s.lock)).toBe(false);
    expect(tickets(s.queue)).toEqual([]);
  });

  test("a run handed the holder's token in X4_GAME_LOCK_TOKEN shares its hold, skipping the line and leaving the lock", async () => {
    await using s = await setup();
    await writeFile(s.lock, piratesLock({ token: "parent-token" }));
    await mkdir(s.queue);
    await writeFile(join(s.queue, "000001"), piratesLock({ what: "deploy", pid: 7 }));

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_WAIT: "0", X4_GAME_LOCK_TOKEN: "parent-token" } });

    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(readFileSync(s.lock, "utf8")).toBe(piratesLock({ token: "parent-token" }));
    expect(tickets(s.queue)).toEqual(["000001"]);
  });

  test("a token that isn't the holder's joins the line like any other", async () => {
    await using s = await setup();
    await writeFile(s.lock, piratesLock({ token: "parent-token" }));

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_WAIT: "0", X4_GAME_LOCK_TOKEN: "another-token" } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`isn't yours yet: held by ${PIRATES_HOLDER}`);
  });

  test("X4_GAME_LOCK_WAIT=0 refuses at once when someone is in line, even with the lock free, naming them", async () => {
    await using s = await setup();
    await mkdir(s.queue);
    await writeFile(join(s.queue, "000001"), piratesLock({ what: "deploy", pid: 7 }));

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_WAIT: "0" } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(
      `isn't yours yet: free, with 1 in line ahead of you: deploy (x4-pirates-life-mod, main), pid 7 on wsl, since 2026-11-11T09:00:00Z.`,
    );
    expect(tickets(s.queue)).toEqual(["000001"]);
  });

  test("drops a ticket ahead of it that stopped changing, as from a crashed waiter", async () => {
    await using s = await setup();
    await mkdir(s.queue);
    await writeFile(join(s.queue, "000001"), piratesLock({ what: "deploy", pid: 7 }));

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_STALE: "0.5", X4_GAME_LOCK_WAIT: "5" } });

    expect(result.code).toBe(0);
    expect(result.stderr).toContain("Dropping deploy (x4-pirates-life-mod, main), pid 7 on wsl, since 2026-11-11T09:00:00Z from the game lock's line");
    expect(tickets(s.queue)).toEqual([]);
  });

  test("two launchable installs keep separate locks", async () => {
    await using s = await setup();
    await using other = await fakeInstall();
    await addFakeGame(other.path, "X4_nonsteam.exe");
    await writeFile(s.lock, piratesLock());

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_PATH: other.path, X4_GAME_LOCK_WAIT: "0" } });

    expect(result.code).toBe(0);
    expect(readFileSync(s.lock, "utf8")).toBe(piratesLock());
  });

  test("writes its ticket in pirates' format, so pirates' scripts can read who is waiting", async () => {
    await using s = await setup();
    await writeFile(s.lock, piratesLock());
    const waiter = startRunner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_WAIT: "1" } });

    const text = await until(() => {
      const t = tickets(s.queue)[0];
      return t && readFileSync(join(s.queue, t), "utf8");
    }, "the ticket");
    await waiter.done;

    expect(text).toMatch(
      new RegExp(
        `^token=${waiter.pid}-\\d+-\\d+\nwhat=preflight\nrepo=${escape(basename(s.cwd.path))}\nbranch=-\npid=${waiter.pid}\n` +
          `host=(wsl|windows|linux)\nstarted=\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ\nheartbeat=\\d+ \\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ\n$`,
      ),
    );
  });

  test("pirates#289: its ticket stays whole while it rewrites it, so a torn read never shows a blank waiter", async () => {
    await using s = await setup();
    await writeFile(s.lock, piratesLock());
    const waiter = startRunner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_POLL: "0.002", X4_GAME_LOCK_WAIT: "1.5" } });
    const ticket = join(s.queue, await until(() => tickets(s.queue)[0], "the ticket"));

    const beats = new Set<string>();
    let torn = 0;
    let finished = false;
    void waiter.done.then(() => (finished = true));
    for (; !finished; await sleep(0)) {
      let text: string;
      try {
        text = readFileSync(ticket, "utf8");
      } catch {
        continue; // gone: it gave up and left the line
      }
      const beat = /^token=\S+\n[\s\S]*^heartbeat=(\d+) \S+\n$/m.exec(text);
      if (beat) beats.add(beat[1]!);
      else torn++;
    }

    expect((await waiter.done).code).toBe(2);
    expect(beats.size).toBeGreaterThanOrEqual(3);
    expect(torn).toBe(0);
  });

  test("pirates#293: fails with exit 2, leaving the empty lock to go stale, when it can't write the lock's first lines", async () => {
    await using s = await setup();
    await writeFile(s.lock, piratesLock());
    const waiter = startRunner(["preflight"], { cwd: s.cwd.path, env: s.env });
    await until(() => tickets(s.queue).length === 1, "the ticket");
    // The lines go to <lock>.<pid>.tmp first; a folder there makes every write of them fail.
    await mkdir(join(`${s.lock}.${waiter.pid}.tmp`, "blocked"), { recursive: true });

    await rm(s.lock);
    const result = await waiter.done;

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`Took the game lock (${s.lock}) but couldn't write its first lines`);
    expect(result.stderr).toContain("It's left empty, so the next in line takes it over once it has sat unchanged for 60 s");
    expect(result.stdout).not.toContain("Preflight passed");
    expect(readFileSync(s.lock, "utf8")).toBe("");
    expect(tickets(s.queue)).toEqual([]);
  });

  test("refuses a lock setting that isn't seconds with exit 2", async () => {
    await using s = await setup();

    const result = await runner(["preflight"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_WAIT: "5min" } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain('X4_GAME_LOCK_WAIT takes seconds, not "5min"');
    expect(tickets(s.queue)).toEqual([]);
  });
});

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
