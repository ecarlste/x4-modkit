import { readFileSync } from "node:fs";
import { z } from "zod";
import { isActive, type AllowlistEnvelope, type WhenContext } from "./allowlist.ts";
import { MODKIT_ERROR_CODES, type ModkitError } from "./errors.ts";
import { jsonSchemaOf, openEnum, type SameType } from "./json-schema.ts";
import type { LogCheckReport } from "./check-log.ts";
import type { FileRead, KnownLogMessage, LogHeader, LogLine } from "./log.ts";
import { ID_KINDS, type IdKindName } from "./id-kinds.ts";
import type { Reference } from "./id-index.ts";
import type { DiffLint, Location, OpOutcome, OpOutcomeKind } from "./merge/types.ts";
import type { StackSummary } from "./stack.ts";

/** Which check made a report. An open enum. */
export type CheckName = "patches" | "log" | "references" | (string & {});

/** `fail` when any run has an unallowed finding or any op/ref/def entry is stale. Closed. */
export type CheckStatus = "pass" | "fail" | "not-checked";

/**
 * How a check judges a finding: `unallowed` counts against it, `allowed` is
 * accepted by an allowlist entry, `info` is reported but never fails. Closed.
 */
export type Verdict = "unallowed" | "allowed" | "info";

/** Why a finding is `info`. An open enum. `lint`: a lint that never fails the check (`diff.xsd` conformance). */
export type FindingWhy = "not-judged-layer" | "if-false" | "silent" | "identical" | "lint" | (string & {});

/** An allowlist entry, by its index in the file. */
export type EntryRef = { index: number; reason: string; issue?: string };

/**
 * What a finding is about. `kind` is an open enum: more kinds may
 * join this union.
 * - `op`: a diff op's outcome;
 * - `lint`: a diff lint (a relative `if`, `diff.xsd` conformance). Never allowlistable.
 * - `log`: a debug-log line;
 * - `reference`: a dangling reference: an id of kind `idKind` that nothing in
 *   the stack defines. For a kind defined per language (text), `languages`
 *   names the judged languages it dangles in.
 */
export type FindingSubject =
  | { kind: "op"; outcome: OpOutcome }
  | { kind: "lint"; lint: DiffLint }
  | { kind: "log"; line: LogLine }
  | { kind: "reference"; reference: Reference; idKind: IdKindName; languages?: string[] };

export type Finding = {
  verdict: Verdict;
  subject: FindingSubject;
  /** The entry that allowed it, for `allowed`. */
  entry?: EntryRef;
  /** Why it is `info`. */
  why?: FindingWhy;
  /** The ids of the runs that hit it. */
  runs: string[];
};

/** One merge or read the check judged: `"default"`, `"order-2"`… with its load order. */
export type CheckRun = { id: string; order: string[] };

/** Why a check is `not-checked`: a `ModkitError` code and details, or `nothing-to-check`. `code` is an open enum. */
export type CheckReason = { code: string; details: Record<string, unknown> };

/** The verdict of one check over one or more runs, with everything it found. Plain JSON. */
export type CheckReport = {
  check: CheckName;
  status: CheckStatus;
  /** Set exactly when `status` is `not-checked`. */
  reason?: CheckReason;
  modkit: { version: string };
  /** The stack the check used; absent when it failed before one was resolved. */
  stack?: StackSummary;
  runs: CheckRun[];
  /** Flat, deduplicated by (subject identity, verdict). */
  findings: Finding[];
  entries: { stale: EntryRef[]; unused: EntryRef[]; inactive: EntryRef[] };
  counts: { unallowed: number; allowed: number; info: number; stale: number; unused: number; inactive: number };
};

const modkitVersion = (
  JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }
).version;

// --- JSON Schema, generated from zod schemas checked against the types above ---

const int = z.number().int();

/** The id kinds known to this version, an open enum. */
const ID_KIND_NAMES = ID_KINDS.map((k) => k.kind);

const location = z.object({ layer: z.string(), source: z.string(), gamePath: z.string(), line: int.optional() });
const _location: SameType<z.infer<typeof location>, Location> = true;

/** The op-outcome kinds known to this version. {@link OpOutcomeKind} is an open enum: a later minor release may add kinds. */
export const OP_OUTCOME_KINDS: readonly OpOutcomeKind[] = [
  "applied",
  "if-false",
  "no-match",
  "multi-match",
  "orphan",
  "text-replace",
  "bad-pos",
  "bad-sel",
  "bad-if",
  "shadowed",
  "unread",
];

const opOutcome = z.object({
  kind: openEnum(OP_OUTCOME_KINDS),
  op: z.enum(["add", "replace", "remove", "append", "file"]),
  sel: z.string(),
  silent: z.boolean(),
  matched: int.optional(),
  at: location,
  target: z.string(),
  opIndex: int,
  definition: z.object({ kind: openEnum(ID_KIND_NAMES), id: z.string(), winner: location, identical: z.boolean() }).optional(),
});
const _opOutcome: SameType<z.infer<typeof opOutcome>, OpOutcome> = true;

const stackSummary = z.object({
  install: z.string(),
  top: z.string(),
  gameVersion: z.string(),
  order: z.array(z.string()),
  orderVerified: z.boolean(),
  preferLooseFiles: z.boolean(),
  layers: z.array(
    z.object({
      id: z.string(),
      version: z.string(),
      folder: z.string(),
      dependencies: z.array(z.object({ id: z.string(), optional: z.boolean() })),
      sources: z.array(z.string()),
    }),
  ),
});
const _stackSummary: SameType<z.infer<typeof stackSummary>, StackSummary> = true;

const entryRefSchema = z.object({ index: int, reason: z.string(), issue: z.string().optional() });
const _entryRef: SameType<z.infer<typeof entryRefSchema>, EntryRef> = true;

const knownLogMessage = z.object({
  kind: openEnum([
    "no-match",
    "multi-match",
    "text-replace",
    "bad-pos",
    "duplicate-md-script",
    "duplicate-definition",
    "duplicate-attention-action",
  ]),
  sel: z.string().optional(),
  file: z.string().optional(),
  pos: z.string().optional(),
  name: z.string().optional(),
  firstFile: z.string().optional(),
  id: z.string().optional(),
});
const _knownLogMessage: SameType<z.infer<typeof knownLogMessage>, KnownLogMessage> = true;

const logLine = z.object({
  line: int,
  channel: z.string(),
  rawChannel: z.string(),
  level: openEnum(["error", "warning", "info"]),
  time: z.number(),
  text: z.string(),
  continuation: z.array(z.string()).optional(),
  known: knownLogMessage.optional(),
  layer: z.string().optional(),
});
const _logLine: SameType<z.infer<typeof logLine>, LogLine> = true;

const DIFF_LINT_KINDS = [
  "relative-if",
  "xsd-unknown-element",
  "xsd-unknown-attribute",
  "xsd-missing-attribute",
  "xsd-invalid-value",
  "xsd-too-many-children",
  "xsd-text",
];

const diffLint = z.object({
  kind: openEnum(DIFF_LINT_KINDS),
  element: z.string(),
  attribute: z.string().optional(),
  value: z.string().optional(),
  op: z.enum(["add", "replace", "remove"]).optional(),
  sel: z.string().optional(),
  opIndex: int.optional(),
  at: location,
  target: z.string(),
  message: z.string(),
});
const _diffLint: SameType<z.infer<typeof diffLint>, DiffLint> = true;

const reference = z.object({
  kind: openEnum(ID_KIND_NAMES),
  id: z.string(),
  at: location,
  path: z.string(),
  attribute: z.string().optional(),
  value: z.string(),
  via: z.enum(["attribute", "expression", "text"]),
  language: z.string().optional(),
});
const _reference: SameType<z.infer<typeof reference>, Reference> = true;

const SUBJECT_KINDS = ["op", "lint", "log", "reference"];
const subject = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("op").meta({ "x-open-enum": SUBJECT_KINDS }), outcome: opOutcome }),
  z.object({ kind: z.literal("lint").meta({ "x-open-enum": SUBJECT_KINDS }), lint: diffLint }),
  z.object({ kind: z.literal("log").meta({ "x-open-enum": SUBJECT_KINDS }), line: logLine }),
  z.object({
    kind: z.literal("reference").meta({ "x-open-enum": SUBJECT_KINDS }),
    reference,
    idKind: openEnum(ID_KIND_NAMES),
    languages: z.array(z.string()).optional(),
  }),
]);

const finding = z.object({
  verdict: z.enum(["unallowed", "allowed", "info"]),
  subject,
  entry: entryRefSchema.optional(),
  why: openEnum(["not-judged-layer", "if-false", "silent", "identical", "lint"]).optional(),
  runs: z.array(z.string()),
});
const _finding: SameType<z.infer<typeof finding>, Finding> = true;

const count = int.nonnegative();
const checkReport = z.object({
  check: openEnum(["patches", "log", "references"]),
  status: z.enum(["pass", "fail", "not-checked"]),
  reason: z.object({ code: openEnum([...MODKIT_ERROR_CODES, "nothing-to-check"]), details: z.record(z.string(), z.unknown()) }).optional(),
  modkit: z.object({ version: z.string() }),
  stack: stackSummary.optional(),
  runs: z.array(z.object({ id: z.string(), order: z.array(z.string()) })),
  findings: z.array(finding),
  entries: z.object({ stale: z.array(entryRefSchema), unused: z.array(entryRefSchema), inactive: z.array(entryRefSchema) }),
  counts: z.object({ unallowed: count, allowed: count, info: count, stale: count, unused: count, inactive: count }),
});
const _checkReport: SameType<z.infer<typeof checkReport>, CheckReport> = true;

/**
 * The published JSON Schema of a {@link CheckReport}, also the MCP check
 * tools' `outputSchema`. Open enums carry `x-open-enum` with the values known
 * today. Contract.
 */
export const CHECK_REPORT_SCHEMA: Record<string, unknown> = jsonSchemaOf(
  checkReport.meta({ title: "x4-modkit check report" }),
  "output",
);

const logHeader = z.object({ started: z.string().optional(), gameVersion: z.string().optional(), build: z.string().optional() });
const _logHeader: SameType<z.infer<typeof logHeader>, LogHeader> = true;

const fileRead = z.object({
  line: int,
  path: z.string(),
  error: int.optional(),
  truncated: z.literal(true).optional(),
  layer: z.string().optional(),
});
const _fileRead: SameType<z.infer<typeof fileRead>, FileRead> = true;

const logCheckReport = checkReport.extend({
  log: z.object({ path: z.string(), header: logHeader, trace: z.array(fileRead).optional() }).optional(),
});
const _logCheckReport: SameType<z.infer<typeof logCheckReport>, LogCheckReport> = true;

/**
 * The published JSON Schema of a {@link LogCheckReport}: a check report plus
 * the log's path, header and optional file-read trace. The `read_log` tool's
 * `outputSchema`. Contract.
 */
export const LOG_CHECK_REPORT_SCHEMA: Record<string, unknown> = jsonSchemaOf(
  logCheckReport.meta({ title: "x4-modkit log check report" }),
  "output",
);

// --- Building reports (internal, shared by every check) ---

/** An entry's {@link EntryRef}. Internal. */
export function entryRef(entry: AllowlistEnvelope, index: number): EntryRef {
  return entry.issue === undefined ? { index, reason: entry.reason } : { index, reason: entry.reason, issue: entry.issue };
}

/**
 * Tracks the allowlist entries one check judges (one matcher kind) across
 * runs: where each was active (its `when` held) and whether it allowed
 * anything. Internal, shared by every check.
 */
export class EntryUsage<E extends AllowlistEnvelope> {
  readonly #entries: { entry: E; index: number }[];
  readonly #active = new Set<number>();
  readonly #used = new Set<number>();

  /** `entries`: the judged entries with their index in the allowlist file. */
  constructor(entries: { entry: E; index: number }[]) {
    this.#entries = entries;
  }

  /** The entries active in a run, in file order; marks them active. */
  activeIn(context: WhenContext): { entry: E; index: number }[] {
    const active = this.#entries.filter((e) => isActive(e.entry, context));
    for (const e of active) this.#active.add(e.index);
    return active;
  }

  /** Marks an entry as having allowed something. */
  use(index: number): void {
    this.#used.add(index);
  }

  /**
   * The report's entry lists: `inactive` for entries active in no run; an
   * entry active somewhere that allowed nothing is `stale` (op, ref, def
   * entries) or, with `stale: false`, `unused` (log entries).
   */
  lists(options: { stale: boolean }): CheckReport["entries"] {
    const idle = this.#entries.filter((e) => this.#active.has(e.index) && !this.#used.has(e.index)).map((e) => entryRef(e.entry, e.index));
    return {
      stale: options.stale ? idle : [],
      unused: options.stale ? [] : idle,
      inactive: this.#entries.filter((e) => !this.#active.has(e.index)).map((e) => entryRef(e.entry, e.index)),
    };
  }
}

/**
 * Collects findings across runs, deduplicated by (subject identity, verdict):
 * a repeat only adds its run to `runs`. Internal.
 */
export class FindingSet {
  readonly #byKey = new Map<string, Finding>();

  /** Adds a finding for `run`. `identity` names the subject: equal identities are one subject. */
  add(identity: string, run: string, finding: Omit<Finding, "runs">): void {
    const key = `${identity}\u0000${finding.verdict}`;
    const existing = this.#byKey.get(key);
    if (existing) {
      if (!existing.runs.includes(run)) existing.runs.push(run);
      return;
    }
    const added: Finding = { verdict: finding.verdict, subject: finding.subject, runs: [run] };
    if (finding.entry) added.entry = finding.entry;
    if (finding.why !== undefined) added.why = finding.why;
    this.#byKey.set(key, added);
  }

  list(): Finding[] {
    return [...this.#byKey.values()];
  }
}

/** Assembles a judged report: counts and status from findings and entries. Internal. */
export function buildReport(input: {
  check: CheckName;
  stack?: StackSummary;
  runs: CheckRun[];
  findings: Finding[];
  entries?: Partial<CheckReport["entries"]>;
}): CheckReport {
  const entries = { stale: [], unused: [], inactive: [], ...input.entries };
  const counts = {
    unallowed: input.findings.filter((f) => f.verdict === "unallowed").length,
    allowed: input.findings.filter((f) => f.verdict === "allowed").length,
    info: input.findings.filter((f) => f.verdict === "info").length,
    stale: entries.stale.length,
    unused: entries.unused.length,
    inactive: entries.inactive.length,
  };
  const report: CheckReport = {
    check: input.check,
    status: counts.unallowed > 0 || counts.stale > 0 ? "fail" : "pass",
    modkit: { version: modkitVersion },
    runs: input.runs,
    findings: input.findings,
    entries,
    counts,
  };
  if (input.stack) report.stack = input.stack;
  return report;
}

/** A `not-checked` report for a `ModkitError` or another reason (`nothing-to-check`). Internal. */
export function notCheckedReport(check: CheckName, reason: CheckReason | ModkitError, stack?: StackSummary): CheckReport {
  const report = buildReport({ check, stack, runs: [], findings: [] });
  report.status = "not-checked";
  report.reason = { code: reason.code, details: { ...reason.details } };
  return report;
}

// --- Text ---

export type FormatReportOptions = {
  /** ANSI colours. Default false. */
  color?: boolean;
};

const ANSI = { red: "\u001b[31m", green: "\u001b[32m", yellow: "\u001b[33m", dim: "\u001b[2m", bold: "\u001b[1m", reset: "\u001b[0m" };

/**
 * Renders a check report as text for a terminal, a CI log or an agent. The
 * wording is not contract; read the report's JSON for anything a program
 * decides on. Sets no exit code.
 */
export function formatReport(report: CheckReport, options: FormatReportOptions = {}): string {
  const paint = (color: keyof typeof ANSI, text: string) => (options.color ? `${ANSI[color]}${text}${ANSI.reset}` : text);
  const lines: string[] = [];
  const status =
    report.status === "pass" ? paint("green", "PASS") : report.status === "fail" ? paint("red", "FAIL") : paint("yellow", "NOT CHECKED");
  const c = report.counts;
  const tally =
    report.status === "not-checked"
      ? ""
      : ` (${c.unallowed} unallowed, ${c.allowed} allowed, ${c.info} info` +
        `${c.stale ? `, ${c.stale} stale` : ""}${c.unused ? `, ${c.unused} unused` : ""}${c.inactive ? `, ${c.inactive} inactive` : ""})`;
  lines.push(`${paint("bold", `${report.check} check`)}: ${status}${tally}`);
  if (report.reason) lines.push(`  reason: ${report.reason.code} ${JSON.stringify(report.reason.details)}`);
  if (report.stack) lines.push(paint("dim", `  stack: ${report.stack.order.join(" > ")} (game version ${report.stack.gameVersion})`));
  const severalRuns = report.runs.length > 1;
  if (severalRuns) lines.push(paint("dim", `  runs: ${report.runs.map((r) => `${r.id} = ${r.order.join(" > ")}`).join("; ")}`));

  const order: Verdict[] = ["unallowed", "allowed", "info"];
  for (const verdict of order) {
    for (const f of report.findings.filter((x) => x.verdict === verdict)) {
      const label =
        verdict === "unallowed" ? paint("red", "unallowed") : verdict === "allowed" ? paint("green", "allowed  ") : paint("dim", "info     ");
      let line = `${label} ${describeSubject(f.subject)}`;
      if (f.why !== undefined) line += paint("dim", ` (${f.why})`);
      if (f.entry) line += paint("dim", ` [entry ${f.entry.index}: ${f.entry.reason}]`);
      if (severalRuns) line += paint("dim", ` {${f.runs.join(", ")}}`);
      lines.push(line);
    }
  }
  for (const [kind, refs] of Object.entries(report.entries)) {
    for (const e of refs) {
      const text = `${kind} entry ${e.index}: ${e.reason}${e.issue ? ` (${e.issue})` : ""}`;
      lines.push(kind === "stale" ? paint("red", text) : paint("dim", text));
    }
  }
  return lines.join("\n");
}

function describeSubject(subject: FindingSubject): string {
  if (subject.kind === "op") {
    const o = subject.outcome;
    const place = (at: Location) => `${at.layer} ${at.gamePath}${at.line === undefined ? "" : `:${at.line}`} (${at.source})`;
    const where = place(o.at);
    if (o.kind === "shadowed" && o.definition) {
      return `${o.kind}: ${where} ${o.definition.kind} ${o.definition.id} loses to ${place(o.definition.winner)}`;
    }
    if (o.kind === "unread") return `${o.kind}: ${where} is never read`;
    const matched = o.matched === undefined ? "" : ` matched ${o.matched}`;
    return `${o.kind}: ${where} op ${o.opIndex} <${o.op} sel="${o.sel}">${matched}${o.silent ? " silent" : ""}`;
  }
  if (subject.kind === "log") {
    const l = subject.line;
    const continuation = (l.continuation ?? []).map((c) => `\n    ${c}`).join("");
    return `log line ${l.line}${l.layer === undefined ? "" : ` (${l.layer})`}: [${l.channel}] ${l.time.toFixed(2)} ${l.text}${continuation}`;
  }
  if (subject.kind === "lint") {
    const l = subject.lint;
    const where = `${l.at.layer} ${l.at.gamePath}${l.at.line === undefined ? "" : `:${l.at.line}`} (${l.at.source})`;
    return `lint ${l.kind}: ${where}${l.opIndex === undefined ? "" : ` op ${l.opIndex}`} ${l.message}`;
  }
  if (subject.kind === "reference") {
    const r = subject.reference;
    const where = `${r.at.layer} ${r.at.gamePath}${r.at.line === undefined ? "" : `:${r.at.line}`} (${r.at.source})`;
    const languages = subject.languages ? ` in ${subject.languages.join(", ")}` : "";
    return `dangling ${subject.idKind} ${r.id}${languages}: ${where} ${r.path} ${r.attribute === undefined ? "text" : `@${r.attribute}`}="${r.value}"`;
  }
  return JSON.stringify(subject);
}
