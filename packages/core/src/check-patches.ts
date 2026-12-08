import { matchesGlob } from "node:path/posix";
import {
  defMatches,
  hasMatcher,
  opMatches,
  type Allowlist,
  type AllowableOpOutcome,
  type AllowlistEntry,
} from "./allowlist.ts";
import { checkAllowlist, resolveCheckStacks, stackRuns, type CheckStackOptions, type StackResolver } from "./check-runs.ts";
import type { ResolveConfigOptions } from "./config.ts";
import { isModkitError } from "./errors.ts";
import { DEFINITIONS } from "./id-kinds.ts";
import { brokenFile, languageFileLanguage, mergeDocument } from "./merge/merged-file.ts";
import { mergeText } from "./merge/text.ts";
import type { DiffLint, OpKind, OpOutcome } from "./merge/types.ts";
import { listSourceFiles, readSourceFile } from "./sources.ts";
import { summarizeStack, type Stack, type StackSummary } from "./stack.ts";
import {
  addBrokenFiles,
  buildReport,
  entryRef,
  EntryUsage,
  FindingSet,
  notCheckedReport,
  type BrokenFile,
  type CheckReport,
  type Finding,
  type FindingSubject,
  type FindingWhy,
  type IfProblem,
} from "./report.ts";

/**
 * One merge of a stack the patch check judges: its id, the stack (and load
 * order) it used, every op outcome, every diff lint, and every broken file
 * it skipped.
 */
export type PatchRun = { id: string; stack: StackSummary; outcomes: OpOutcome[]; lints?: DiffLint[]; broken?: BrokenFile[] };

export type JudgeOutcomesOptions = {
  /** The judged layers, by content id. Default: the first run's top layer. */
  judge?: string[];
  /** Opaque caller labels; an entry with `when.labels` is active only when they are all among these. */
  labels?: string[];
  /**
   * Strict `if`: also judge every op's `if` across all runs (an `if`
   * finding). Default: the allowlist's `strictIf`, else off.
   */
  strictIf?: boolean;
};

/** Outcome kinds an `op` entry can allow, when unflagged. */
const ALLOWABLE = new Set(["no-match", "multi-match", "orphan"]);
/** The strict `if` problems an `op` entry can allow. */
const IF_PROBLEMS = new Set<string>(["never-runs", "ambiguous-if", "guarded-add"] satisfies AllowableOpOutcome[]);

/**
 * Judges op outcomes against an allowlist, purely. Per outcome:
 * - `applied` is no finding;
 * - in a layer that isn't judged: `info`, `why: "not-judged-layer"`;
 * - `if-false`: `info`, `why: "if-false"`; a `silent` `no-match`,
 *   `multi-match` or `orphan`: `info`, `why: "silent"`;
 * - an unflagged `no-match`, `multi-match` or `orphan`: `allowed` by the
 *   first `op` entry matching it, else `unallowed`;
 * - `shadowed` (dead content): `info`, `why: "identical"` when the losing
 *   copy equals the winner canonically, else `allowed` by the first `def`
 *   entry matching it, else `unallowed`;
 * - anything else (`text-replace`, `bad-pos`, `bad-sel`, `unread`…):
 *   `unallowed`, never allowlistable.
 *
 * Per broken file, never allowlistable: in a layer that isn't judged,
 * `info`, `not-judged-layer`; else `unallowed`.
 *
 * Per lint, never allowlistable: in a layer that isn't judged, `info`,
 * `not-judged-layer`; a `relative-if`, `unallowed`; any other (`xsd-*`),
 * `info`, `why: "lint"`.
 *
 * With strict `if` (`strictIf`, else the allowlist's), per op with an `if`
 * across all runs: `never-runs` when its outcome is `if-false` in every run
 * where it is reached (has a file below it); `ambiguous-if` in each run where
 * its `if` matched more than one node (`ifMatched`); `guarded-add` in each run
 * where a guarded add left other than one node at its path (`guardAfter`). In a layer that isn't judged:
 * `info`, `not-judged-layer`; else `allowed` by the first `op` entry for that
 * problem matching it, else `unallowed`. Without it, `op` entries for these
 * problems aren't judged.
 *
 * Only entries active in a run (their `when` holds for its stack and
 * `labels`) allow anything there. Findings are deduplicated across runs by
 * (subject identity, verdict). An `op` or `def` entry that allowed nothing in
 * every run where it was active is stale; one active in no run is inactive.
 */
export function judgeOutcomes(runs: PatchRun[], allowlist: Allowlist, options: JudgeOutcomesOptions = {}): CheckReport {
  const stack = runs[0]?.stack;
  const judged = new Set(options.judge ?? (stack ? [stack.top] : []));
  const labels = options.labels ?? [];
  const strictIf = options.strictIf ?? allowlist.strictIf ?? false;
  const judgedEntry = (entry: AllowlistEntry) =>
    hasMatcher(entry, "op") ? strictIf || !IF_PROBLEMS.has(entry.op.outcome) : hasMatcher(entry, "def");
  const usage = new EntryUsage(allowlist.entries.flatMap((entry, index) => (judgedEntry(entry) ? [{ entry, index }] : [])));
  const findings = new FindingSet();
  const activeByRun = new Map<string, { entry: AllowlistEntry; index: number }[]>();

  for (const run of runs) {
    const active = usage.activeIn({ gameVersion: run.stack.gameVersion, layers: run.stack.order, labels });
    addBrokenFiles(findings, run.id, run.broken ?? [], judged);
    activeByRun.set(run.id, active);
    for (const outcome of run.outcomes) {
      const judgement = judgeOne(outcome, active);
      if (!judgement) continue;
      findings.add(opIdentity(outcome), run.id, { subject: { kind: "op", outcome }, ...judgement });
    }
    for (const lint of run.lints ?? []) {
      const judgement: Pick<Finding, "verdict" | "why"> = !judged.has(lint.at.layer)
        ? { verdict: "info", why: "not-judged-layer" }
        : lint.kind === "relative-if"
          ? { verdict: "unallowed" }
          : { verdict: "info", why: "lint" };
      findings.add(lintIdentity(lint), run.id, { subject: { kind: "lint", lint }, ...judgement });
    }
  }

  if (strictIf) {
    for (const { subject, runs: hit } of ifProblems(runs)) {
      for (const runId of hit) {
        const judgement: Pick<Finding, "verdict" | "why" | "entry"> = !judged.has(subject.at.layer)
          ? { verdict: "info", why: "not-judged-layer" }
          : allowedBy(
              activeByRun
                .get(runId)!
                .find((e) => hasMatcher(e.entry, "op") && opMatches(e.entry.op, { kind: subject.problem, sel: subject.sel, at: subject.at })),
            );
        findings.add(ifIdentity(subject), runId, { subject, ...judgement });
      }
    }
  }

  return buildReport({
    check: "patches",
    stack,
    runs: runs.map((r) => ({ id: r.id, order: r.stack.order })),
    findings: findings.list(),
    entries: usage.lists({ stale: true }),
  });

  function judgeOne(
    outcome: OpOutcome,
    active: { entry: AllowlistEntry; index: number }[],
  ): Pick<Finding, "verdict" | "why" | "entry"> | undefined {
    if (outcome.kind === "applied") return undefined;
    if (!judged.has(outcome.at.layer)) return { verdict: "info", why: "not-judged-layer" satisfies FindingWhy };
    if (outcome.kind === "if-false") return { verdict: "info", why: "if-false" };
    if (outcome.kind === "shadowed" && outcome.definition) {
      if (outcome.definition.identical) return { verdict: "info", why: "identical" };
      return allowedBy(active.find((e) => hasMatcher(e.entry, "def") && defMatches(e.entry.def, outcome)));
    }
    if (!ALLOWABLE.has(outcome.kind)) return { verdict: "unallowed" };
    if (outcome.silent) return { verdict: "info", why: "silent" };
    return allowedBy(active.find((e) => hasMatcher(e.entry, "op") && opMatches(e.entry.op, outcome)));
  }

  function allowedBy(match: { entry: AllowlistEntry; index: number } | undefined): Pick<Finding, "verdict" | "entry"> {
    if (!match) return { verdict: "unallowed" };
    usage.use(match.index);
    return { verdict: "allowed", entry: entryRef(match.entry, match.index) };
  }
}

function opIdentity(o: OpOutcome): string {
  const definition = o.definition ? [o.at.line, o.definition.kind, o.definition.id] : [];
  return JSON.stringify(["op", o.at.layer, o.at.source, o.at.gamePath, o.opIndex, o.kind, ...definition]);
}

type IfSubject = Extract<FindingSubject, { kind: "if" }>;

/**
 * The strict `if` problems across runs, each with the runs it happened in:
 * `never-runs` for an op with an `if` whose outcome is `if-false` in every
 * run where it is reached (not an `orphan`); `ambiguous-if` in the runs where
 * its `ifMatched` is over one; `guarded-add` in the runs where its
 * `guardAfter` isn't one.
 */
function ifProblems(runs: PatchRun[]): { subject: IfSubject; runs: string[] }[] {
  type Op = { outcome: OpOutcome & { if: string }; reached: string[]; ran: boolean; ambiguous: string[]; unguarded: string[] };
  const ops = new Map<string, Op>();
  const add = (list: string[], runId: string) => list.includes(runId) || list.push(runId);
  for (const run of runs) {
    for (const outcome of run.outcomes) {
      if (outcome.if === undefined || outcome.kind === "orphan") continue;
      const key = JSON.stringify([outcome.at.layer, outcome.at.source, outcome.at.gamePath, outcome.opIndex]);
      const op = ops.get(key) ?? { outcome: { ...outcome, if: outcome.if }, reached: [], ran: false, ambiguous: [], unguarded: [] };
      ops.set(key, op);
      add(op.reached, run.id);
      if (outcome.kind !== "if-false") op.ran = true;
      if (outcome.ifMatched !== undefined && outcome.ifMatched > 1) add(op.ambiguous, run.id);
      if (outcome.guardAfter !== undefined && outcome.guardAfter !== 1) add(op.unguarded, run.id);
    }
  }
  return [...ops.values()].flatMap(({ outcome: o, reached, ran, ambiguous, unguarded }) => {
    const subject = (problem: IfProblem): IfSubject => ({
      kind: "if",
      problem,
      op: o.op as OpKind,
      sel: o.sel,
      if: o.if,
      at: { ...o.at },
      target: o.target,
      opIndex: o.opIndex,
    });
    return [
      ...(ran ? [] : [{ subject: subject("never-runs"), runs: reached }]),
      ...(ambiguous.length > 0 ? [{ subject: subject("ambiguous-if"), runs: ambiguous }] : []),
      ...(unguarded.length > 0 ? [{ subject: subject("guarded-add"), runs: unguarded }] : []),
    ];
  });
}

function ifIdentity(s: IfSubject): string {
  return JSON.stringify(["if", s.problem, s.at.layer, s.at.source, s.at.gamePath, s.opIndex]);
}

function lintIdentity(l: DiffLint): string {
  return JSON.stringify(["lint", l.at.layer, l.at.source, l.at.gamePath, l.at.line, l.opIndex, l.element, l.attribute, l.kind]);
}

export type CheckPatchesOptions = ResolveConfigOptions &
  JudgeOutcomesOptions & {
    /** The folder config (and the default allowlist) is resolved from. */
    cwd: string;
    /**
     * The stack to check, or several judged together (e.g. one with an
     * optional dependency `disabled` and the full one), so that an entry for
     * a miss on one stack isn't stale. With no `top`: the repo's one test
     * extension with `X4_MOD_PATH` as an extra layer, else `X4_MOD_PATH`, else
     * `not-checked` with `mod-not-found`; with the test extension, `judge`
     * defaults to the mod and the test extension. The report's `stack` is the first.
     */
    stack?: CheckStackOptions | CheckStackOptions[];
    /**
     * `default`: each stack in its own order (the game's, or its `order`).
     * `all`: also every other order its dependencies allow
     * (`allowedOrders`, at most 100 per stack), judged together.
     */
    orders?: "default" | "all";
    /**
     * The allowlist: a loaded one, or a file path. Default `x4-allowlist.json`
     * at the repo root holding `cwd` (or in `cwd` outside a repo); a missing
     * file is an empty allowlist.
     */
    allowlist?: string | Allowlist;
    /** How each stack is resolved. Default `resolveStack`. */
    resolveStack?: StackResolver;
  };

/**
 * The patch check: resolves config and each stack, merges every game path a
 * judged layer ships a diff, a first-wins definition file or an unread file
 * for in every run (one per stack and order), finds the text writes in a
 * judged layer that a later write replaced, and judges every op outcome
 * (dead content included) and diff lint there ({@link judgeOutcomes}). A
 * judged layer's file that isn't UTF-8 or well-formed is skipped (with the
 * path it is merged into, but a text file alone) and is one `file` finding;
 * another layer's is skipped silently. Run
 * ids: `default`, `order-2`, `order-3`… for one stack; `stack-1`,
 * `stack-1.order-2`, `stack-2`… for several. Never throws an expected
 * failure: a `ModkitError` (missing config, broken install, invalid
 * allowlist…) becomes `not-checked` with its code and details as `reason`,
 * and `nothing-to-check` when no judged layer ships any of those, nor text.
 */
export async function checkPatches(options: CheckPatchesOptions): Promise<CheckReport> {
  let summary: StackSummary | undefined;
  try {
    const { install, stacks, judge: defaultJudge } = await resolveCheckStacks(options);
    summary = summarizeStack(stacks[0]!.stack);
    const allowlist = checkAllowlist(options);
    const judge = options.judge ?? defaultJudge;

    const runs: PatchRun[] = [];
    let ordersTruncated = false;
    let anyPaths = false;
    for (const [s, checked] of stacks.entries()) {
      const { paths, languages } = await judgedFiles(checked.stack, judge);
      if (paths.length === 0 && languages.length === 0) continue;
      anyPaths = true;
      const { runs: stackRunList, truncated } = await stackRuns(install, checked, s, stacks.length, options.orders, options.resolveStack);
      ordersTruncated ||= truncated;
      for (const { id, stack: run } of stackRunList) {
        const outcomes: OpOutcome[] = [];
        const lints: DiffLint[] = [];
        const broken: BrokenFile[] = [];
        // A broken file can't be merged: the path is skipped, and reported when the file is a judged layer's.
        const skip = (error: unknown) => {
          const file = brokenFile(error);
          if (!file) throw error;
          if (judge.includes(file.at.layer)) broken.push(file);
        };
        for (const path of paths) {
          try {
            const merged = await mergeDocument(run, path, { judged: judge });
            outcomes.push(...merged.outcomes);
            lints.push(...merged.lints);
          } catch (error) {
            skip(error);
          }
        }
        // A broken text file is skipped alone: the rest of its language is still compared.
        for (const language of languages) outcomes.push(...(await shadowedText(run, language, judge, skip)));
        runs.push({ id, stack: summarizeStack(run), outcomes, lints, ...(broken.length > 0 ? { broken } : {}) });
      }
    }
    if (!anyPaths) return notCheckedReport("patches", { code: "nothing-to-check", details: { judge } }, summary);
    const report = judgeOutcomes(runs, allowlist, { judge, labels: options.labels, strictIf: options.strictIf });
    report.stack = summary;
    if (ordersTruncated) report.ordersTruncated = true;
    return report;
  } catch (error) {
    if (isModkitError(error)) return notCheckedReport("patches", error, summary);
    throw error;
  }
}

/**
 * What a judged layer ships that the patch check merges: in stack order, the
 * game paths of its diffs, its non-diff files where a first-wins kind is
 * defined (where a copy can be `shadowed`) and its unread files; and the
 * languages whose text it writes (every language in the stack, and `044`,
 * for a neutral `t/0001.xml`).
 */
async function judgedFiles(stack: Stack, judge: string[]): Promise<{ paths: string[]; languages: string[] }> {
  const paths = new Set<string>();
  const stackLanguages = new Set<string>(["044"]);
  const languages = new Set<string>();
  let neutral = false;
  for (const layer of stack.layers) {
    const judged = judge.includes(layer.id);
    for (const source of layer.sources) {
      for (const gamePath of await listSourceFiles(source)) {
        if (!gamePath.endsWith(".xml")) continue;
        const rel = gamePath.replace(EXTENSION_PREFIX, "");
        const language = languageFileLanguage(rel);
        if (language !== undefined) stackLanguages.add(language);
        if (!judged || paths.has(gamePath)) continue;
        if (layer.unread.some((u) => u.source === source.name && u.gamePath === gamePath)) {
          paths.add(gamePath);
          continue;
        }
        if (language !== undefined) languages.add(language);
        if (rel === NEUTRAL_TEXT_FILE) neutral = true;
        const bytes = await readSourceFile(source, gamePath);
        if (!bytes) continue;
        if (isDiff(bytes) || DEFINITIONS.some((d) => matchesGlob(rel, d.glob))) paths.add(gamePath);
      }
    }
  }
  return { paths: [...paths], languages: [...(neutral ? stackLanguages : languages)].sort() };
}

const EXTENSION_PREFIX = /^extensions\/[^/]+\//;
const NEUTRAL_TEXT_FILE = "t/0001.xml";

/**
 * Text is last-write-wins, so the loser is the earlier write: a `shadowed`
 * outcome for each write in a judged layer that a later one replaced, with
 * the final write as the winner. A judged layer replacing a lower layer's
 * text is how text is overridden, so the lower copy is no outcome.
 */
async function shadowedText(stack: Stack, language: string, judge: string[], skipBroken: (error: unknown) => void): Promise<OpOutcome[]> {
  const text = await mergeText(stack, language, { judged: judge, skipBroken });
  const winners = new Map(text.entries.map((e) => [`${e.page},${e.t}`, e]));
  const target = `t/0001-l${text.language}.xml`;
  return text.overwritten.flatMap((loser): OpOutcome[] => {
    const winner = winners.get(`${loser.page},${loser.t}`);
    if (!winner || !judge.includes(loser.at.layer)) return [];
    return [
      {
        kind: "shadowed",
        op: "append",
        sel: "/language",
        silent: false,
        at: { ...loser.at },
        target,
        opIndex: 0,
        definition: { kind: "text", id: `{${loser.page},${loser.t}}`, winner: { ...winner.at }, identical: loser.text === winner.text },
      },
    ];
  });
}

/** Whether an XML file's root element is `<diff>`, skipping a BOM, the prolog, comments and a doctype. */
function isDiff(bytes: Uint8Array): boolean {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 4096)).replace(/^(﻿|ï»¿)/, "");
  const prolog = /^(?:\s+|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?\s*>)*/.exec(head)![0];
  return /^<diff[\s/>]/.test(head.slice(prolog.length));
}
