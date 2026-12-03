import { join } from "node:path";
import { ALLOWLIST_FILE, loadAllowlist, opMatches, type Allowlist, type OpMatcher } from "./allowlist.ts";
import { findRepoRoot, requireConfigKey, resolveConfig, type ResolveConfigOptions } from "./config.ts";
import { isModkitError } from "./errors.ts";
import { mergeDocument } from "./merge/merged-file.ts";
import type { OpOutcome } from "./merge/types.ts";
import { listSourceFiles, readSourceFile } from "./sources.ts";
import { resolveStack, summarizeStack, VANILLA_ID, type ResolveStackOptions, type Stack, type StackSummary } from "./stack.ts";
import {
  buildReport,
  entryRef,
  FindingSet,
  notCheckedReport,
  type CheckReport,
  type Finding,
  type FindingWhy,
} from "./report.ts";

/** One merge of the stack the patch check judges: its id, the stack it used and every op outcome. */
export type PatchRun = { id: string; stack: StackSummary; outcomes: OpOutcome[] };

export type JudgeOptions = {
  /** The judged layers, by content id. Default: the first run's top layer. */
  judge?: string[];
  /** Opaque caller labels, matched against entries' `when.labels` (#49). */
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
 * Findings are deduplicated across runs. An `op` entry that allowed nothing
 * in any run is stale.
 */
export function judgeOutcomes(runs: PatchRun[], allowlist: Allowlist, options: JudgeOptions = {}): CheckReport {
  const stack = runs[0]?.stack;
  const judged = new Set(options.judge ?? (stack ? [stack.top] : []));
  const opEntries = allowlist.entries.flatMap((entry, index) => ("op" in entry ? [{ entry, index, matcher: entry.op as OpMatcher }] : []));
  const used = new Set<number>();
  const findings = new FindingSet();

  for (const run of runs) {
    for (const outcome of run.outcomes) {
      const judgement = judgeOne(outcome);
      if (!judgement) continue;
      const subject = { kind: "op" as const, outcome };
      findings.add(opIdentity(outcome), run.id, { subject, ...judgement });
    }
  }

  return buildReport({
    check: "patches",
    stack,
    runs: runs.map((r) => ({ id: r.id, order: r.stack.order })),
    findings: findings.list(),
    entries: { stale: opEntries.filter((e) => !used.has(e.index)).map((e) => entryRef(e.entry, e.index)) },
  });

  function judgeOne(outcome: OpOutcome): Pick<Finding, "verdict" | "why" | "entry"> | undefined {
    if (outcome.kind === "applied") return undefined;
    if (!judged.has(outcome.at.layer)) return { verdict: "info", why: "not-judged-layer" satisfies FindingWhy };
    if (outcome.kind === "if-false") return { verdict: "info", why: "if-false" };
    if (!ALLOWABLE.has(outcome.kind)) return { verdict: "unallowed" };
    if (outcome.silent) return { verdict: "info", why: "silent" };
    const match = opEntries.find((e) => opMatches(e.matcher, outcome));
    if (!match) return { verdict: "unallowed" };
    used.add(match.index);
    return { verdict: "allowed", entry: entryRef(match.entry, match.index) };
  }
}

function opIdentity(o: OpOutcome): string {
  return JSON.stringify(["op", o.at.layer, o.at.source, o.at.gamePath, o.opIndex, o.kind]);
}

export type CheckPatchesOptions = ResolveConfigOptions &
  JudgeOptions & {
    /** The folder config (and the default allowlist) is resolved from. */
    cwd: string;
    /** The stack to check. `top` defaults to `X4_MOD_PATH`, else vanilla. */
    stack?: ResolveStackOptions & { top?: string };
    /**
     * The allowlist: a loaded one, or a file path. Default `x4-allowlist.json`
     * at the repo root holding `cwd` (or in `cwd` outside a repo); a missing
     * file is an empty allowlist.
     */
    allowlist?: string | Allowlist;
  };

/**
 * The patch check over the default load order: resolves config and the
 * stack, merges every game path a judged layer ships a diff for, and judges
 * every op outcome there ({@link judgeOutcomes}). Never throws an expected
 * failure: a `ModkitError` (missing config, broken install, invalid
 * allowlist…) becomes `not-checked` with its code and details as `reason`,
 * and `nothing-to-check` when no judged layer ships a diff.
 */
export async function checkPatches(options: CheckPatchesOptions): Promise<CheckReport> {
  let summary: StackSummary | undefined;
  try {
    const stack = await stackFromConfig(options);
    summary = summarizeStack(stack);
    const allowlist =
      typeof options.allowlist === "object"
        ? options.allowlist
        : loadAllowlist(options.allowlist ?? join(findRepoRoot(options.cwd) ?? options.cwd, ALLOWLIST_FILE));
    const judge = options.judge ?? [stack.top];
    const paths = await diffPaths(stack, judge);
    if (paths.length === 0) return notCheckedReport("patches", { code: "nothing-to-check", details: { judge } }, summary);
    const outcomes: OpOutcome[] = [];
    for (const path of paths) outcomes.push(...(await mergeDocument(stack, path)).outcomes);
    return judgeOutcomes([{ id: "default", stack: summary, outcomes }], allowlist, { judge, labels: options.labels });
  } catch (error) {
    if (isModkitError(error)) return notCheckedReport("patches", error, summary);
    throw error;
  }
}

/** Resolves the stack a check names: `X4_PATH`, `top` defaulting to `X4_MOD_PATH`, else vanilla. Internal. */
export async function stackFromConfig(options: CheckPatchesOptions): Promise<Stack> {
  const config = resolveConfig(options.cwd, options);
  const install = requireConfigKey(config, "X4_PATH");
  const top =
    options.stack?.top ??
    (config.keys.X4_MOD_PATH || config.modCandidates.length > 1 ? requireConfigKey(config, "X4_MOD_PATH") : VANILLA_ID);
  return resolveStack(install, top, options.stack);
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
