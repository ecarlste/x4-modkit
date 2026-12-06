import { parseArgs } from "node:util";
import { CouldNotRun, EXIT } from "./exit-codes.ts";
import { describeGameLock, takeGameLock } from "./game-lock.ts";
import { manualRun } from "./manual.ts";
import { formatPreflight, preflight } from "./preflight.ts";
import { resolveSettings } from "./settings.ts";

export type CliIo = {
  cwd: string;
  env: Record<string, string | undefined>;
  out: (text: string) => void;
  err: (text: string) => void;
};

const USAGE = `Usage: x4-mod-runner <command>

Commands:
  preflight   Take the game lock, check whether a run could start, and report the install, profile and any leftover deploy.
  manual [--json]
              Take the game lock, deploy the mod and launch the game in the test profile without the harness;
              when you quit, clean up, check the log and leave a run record. --json prints the record's summary.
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
    if (command === "manual") {
      const { values } = parseArgs({ args: rest, options: { json: { type: "boolean" } }, strict: true });
      const settings = resolveSettings(io.cwd, { env: io.env });
      return await manualRun(settings, { cwd: io.cwd, env: io.env, out: io.out, log: io.err, json: values.json ?? false });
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
