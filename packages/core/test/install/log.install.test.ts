/**
 * The game's own log as the authority: with a debug log supplied (`X4_LOG`, or
 * `npm run test:install -- --log <file>`), core's skipped ops must match the
 * diff errors it logged one for one. The log must come from a launch of the
 * stack under test (8.00, every DLC and SWI enabled, nothing else) with
 * `-debug all`, so that it traces which files the launch read; a launch to the
 * start menu reads libraries, index and text, not md or aiscripts.
 */
import { mkdtempDisposable, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { fileReadTrace, readLog, readSourceFile, resolveConfig, type OpOutcome, type Stack } from "x4-modkit";
import { compareLog } from "./log-compare.ts";
import { allOutcomes, realStack } from "./real-stack.ts";

const logPath = resolveConfig(process.cwd()).keys.X4_LOG?.value;

describe.skipIf(!logPath)("against the game's debug log", () => {
  test("core's skipped ops match the game's logged diff errors one for one", async () => {
    const stack = await realStack();
    const outcomes = await allOutcomes();
    const log = await readLog(logPath!);
    expect(fileReadTrace(log.lines).length, "the launch needs -debug all, so its log traces the files it read").toBeGreaterThan(0);

    const { onlyInCore, onlyInLog, notReadThisLaunch } = compareLog(stack, outcomes, log);
    const unsettled = await onBasePathsInSeveralCatalogs(stack, onlyInCore);
    console.log(
      `log comparison: ${notReadThisLaunch.length} skips in diff files the launch never read; ` +
        `${unsettled.size} skips only core reports, on base paths in several catalogs (#65), left out`,
    );

    expect(onlyInLog.map((l) => `${logPath}:${l.line}: ${l.text}`)).toEqual([]);
    expect(onlyInCore.filter((o) => !unsettled.has(o)).map(describeOutcome)).toEqual([]);
  });

  test("a log from another game version is refused", async () => {
    const stack = await realStack();
    const text = await readFile(logPath!, "utf8");
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-log-"));
    const other = join(dir.path, "debuglog.txt");
    await writeFile(other, text.replace(/ in \d+\.\d+ \((\d+)\)/, " in 1.00 ($1)"));
    const log = await readLog(other);

    expect(() => compareLog(stack, [], log)).toThrow(/game version 1\.00.*refused/);
  });
});

/**
 * The skips on a path the base game ships in several of its own catalogs.
 * Core appends the lower copies after the top one (rule `vanilla-top-first`,
 * inferred), which makes `//x` selectors multi-match where the game logs
 * nothing: #65 settles that rule in-game. Until then these are left out.
 */
async function onBasePathsInSeveralCatalogs(stack: Stack, outcomes: OpOutcome[]): Promise<Set<OpOutcome>> {
  const inSeveral = new Map<string, boolean>();
  for (const { target } of outcomes) {
    if (inSeveral.has(target)) continue;
    let copies = 0;
    for (const source of stack.layers[0]!.sources) if (await readSourceFile(source, target)) copies++;
    inSeveral.set(target, copies > 1);
  }
  return new Set(outcomes.filter((o) => inSeveral.get(o.target)));
}

function describeOutcome(o: OpOutcome): string {
  return `${o.kind} ${o.at.layer} ${o.at.source} ${o.at.gamePath}:${o.at.line ?? "?"} sel=${o.sel}`;
}
