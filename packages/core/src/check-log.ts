import { resolve } from "node:path";
import { hasMatcher, logRegex, type Allowlist } from "./allowlist.ts";
import { checkAllowlist, resolveCheckStacks, type CheckStackOptions, type StackResolver } from "./check-runs.ts";
import { requireConfigKey, resolveConfig, type ResolveConfigOptions } from "./config.ts";
import { isModkitError } from "./errors.ts";
import {
  fileReadTrace,
  logStack,
  ownerFinder,
  readLog,
  scopeLog,
  type FileRead,
  type LogHeader,
  type LogLevel,
  type LogLine,
  type LogScope,
  type LogStack,
} from "./log.ts";
import { summarizeStack, type StackSummary } from "./stack.ts";
import { buildReport, EntryUsage, entryRef, FindingSet, notCheckedReport, type CheckReport, type Finding } from "./report.ts";

export type JudgeLogOptions = {
  /** Tags each judged line with the layer it names ({@link logStack}), and is the report's stack. */
  stack?: LogStack;
  /** Opaque caller labels, matched against entries' `when.labels` (#49). */
  labels?: string[];
  /** The levels judged. Default `["error"]`. Lines at other levels are no finding. */
  levels?: LogLevel[];
  /**
   * The layer ids whose lines are judged. Default every line. Given, a line
   * owned by a layer outside it is `info` with why `not-judged-layer`; a line
   * no layer owns is judged unless `unowned` is `"info"`.
   */
  judge?: string[];
  /**
   * What happens to a line no layer owns (an unowned line). `"judge"`, the
   * default, judges it like any other. `"info"` makes it `info` with why
   * `unowned`, never matched against the allowlist. Beware: a judged layer's
   * own error that names none of its names is unowned too, so `"info"` stops
   * it failing the check. With no `stack`, every line is unowned.
   */
  unowned?: "judge" | "info";
};

/**
 * Judges debug-log lines against an allowlist, purely. Each line at a judged
 * level is `allowed` by the first `log` entry whose `match` finds a match in
 * its text, else `unallowed`. A `log` entry that allowed nothing is unused,
 * never stale. One finding per line, in log order. With `judge`, a line
 * owned by a layer outside it is `info` (`not-judged-layer`) instead. With
 * `unowned: "info"`, a line no layer owns is `info` (`unowned`) instead.
 */
export function judgeLog(lines: LogLine[], allowlist: Allowlist, options: JudgeLogOptions = {}): CheckReport {
  const levels = new Set(options.levels ?? ["error"]);
  const judged = options.judge && new Set(options.judge);
  const owner = options.stack && ownerFinder(options.stack);
  const summary = options.stack?.summary;
  const usage = new EntryUsage(allowlist.entries.flatMap((entry, index) => (hasMatcher(entry, "log") ? [{ entry, index }] : [])));
  const active = usage
    .activeIn({ gameVersion: summary?.gameVersion ?? "", layers: summary?.order ?? [], labels: options.labels ?? [] })
    .map((e) => ({ ...e, regex: logRegex(e.entry.log) }));
  const findings = new FindingSet();
  for (const original of lines) {
    if (!levels.has(original.level)) continue;
    const line = { ...original };
    const layer = owner?.(line.text);
    if (layer !== undefined) line.layer = layer;
    const key = `log\u0000${line.line}`;
    const infoWhy =
      layer === undefined ? (options.unowned === "info" ? "unowned" : undefined) : judged && !judged.has(layer) ? "not-judged-layer" : undefined;
    if (infoWhy) {
      findings.add(key, "default", { subject: { kind: "log", line }, verdict: "info", why: infoWhy });
      continue;
    }
    const match = active.find((e) => e.regex.test(line.text));
    const judgement: Pick<Finding, "verdict" | "entry"> = match
      ? { verdict: "allowed", entry: entryRef(match.entry, match.index) }
      : { verdict: "unallowed" };
    if (match) usage.use(match.index);
    findings.add(key, "default", { subject: { kind: "log", line }, ...judgement });
  }
  return buildReport({
    check: "log",
    stack: summary,
    runs: [{ id: "default", order: summary?.order ?? [] }],
    findings: findings.list(),
    entries: usage.lists({ stale: false }),
  });
}

/** What `checkLog` adds to its report about the log it read. */
export type LogSummary = {
  path: string;
  header: LogHeader;
  /** The file-read trace of the scope, with `trace: true`. */
  trace?: FileRead[];
};

/** A log check report: the check report plus, once the log was read, its {@link LogSummary}. */
export type LogCheckReport = CheckReport & { log?: LogSummary };

export type CheckLogOptions = ResolveConfigOptions &
  Omit<JudgeLogOptions, "stack"> & {
    /** The folder config (and the default allowlist) is resolved from. */
    cwd: string;
    /**
     * The stack whose names tag lines with layers. With no `top`: the repo's
     * one test extension with `X4_MOD_PATH` as an extra layer, else
     * `X4_MOD_PATH`, else `not-checked` with `mod-not-found`.
     */
    stack?: CheckStackOptions;
    /**
     * The allowlist: a loaded one, or a file path. Default `x4-allowlist.json`
     * at the repo root holding `cwd` (or in `cwd` outside a repo); a missing
     * file is an empty allowlist.
     */
    allowlist?: string | Allowlist;
    /** The debug log, relative to `cwd`. Default `X4_LOG`; never guessed. */
    path?: string;
    /** Which part of the launch to judge. Default the whole launch. */
    scope?: LogScope;
    /** Add the scope's file-read trace to the report. */
    trace?: boolean;
    /** How the stack is resolved. Default `resolveStack`. */
    resolveStack?: StackResolver;
  };

/**
 * The log check: resolves config and the stack, reads the log (`path`, else
 * `X4_LOG`), scopes it, and judges it ({@link judgeLog}) with every judged
 * line tagged with its layer. Never throws an expected failure: a
 * `ModkitError` (missing config, unreadable log, broken install, invalid
 * allowlist…) becomes `not-checked`, and an empty scope `nothing-to-check`.
 */
export async function checkLog(options: CheckLogOptions): Promise<LogCheckReport> {
  let summary: StackSummary | undefined;
  let log: LogSummary | undefined;
  const withLog = (report: CheckReport): LogCheckReport => (log ? { ...report, log } : report);
  try {
    const config = resolveConfig(options.cwd, options);
    const path = options.path === undefined ? requireConfigKey(config, "X4_LOG") : resolve(options.cwd, options.path);
    const { stack } = (await resolveCheckStacks(options, config)).stacks[0]!;
    summary = summarizeStack(stack);
    const allowlist = checkAllowlist(options);
    const read = await readLog(path);
    log = { path, header: read.header };
    const lines = scopeLog(read.lines, options.scope);
    const owners = lines.length > 0 || options.trace ? await logStack(stack) : undefined;
    if (options.trace) log.trace = fileReadTrace(lines, owners);
    if (lines.length === 0) {
      return withLog(notCheckedReport("log", { code: "nothing-to-check", details: { scope: options.scope ?? {} } }, summary));
    }
    return withLog(judgeLog(lines, allowlist, { stack: owners, labels: options.labels, levels: options.levels, judge: options.judge, unowned: options.unowned }));
  } catch (error) {
    if (isModkitError(error)) return withLog(notCheckedReport("log", error, summary));
    throw error;
  }
}
