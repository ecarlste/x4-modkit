import { parseArgs } from "node:util";
import { CouldNotRun, EXIT } from "./exit-codes.ts";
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
  preflight   Check whether a run could start, and report the install, profile and any leftover deploy.

Exit codes: 0 passed, 1 tests or the log failed, 2 couldn't run.`;

/** Runs one CLI invocation and returns its exit code. */
export function main(argv: string[], io: CliIo): number {
  try {
    const [command, ...rest] = argv;
    if (command === undefined || command === "--help" || command === "-h") {
      (command === undefined ? io.err : io.out)(USAGE);
      return command === undefined ? EXIT.couldNotRun : EXIT.passed;
    }
    if (command === "preflight") {
      parseArgs({ args: rest, options: {}, strict: true });
      const result = preflight(resolveSettings(io.cwd, { env: io.env }), { cwd: io.cwd });
      (result.refusals.length ? io.err : io.out)(formatPreflight(result));
      return result.refusals.length ? EXIT.couldNotRun : EXIT.passed;
    }
    throw new CouldNotRun(`Unknown command: ${command}\n\n${USAGE}`);
  } catch (error) {
    // Whatever stops a command before its run is "couldn't run", never "failed".
    const expected = error instanceof CouldNotRun || (error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS");
    io.err(`x4-mod-runner: ${expected ? (error as Error).message : ((error as Error).stack ?? String(error))}`);
    return EXIT.couldNotRun;
  }
}
