import { hasMatcher, refMatches, type Allowlist, type AllowlistEntry } from "./allowlist.ts";
import { checkAllowlist, resolveCheckStacks, stackRuns, type CheckRunsOptions, type CheckStackOptions, type StackResolver } from "./check-runs.ts";
import { isModkitError } from "./errors.ts";
import { idIndex, type LazyIdIndex, type Reference } from "./id-index.ts";
import { ID_KINDS } from "./id-kinds.ts";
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
} from "./report.ts";
import { summarizeStack, type StackSummary } from "./stack.ts";

/**
 * A reference with where it resolves in one run: for a kind defined once per
 * stack, whether the id is defined there; for a kind defined per language
 * (text), whether it is defined in each language it was looked up in (a
 * language left out is not checked). A broken definition (an index entry
 * whose file is missing or doesn't define the id) is not a definition.
 */
export type ResolvedReference = { reference: Reference; defined: boolean | Record<string, boolean> };

/**
 * One index build of a stack the reference check judges: its id, the stack
 * (and load order) it used, every reference resolved, and every broken file
 * it skipped.
 */
export type ReferenceRun = { id: string; stack: StackSummary; references: ResolvedReference[]; broken?: BrokenFile[] };

export type JudgeReferencesOptions = {
  /** The judged layers, by content id. Default: the first run's top layer. */
  judge?: string[];
  /** Opaque caller labels; an entry with `when.labels` is active only when they are all among these. */
  labels?: string[];
  /** The languages a per-language reference (text) is judged in. Default `["044"]` (English). */
  languages?: string[];
};

/** The language a per-language reference is judged in by default: English. */
const DEFAULT_LANGUAGES = ["044"];

/**
 * Judges references against an allowlist, purely. A reference that resolves
 * is no finding. A dangling one (for text: undefined in at least one of
 * `languages`, one finding naming them all, sorted):
 * - in a layer that isn't judged (by provenance): `info`, `why: "not-judged-layer"`;
 * - else `allowed` by the first active `ref` entry for its layer, kind and
 *   id (every language), else `unallowed`.
 *
 * A broken file, never allowlistable: `unallowed` in a judged layer, else
 * `info`, `not-judged-layer`.
 *
 * Findings are deduplicated across runs by (subject identity, verdict). A
 * `ref` entry that allowed nothing in every run where it was active is
 * stale; one active in no run is inactive.
 */
export function judgeReferences(runs: ReferenceRun[], allowlist: Allowlist, options: JudgeReferencesOptions = {}): CheckReport {
  const stack = runs[0]?.stack;
  const judged = new Set(options.judge ?? (stack ? [stack.top] : []));
  const labels = options.labels ?? [];
  const languages = options.languages ?? DEFAULT_LANGUAGES;
  const usage = new EntryUsage(allowlist.entries.flatMap((entry, index) => ("ref" in entry ? [{ entry, index }] : [])));
  const findings = new FindingSet();

  for (const run of runs) {
    const active = usage.activeIn({ gameVersion: run.stack.gameVersion, layers: run.stack.order, labels });
    addBrokenFiles(findings, run.id, run.broken ?? [], judged);
    for (const { reference, defined } of run.references) {
      let dangling: string[] | undefined;
      if (typeof defined === "boolean") {
        if (defined) continue;
      } else {
        dangling = languages.filter((l) => defined[l] === false).sort();
        if (dangling.length === 0) continue;
      }
      const subject: Finding["subject"] = { kind: "reference", reference, idKind: reference.kind, ...(dangling ? { languages: dangling } : {}) };
      findings.add(referenceIdentity(reference, dangling), run.id, { subject, ...judgeOne(reference, active) });
    }
  }

  return buildReport({
    check: "references",
    stack,
    runs: runs.map((r) => ({ id: r.id, order: r.stack.order })),
    findings: findings.list(),
    entries: usage.lists({ stale: true }),
  });

  function judgeOne(reference: Reference, active: { entry: AllowlistEntry; index: number }[]): Pick<Finding, "verdict" | "why" | "entry"> {
    if (!judged.has(reference.at.layer)) return { verdict: "info", why: "not-judged-layer" };
    const match = active.find((e) => hasMatcher(e.entry, "ref") && refMatches(e.entry.ref, reference));
    if (!match) return { verdict: "unallowed" };
    usage.use(match.index);
    return { verdict: "allowed", entry: entryRef(match.entry, match.index) };
  }
}

function referenceIdentity(r: Reference, languages: string[] | undefined): string {
  return JSON.stringify(["reference", r.kind, r.id, r.at.layer, r.at.source, r.at.gamePath, r.at.line, r.path, r.attribute, r.via, r.language, languages]);
}

export type CheckReferencesOptions = CheckRunsOptions &
  JudgeReferencesOptions & {
    /** The folder config (and the default allowlist) is resolved from. */
    cwd: string;
    /**
     * The stack to check, or several judged together. With no `top`: the
     * repo's one test extension with `X4_MOD_PATH` as an extra layer, else
     * `X4_MOD_PATH`, else `not-checked` with `mod-not-found`; with the test
     * extension, `judge` defaults to the mod and the test extension. The
     * report's `stack` is the first.
     */
    stack?: CheckStackOptions | CheckStackOptions[];
    /** `default`: each stack in its own order. `all`: also every other order its dependencies allow, judged together. */
    orders?: "default" | "all";
    /** The allowlist: a loaded one, or a file path. Default `x4-allowlist.json` at the repo root. */
    allowlist?: string | Allowlist;
    /** Top-level folders references are read from, as for `buildIdIndex`. Default `md`, `aiscripts`, `libraries`, `index`, `t` (text entries, read in `languages` only). */
    scope?: string[];
    /** How each stack is resolved. Default `resolveStack`. */
    resolveStack?: StackResolver;
  };

/**
 * The reference check: resolves config and each stack, builds the id index
 * in every run (one per stack and order), resolves every reference against
 * the run's definitions, and judges the dangling ones ({@link judgeReferences}).
 * References are read from merged files, so a reference a judged layer's diff
 * adds to a base file is that layer's, and one built from a variable is no
 * reference. A file that isn't well-formed is skipped (with the path it is
 * merged into); in a judged layer, whose files are also decoded as strict
 * UTF-8, it is one `file` finding, and so is one that isn't UTF-8.
 * Run ids as for `checkPatches`. Never throws an expected failure:
 * a `ModkitError` becomes `not-checked` with its code and details as
 * `reason`, and `nothing-to-check` when no judged layer holds a reference in
 * any run.
 */
export async function checkReferences(options: CheckReferencesOptions): Promise<CheckReport> {
  let summary: StackSummary | undefined;
  try {
    const { install, stacks, judge: defaultJudge } = await resolveCheckStacks(options);
    summary = summarizeStack(stacks[0]!.stack);
    const allowlist = checkAllowlist(options);
    const judge = options.judge ?? defaultJudge;
    const languages = (options.languages ?? DEFAULT_LANGUAGES).map((l) => (/^\d{1,3}$/.test(l) ? l.padStart(3, "0") : l));

    const runs: ReferenceRun[] = [];
    let ordersTruncated = false;
    let anyJudged = false;
    for (const [index, checkStack] of stacks.entries()) {
      const { runs: orderRuns, truncated } = await stackRuns(install, checkStack, index, stacks.length, options.orders, options.resolveStack);
      ordersTruncated ||= truncated;
      for (const { id, stack: run } of orderRuns) {
        const ids = await idIndex(run, { languages, judged: judge, ...(options.scope === undefined ? {} : { scope: options.scope }) });
        const references: ResolvedReference[] = [];
        for (const reference of ids.references) {
          if (judge.includes(reference.at.layer)) anyJudged = true;
          references.push({ reference, defined: await resolve(ids, reference, languages) });
        }
        // A judged layer's broken file is a finding; other layers' are skipped silently.
        const broken = ids.broken.filter((b) => judge.includes(b.at.layer));
        runs.push({ id, stack: summarizeStack(run), references, ...(broken.length > 0 ? { broken } : {}) });
      }
    }
    if (!anyJudged) return notCheckedReport("references", { code: "nothing-to-check", details: { judge } }, summary);
    const report = judgeReferences(runs, allowlist, { judge, labels: options.labels, languages });
    report.stack = summary;
    if (ordersTruncated) report.ordersTruncated = true;
    return report;
  } catch (error) {
    if (isModkitError(error)) return notCheckedReport("references", error, summary);
    throw error;
  }
}

/** The id kinds defined per language (merge rule 4). */
const PER_LANGUAGE_KINDS = new Set<string>(ID_KINDS.filter((k) => "perLanguage" in k.definition).map((k) => k.kind));

/**
 * Where a reference resolves. A per-language kind is looked up in each of
 * `languages`, or only in its own language when the reference is nested in a
 * text entry (`reference.language`).
 */
async function resolve(index: LazyIdIndex, reference: Reference, languages: string[]): Promise<ResolvedReference["defined"]> {
  const defined = async (language?: string) =>
    (await index.definitions(reference.kind, reference.id, language)).some((d) => d.broken === undefined);
  if (!PER_LANGUAGE_KINDS.has(reference.kind)) return await defined();
  const lookIn = reference.language === undefined ? languages : languages.filter((l) => l === reference.language);
  const result: Record<string, boolean> = {};
  for (const l of lookIn) result[l] = await defined(l);
  return result;
}
