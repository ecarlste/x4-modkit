// x4-mod-runner's contract lockfiles (ADR 0004, contract item 5), under `contract/runner/`:
// the CLI, the --json summary schema, the game lock protocol, the harness interface, the
// tests.xml XSD and the log grammar. The runner is a CLI with no library exports, so this
// reads its tables from source and its shipped files from the package folder.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMMANDS, type CommandSpec } from "../../packages/runner/src/commands.ts";
import { EXIT } from "../../packages/runner/src/exit-codes.ts";
import {
  GAME_LOCK_DEFAULTS,
  GAME_LOCK_FILE,
  GAME_LOCK_HEARTBEAT_SECONDS,
  GAME_LOCK_KEYS,
  GAME_LOCK_TICKET_DIGITS,
  GAME_LOCK_TOKEN_ENV,
  GAME_QUEUE_FOLDER,
} from "../../packages/runner/src/game-lock.ts";
import { HARNESS_CUES, HARNESS_MD, LOG_GRAMMAR, LOG_RESULTS } from "../../packages/runner/src/harness.ts";
import type { Lockfiles, RunnerCliSnapshot } from "./classify.ts";

const RUNNER = "packages/runner";

/** Every runner lockfile, by path under `contract/`. */
export function runnerSurface(root: string): Lockfiles {
  const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
  const shipped = (path: string) => readFileSync(join(root, RUNNER, path), "utf8").replaceAll("\r\n", "\n");
  return new Map([
    ["runner/cli.json", json(cliSnapshot(root))],
    ["runner/game-lock.json", json(gameLockSnapshot())],
    ["runner/harness.json", json(harnessSnapshot(root))],
    ["runner/log-grammar.json", json({ lines: LOG_GRAMMAR, results: LOG_RESULTS })],
    ["runner/run-summary.schema.json", shipped("schemas/run-summary.schema.json")],
    ["runner/tests.xsd", shipped("schemas/tests.xsd")],
  ]);
}

/** The bin, each command with its positionals and flags, and each exit code by meaning. */
export function cliSnapshot(root: string): RunnerCliSnapshot {
  const { bin } = JSON.parse(readFileSync(join(root, RUNNER, "package.json"), "utf8")) as { bin: Record<string, string> };
  return {
    bin: Object.keys(bin)[0]!,
    commands: Object.entries(COMMANDS as Record<string, CommandSpec>).map(([name, spec]) => ({
      name,
      positionals: [...spec.positionals],
      options: Object.entries(spec.flags).map(([flag, f]) => ({
        name: flag,
        type: f.type,
        ...(f.multiple && { multiple: true }),
        ...(f.required && { required: true }),
        ...(f.values && { values: [...f.values] }),
      })),
    })),
    exitCodes: Object.fromEntries(Object.entries(EXIT).map(([meaning, code]) => [String(code), meaning])),
  };
}

/** pirates' protocol as other tools sharing an install see it. */
export function gameLockSnapshot() {
  return {
    lockFile: GAME_LOCK_FILE,
    queueFolder: GAME_QUEUE_FOLDER,
    ticketDigits: GAME_LOCK_TICKET_DIGITS,
    keys: GAME_LOCK_KEYS,
    heartbeatSeconds: GAME_LOCK_HEARTBEAT_SECONDS,
    tokenEnv: GAME_LOCK_TOKEN_ENV,
    defaults: { X4_GAME_LOCK_WAIT: "none", X4_GAME_LOCK_STALE: GAME_LOCK_DEFAULTS.stale, X4_GAME_LOCK_POLL: GAME_LOCK_DEFAULTS.poll },
  };
}

/**
 * The harness's names as the shipped files hold them: the extension id from
 * its `content.xml`, the MD script name and each contract cue found in its MD.
 * A cue renamed in the MD drops out, so the gate sees it removed.
 */
export function harnessSnapshot(root: string) {
  const folder = join(root, RUNNER, "harness/x4modkit_harness");
  const content = readFileSync(join(folder, "content.xml"), "utf8");
  const md = readFileSync(join(folder, HARNESS_MD), "utf8");
  return {
    extensionId: /<content\s[^>]*\bid="([^"]+)"/.exec(content)?.[1],
    mdScript: /<mdscript\s[^>]*\bname="([^"]+)"/.exec(md)?.[1],
    cues: HARNESS_CUES.filter((cue) => new RegExp(`<cue name="${cue}"[\\s>]`).test(md)),
  };
}
