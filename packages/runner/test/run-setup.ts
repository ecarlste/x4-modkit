// The fake install, repo and fake game scripts the in-game run tests (manual, deploy) start from.
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fromJSONSchema } from "zod";
import { contentXml, fakeInstall, layer } from "x4-modkit/testing";
import type { FakeGameScript, FakeGameStart } from "./fake-game/script.ts";
import { addFakeGame, repo, writeScript } from "./helpers.ts";

/** The first line X4 writes to a debug log: the run id comes from its clock. */
export const LOG_HEADER = "Logfile started, time Sat Dec  5 14:03:22 2026";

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
