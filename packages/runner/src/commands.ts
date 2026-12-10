// The CLI's commands and flags, as callers type them. Contract (ADR 0004): `contract/runner/cli.json`
// snapshots this table, and cli.ts parses every command line through it.
import { parseArgs } from "node:util";

/** A flag. `required` and `values` are checked by the command, with its own message. */
export type FlagSpec = { type: "boolean" | "string"; multiple?: true; required?: true; values?: readonly string[] };

/** A command's positionals (by name, for messages) and its flags. */
export type CommandSpec = { positionals: readonly string[]; flags: Readonly<Record<string, FlagSpec>> };

/** The flags of an in-game run (`run`, `manual`): the layers it judges besides the mod and its test extension, and its output. */
const IN_GAME_FLAGS = {
  judge: { type: "string", multiple: true },
  json: { type: "boolean" },
  junit: { type: "string" },
  markdown: { type: "string" },
} as const satisfies Record<string, FlagSpec>;

export const COMMANDS = {
  preflight: { positionals: [], flags: {} },
  run: { positionals: [], flags: { tier: { type: "string", required: true }, only: { type: "string", multiple: true }, ...IN_GAME_FLAGS } },
  manual: { positionals: [], flags: IN_GAME_FLAGS },
  attach: { positionals: ["run-id"], flags: { result: { type: "string", required: true, values: ["pass", "fail"] }, note: { type: "string" } } },
  clean: { positionals: [], flags: {} },
  lock: { positionals: [], flags: {} },
} as const satisfies Record<string, CommandSpec>;

export type CommandName = keyof typeof COMMANDS;

export function isCommand(name: string): name is CommandName {
  return Object.hasOwn(COMMANDS, name);
}

/** What a command line holds: each flag given, by its type, and the positionals. */
export type ParsedCommand = { values: Record<string, string | boolean | (string | boolean)[] | undefined>; positionals: string[] };

/** Parses a command's arguments strictly by its table entry. Throws `ERR_PARSE_ARGS_*` for an unknown flag. */
export function parseCommand(command: CommandName, args: string[]): ParsedCommand {
  const spec: CommandSpec = COMMANDS[command];
  const options = Object.fromEntries(Object.entries(spec.flags).map(([name, flag]) => [name, { type: flag.type, multiple: flag.multiple ?? false }]));
  return parseArgs({ args, options, allowPositionals: spec.positionals.length > 0, strict: true });
}
