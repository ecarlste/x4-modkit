import { mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { fileReadTrace, isModkitError, readLog, scopeLog, type LogLine } from "x4-modkit";

async function logFile(lines: string[]) {
  const dir = await mkdtempDisposable(join(tmpdir(), "x4-log-"));
  const path = join(dir.path, "debuglog.txt");
  await writeFile(path, lines.map((l) => `${l}\r\n`).join(""));
  return Object.assign(dir, { file: path });
}

const HEADER = "Logfile started, time Wed Dec 02 22:18:32 2026";

describe("readLog", () => {
  test("parses the header, the game version and each line's channel, level, game time and text", async () => {
    await using log = await logFile([
      HEADER,
      "[Init   ] 0.00 Starting new game using gamestart 'x4mk_test' in 8.00 (590967)",
      "[Scripts] 12.50 *** Context:md.X4MK_L.Run: x4mk L begin",
      "[=ERROR=] 0.00 Property lookup failed: readtext.{11513L}.{4L}",
    ]);

    const result = await readLog(log.file);

    expect(result.path).toBe(log.file);
    expect(result.header).toEqual({ started: "2026-12-02T22:18:32", gameVersion: "8.00", build: "590967" });
    expect(result.lines).toEqual([
      {
        line: 2,
        channel: "Init",
        rawChannel: "Init   ",
        level: "info",
        time: 0,
        text: "Starting new game using gamestart 'x4mk_test' in 8.00 (590967)",
      },
      { line: 3, channel: "Scripts", rawChannel: "Scripts", level: "info", time: 12.5, text: "*** Context:md.X4MK_L.Run: x4mk L begin" },
      {
        line: 4,
        channel: "=ERROR=",
        rawChannel: "=ERROR=",
        level: "error",
        time: 0,
        text: "Property lookup failed: readtext.{11513L}.{4L}",
      },
    ]);
  });

  test("`*` continuation lines join their parent", async () => {
    await using log = await logFile([
      HEADER,
      "[=ERROR=] 0.00 extensions\\mod\\md\\x.xml(12): Warning while parsing expression: Property lookup failed",
      "* Input: 'x' + {1790001,2}",
      "* Expression: $X",
      "[General] 1.00 next",
    ]);

    const { lines } = await readLog(log.file);

    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ line: 2, continuation: ["* Input: 'x' + {1790001,2}", "* Expression: $X"] });
    expect(lines[1]).toMatchObject({ line: 5, text: "next" });
  });

  test("a warning on the ERROR channel is level warning; other channels are info", async () => {
    await using log = await logFile([
      HEADER,
      "[=ERROR=] 0.00 extensions\\mod\\md\\x.xml(12): Warning while parsing expression: Property lookup failed",
      "[=ERROR=] 0.00 WARNING: cutscene file 'x' has no presentation!",
      "[=ERROR=] 0.00 Error in MD cue md.X.Y[0x1]: boom",
      "[FileIO ] 0.00 File I/O: Failed to verify the file signature for file '.\\extensions\\mod\\md\\x.xml' (error: 14)",
    ]);

    const { lines } = await readLog(log.file);

    expect(lines.map((l) => l.level)).toEqual(["warning", "warning", "error", "info"]);
  });

  test("a log without a version line has only the start time; one without a header has neither", async () => {
    await using withHeader = await logFile([HEADER, "[General] 0.00 x"]);
    await using without = await logFile(["[General] 0.00 x"]);

    expect((await readLog(withHeader.file)).header).toEqual({ started: "2026-12-02T22:18:32" });
    expect((await readLog(without.file)).header).toEqual({});
    expect((await readLog(without.file)).lines).toMatchObject([{ line: 1, text: "x" }]);
  });

  test("recognises the known skip and duplicate messages", async () => {
    const file = "extensions\\x4mk_diffpatch\\extensions\\x4mk_difftarget\\md\\x4mk_e.xml";
    await using log = await logFile([
      HEADER,
      `[=ERROR=] 0.00 No matching node for path '//debug_text[@comment='e9-missing']' in patch file '${file}'. Skipping node.`,
      `[=ERROR=] 0.00 Multiple matching nodes for path '//debug_text[@comment='m4']' in patch file '${file}'. Skipping node.`,
      `[=ERROR=] 0.00 Cannot replace a node as an attribute or text for path '//debug_text[@comment='r2']' node in patch file '${file}'. Skipping node.`,
      `[=ERROR=] 0.00 Invalid pos attribute 'bogus' for path '//debug_text[@comment='p1']' node in patch file '${file}'. Skipping node.`,
      "[=ERROR=] 0.00 Skipping MD file extensions\\a\\md\\x.xml: Script name 'X4MK_L4' already found in file extensions\\b\\md\\x.xml",
      "[=ERROR=] 0.00 WareDB::Import(): Duplicate definition of 'x4mk_l2' in file 'libraries\\wares'",
      "[=ERROR=] 0.00 Multiple action nodes for the same attention level in aiscript 'x'",
      "[=ERROR=] 0.00 Property lookup failed",
    ]);

    const { lines } = await readLog(log.file);

    expect(lines.map((l) => l.known)).toEqual([
      { kind: "no-match", sel: "//debug_text[@comment='e9-missing']", file },
      { kind: "multi-match", sel: "//debug_text[@comment='m4']", file },
      { kind: "text-replace", sel: "//debug_text[@comment='r2']", file },
      { kind: "bad-pos", sel: "//debug_text[@comment='p1']", file, pos: "bogus" },
      { kind: "duplicate-md-script", name: "X4MK_L4", file: "extensions\\a\\md\\x.xml", firstFile: "extensions\\b\\md\\x.xml" },
      { kind: "duplicate-definition", id: "x4mk_l2", file: "libraries\\wares" },
      { kind: "duplicate-attention-action" },
      undefined,
    ]);
  });

  test("an unreadable log throws log-unreadable", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-log-"));
    const path = join(dir.path, "missing.txt");

    const error = await readLog(path).catch((e: unknown) => e);

    expect(isModkitError(error, "log-unreadable")).toBe(true);
    expect((error as { details: unknown }).details).toEqual({ path });
  });
});

describe("scopeLog", () => {
  async function lines(...text: string[]): Promise<LogLine[]> {
    await using log = await logFile([HEADER, ...text]);
    return (await readLog(log.file)).lines;
  }

  test("the whole launch by default", async () => {
    const all = await lines("[General] 0.00 a", "[General] 1.00 b");

    expect(scopeLog(all)).toEqual(all);
    expect(scopeLog(all, {})).toEqual(all);
  });

  test("{ marker }: from the last line naming the marker up to the next one", async () => {
    const all = await lines(
      "[General] 0.00 before",
      "[Scripts] 0.00 RUN START",
      "[General] 0.00 first run",
      "[Scripts] 0.00 RUN START",
      "[General] 0.00 second run",
    );

    expect(scopeLog(all, { marker: "RUN START" }).map((l) => l.text)).toEqual(["RUN START", "second run"]);
    expect(scopeLog(all, { marker: "RUN START", occurrence: 1 }).map((l) => l.text)).toEqual(["RUN START", "first run"]);
    expect(scopeLog(all, { marker: "nope" })).toEqual([]);
  });

  test("{ from, to }: a game-time window, which can match several segments since time restarts", async () => {
    const all = await lines("[General] 0.00 a", "[General] 5.82 b", "[General] 0.00 c", "[General] 9.00 d", "[General] 3.00 e");

    expect(scopeLog(all, { from: 3, to: 6 }).map((l) => l.text)).toEqual(["b", "e"]);
    expect(scopeLog(all, { from: 5 }).map((l) => l.text)).toEqual(["b", "d"]);
    expect(scopeLog(all, { to: 0 }).map((l) => l.text)).toEqual(["a", "c"]);
  });
});

describe("fileReadTrace", () => {
  test("the signature lines in order, with codes passed through raw", async () => {
    await using log = await logFile([
      HEADER,
      "[FileIO ] 0.00 File I/O: Failed to verify the file signature for file '.\\extensions\\mod\\t\\0001-l044.xml' (error: 14)",
      "[General] 0.00 x",
      "[FileIO ] 0.00 File I/O: Failed to verify the file signature for file '.\\libraries\\wares.xml' (error: 13)",
      "[FileIO ] 0.00 File I/O: Failed to verify the file signature for file '.\\extensions\\mod\\libraries\\very_long_na",
    ]);

    const { lines } = await readLog(log.file);

    expect(fileReadTrace(lines)).toEqual([
      { line: 2, path: "extensions/mod/t/0001-l044.xml", error: 14 },
      { line: 4, path: "libraries/wares.xml", error: 13 },
      { line: 5, path: "extensions/mod/libraries/very_long_na", truncated: true },
    ]);
  });
});
