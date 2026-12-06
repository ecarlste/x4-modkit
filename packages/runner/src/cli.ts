import { parseArgs } from "node:util";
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
  run --tier <name> [--only <ids>]
              Take the game lock, deploy the mod, its test extension and the harness, launch the game on the tier's gamestart and let
              the harness run the tier's tests; then clean up and judge the record with the log and game-tests checks. --only runs
              just those of the tier's tests (comma-separated ids): a partial run, which never passes as the tier's run.
  manual [--json]
              Take the game lock, deploy the mod (and its test extension) and launch the game in the test profile without the harness;
              when you quit, clean up, check the log and leave a run record. --json prints the record's summary.
  attach <run-id> --result pass|fail [--note <text>]
              Write your verdict on a manual run into its run record's summary.
  clean       Take the game lock and undo a leftover deploy a dead run left in the install, saying what it did.
  lock        Show who holds the game lock and who is waiting in line.

Exit codes: 0 passed, 1 tests or the log failed, 2 couldn't run.`;

/** Runs one CLI invocation and returns its exit code. */
export async function main(argv: string[], io: CliIo): Promise<number> {
  try {
    const [command, ...rest] = argv;
    if (command === undefined || command === "--help" || command === "-h") {
      (command === undefined ? io.err : io.out)(USAGE);
      return command === undefined ? EXIT.couldNotRun : EXIT.passed;
    }
    if (command === "preflight") {
      parseArgs({ args: rest, options: {}, strict: true });
      const settings = resolveSettings(io.cwd, { env: io.env });
      await using _lock = await takeGameLock(settings.install, {
        what: "preflight",
        settings: settings.lock,
        env: io.env,
        cwd: io.cwd,
        log: io.err,
      });
      const result = preflight(settings, { cwd: io.cwd });
      (result.refusals.length ? io.err : io.out)(formatPreflight(result));
      return result.refusals.length ? EXIT.couldNotRun : EXIT.passed;
    }
    if (command === "run") {
      const { values } = parseArgs({ args: rest, options: { tier: { type: "string" }, only: { type: "string", multiple: true } }, strict: true });
      if (values.tier === undefined) {
        throw new CouldNotRun(values.only ? `--only needs --tier: x4-mod-runner run --tier <name> --only <ids>` : `run needs a tier: x4-mod-runner run --tier <name>`);
      }
      // Test ids never hold a comma, so `--only a,b` and `--only a --only b` both select a and b.
      const only = values.only?.flatMap((ids) => ids.split(",")).map((id) => id.trim());
      const settings = resolveSettings(io.cwd, { env: io.env });
      return await tierRun(settings, { name: values.tier, ...(only && { only }) }, { cwd: io.cwd, env: io.env, out: io.out, log: io.err });
    }
    if (command === "manual") {
      const { values } = parseArgs({ args: rest, options: { json: { type: "boolean" } }, strict: true });
      const settings = resolveSettings(io.cwd, { env: io.env });
      return await manualRun(settings, { cwd: io.cwd, env: io.env, out: io.out, log: io.err, json: values.json ?? false });
    }
    if (command === "attach") {
      const { values, positionals } = parseArgs({
        args: rest,
        options: { result: { type: "string" }, note: { type: "string" } },
        allowPositionals: true,
        strict: true,
      });
      const [runId, ...extra] = positionals;
      if (runId === undefined || extra.length) throw new CouldNotRun(`attach needs a run id: x4-mod-runner attach <run-id> --result pass|fail [--note <text>]`);
      if (values.result !== "pass" && values.result !== "fail") throw new CouldNotRun(`--result takes pass or fail, not ${JSON.stringify(values.result ?? "")}`);
      const archive = resolveRunArchive(io.cwd, { env: io.env });
      const folder = attachHumanResult(archive, runId, { result: values.result, ...(values.note !== undefined && { note: values.note }) });
      io.out(`Attached ${values.result} to the run record ${folder}`);
      return EXIT.passed;
    }
    if (command === "clean") {
      parseArgs({ args: rest, options: {}, strict: true });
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
    if (command === "lock") {
      parseArgs({ args: rest, options: {}, strict: true });
      const settings = resolveSettings(io.cwd, { env: io.env });
      io.out(describeGameLock(settings.install, settings.lock));
      return EXIT.passed;
    }
    throw new CouldNotRun(`Unknown command: ${command}\n\n${USAGE}`);
  } catch (error) {
    // Whatever stops a command before its run is "couldn't run", never "failed".
    const expected = error instanceof CouldNotRun || (error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS");
    io.err(`x4-mod-runner: ${expected ? (error as Error).message : ((error as Error).stack ?? String(error))}`);
    return EXIT.couldNotRun;
  }
}
