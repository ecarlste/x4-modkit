import { readFileSync } from "node:fs";
import { z } from "zod";
import { isNotFound } from "./catalog.ts";
import { ModkitError } from "./errors.ts";
import { toGamePath } from "./game-path.ts";
import { jsonSchemaOf, type SameType } from "./json-schema.ts";
import { stripLogPrefix } from "./log.ts";

/** The allowlist file looked for at the mod repo's root. */
export const ALLOWLIST_FILE = "x4-allowlist.json";

/** The op outcomes an allowlist entry may accept. `text-replace`, `bad-pos` and `unread` never can be. */
export type AllowableOpOutcome = "no-match" | "multi-match" | "orphan";

/**
 * Accepts every op in one diff file with the same `sel` (compared after
 * trimming) and outcome. `layer` is a content id; `file` is the diff's game
 * path within that layer, including any `extensions/<folder>/` prefix. An
 * `orphan` matcher has no `sel`: it covers the whole file.
 */
export type OpMatcher =
  | { layer: string; file: string; sel: string; outcome: "no-match" | "multi-match" }
  | { layer: string; file: string; outcome: "orphan" };

/**
 * Accepts every debug-log line whose text (the line with its
 * `[channel] time ` prefix stripped) the regex `match` finds a match in,
 * whatever its level. `example` is a real line `match` must match (checked
 * when the allowlist loads); a timestamp prefix on it is stripped first. A
 * log entry is never stale, only unused.
 */
export type LogMatcher = { match: string; example: string };

/** What every entry carries beside its matcher. */
export type AllowlistEnvelope = {
  /** Why the exception is accepted. Required and non-empty. */
  reason: string;
  /** A URL to the issue that will remove the entry; its presence marks the entry as temporary. */
  issue?: string;
};

/**
 * Exactly one matcher per entry. More matcher kinds (`log`, `ref`, `def`)
 * join this union; each check reads only the kinds it judges.
 */
export type AllowlistMatcher = { op: OpMatcher } | { log: LogMatcher };

export type AllowlistEntry = AllowlistEnvelope & AllowlistMatcher;

/** A loaded allowlist. Entries keep their file order; an entry's index is its identity in reports. */
export type Allowlist = { entries: AllowlistEntry[] };

const nonEmpty = z.string().min(1);

const opMatcher = z.discriminatedUnion("outcome", [
  z.strictObject({
    layer: nonEmpty,
    file: nonEmpty,
    sel: nonEmpty.refine((s) => s.trim() !== "", "sel must not be blank"),
    outcome: z.enum(["no-match", "multi-match"]),
  }),
  z.strictObject({ layer: nonEmpty, file: nonEmpty, outcome: z.literal("orphan") }),
]);
const _opMatcher: SameType<z.infer<typeof opMatcher>, OpMatcher> = true;

const logMatcher = z
  .strictObject({
    match: nonEmpty.describe("A JavaScript regex, tested against the line with its [channel] time prefix stripped."),
    example: nonEmpty.describe("A real log line the regex must match."),
  })
  .check((ctx) => {
    let regex: RegExp;
    try {
      regex = new RegExp(ctx.value.match);
    } catch (error) {
      ctx.issues.push({ code: "custom", input: ctx.value.match, path: ["match"], message: `not a valid regex: ${(error as Error).message}` });
      return;
    }
    if (!regex.test(stripLogPrefix(ctx.value.example))) {
      ctx.issues.push({ code: "custom", input: ctx.value.example, path: ["example"], message: "match does not match example" });
    }
  });
const _logMatcher: SameType<z.infer<typeof logMatcher>, LogMatcher> = true;

const envelope = {
  reason: nonEmpty.refine((s) => s.trim() !== "", "reason must not be blank").describe("Why this exception is accepted."),
  issue: z
    .url({ protocol: /^https?$/ })
    .optional()
    .describe("The issue that will remove this entry; its presence marks the entry as temporary."),
};
const _envelope: SameType<z.infer<z.ZodObject<typeof envelope>>, AllowlistEnvelope> = true;

/** The matcher kinds, by key. Add a kind here and to {@link AllowlistMatcher}. */
const matchers = { op: opMatcher, log: logMatcher };
const MATCHER_KEYS = Object.keys(matchers);

const entry = z
  .strictObject({ ...envelope, ...Object.fromEntries(MATCHER_KEYS.map((k) => [k, matchers[k as keyof typeof matchers].optional()])) })
  .check((ctx) => {
    const present = MATCHER_KEYS.filter((k) => (ctx.value as Record<string, unknown>)[k] !== undefined);
    if (present.length !== 1) {
      ctx.issues.push({
        code: "custom",
        input: ctx.value,
        message: `an entry needs exactly one matcher (${MATCHER_KEYS.join(", ")}), found ${present.length}`,
      });
    }
  })
  .meta({ oneOf: MATCHER_KEYS.map((k) => ({ required: [k] })) });

const allowlistFile = z
  .strictObject({
    $schema: z.string().optional(),
    entries: z.array(entry).default([]),
  })
  .meta({ title: "x4-modkit allowlist", description: `The ${ALLOWLIST_FILE} at a mod repo's root.` });

/** The published JSON Schema of the allowlist file. Contract. */
export const ALLOWLIST_SCHEMA: Record<string, unknown> = jsonSchemaOf(allowlistFile, "input");

/**
 * Loads and lints an allowlist file: its schema, a non-empty `reason` on
 * every entry, an `issue` that is a URL. A missing file is an empty
 * allowlist. Throws `allowlist-invalid` with every problem found.
 */
export function loadAllowlist(path: string): Allowlist {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if (isNotFound(error)) return { entries: [] };
    throw error;
  }
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^﻿/, ""));
  } catch (error) {
    throw invalid(path, [{ at: [], message: `not valid JSON: ${(error as Error).message}` }]);
  }
  const parsed = allowlistFile.safeParse(json);
  if (!parsed.success) {
    throw invalid(
      path,
      parsed.error.issues.map((i) => ({
        at: i.path.map((p) => (typeof p === "number" ? p : String(p))),
        message: i.message,
      })),
    );
  }
  return { entries: parsed.data.entries as AllowlistEntry[] };
}

function invalid(path: string, problems: ModkitError<"allowlist-invalid">["details"]["problems"]) {
  return new ModkitError(
    "allowlist-invalid",
    { path, problems },
    `${path} is not a valid allowlist:\n${problems.map((p) => `  ${p.at.join(".") || "(file)"}: ${p.message}`).join("\n")}`,
  );
}

/** Whether an op matcher accepts an outcome of `kind` for the op `sel` in `layer`'s diff at `file`. Internal. */
export function opMatches(
  matcher: OpMatcher,
  outcome: { kind: string; sel: string; at: { layer: string; gamePath: string } },
): boolean {
  if (matcher.layer !== outcome.at.layer || matcher.outcome !== outcome.kind) return false;
  if (toGamePath(matcher.file) !== toGamePath(outcome.at.gamePath)) return false;
  return matcher.outcome === "orphan" || matcher.sel.trim() === outcome.sel.trim();
}

/** A log matcher as a regex. Internal. */
export function logRegex(matcher: LogMatcher): RegExp {
  return new RegExp(matcher.match);
}
