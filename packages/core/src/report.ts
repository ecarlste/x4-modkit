import { readFileSync } from "node:fs";
import { isActive, type AllowlistEnvelope, type WhenContext } from "./allowlist.ts";
import { MODKIT_ERROR_CODES, type ModkitError } from "./errors.ts";
import type { LogCheckReport } from "./check-log.ts";
import type { FileRead, KnownLogMessage, LogHeader, LogLine } from "./log.ts";
import { ID_KINDS, type IdKindName } from "./id-kinds.ts";
import type { Reference } from "./id-index.ts";
import type { DiffLint, Location, OpKind, OpOutcome, OpOutcomeKind } from "./merge/types.ts";
import type { StackSummary } from "./stack.ts";

/** Which check made a report. An open enum. */
export type CheckName = "patches" | "log" | "references" | "game-tests" | "layer-files" | (string & {});

/** `fail` when any run has an unallowed finding or any op/ref/def entry is stale. Closed. */
export type CheckStatus = "pass" | "fail" | "not-checked";

/**
 * How a check judges a finding: `unallowed` counts against it, `allowed` is
 * accepted by an allowlist entry, `info` is reported but never fails. Closed.
 */
export type Verdict = "unallowed" | "allowed" | "info";

/**
 * Why a finding is `info`. An open enum. `lint`: a lint that never fails the check (`diff.xsd` conformance).
 * `run-info`, `test-info`: a harness `run info` or `test <id>: info` line, reported and never judged.
 * `no-schema`: a layer-files rule skipped a file because the base layer lacks the schema it needs.
 */
export type FindingWhy = "not-judged-layer" | "unowned" | "if-false" | "silent" | "identical" | "lint" | "run-info" | "test-info" | "no-schema" | (string & {});

/**
 * What is wrong with an in-game run as a whole, by the harness log grammar. An open enum.
 * - `no-run-start`: no `run start` line;
 * - `no-run-end`: no `run end` line;
 * - `missing-results`: fewer test results than `run start` announced.
 */
export type RunProblem = "no-run-start" | "no-run-end" | "missing-results" | (string & {});

/**
 * What is wrong with a judged layer's shipped file. An open enum.
 * - `not-utf8`: it isn't valid UTF-8; `offset` is the byte offset of the first bad byte;
 * - `not-well-formed`: it isn't well-formed XML; `line` is where the parser stopped, `detail` its reason;
 * - `content-id`: a layer's `content.xml` `id` isn't its folder name (layer-files check);
 * - `unknown-element`: an MD or AI script's element whose name the base layer's
 *   `md.xsd` (or `aiscripts.xsd`) and `common.xsd` don't declare; once per name, at its first line (layer-files check);
 * - `script-name`: an MD or AI script's `<mdscript name>` or `<aiscript name>` isn't its file name, ignoring case, or its root is another element (layer-files check);
 * - `duplicate-cue`: an MD script's cue has the name of an earlier cue in the same script (layer-files check);
 * - `text-paren`: a `<t>`'s text in a language file or neutral text file (`t/*.xml`), written whole or in a diff, has a parenthesis not escaped as `\(` or `\)` (layer-files check);
 * - `unit-lookup`: an attribute value in an MD or AI script, or a diff of one (also under `extensions/<folder>/`), has a property lookup straight on a unit value, as in `($x)Cr.formatted` (layer-files check);
 * - `at-optional`: an attribute value in an MD or AI script, or a diff of one (also under `extensions/<folder>/`), has an expression term that combines `@` with `?`, as in `@$x?` (layer-files check);
 * - `nonevent-cue`: a cue written in an MD script or a diff of one (also under `extensions/<folder>/`) has only non-event conditions and no `checkinterval`, `checktime` or `onfail` (layer-files check);
 * - `elements-unchecked`: `info` with why `no-schema`: the base layer lacks a
 *   schema `unknown-element` needs, so the script's element names weren't checked (layer-files check).
 */
export type FileProblem =
  | "not-utf8"
  | "not-well-formed"
  | "content-id"
  | "unknown-element"
  | "script-name"
  | "duplicate-cue"
  | "text-paren"
  | "unit-lookup"
  | "at-optional"
  | "nonevent-cue"
  | "elements-unchecked"
  | (string & {});

/**
 * A judged layer's shipped file that a check couldn't read, which it skipped:
 * a `file` finding's subject, without its `kind`.
 */
export type BrokenFile = Omit<Extract<FindingSubject, { kind: "file" }>, "kind">;

/** What a game test reported: `PASS`, `FAIL` or `SKIP`. An open enum: a result the harness logs in another word counts as `FAIL`. */
export type TestResult = "PASS" | "FAIL" | "SKIP" | (string & {});

/**
 * What strict `if` finds wrong with an op's `if`, judged across every run. An open enum.
 * - `never-runs`: the `if` is false in every run where the op is reached, so the op never runs.
 * - `ambiguous-if`: the `if`'s path (or the path inside `not(path)`) matches more than one node.
 * - `guarded-add`: a guarded add leaves other than exactly one node at its path.
 */
export type IfProblem = "never-runs" | "ambiguous-if" | "guarded-add" | (string & {});

/** An open enum's known members: its string literals, without the `string & {}` that keeps it open. */
type KnownMembers<T> = T extends string ? (string extends T ? never : T) : never;

/**
 * The strict `if` problems this version finds: {@link IfProblem}'s known
 * members, which the allowlist schema and the report schema list. Checked
 * against the type both ways, so a new problem is added to the type and here.
 */
export const IF_PROBLEMS = ["never-runs", "ambiguous-if", "guarded-add"] as const satisfies readonly KnownMembers<IfProblem>[];
const _allIfProblems: KnownMembers<IfProblem> extends (typeof IF_PROBLEMS)[number] ? true : false = true;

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
 * - `test`: a game test's line in the harness log grammar: its test result
 *   and detail; with no `result`, an info line (`why: "test-info"`) or a
 *   test that started and never reported. `line` is the log line. Never allowlistable.
 * - `run`: an in-game run as a whole: a `run info` line (`why: "run-info"`),
 *   or a `problem` with the run. Never allowlistable.
 * - `file`: a `problem` with a judged layer's shipped file at `at` (its
 *   layer, source and game path; `line` where known), with the byte `offset`
 *   or a `detail` where known. A check skips such a file and judges the rest.
 * - `if`: with strict `if`, a `problem` with a diff op's `if` across runs:
 *   the op (`op`, `sel`, `if`, where it is and its index) and, in the
 *   finding's `runs`, the runs where it happened.
 */
export type FindingSubject =
  | { kind: "op"; outcome: OpOutcome }
  | { kind: "lint"; lint: DiffLint }
  | { kind: "log"; line: LogLine }
  | { kind: "reference"; reference: Reference; idKind: IdKindName; languages?: string[] }
  | { kind: "test"; id: string; result?: TestResult; detail: string; line?: number }
  | { kind: "run"; problem?: RunProblem; detail: string; line?: number }
  | { kind: "file"; problem: FileProblem; at: Location; offset?: number; detail?: string }
  | { kind: "if"; problem: IfProblem; op: OpKind; sel: string; if: string; at: Location; target: string; opIndex: number };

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
  /**
   * Set when `orders: "all"` found more load orders than it judges (100 per
   * stack): `runs` holds only the first ones.
   */
  ordersTruncated?: true;
  /** Flat, deduplicated by (subject identity, verdict). */
  findings: Finding[];
  entries: { stale: EntryRef[]; unused: EntryRef[]; inactive: EntryRef[] };
  counts: { unallowed: number; allowed: number; info: number; stale: number; unused: number; inactive: number };
};

const modkitVersion = (
  JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }
).version;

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

/**
 * Adds a finding per broken file of one run: `unallowed` in a judged layer
 * (never allowlistable), else `info` with why `not-judged-layer`. Internal.
 */
export function addBrokenFiles(findings: FindingSet, run: string, broken: readonly BrokenFile[], judged: ReadonlySet<string>): void {
  for (const file of broken) {
    const { at } = file;
    const identity = JSON.stringify(["file", file.problem, at.layer, at.source, at.gamePath]);
    const judgement: Pick<Finding, "verdict" | "why"> = judged.has(at.layer) ? { verdict: "unallowed" } : { verdict: "info", why: "not-judged-layer" };
    findings.add(identity, run, { subject: { kind: "file", ...file }, ...judgement });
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
  if (report.ordersTruncated) lines.push(paint("yellow", "  orders: more allowed orders exist; only the first 100 per stack were judged"));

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
  if (subject.kind === "test") {
    const line = subject.line === undefined ? "" : ` (line ${subject.line})`;
    return `test ${subject.id}: ${subject.result === undefined ? "" : `${subject.result}: `}${subject.detail}${line}`;
  }
  if (subject.kind === "file") {
    const at = subject.at;
    const offset = subject.offset === undefined ? "" : ` at byte ${subject.offset}`;
    const detail = subject.detail === undefined ? "" : `: ${subject.detail}`;
    return `${subject.problem}: ${at.layer} ${at.gamePath}${at.line === undefined ? "" : `:${at.line}`} (${at.source})${offset}${detail}`;
  }
  if (subject.kind === "run") {
    const line = subject.line === undefined ? "" : ` (line ${subject.line})`;
    return `run: ${subject.problem === undefined ? "" : `${subject.problem}: `}${subject.detail}${line}`;
  }
  if (subject.kind === "if") {
    const where = `${subject.at.layer} ${subject.at.gamePath}${subject.at.line === undefined ? "" : `:${subject.at.line}`} (${subject.at.source})`;
    return `if ${subject.problem}: ${where} op ${subject.opIndex} <${subject.op} sel="${subject.sel}" if="${subject.if}">`;
  }
  return JSON.stringify(subject);
}
