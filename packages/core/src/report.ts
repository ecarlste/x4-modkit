import { readFileSync } from "node:fs";
import { z } from "zod";
import type { AllowlistEnvelope } from "./allowlist.ts";
import type { ModkitError } from "./errors.ts";
import { jsonSchemaOf, openEnum, type SameType } from "./json-schema.ts";
import type { LogCheckReport } from "./check-log.ts";
import type { FileRead, KnownLogMessage, LogHeader, LogLine } from "./log.ts";
import type { Location, OpOutcome } from "./merge/types.ts";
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

/** Why a finding is `info`. An open enum. */
export type FindingWhy = "not-judged-layer" | "if-false" | "silent" | "identical" | (string & {});

/** An allowlist entry, by its index in the file. */
export type EntryRef = { index: number; reason: string; issue?: string };

/** What a finding is about. `kind` is an open enum: more kinds (`reference`…) join this union. */
export type FindingSubject = { kind: "op"; outcome: OpOutcome } | { kind: "log"; line: LogLine };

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

const location = z.object({ layer: z.string(), source: z.string(), gamePath: z.string(), line: int.optional() });
const _location: SameType<z.infer<typeof location>, Location> = true;

const OP_OUTCOME_KINDS = [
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
  op: z.enum(["add", "replace", "remove"]),
  sel: z.string(),
  silent: z.boolean(),
  matched: int.optional(),
  at: location,
  target: z.string(),
  opIndex: int,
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

const SUBJECT_KINDS = ["op", "log"];
const subjectKind = (kind: string) => z.literal(kind).meta({ "x-open-enum": SUBJECT_KINDS });
const subject = z.discriminatedUnion("kind", [
  z.object({ kind: subjectKind("op") as z.ZodLiteral<"op">, outcome: opOutcome }),
  z.object({ kind: subjectKind("log") as z.ZodLiteral<"log">, line: logLine }),
]);

const finding = z.object({
  verdict: z.enum(["unallowed", "allowed", "info"]),
  subject,
  entry: entryRefSchema.optional(),
  why: openEnum(["not-judged-layer", "if-false", "silent", "identical"]).optional(),
  runs: z.array(z.string()),
});
const _finding: SameType<z.infer<typeof finding>, Finding> = true;

const count = int.nonnegative();
const checkReport = z.object({
  check: openEnum(["patches", "log", "references"]),
  status: z.enum(["pass", "fail", "not-checked"]),
  reason: z.object({ code: openEnum([]), details: z.record(z.string(), z.unknown()) }).optional(),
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
    const where = `${o.at.layer} ${o.at.gamePath}${o.at.line === undefined ? "" : `:${o.at.line}`} (${o.at.source})`;
    const matched = o.matched === undefined ? "" : ` matched ${o.matched}`;
    return `${o.kind}: ${where} op ${o.opIndex} <${o.op} sel="${o.sel}">${matched}${o.silent ? " silent" : ""}`;
  }
  if (subject.kind === "log") {
    const l = subject.line;
    const continuation = (l.continuation ?? []).map((c) => `\n    ${c}`).join("");
    return `log line ${l.line}${l.layer === undefined ? "" : ` (${l.layer})`}: [${l.channel}] ${l.time.toFixed(2)} ${l.text}${continuation}`;
  }
  return JSON.stringify(subject);
}
