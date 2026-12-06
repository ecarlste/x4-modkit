import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { contentXml, fakeInstall, layer } from "x4-modkit/testing";
import type { FakeGameScript, FakeGameStart } from "./fake-game/script.ts";
import { addFakeGame, repo, runner, writeScript } from "./helpers.ts";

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
    async script(extra: Partial<FakeGameScript> = {}, lines: string[] = []) {
      const started = join(cwd.path, `started-${Math.random().toString(36).slice(2)}.json`);
      const path = await writeScript(cwd.path, {
        profileRoot,
        started,
        steps: [{ log: LOG_HEADER }, { log: "[General] 0.00 ======================================" }, ...lines.map((log) => ({ log }))],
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
});
