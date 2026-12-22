// The real-game project's fixture and assertions, run on the fake game: the fake game logs the lines the harness would
// log for the fixture's tier, so a broken tests.xml, a renamed test or a wrong expectation fails here, in `npm test`,
// before anyone launches X4 (`npm run test:real-game`, run.real-game.test.ts).
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { contentXml, fakeInstall, layer } from "x4-modkit/testing";
import { addFakeGame, runner, writeScript } from "../helpers.ts";
import { LOG_HEADER } from "../run-setup.ts";
import { expectRealGameRun, fixtureRepo, installSnapshot, MARKER, TIER } from "./real-game.ts";

/** A harness line as X4 writes a `debug_text` from the harness's MD. */
const harness = (time: number, text: string) => `[Scripts] ${time.toFixed(2)} *** Context:md.X4Modkit_Harness.Next_Test<inst:1a>: ${MARKER} ${text}`;

test("the fixture's tier, logged as the harness would, meets the real-game project's expectations", async () => {
  // A playthrough's own copy of the mod: the run stashes it and must put it back.
  await using install = await fakeInstall({
    vanilla: layer({ catalogs: [{ "libraries/wares.xml": "<wares/>" }] }),
    extensions: { x4modkit_realgame: layer({ content: contentXml({ id: "x4modkit_realgame", version: "99" }) }) },
  });
  await using repo = await fixtureRepo();
  // Not named X4*, so this file can run beside others on Windows (`vitest.config.ts`).
  const exe = await addFakeGame(install.path, "fake-game.exe");
  const profileRoot = join(repo.path, "profiles");
  await mkdir(profileRoot);
  const script = await writeScript(repo.path, {
    profileRoot,
    steps: [
      { log: LOG_HEADER },
      { log: harness(10, "run start: 4 tests") },
      { log: harness(11, "test passes: start") },
      { log: harness(13, "test passes: PASS: the mod answered 42") },
      { log: harness(13, "test no-limit: SKIP: no limit for timing default") },
      { log: harness(16, "test fails: start") },
      { log: harness(16, "test fails: info: failing on purpose") },
      { log: harness(16, "test fails: FAIL: on purpose") },
      { log: harness(19, "test skips: start") },
      { log: harness(19, "test skips: SKIP: on purpose") },
      { log: harness(22, "run end: 1 passed, 1 failed, 2 skipped") },
    ],
  });
  const before = installSnapshot(install.path);

  const result = runner(["run", "--tier", TIER], {
    cwd: repo.path,
    env: {
      X4_PATH: install.path,
      X4_EXE: exe,
      X4_MOD_PATH: repo.mod,
      X4_PROFILE_ROOT: profileRoot,
      X4_RUN_ARCHIVE: join(repo.path, "archive"),
      X4_GAME_LOCK_POLL: "0.05",
      X4_FAKE_GAME_SCRIPT: script,
    },
  });

  expectRealGameRun(result, install.path, before);
});
