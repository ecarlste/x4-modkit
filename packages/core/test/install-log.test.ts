import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { mergedFile, readLog, resolveStack } from "x4-modkit";
import { contentXml, diff, fakeInstall, layer } from "x4-modkit/testing";
import { compareLog } from "./install/log-compare.ts";

// The real-install project compares core's skipped ops with a game log (test/install/). This pins that comparison on a
// fixture install and a hand-written log in the game's line shapes, so it is tested in CI.

const HEADER = "Logfile started, time Wed Dec 02 22:18:32 2026";
const VERSION_LINE = "[Init   ] 0.00 Starting new game using gamestart 'x4_start' in 8.00 (590967)";

async function fixture() {
  return await fakeInstall({
    vanilla: layer({ catalogs: [{ "libraries/wares.xml": '<wares><ware id="a"/><ware id="b"/><ware id="b"/></wares>' }] }),
    extensions: {
      mod_folder: layer({
        content: contentXml({ id: "mod" }),
        loose: {
          "libraries/wares.xml": diff(
            { op: "remove", sel: "//ware[@id='a']" },
            { op: "remove", sel: "//ware[@id='missing']" },
            { op: "remove", sel: "//ware[@id='b']" },
            { op: "remove", sel: "//ware[@id='quiet']", silent: true },
          ),
        },
      }),
    },
  });
}

async function writeLog(dir: string, lines: string[]) {
  const path = join(dir, "debuglog.txt");
  await writeFile(path, [HEADER, ...lines].join("\r\n"));
  return await readLog(path);
}

describe("compareLog: core's skipped ops against the game's logged diff errors", () => {
  test("each logged skip pairs with one core skip; silent ops and applied ops are not expected in the log", async () => {
    await using install = await fixture();
    const stack = await resolveStack(install.path, "mod");
    const { outcomes } = await mergedFile(stack, "libraries/wares.xml");
    const log = await writeLog(install.path, [
      VERSION_LINE,
      `[=ERROR=] 0.00 No matching node for path '//ware[@id='missing']' in patch file 'extensions\\mod_folder\\libraries\\wares.xml'. Skipping node.`,
      `[=ERROR=] 0.00 Multiple matching nodes for path '//ware[@id='b']' in patch file 'extensions\\mod_folder\\libraries\\wares.xml'. Skipping node.`,
    ]);

    expect(compareLog(stack, outcomes, log)).toEqual({ onlyInCore: [], onlyInLog: [], notReadThisLaunch: [] });
  });

  test("a skip only core reports, and one only the game logged, are both returned", async () => {
    await using install = await fixture();
    const stack = await resolveStack(install.path, "mod");
    const { outcomes } = await mergedFile(stack, "libraries/wares.xml");
    const log = await writeLog(install.path, [
      VERSION_LINE,
      `[=ERROR=] 0.00 No matching node for path '//ware[@id='missing']' in patch file 'extensions\\mod_folder\\libraries\\wares.xml'. Skipping node.`,
      `[=ERROR=] 0.00 No matching node for path '//ware[@id='a']' in patch file 'extensions\\mod_folder\\libraries\\wares.xml'. Skipping node.`,
    ]);

    const result = compareLog(stack, outcomes, log);

    expect(result.onlyInCore).toMatchObject([{ kind: "multi-match", sel: "//ware[@id='b']" }]);
    expect(result.onlyInLog).toMatchObject([{ known: { kind: "no-match", sel: "//ware[@id='a']" } }]);
  });

  test("when the log traces file reads, a skip in a diff file the launch never read is not expected", async () => {
    await using install = await fixture();
    const stack = await resolveStack(install.path, "mod");
    const { outcomes } = await mergedFile(stack, "libraries/wares.xml");
    const log = await writeLog(install.path, [
      VERSION_LINE,
      `[FileIO ] 0.00 File I/O: Failed to verify the file signature for file '.\\extensions\\mod_folder\\md\\other.xml' (error: 14)`,
    ]);

    const result = compareLog(stack, outcomes, log);

    expect(result).toMatchObject({ onlyInCore: [], onlyInLog: [] });
    expect(result.notReadThisLaunch).toHaveLength(2);
  });

  test("a diff file the log names in a skip counts as read, though its read isn't traced", async () => {
    await using install = await fixture();
    const stack = await resolveStack(install.path, "mod");
    const { outcomes } = await mergedFile(stack, "libraries/wares.xml");
    const log = await writeLog(install.path, [
      VERSION_LINE,
      `[FileIO ] 0.00 File I/O: Failed to verify the file signature for file '.\\extensions\\mod_folder\\md\\other.xml' (error: 14)`,
      `[=ERROR=] 0.00 No matching node for path '//ware[@id='missing']' in patch file 'extensions\\mod_folder\\libraries\\wares.xml'. Skipping node.`,
    ]);

    expect(compareLog(stack, outcomes, log)).toMatchObject({
      onlyInCore: [{ kind: "multi-match" }],
      onlyInLog: [],
      notReadThisLaunch: [],
    });
  });

  test("a log from another game version is refused", async () => {
    await using install = await fixture();
    const stack = await resolveStack(install.path, "mod");
    const log = await writeLog(install.path, [VERSION_LINE.replace("8.00 (590967)", "9.00 (612345)")]);

    expect(() => compareLog(stack, [], log)).toThrow(/9\.00.*800/);
  });

  test("a log that never names its game version is refused", async () => {
    await using install = await fixture();
    const stack = await resolveStack(install.path, "mod");
    const log = await writeLog(install.path, ["[General] 0.00 ======================================"]);

    expect(() => compareLog(stack, [], log)).toThrow(/game version/);
  });
});
