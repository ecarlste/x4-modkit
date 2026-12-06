import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { fromJSONSchema } from "zod";
import { contentXml, fakeInstall, layer } from "x4-modkit/testing";
import type { FakeGameScript, FakeGameStart } from "./fake-game/script.ts";
import { addFakeGame, repo, runner, startRunner, until, writeScript } from "./helpers.ts";

/** The first line X4 writes to a debug log: the run id comes from its clock. */
const LOG_HEADER = "Logfile started, time Sat Dec  5 14:03:22 2026";

/**
 * A fake install with a DLC and a playthrough extension, the fake game as its
 * NoSteam exe, and a repo holding the mod `mymod` (depending on the DLC) in
 * `mod/`, with the profile root and run archive beside it.
 */
async function setup() {
  const install = await fakeInstall({
    vanilla: layer({ catalogs: [{ "libraries/wares.xml": "<wares/>" }] }),
    extensions: {
      ego_dlc_split: layer({ content: contentXml({ id: "ego_dlc_split" }) }),
      playthrough_mod: layer({ content: contentXml({ id: "playthrough_mod" }) }),
    },
  });
  const cwd = await repo();
  const mod = join(cwd.path, "mod");
  await mkdir(join(mod, "md"), { recursive: true });
  await writeFile(join(mod, "content.xml"), contentXml({ id: "mymod", dependencies: ["ego_dlc_split"] }));
  await writeFile(join(mod, "md", "mymod.xml"), "<mdscript name=\"MyMod\"/>\n");
  const profileRoot = join(cwd.path, "profiles");
  await mkdir(profileRoot);
  const archive = join(cwd.path, "archive");
  await addFakeGame(install.path, "X4_nonsteam.exe");
  return {
    install,
    cwd,
    mod,
    profileRoot,
    profile: join(profileRoot, "90000101"),
    archive,
    deployed: join(install.path, "extensions", "mymod"),
    env: { X4_PATH: install.path, X4_MOD_PATH: mod, X4_PROFILE_ROOT: profileRoot, X4_RUN_ARCHIVE: archive, X4_GAME_LOCK_POLL: "0.05" },
    /** A game script logging the header and `lines`, then quitting; it records its start in `started`. */
    async script(extra: Partial<FakeGameScript> = {}, lines: string[] = [], header = LOG_HEADER) {
      const started = join(cwd.path, `started-${Math.random().toString(36).slice(2)}.json`);
      const path = await writeScript(cwd.path, {
        profileRoot,
        started,
        steps: [{ log: header }, { log: "[General] 0.00 ======================================" }, ...lines.map((log) => ({ log }))],
        ...extra,
      });
      return { path, started: () => JSON.parse(readFileSync(started, "utf8")) as FakeGameStart };
    },
    async [Symbol.asyncDispose]() {
      await cwd[Symbol.asyncDispose]();
      await install[Symbol.asyncDispose]();
    },
  };
}

const SUMMARY_SCHEMA = JSON.parse(readFileSync(join(import.meta.dirname, "../schemas/run-summary.schema.json"), "utf8"));

/** Reads a run record's summary, checking it against the published schema. */
function readSummary(record: string): Record<string, any> {
  const summary = JSON.parse(readFileSync(join(record, "summary.json"), "utf8"));
  fromJSONSchema(SUMMARY_SCHEMA).parse(summary);
  return summary;
}

/** Makes `folder` a git repo on `main` with one commit of everything in it but what `.gitignore` names. */
async function commitAll(folder: string) {
  await rm(join(folder, ".git"), { recursive: true, force: true });
  await writeFile(join(folder, ".gitignore"), "profiles/\narchive/\n*.json\n");
  const git = (...args: string[]) => {
    const result = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: folder, encoding: "utf8" });
    if (result.status !== 0) throw new Error(result.stderr);
    return result.stdout.trim();
  };
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-q", "-m", "init");
  return git("rev-parse", "HEAD");
}

describe("manual", () => {
  test("deploys the mod's working tree, launches with the contract arguments, and removes the deploy afterwards", async () => {
    await using s = await setup();
    const game = await s.script({ snapshot: { deployed: s.deployed, md: join(s.deployed, "md", "mymod.xml") } });

    const result = runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.stderr).not.toContain("x4-mod-runner:");
    expect(result.code).toBe(0);
    const start = game.started();
    expect(start.args).toEqual(["-skipintro", "-debug", "all", "-logfile", "debuglog.txt", "-scriptlogfiles", "-personalfolderid", "90000101"]);
    expect(start.snapshot.deployed).toEqual(["content.xml", "md"]);
    expect(start.snapshot.md).toBe("<mdscript name=\"MyMod\"/>\n");
    expect(existsSync(s.deployed)).toBe(false);
  });

  test("rewrites the test profile's content.xml whole each run: the layer stack on, every other extension off", async () => {
    await using s = await setup();
    await mkdir(s.profile);
    await writeFile(join(s.profile, "content.xml"), '<content><extension id="playthrough_mod" enabled="true"/><extension id="gone" enabled="true"/></content>\n');
    const game = await s.script({ snapshot: { content: join(s.profile, "content.xml") } });

    const result = runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(0);
    expect(game.started().snapshot.content).toBe(
      [
        '<?xml version="1.0" encoding="utf-8"?>',
        "<content>",
        '  <extension id="ego_dlc_split" enabled="true"/>',
        '  <extension id="mymod" enabled="true"/>',
        '  <extension id="playthrough_mod" enabled="false"/>',
        "</content>",
        "",
      ].join("\n"),
    );
  });

  test("keeps only the first launch's config.xml, forcing uisafemode false on every later launch", async () => {
    await using s = await setup();
    const config = "<config>\n  <uisafemode>true</uisafemode>\n  <volume_master>0.3</volume_master>\n</config>\n";
    const first = await s.script({ config, snapshot: { config: join(s.profile, "config.xml") } });
    const second = await s.script({ config: "<config>the playthrough's</config>\n", snapshot: { config: join(s.profile, "config.xml") } });

    expect(runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: first.path } }).code).toBe(0);
    expect(runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: second.path } }).code).toBe(0);

    expect(first.started().snapshot.config).toBe(config);
    expect(second.started().snapshot.config).toBe("<config>\n  <uisafemode>false</uisafemode>\n  <volume_master>0.3</volume_master>\n</config>\n");
  });

  test("leaves a run record in the run archive, grouped by mod: the whole debug log and a summary", async () => {
    await using s = await setup();
    const commit = await commitAll(s.cwd.path);
    const lines = ["[General] 1.00 Player started a game", "[=ERROR=] 2.00 Error in AI script order.mymod: something"];
    const game = await s.script({}, lines);
    await writeFile(join(s.cwd.path, "x4-allowlist.json"), JSON.stringify({ entries: [{ log: { match: "order\\.mymod", example: "Error in AI script order.mymod: something" }, reason: "known" }] }));

    const result = runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(0);
    const record = join(s.archive, "mymod", "20261205-140322");
    expect(readdirSync(join(s.archive, "mymod"))).toEqual(["20261205-140322"]);
    expect(readFileSync(join(record, "debuglog.txt"), "utf8")).toBe(readFileSync(join(s.profile, "debuglog.txt"), "utf8"));
    const summary = readSummary(record);
    expect(summary).toMatchObject({
      schemaVersion: 1,
      kind: "manual",
      runId: "20261205-140322",
      profileId: "90000101",
      repo: { commit, branch: "main", dirty: false },
      gameVersion: "800",
      endReason: "normal",
      checks: { log: { check: "log", status: "pass" } },
    });
    expect(summary.stack.order).toEqual(["vanilla", "ego_dlc_split", "mymod"]);
    expect(summary.checks.log.counts).toMatchObject({ unallowed: 0, allowed: 1 });
    expect(Date.parse(summary.started)).toBeLessThanOrEqual(Date.parse(summary.ended));
    expect(summary.hold).toBeGreaterThanOrEqual(Date.parse(summary.ended) - Date.parse(summary.started));
    expect(summary.humanResult).toBeUndefined();
    expect(result.stdout).toContain(record);
  });

  test("records a dirty working tree, and exits 1 with the log check's report when the log fails", async () => {
    await using s = await setup();
    await commitAll(s.cwd.path);
    await writeFile(join(s.mod, "md", "mymod.xml"), "<mdscript name=\"MyMod\" changed=\"1\"/>\n");
    const game = await s.script({}, ["[=ERROR=] 2.00 Error in AI script order.mymod: something"]);

    const result = runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(1);
    const summary = readSummary(join(s.archive, "mymod", "20261205-140322"));
    expect(summary.repo.dirty).toBe(true);
    expect(summary.checks.log).toMatchObject({ status: "fail", counts: { unallowed: 1 } });
    expect(result.stdout).toContain("Error in AI script order.mymod: something");
  });

  test("never deletes a record: a second run with the same log clock gets its own", async () => {
    await using s = await setup();
    const game = await s.script();

    expect(runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } }).code).toBe(0);
    expect(runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } }).code).toBe(0);

    expect(readdirSync(join(s.archive, "mymod"))).toEqual(["20261205-140322", "20261205-140322-2"]);
    expect(readSummary(join(s.archive, "mymod", "20261205-140322-2")).runId).toBe("20261205-140322-2");
    expect(readSummary(join(s.archive, "mymod", "20261205-140322")).repo).toBeUndefined();
  });

  test("records its hold and never warns about the hold budget", async () => {
    await using s = await setup();
    const game = await s.script({ steps: [{ log: LOG_HEADER }, { log: "[General] 0.00 started" }, { wait: 300 }] });

    const result = runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_BUDGET: "1ms", X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(0);
    expect(result.stderr + result.stdout).not.toMatch(/budget/i);
    expect(readSummary(join(s.archive, "mymod", "20261205-140322")).hold).toBeGreaterThanOrEqual(300);
  });

  test("keeps the game lock's heartbeat going through a long hold, and hands its token down to the game", async () => {
    await using s = await setup();
    const lock = join(s.install.path, "game.lock");
    const game = await s.script({ steps: [{ log: LOG_HEADER }, { log: "[General] 0.00 started" }, { wait: 1500 }] });
    const beat = () => /^heartbeat=(\d+) /m.exec(readFileSync(lock, "utf8"))?.[1];

    const run = startRunner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_GAME_LOCK_STALE: "0.6", X4_FAKE_GAME_SCRIPT: game.path } });
    await until(() => existsSync(join(s.profile, "debuglog.txt")), "the game's log");
    const first = Number(beat());
    const later = await until(() => Number(beat()) >= first + 3 && Number(beat()), "three more heartbeats", 1200);
    const token = /^token=(.*)$/m.exec(readFileSync(lock, "utf8"))?.[1];
    const result = await run.done;

    expect(later).toBeGreaterThanOrEqual(first + 3);
    expect(result.code).toBe(0);
    expect(game.started().token).toBe(token);
    expect(existsSync(lock)).toBe(false);
  });

  test.skipIf(process.platform === "win32").each(["SIGINT", "SIGTERM"] as const)(
    "on %s kills the game, removes the deploy, keeps the record, then lets the lock go and ends by the signal",
    async (signal) => {
      await using s = await setup();
      const game = await s.script({ steps: [{ log: LOG_HEADER }, { log: "[General] 0.00 started" }, { hang: true }] });

      const run = startRunner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });
      await until(() => existsSync(join(s.profile, "debuglog.txt")), "the game to start");
      process.kill(run.pid, signal);
      const result = await run.done;

      expect(result.code).toBeNull();
      expect(() => process.kill(game.started().pid, 0)).toThrow();
      expect(existsSync(s.deployed)).toBe(false);
      expect(existsSync(join(s.install.path, "game.lock"))).toBe(false);
      expect(readSummary(join(s.archive, "mymod", "20261205-140322")).endReason).toBe("interrupted");
      expect(result.stderr).toContain(`Got ${signal}`);
    },
  );

  test("--json prints the run record's summary", async () => {
    await using s = await setup();
    const game = await s.script();

    const result = runner(["manual", "--json"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual(readSummary(join(s.archive, "mymod", "20261205-140322")));
  });

  test("a game that writes no log ends as launch-failed with the Steam hint, exit 2, and still leaves a record", async () => {
    await using s = await setup();
    const game = await s.script({ steps: [] });

    const result = runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } });

    expect(result.code).toBe(2);
    expect(result.stdout).toContain("hands the launch to Steam");
    const [runId] = readdirSync(join(s.archive, "mymod"));
    const summary = readSummary(join(s.archive, "mymod", runId!));
    expect(summary).toMatchObject({ endReason: "launch-failed", checks: { log: { status: "not-checked" } } });
    expect(existsSync(s.deployed)).toBe(false);
  });
});

describe("attach", () => {
  test("writes humanResult, with an optional note, into the record's summary", async () => {
    await using s = await setup();
    const game = await s.script();
    expect(runner(["manual"], { cwd: s.cwd.path, env: { ...s.env, X4_FAKE_GAME_SCRIPT: game.path } }).code).toBe(0);
    const record = join(s.archive, "mymod", "20261205-140322");

    const failed = runner(["attach", "20261205-140322", "--result", "fail", "--note", "the menu opened twice"], { cwd: s.cwd.path, env: s.env });

    expect(failed.code).toBe(0);
    expect(failed.stdout).toContain(record);
    expect(readSummary(record).humanResult).toMatchObject({ result: "fail", note: "the menu opened twice" });

    const passed = runner(["attach", "20261205-140322", "--result", "pass"], { cwd: s.cwd.path, env: { X4_RUN_ARCHIVE: s.archive } });

    expect(passed.code).toBe(0);
    const summary = readSummary(record);
    expect(summary.humanResult).toEqual({ result: "pass", at: expect.any(String) });
    expect(summary.endReason).toBe("normal");
  });

  test.each([
    [["attach", "20990101-000000", "--result", "pass"], "No run record 20990101-000000"],
    [["attach", "20261205-140322", "--result", "maybe"], "--result takes pass or fail"],
    [["attach", "20261205-140322"], "--result takes pass or fail"],
    [["attach"], "attach needs a run id"],
  ])("refuses %j with exit 2", async (args, message) => {
    await using s = await setup();
    await mkdir(join(s.archive, "mymod", "20261205-140322"), { recursive: true });
    await writeFile(join(s.archive, "mymod", "20261205-140322", "summary.json"), "{}");

    const result = runner(args, { cwd: s.cwd.path, env: { X4_RUN_ARCHIVE: s.archive } });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain(message);
  });
});
