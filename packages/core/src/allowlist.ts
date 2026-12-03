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
 * Accepts a `shadowed` definition in `layer` that differs from the winner:
 * every losing copy of that `kind` (`macro`, `ware`, `aiscript`, `text`…)
 * and `id` there. A text id is `{page,t}`; spaces in it are ignored.
 */
export type DefMatcher = { layer: string; kind: string; id: string };

/**
 * Accepts a dangling reference: every reference from `layer` to that `kind`
 * (`macro`, `ware`, `md-cue`, `text`…) and `id`, in every language for text.
 * A text id is `{page,t}`; spaces in it are ignored.
 */
export type RefMatcher = { layer: string; kind: string; id: string };

/**
 * Accepts every debug-log line whose text (the line with its
 * `[channel] time ` prefix stripped) the regex `match` finds a match in,
 * whatever its level. `example` is a real line `match` must match (checked
 * when the allowlist loads); a timestamp prefix on it is stripped first. A
 * log entry is never stale, only unused.
 */
export type LogMatcher = { match: string; example: string };

/**
 * Where an entry applies. Every given condition must hold in a run for the
 * entry to be active there; outside its `when` an entry is inactive: it
 * allows nothing and can't go stale.
 */
export type AllowlistWhen = {
  /**
   * A game-version range checked against `version.dat`. Versions are dotted
   * (`8.00`) or as in `version.dat` (`800`). Comparators (`<`, `<=`, `>`,
   * `>=`, `=` or none) joined by spaces must all hold; `||` separates
   * alternatives: `>=7.60 <9.00`, `<=7.60 || >=8.00`.
   */
  version?: string;
  /** Content ids that must all be in the run's stack. */
  layers?: string[];
  /** Opaque labels that must all be among the caller's `labels`. */
  labels?: string[];
};

/** What every entry carries beside its matcher. */
export type AllowlistEnvelope = {
  /** Why the exception is accepted. Required and non-empty. */
  reason: string;
  /** A URL to the issue that will remove the entry; its presence marks the entry as temporary. */
  issue?: string;
  /** Where the entry applies. Absent: everywhere. */
  when?: AllowlistWhen;
};

/**
 * Exactly one matcher per entry: `op`, `log`, `def` or `ref`. More matcher kinds
 * join this union; each check reads only the kinds it judges.
 */
export type AllowlistMatcher = { op: OpMatcher } | { log: LogMatcher } | { def: DefMatcher } | { ref: RefMatcher };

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

const defMatcher = z.strictObject({
  layer: nonEmpty.describe("The content id of the layer holding the losing copy."),
  kind: nonEmpty.describe("The id kind: macro, component, ware, faction, loadout, job, aiscript or text."),
  id: nonEmpty.describe("The id; for text, {page,t}."),
});
const _defMatcher: SameType<z.infer<typeof defMatcher>, DefMatcher> = true;

const refMatcher = z.strictObject({
  layer: nonEmpty.describe("The content id of the layer the reference is in (by provenance)."),
  kind: nonEmpty.describe("The id kind: macro, component, ware, faction, loadout, job, md-script, md-cue, aiscript or text."),
  id: nonEmpty.describe("The id; for text, {page,t}. Covers every language."),
});
const _refMatcher: SameType<z.infer<typeof refMatcher>, RefMatcher> = true;

const envelope = {
  reason: nonEmpty.refine((s) => s.trim() !== "", "reason must not be blank").describe("Why this exception is accepted."),
  issue: z
    .url({ protocol: /^https?$/ })
    .optional()
    .describe("The issue that will remove this entry; its presence marks the entry as temporary."),
  when: z
    .strictObject({
      version: z
        .string()
        .refine((s) => parseVersionRange(s) !== undefined, "version must be a range such as \">=7.60 <9.00\" or \"<=7.60 || >=8.00\"")
        .optional()
        .describe("A game-version range against version.dat: comparators (<, <=, >, >=, =) joined by spaces, || between alternatives. Versions dotted (8.00) or plain (800)."),
      layers: z.array(nonEmpty).optional().describe("Content ids that must all be in the stack."),
      labels: z.array(nonEmpty).optional().describe("Opaque labels that must all be among the caller's labels."),
    })
    .optional()
    .describe("Where the entry applies; outside it the entry is inactive: it allows nothing and can't go stale."),
};
const _envelope: SameType<z.infer<z.ZodObject<typeof envelope>>, AllowlistEnvelope> = true;

/** The matcher kinds, by key. Add a kind here and to {@link AllowlistMatcher}. */
const matchers = { op: opMatcher, log: logMatcher, def: defMatcher, ref: refMatcher };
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

/** What an entry's `when` is checked against in one run. Internal. */
export type WhenContext = { gameVersion: string; layers: readonly string[]; labels: readonly string[] };

/** Whether an entry is active in a run: every condition of its `when` holds. Internal. */
export function isActive(entry: AllowlistEnvelope, context: WhenContext): boolean {
  const when = entry.when;
  if (!when) return true;
  if (when.layers && !when.layers.every((l) => context.layers.includes(l))) return false;
  if (when.labels && !when.labels.every((l) => context.labels.includes(l))) return false;
  if (when.version !== undefined) {
    const range = parseVersionRange(when.version);
    const version = parseVersion(context.gameVersion.trim());
    if (!range || version === undefined) return false;
    if (!range.some((all) => all.every(({ op, value }) => compare(op, version, value)))) return false;
  }
  return true;
}

type Comparator = { op: "<" | "<=" | ">" | ">=" | "="; value: number };

/** A range as alternatives of comparators that must all hold; undefined if it doesn't parse. */
function parseVersionRange(text: string): Comparator[][] | undefined {
  const parsed: Comparator[][] = [];
  for (const alternative of text.split("||")) {
    const alt = alternative.trim().replace(/(>=|<=|>|<|=)\s+/g, "$1");
    if (alt === "") return undefined;
    const all: Comparator[] = [];
    for (const token of alt.split(/\s+/)) {
      const m = /^(>=|<=|>|<|=)?(.*)$/.exec(token)!;
      const value = parseVersion(m[2]!);
      if (value === undefined) return undefined;
      all.push({ op: (m[1] ?? "=") as Comparator["op"], value });
    }
    parsed.push(all);
  }
  return parsed;
}

/** `8.00`, `8.0` → 800; `800` (as in version.dat) → 800; `9` → 900. */
function parseVersion(text: string): number | undefined {
  const dotted = /^(\d+)\.(\d{1,2})$/.exec(text);
  if (dotted) return Number(dotted[1]) * 100 + Number(dotted[2]!.padEnd(2, "0"));
  if (!/^\d+$/.test(text)) return undefined;
  const n = Number(text);
  return n < 100 ? n * 100 : n;
}

function compare(op: Comparator["op"], a: number, b: number): boolean {
  switch (op) {
    case "<":
      return a < b;
    case "<=":
      return a <= b;
    case ">":
      return a > b;
    case ">=":
      return a >= b;
    case "=":
      return a === b;
  }
}

/** Whether a def matcher accepts a `shadowed` outcome: same layer, kind and id. Internal. */
export function defMatches(
  matcher: DefMatcher,
  outcome: { at: { layer: string }; definition?: { kind: string; id: string } },
): boolean {
  const d = outcome.definition;
  if (!d || matcher.layer !== outcome.at.layer || matcher.kind !== d.kind) return false;
  return sameId(d.kind, matcher.id, d.id);
}

/** Whether a ref matcher accepts a reference: same layer (by provenance), kind and id. Internal. */
export function refMatches(matcher: RefMatcher, reference: { kind: string; id: string; at: { layer: string } }): boolean {
  return matcher.layer === reference.at.layer && matcher.kind === reference.kind && sameId(reference.kind, matcher.id, reference.id);
}

/** Ids compare exactly, except that spaces in a text id `{page,t}` are ignored. */
function sameId(kind: string, a: string, b: string): boolean {
  return kind === "text" ? a.replace(/\s+/g, "") === b.replace(/\s+/g, "") : a === b;
}
