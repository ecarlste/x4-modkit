import { join } from "node:path";
import { matchesGlob } from "node:path/posix";
import {
  ALLOWLIST_FILE,
  defMatches,
  loadAllowlist,
  opMatches,
  type Allowlist,
  type AllowlistEntry,
  type DefMatcher,
  type OpMatcher,
} from "./allowlist.ts";
import { findRepoRoot, requireConfigKey, resolveConfig, type ResolveConfigOptions } from "./config.ts";
import { isModkitError } from "./errors.ts";
import { DEFINITIONS } from "./id-kinds.ts";
import { languageFileLanguage, mergeDocument } from "./merge/merged-file.ts";
import { mergedText } from "./merge/text.ts";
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
 * - `shadowed` (dead content): `info`, `why: "identical"` when the losing
 *   copy equals the winner canonically, else `allowed` by the first `def`
 *   entry matching it, else `unallowed`;
 * - anything else (`text-replace`, `bad-pos`, `bad-sel`, `unread`…):
 *   `unallowed`, never allowlistable.
 *
 * Per lint, never allowlistable: in a layer that isn't judged, `info`,
 * `not-judged-layer`; a `relative-if`, `unallowed`; any other (`xsd-*`),
 * `info`, `why: "lint"`.
 *
 * Only entries active in a run (their `when` holds for its stack and
 * `labels`) allow anything there. Findings are deduplicated across runs by
 * (subject identity, verdict). An `op` or `def` entry that allowed nothing in
 * every run where it was active is stale; one active in no run is inactive.
 */
export function judgeOutcomes(runs: PatchRun[], allowlist: Allowlist, options: JudgeOptions = {}): CheckReport {
  const stack = runs[0]?.stack;
  const judged = new Set(options.judge ?? (stack ? [stack.top] : []));
  const labels = options.labels ?? [];
  const usage = new EntryUsage(allowlist.entries.flatMap((entry, index) => ("op" in entry || "def" in entry ? [{ entry, index }] : [])));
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
    if (outcome.kind === "shadowed" && outcome.definition) {
      if (outcome.definition.identical) return { verdict: "info", why: "identical" };
      return allowedBy(active.find((e) => "def" in e.entry && defMatches(e.entry.def as DefMatcher, outcome)));
    }
    if (!ALLOWABLE.has(outcome.kind)) return { verdict: "unallowed" };
    if (outcome.silent) return { verdict: "info", why: "silent" };
    return allowedBy(active.find((e) => "op" in e.entry && opMatches(e.entry.op as OpMatcher, outcome)));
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
 * judged layer ships a diff, a first-wins definition file or an unread file
 * for in every run (one per stack and order), finds the text writes in a
 * judged layer that a later write replaced, and judges every op outcome
 * (dead content included) and diff lint there ({@link judgeOutcomes}). Run
 * ids: `default`, `order-2`, `order-3`… for one stack; `stack-1`,
 * `stack-1.order-2`, `stack-2`… for several. Never throws an expected
 * failure: a `ModkitError` (missing config, broken install, invalid
 * allowlist…) becomes `not-checked` with its code and details as `reason`,
 * and `nothing-to-check` when no judged layer ships any of those, nor text.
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
      const { paths, languages } = await judgedFiles(stack, judge);
      if (paths.length === 0 && languages.length === 0) continue;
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
        for (const language of languages) outcomes.push(...(await shadowedText(run, language, judge)));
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
async function shadowedText(stack: Stack, language: string, judge: string[]): Promise<OpOutcome[]> {
  const text = await mergedText(stack, language);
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
