import { isCommand, parseCommand } from "./commands.ts";
import { CouldNotRun, EXIT } from "./exit-codes.ts";
import { describeGameLock, takeGameLock } from "./game-lock.ts";
import { manualRun, tierRun, undoLeftoverDeploy } from "./in-game.ts";
import { formatPreflight, preflight, runningX4 } from "./preflight.ts";
import { attachHumanResult } from "./run-record.ts";
import { resolveRunArchive, resolveSettings } from "./settings.ts";

export type CliIo = {
  cwd: string;
  env: Record<string, string | undefined>;
  out: (text: string) => void;
  err: (text: string) => void;
};

const USAGE = `Usage: x4-mod-runner <command>

Commands:
  preflight   Take the game lock, check whether a run could start, and report the install, profile and any leftover deploy.
  run --tier <name> [--only <ids>] [--judge <ids>] [<output>]
              Take the game lock, deploy the mod, its test extension and the harness, launch the game on the tier's gamestart and let
              the harness run the tier's tests; then clean up and judge the record with the log and game-tests checks. --only runs
              just those of the tier's tests (comma-separated ids): a partial run, which never passes as the tier's run.
  manual [--judge <ids>] [<output>]
              Take the game lock, deploy the mod (and its test extension) and launch the game in the test profile without the harness;
              when you quit, clean up, check the log and leave a run record.
  attach <run-id> --result pass|fail [--note <text>]
              Write your result on a manual run into its run record's summary.
  clean       Take the game lock and undo a leftover deploy a dead run left in the install, saying what it did.
  lock        Show who holds the game lock and who is waiting in line.

Log judging of run and manual (the mod and its test extension by default):
  --judge <ids>      Also judge these layers' log lines (comma-separated content ids): the layers the mod patches. Each must be a
                     layer of the mod's stack.
                     A line no layer of the stack owns (the engine's, another mod's) is info with why unowned and never
                     fails the run. So is an error of the mod that names none of its folder, content id or scripts.

Output of run and manual (readable progress and result by default):
  --json             Print the run record's summary (schemas/run-summary.schema.json) instead of the readable result.
  --junit <path>     Also write the record as JUnit XML: a test case per game test, the end reason and the log check.
  --markdown <path>  Also write the record as Markdown: the result, end reason, failed tests and unallowed log lines.

Exit codes: 0 passed, 1 tests or the log failed, 2 couldn't run.`;

/**
 * The ids a repeatable flag names, comma-separated or repeated. Test ids and
 * content ids never hold a comma, so `--only a,b` and `--only a --only b` both name a and b.
 */
function commaList(flags: string[] | undefined): string[] | undefined {
  return flags?.flatMap((ids) => ids.split(",")).map((id) => id.trim());
}

/** The options of an in-game run (`run`, `manual`) from its flags. */
function inGameOptions(values: { judge?: string[]; json?: boolean; junit?: string; markdown?: string }) {
  const judge = commaList(values.judge);
  return {
    ...(judge && { judge }),
    json: values.json ?? false,
    ...(values.junit !== undefined && { junit: values.junit }),
    ...(values.markdown !== undefined && { markdown: values.markdown }),
  };
}

/** Runs one CLI invocation and returns its exit code. */
export async function main(argv: string[], io: CliIo): Promise<number> {
  try {
    const [command, ...rest] = argv;
    if (command === undefined || command === "--help" || command === "-h") {
      (command === undefined ? io.err : io.out)(USAGE);
      return command === undefined ? EXIT.couldNotRun : EXIT.passed;
    }
    if (!isCommand(command)) throw new CouldNotRun(`Unknown command: ${command}\n\n${USAGE}`);
    const { values, positionals } = parseCommand(command, rest);
    if (command === "preflight") {
      const settings = resolveSettings(io.cwd, { env: io.env });
      await using _lock = await takeGameLock(settings.install, {
        what: "preflight",
        settings: settings.lock,
        env: io.env,
        cwd: io.cwd,
        log: io.err,
      });
      const result = preflight(settings);
      (result.refusals.length ? io.err : io.out)(formatPreflight(result));
      return result.refusals.length ? EXIT.couldNotRun : EXIT.passed;
    }
    if (command === "run") {
      const { tier, only: onlyFlags } = values as { tier?: string; only?: string[] };
      if (tier === undefined) {
        throw new CouldNotRun(onlyFlags ? `--only needs --tier: x4-mod-runner run --tier <name> --only <ids>` : `run needs a tier: x4-mod-runner run --tier <name>`);
      }
      const only = commaList(onlyFlags);
      const settings = resolveSettings(io.cwd, { env: io.env });
      return await tierRun(settings, { name: tier, ...(only && { only }) }, { cwd: io.cwd, env: io.env, out: io.out, log: io.err, ...inGameOptions(values) });
    }
    if (command === "manual") {
      const settings = resolveSettings(io.cwd, { env: io.env });
      return await manualRun(settings, { cwd: io.cwd, env: io.env, out: io.out, log: io.err, ...inGameOptions(values) });
    }
    if (command === "attach") {
      const { result, note } = values as { result?: string; note?: string };
      const [runId, ...extra] = positionals;
      if (runId === undefined || extra.length) throw new CouldNotRun(`attach needs a run id: x4-mod-runner attach <run-id> --result pass|fail [--note <text>]`);
      if (result !== "pass" && result !== "fail") throw new CouldNotRun(`--result takes pass or fail, not ${JSON.stringify(result ?? "")}`);
      const archive = resolveRunArchive(io.cwd, { env: io.env });
      const folder = attachHumanResult(archive, runId, { result, ...(note !== undefined && { note }) });
      io.out(`Attached ${result} to the run record ${folder}`);
      return EXIT.passed;
    }
    if (command === "clean") {
      const settings = resolveSettings(io.cwd, { env: io.env });
      await using _lock = await takeGameLock(settings.install, { what: "clean", settings: settings.lock, env: io.env, cwd: io.cwd, log: io.err });
      const running = runningX4(settings);
      if (running.length) {
        io.err(["Can't clean up while X4 runs:", ...running.map((r) => `  - ${r}`)].join("\n"));
        return EXIT.couldNotRun;
      }
      if (!undoLeftoverDeploy(settings.install, io.out)) io.out(`No leftover deploy in ${settings.install}.`);
      return EXIT.passed;
    }
    const settings = resolveSettings(io.cwd, { env: io.env });
    io.out(describeGameLock(settings.install, settings.lock));
    return EXIT.passed;
  } catch (error) {
    // Whatever stops a command before its run is "couldn't run", never "failed".
    const expected = error instanceof CouldNotRun || (error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS");
    io.err(`x4-mod-runner: ${expected ? (error as Error).message : ((error as Error).stack ?? String(error))}`);
    return EXIT.couldNotRun;
  }
}
