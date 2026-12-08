import { readFileSync } from "node:fs";
import { isNotFound } from "./catalog.ts";
import { ModkitError } from "./errors.ts";
import { toGamePath } from "./game-path.ts";
import { stripLogPrefix } from "./log.ts";
import type { FileProblem, IfProblem } from "./report.ts";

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
 * Accepts one strict `if` `problem` (`never-runs`, `ambiguous-if`,
 * `guarded-add`) for every op in one diff file with the same `sel` (compared
 * after trimming): an `if` finding. `layer` and `file` are as for an
 * {@link OpMatcher}. Judged only with strict `if` on.
 */
export type IfMatcher = { layer: string; file: string; sel: string; problem: IfProblem };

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
 * Accepts one `problem` the layer-files check finds in `layer`'s shipped
 * file at `file` (a game path; `content.xml` for the layer's own). An encoding
 * or parse problem (`not-utf8`, `not-well-formed`) can never be allowed: an
 * entry naming one is an allowlist error.
 */
export type FileMatcher = { layer: string; file: string; problem: FileProblem };

/** The file problems no allowlist entry may name: a file the game can't read. */
export const UNALLOWABLE_FILE_PROBLEMS: readonly FileProblem[] = ["not-utf8", "not-well-formed"];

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
 * Exactly one matcher per entry: `op`, `if`, `log`, `def`, `ref` or `file`.
 * More matcher kinds join this union; each check reads only the kinds it judges.
 */
export type AllowlistMatcher =
  | { op: OpMatcher }
  | { if: IfMatcher }
  | { log: LogMatcher }
  | { def: DefMatcher }
  | { ref: RefMatcher }
  | { file: FileMatcher };

export type AllowlistEntry = AllowlistEnvelope & AllowlistMatcher;

/** Whether an entry's matcher is of kind `key` (`op`, `if`, `log`, `def`, `ref`, `file`). Internal. */
export function hasMatcher<K extends KeysOf<AllowlistMatcher>>(
  entry: AllowlistEntry,
  key: K,
): entry is AllowlistEnvelope & Extract<AllowlistMatcher, Record<K, unknown>> {
  return key in entry;
}

type KeysOf<U> = U extends unknown ? keyof U : never;

/**
 * A loaded allowlist. Entries keep their file order; an entry's index is its
 * identity in reports. `strictIf` turns on strict `if` for the patch check
 * unless a call says otherwise.
 */
export type Allowlist = { entries: AllowlistEntry[]; strictIf?: boolean };

// --- Validation: hand-written, as core has no schema library at runtime (scripts/schemas.ts generates the JSON Schema) ---

type Problem = { at: (string | number)[]; message: string };
type Path = (string | number)[];
type Json = Record<string, unknown>;

/** A field check: pushes any problem at `at` and says whether the value is valid. */
type Check = (value: unknown, at: Path, problems: Problem[]) => boolean;

/** The matcher kinds, by key. Add a kind here and to {@link AllowlistMatcher}. */
const MATCHERS: Record<string, Check> = {
  op: object(validateOpMatcher),
  if: object((matcher, at, problems) =>
    fields(matcher, at, problems, { layer: nonEmpty, file: nonEmpty, sel: nonBlankSel, problem: nonEmpty }),
  ),
  log: object(validateLogMatcher),
  def: object((def, at, problems) => fields(def, at, problems, { layer: nonEmpty, kind: nonEmpty, id: nonEmpty })),
  ref: object((ref, at, problems) => fields(ref, at, problems, { layer: nonEmpty, kind: nonEmpty, id: nonEmpty })),
  file: object((file, at, problems) =>
    fields(file, at, problems, {
      layer: nonEmpty,
      file: nonEmpty,
      problem: (value, a, p) =>
        nonEmpty(value, a, p) &&
        (!UNALLOWABLE_FILE_PROBLEMS.includes(value as string) || fail(a, p, `${value as string} can't be allowlisted: fix the file`)),
    }),
  ),
};
const MATCHER_KEYS = Object.keys(MATCHERS);

/** Checks a parsed allowlist file, pushing every problem; returns the allowlist (meaningful only without problems). */
function validateAllowlist(json: unknown, problems: Problem[]): Allowlist {
  if (!isObject(json)) return (fail([], problems, "expected an object"), { entries: [] });
  fields(json, [], problems, {
    $schema: optional(string),
    strictIf: optional(boolean),
    entries: optional(arrayOf(object(validateEntry))),
  });
  const entries = (Array.isArray(json.entries) ? json.entries : []) as AllowlistEntry[];
  return typeof json.strictIf === "boolean" ? { entries, strictIf: json.strictIf } : { entries };
}

function validateEntry(entry: Json, at: Path, problems: Problem[]): void {
  fields(entry, at, problems, {
    reason: (value, a, p) => nonEmpty(value, a, p) && notBlank(value as string, a, p, "reason"),
    issue: optional(httpUrl),
    when: optional(object(validateWhen)),
    ...Object.fromEntries(MATCHER_KEYS.map((k) => [k, optional(MATCHERS[k]!)])),
  });
  const present = MATCHER_KEYS.filter((k) => entry[k] !== undefined);
  if (present.length !== 1) {
    fail(at, problems, `an entry needs exactly one matcher (${MATCHER_KEYS.join(", ")}), found ${present.length}`);
  }
}

function validateWhen(when: Json, at: Path, problems: Problem[]): void {
  fields(when, at, problems, {
    version: optional(
      (value, a, p) =>
        string(value, a, p) &&
        (parseVersionRange(value as string) !== undefined ||
          fail(a, p, 'version must be a range such as ">=7.60 <9.00" or "<=7.60 || >=8.00"')),
    ),
    layers: optional(arrayOf(nonEmpty)),
    labels: optional(arrayOf(nonEmpty)),
  });
}

function validateOpMatcher(op: Json, at: Path, problems: Problem[]): void {
  if (op.outcome === "orphan") {
    fields(op, at, problems, { layer: nonEmpty, file: nonEmpty, outcome: string });
  } else if (op.outcome === "no-match" || op.outcome === "multi-match") {
    fields(op, at, problems, { layer: nonEmpty, file: nonEmpty, sel: nonBlankSel, outcome: string });
  } else {
    fail([...at, "outcome"], problems, 'outcome must be "no-match", "multi-match" or "orphan"');
  }
}

function nonBlankSel(value: unknown, at: Path, problems: Problem[]): boolean {
  return nonEmpty(value, at, problems) && notBlank(value as string, at, problems, "sel");
}

function validateLogMatcher(log: Json, at: Path, problems: Problem[]): void {
  if (!fields(log, at, problems, { match: nonEmpty, example: nonEmpty })) return;
  let regex: RegExp;
  try {
    regex = new RegExp(log.match as string);
  } catch (error) {
    fail([...at, "match"], problems, `not a valid regex: ${(error as Error).message}`);
    return;
  }
  if (!regex.test(stripLogPrefix(log.example as string))) fail([...at, "example"], problems, "match does not match example");
}

/** Checks a strict object's fields; an unknown key is a problem at the object. Returns whether all are valid. */
function fields(value: Json, at: Path, problems: Problem[], checks: Record<string, Check>): boolean {
  const before = problems.length;
  const unknown = Object.keys(value).filter((k) => !Object.hasOwn(checks, k));
  if (unknown.length > 0) fail(at, problems, `unknown field(s): ${unknown.join(", ")}`);
  for (const [key, check] of Object.entries(checks)) check(value[key], [...at, key], problems);
  return problems.length === before;
}

function optional(check: Check): Check {
  return (value, at, problems) => value === undefined || check(value, at, problems);
}

function object(validate: (value: Json, at: Path, problems: Problem[]) => void): Check {
  return (value, at, problems) => {
    if (!isObject(value)) return fail(at, problems, value === undefined ? "required" : "expected an object");
    const before = problems.length;
    validate(value, at, problems);
    return problems.length === before;
  };
}

function arrayOf(check: Check): Check {
  return (value, at, problems) => {
    if (!Array.isArray(value)) return fail(at, problems, "expected an array");
    return value.map((v, i) => check(v, [...at, i], problems)).every(Boolean);
  };
}

function string(value: unknown, at: Path, problems: Problem[]): boolean {
  return typeof value === "string" || fail(at, problems, value === undefined ? "required" : "expected a string");
}

function boolean(value: unknown, at: Path, problems: Problem[]): boolean {
  return typeof value === "boolean" || fail(at, problems, "expected a boolean");
}

function nonEmpty(value: unknown, at: Path, problems: Problem[]): boolean {
  return string(value, at, problems) && (value !== "" || fail(at, problems, "must not be empty"));
}

function notBlank(value: string, at: Path, problems: Problem[], name: string): boolean {
  return value.trim() !== "" || fail(at, problems, `${name} must not be blank`);
}

function httpUrl(value: unknown, at: Path, problems: Problem[]): boolean {
  if (!string(value, at, problems)) return false;
  const url = URL.parse(value as string);
  return (url !== null && (url.protocol === "http:" || url.protocol === "https:")) || fail(at, problems, "expected an http(s) URL");
}

function fail(at: Path, problems: Problem[], message: string): false {
  problems.push({ at, message });
  return false;
}

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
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
  const problems: Problem[] = [];
  const allowlist = validateAllowlist(json, problems);
  if (problems.length > 0) throw invalid(path, problems);
  return allowlist;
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

/** Whether an if matcher accepts a strict `if` finding: same layer, file (as a game path), trimmed `sel` and problem. Internal. */
export function ifMatches(matcher: IfMatcher, finding: { problem: string; sel: string; at: { layer: string; gamePath: string } }): boolean {
  return (
    matcher.layer === finding.at.layer &&
    matcher.problem === finding.problem &&
    toGamePath(matcher.file) === toGamePath(finding.at.gamePath) &&
    matcher.sel.trim() === finding.sel.trim()
  );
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

/** Whether a file matcher accepts a layer-files problem: same layer, file (as a game path) and problem. Internal. */
export function fileMatches(matcher: FileMatcher, file: { problem: string; at: { layer: string; gamePath: string } }): boolean {
  return matcher.layer === file.at.layer && matcher.problem === file.problem && toGamePath(matcher.file) === toGamePath(file.at.gamePath);
}

/** Ids compare exactly, except that spaces in a text id `{page,t}` are ignored. */
function sameId(kind: string, a: string, b: string): boolean {
  return kind === "text" ? a.replace(/\s+/g, "") === b.replace(/\s+/g, "") : a === b;
}
