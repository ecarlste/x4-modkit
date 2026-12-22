// The fake install, repo and fake game scripts the in-game run tests (manual, deploy) start from.
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fromJSONSchema } from "zod";
import { contentXml, fakeInstall, layer } from "x4-modkit/testing";
import type { FakeGameScript, FakeGameStart } from "./fake-game/script.ts";
import { addFakeGame, repo, runner, writeScript, type CliResult } from "./helpers.ts";

/** The first line X4 writes to a debug log: the run id comes from its clock. */
export const LOG_HEADER = "Logfile started, time Sat Dec  5 14:03:22 2026";

/** The `launchLog` limits, in ms, that `launchFailedRun` tries in turn. */
const LAUNCH_LOG_LIMITS = [500, 2000, 8000];

/** Long enough for a test that calls `launchFailedRun` to reach the last limit. */
export const LAUNCH_FAILED_TIMEOUT = 30_000;

/**
 * A fake install with a DLC and a playthrough extension, the fake game as
 * `exe` (set as X4_EXE), and a repo holding the mod `mymod` (depending on the
 * DLC) in `mod/`, with the profile root and run archive beside it. A file that
 * passes an `X4*` name belongs in the `runner-x4` project (`vitest.config.ts`).
 */
export async function setup(exe = "fake-game.exe") {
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
  const exePath = await addFakeGame(install.path, exe);
  return {
    install,
    cwd,
    mod,
    profileRoot,
    profile: join(profileRoot, "90000101"),
    archive,
    deployed: join(install.path, "extensions", "mymod"),
    env: { X4_PATH: install.path, X4_EXE: exePath, X4_MOD_PATH: mod, X4_PROFILE_ROOT: profileRoot, X4_RUN_ARCHIVE: archive, X4_GAME_LOCK_POLL: "0.05" },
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
    /**
     * Runs the CLI with `args` on a game that starts, writes no log and hangs, so the runner kills it `limit` ms after
     * launching it. On a loaded machine that can be before the game has recorded its start, which would leave no pid to
     * check the kill with: that run is dropped, record and all, and tried again with a longer limit. A run that ended any
     * other way, or left its deploy or the lock behind, throws with the runner's output instead.
     */
    async launchFailedRun(args: string[]): Promise<{ result: CliResult; start: FakeGameStart; limit: number }> {
      for (const limit of LAUNCH_LOG_LIMITS) {
        const game = await this.script({ steps: [{ hang: true }] });
        const timings = JSON.stringify({ poll: 50, launchLog: limit });
        const result = runner(args, { cwd: cwd.path, env: { ...this.env, X4_FAKE_GAME_SCRIPT: game.path, X4_MOD_RUNNER_TIMINGS: timings } });
        try {
          return { result, start: game.started(), limit };
        } catch {
          // Killed before it wrote the file, or halfway through.
          const left = ["x4modkit.deploy.json", "game.lock"].filter((name) => existsSync(join(install.path, name)));
          if (result.code !== 2 || !result.stdout.includes("End reason: launch-failed") || left.length > 0) {
            throw new Error(`the game recorded no start, in a run that wasn't a clean launch-failed (exit ${result.code}, left behind: ${left.join(", ") || "nothing"})\n${result.stdout}\n${result.stderr}`);
          }
          await rm(archive, { recursive: true, force: true });
        }
      }
      throw new Error(`the fake game never recorded its start within ${LAUNCH_LOG_LIMITS.at(-1)} ms`);
    },
    async [Symbol.asyncDispose]() {
      await cwd[Symbol.asyncDispose]();
      await install[Symbol.asyncDispose]();
    },
  };
}

const SUMMARY_SCHEMA = JSON.parse(readFileSync(join(import.meta.dirname, "../schemas/run-summary.schema.json"), "utf8"));

/** Reads a run record's summary, checking it against the published schema. */
export function readSummary(record: string): Record<string, any> {
  return parseSummary(readFileSync(join(record, "summary.json"), "utf8"));
}

/** Parses a summary printed as JSON (`--json`), checking it against the published schema. */
export function parseSummary(text: string): Record<string, any> {
  const summary = JSON.parse(text);
  fromJSONSchema(SUMMARY_SCHEMA).parse(summary);
  return summary;
}
