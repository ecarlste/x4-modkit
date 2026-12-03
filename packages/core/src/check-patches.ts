import { join } from "node:path";
import { ALLOWLIST_FILE, loadAllowlist, opMatches, type Allowlist, type AllowlistEntry, type OpMatcher } from "./allowlist.ts";
import { findRepoRoot, requireConfigKey, resolveConfig, type ResolveConfigOptions } from "./config.ts";
import { isModkitError } from "./errors.ts";
import { mergeDocument } from "./merge/merged-file.ts";
import type { DiffLint, OpOutcome } from "./merge/types.ts";
import { listSourceFiles, readSourceFile } from "./sources.ts";
import { allowedOrders, resolveStack, summarizeStack, VANILLA_ID, type ResolveStackOptions, type Stack, type StackSummary } from "./stack.ts";
import {
  buildReport,
  entryRef,
  EntryUsage,
  FindingSet,
  notCheckedReport,
  type CheckReport,
  type Finding,
  type FindingWhy,
} from "./report.ts";

/**
 * One merge of a stack the patch check judges: its id, the stack (and load
 * order) it used, every op outcome and every diff lint.
 */
export type PatchRun = { id: string; stack: StackSummary; outcomes: OpOutcome[]; lints?: DiffLint[] };

export type JudgeOptions = {
  /** The judged layers, by content id. Default: the first run's top layer. */
  judge?: string[];
  /** Opaque caller labels; an entry with `when.labels` is active only when they are all among these. */
  labels?: string[];
};

/** Outcome kinds an `op` entry can allow, when unflagged. */
const ALLOWABLE = new Set(["no-match", "multi-match", "orphan"]);

/**
 * Judges op outcomes against an allowlist, purely. Per outcome:
 * - `applied` is no finding;
 * - in a layer that isn't judged: `info`, `why: "not-judged-layer"`;
 * - `if-false`: `info`, `why: "if-false"`; a `silent` `no-match`,
 *   `multi-match` or `orphan`: `info`, `why: "silent"`;
 * - an unflagged `no-match`, `multi-match` or `orphan`: `allowed` by the
 *   first `op` entry matching it, else `unallowed`;
 * - anything else (`text-replace`, `bad-pos`, `bad-sel`, `unread`…):
 *   `unallowed`, never allowlistable.
 *
 * Per lint, never allowlistable: in a layer that isn't judged, `info`,
 * `not-judged-layer`; a `relative-if`, `unallowed`; any other (`xsd-*`),
 * `info`, `why: "lint"`.
 *
 * Only entries active in a run (their `when` holds for its stack and
 * `labels`) allow anything there. Findings are deduplicated across runs by
 * (subject identity, verdict). An `op` entry that allowed nothing in every
 * run where it was active is stale; one active in no run is inactive.
 */
export function judgeOutcomes(runs: PatchRun[], allowlist: Allowlist, options: JudgeOptions = {}): CheckReport {
  const stack = runs[0]?.stack;
  const judged = new Set(options.judge ?? (stack ? [stack.top] : []));
  const labels = options.labels ?? [];
  const usage = new EntryUsage(allowlist.entries.flatMap((entry, index) => ("op" in entry ? [{ entry, index }] : [])));
  const findings = new FindingSet();

  for (const run of runs) {
    const active = usage.activeIn({ gameVersion: run.stack.gameVersion, layers: run.stack.order, labels });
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
    if (!ALLOWABLE.has(outcome.kind)) return { verdict: "unallowed" };
    if (outcome.silent) return { verdict: "info", why: "silent" };
    const match = active.find((e) => opMatches((e.entry as { op: OpMatcher }).op, outcome));
    if (!match) return { verdict: "unallowed" };
    usage.use(match.index);
    return { verdict: "allowed", entry: entryRef(match.entry, match.index) };
  }
}

function opIdentity(o: OpOutcome): string {
  return JSON.stringify(["op", o.at.layer, o.at.source, o.at.gamePath, o.opIndex, o.kind]);
}

function lintIdentity(l: DiffLint): string {
  return JSON.stringify(["lint", l.at.layer, l.at.source, l.at.gamePath, l.at.line, l.opIndex, l.element, l.attribute, l.kind]);
}

export type CheckPatchesOptions = ResolveConfigOptions &
  JudgeOptions & {
    /** The folder config (and the default allowlist) is resolved from. */
    cwd: string;
    /**
     * The stack to check, or several judged together (e.g. one with an
     * optional dependency `disabled` and the full one), so that an entry for
     * a miss on one stack isn't stale. `top` defaults to `X4_MOD_PATH`, else
     * vanilla. The report's `stack` is the first.
     */
    stack?: PatchStackOptions | PatchStackOptions[];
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
  };

/** One stack {@link checkPatches} checks. */
export type PatchStackOptions = ResolveStackOptions & { top?: string };

/**
 * The patch check: resolves config and each stack, merges every game path a
 * judged layer ships a diff for in every run (one per stack and order), and
 * judges every op outcome and diff lint there ({@link judgeOutcomes}). Run
 * ids: `default`, `order-2`, `order-3`… for one stack; `stack-1`,
 * `stack-1.order-2`, `stack-2`… for several. Never throws an expected
 * failure: a `ModkitError` (missing config, broken install, invalid
 * allowlist…) becomes `not-checked` with its code and details as `reason`,
 * and `nothing-to-check` when no judged layer ships a diff.
 */
export async function checkPatches(options: CheckPatchesOptions): Promise<CheckReport> {
  let summary: StackSummary | undefined;
  try {
    const config = resolveConfig(options.cwd, options);
    const install = requireConfigKey(config, "X4_PATH");
    const defaultTop = () =>
      config.keys.X4_MOD_PATH || config.modCandidates.length > 1 ? requireConfigKey(config, "X4_MOD_PATH") : VANILLA_ID;
    const stackOptions = Array.isArray(options.stack) ? options.stack : [options.stack ?? {}];
    const stacks: { top: string; options: PatchStackOptions; stack: Stack }[] = [];
    for (const opts of stackOptions) {
      const top = opts.top ?? defaultTop();
      stacks.push({ top, options: opts, stack: await resolveStack(install, top, opts) });
    }
    if (stacks.length === 0) throw new Error("checkPatches needs at least one stack");
    summary = summarizeStack(stacks[0]!.stack);
    const allowlist =
      typeof options.allowlist === "object"
        ? options.allowlist
        : loadAllowlist(options.allowlist ?? join(findRepoRoot(options.cwd) ?? options.cwd, ALLOWLIST_FILE));
    const judge = options.judge ?? [summary.top];

    const runs: PatchRun[] = [];
    let anyPaths = false;
    for (const [s, { top, options: opts, stack }] of stacks.entries()) {
      const paths = await diffPaths(stack, judge);
      if (paths.length === 0) continue;
      anyPaths = true;
      const prefix = stacks.length > 1 ? `stack-${s + 1}` : "";
      const ordered = [stack];
      if (options.orders === "all") {
        const own = stack.layers.map((l) => l.id).join("\u0000");
        for (const order of allowedOrders(stack).orders) {
          if (order.join("\u0000") !== own) ordered.push(await resolveStack(install, top, { ...opts, order }));
        }
      }
      for (const [o, run] of ordered.entries()) {
        const id = o === 0 ? prefix || "default" : prefix ? `${prefix}.order-${o + 1}` : `order-${o + 1}`;
        const outcomes: OpOutcome[] = [];
        const lints: DiffLint[] = [];
        for (const path of paths) {
          const merged = await mergeDocument(run, path);
          outcomes.push(...merged.outcomes);
          lints.push(...merged.lints);
        }
        runs.push({ id, stack: summarizeStack(run), outcomes, lints });
      }
    }
    if (!anyPaths) return notCheckedReport("patches", { code: "nothing-to-check", details: { judge } }, summary);
    const report = judgeOutcomes(runs, allowlist, { judge, labels: options.labels });
    report.stack = summary;
    return report;
  } catch (error) {
    if (isModkitError(error)) return notCheckedReport("patches", error, summary);
    throw error;
  }
}

/** The game paths, in stack order, where a judged layer ships a diff the game reads. */
async function diffPaths(stack: Stack, judge: string[]): Promise<string[]> {
  const paths = new Set<string>();
  for (const layer of stack.layers) {
    if (!judge.includes(layer.id)) continue;
    for (const source of layer.sources) {
      for (const gamePath of await listSourceFiles(source)) {
        if (!gamePath.endsWith(".xml") || paths.has(gamePath)) continue;
        if (layer.unread.some((u) => u.source === source.name && u.gamePath === gamePath)) continue;
        const bytes = await readSourceFile(source, gamePath);
        if (bytes && isDiff(bytes)) paths.add(gamePath);
      }
    }
  }
  return [...paths];
}

/** Whether an XML file's root element is `<diff>`, skipping a BOM, the prolog, comments and a doctype. */
function isDiff(bytes: Uint8Array): boolean {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 4096)).replace(/^(﻿|ï»¿)/, "");
  const prolog = /^(?:\s+|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?\s*>)*/.exec(head)![0];
  return /^<diff[\s/>]/.test(head.slice(prolog.length));
}
