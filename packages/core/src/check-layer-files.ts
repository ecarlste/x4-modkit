import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileMatches, hasMatcher, UNALLOWABLE_FILE_PROBLEMS, type Allowlist, type AllowlistEntry } from "./allowlist.ts";
import { isNotFound } from "./catalog.ts";
import { checkAllowlist, resolveCheckStacks, stackRuns, type CheckRunsOptions, type CheckStackOptions, type StackResolver } from "./check-runs.ts";
import { isModkitError } from "./errors.ts";
import { brokenFile } from "./merge/merged-file.ts";
import {
  buildReport,
  entryRef,
  EntryUsage,
  FindingSet,
  notCheckedReport,
  type BrokenFile,
  type CheckReport,
  type Finding,
} from "./report.ts";
import { listSourceFiles, readSourceFile } from "./sources.ts";
import { summarizeStack, VANILLA_ID, type Layer, type StackSummary } from "./stack.ts";
import type { XDocument } from "./xml/dom.ts";
import { parseXml, type FileProvenance } from "./xml/parse.ts";

/** A problem the layer-files check found in one shipped file: a `file` finding's subject, without its `kind`. */
type FileFinding = BrokenFile;

/** A judged layer's shipped `.xml` file, parsed. */
type ShippedXml = { layer: Layer; at: FileProvenance; doc: XDocument };

/**
 * One rule over a parsed shipped file: the problems it finds there, if any.
 * Every rule sees every parsed file and picks the ones it applies to.
 */
type FileRule = (file: ShippedXml) => FileFinding[];

/** `content-id`: a layer's `content.xml` `id` is its folder name. */
const contentId: FileRule = ({ layer, at, doc }) => {
  if (at.source !== CONTENT_SOURCE || at.gamePath !== CONTENT_XML) return [];
  const root = doc.documentElement;
  const id = root?.tagName === "content" ? root.getAttribute("id") : null;
  const folder = basename(layer.folder);
  if (id === folder) return [];
  const detail = id === null ? `no id; the folder name is "${folder}"` : `id "${id}" is not the folder name "${folder}"`;
  return [{ problem: "content-id", at: { ...at, ...(root ? { line: root.at.line } : {}) }, detail }];
};

/** The rules run on every parsed shipped file, in order. */
const RULES: readonly FileRule[] = [contentId];

const CONTENT_XML = "content.xml";
/** The source a layer's `content.xml` is read from: its folder, as a loose file. */
const CONTENT_SOURCE = "loose";

export type CheckLayerFilesOptions = CheckRunsOptions & {
  /** The folder config (and the default allowlist) is resolved from. */
  cwd: string;
  /**
   * The stack whose layers are checked, or several. With no `top`: the
   * repo's one test extension with `X4_MOD_PATH` as an extra layer, else
   * `X4_MOD_PATH`, else `not-checked` with `mod-not-found`. The report's
   * `stack` is the first.
   */
  stack?: CheckStackOptions | CheckStackOptions[];
  /**
   * The judged layers, by content id: only their files are read. Default: as
   * for the other checks, the first stack's top, or with the test extension,
   * the mod and the test extension.
   */
  judge?: string[];
  /** Opaque caller labels; an entry with `when.labels` is active only when they are all among these. */
  labels?: string[];
  /** The allowlist: a loaded one, or a file path. Default `x4-allowlist.json` at the repo root. */
  allowlist?: string | Allowlist;
  /** How each stack is resolved. Default `resolveStack`. */
  resolveStack?: StackResolver;
};

/**
 * The layer-files check: reads every shipped file of every judged layer in
 * each stack (its `content.xml` and every `.xml` in its loose folder and
 * catalogs; other layers' files are never read) and reports, as `file`
 * findings:
 * - `not-utf8` (with the byte offset) and `not-well-formed` (with the
 *   parser's line and reason) for every `.xml`: never allowlistable;
 * - `content-id` when `content.xml`'s `id` isn't the layer's folder name.
 *
 * A finding other than an encoding or parse problem is `allowed` by the first
 * active `file` allowlist entry for its layer, file and problem, else
 * `unallowed`. A `file` entry that allowed nothing where active is stale.
 * One run per stack (`default`, or `stack-1`…); the load order doesn't
 * change a shipped file. Never throws an expected failure: a `ModkitError`
 * becomes `not-checked`, and `nothing-to-check` when no stack holds a judged
 * layer.
 */
export async function checkLayerFiles(options: CheckLayerFilesOptions): Promise<CheckReport> {
  let summary: StackSummary | undefined;
  try {
    const { install, stacks, judge: defaultJudge } = await resolveCheckStacks(options);
    summary = summarizeStack(stacks[0]!.stack);
    const allowlist = checkAllowlist(options);
    const judged = new Set(options.judge ?? defaultJudge);
    const labels = options.labels ?? [];
    const usage = new EntryUsage(allowlist.entries.flatMap((entry, index) => ("file" in entry ? [{ entry, index }] : [])));
    const findings = new FindingSet();
    // A layer's files don't depend on the stack it is in: each folder is read once.
    const byFolder = new Map<string, Promise<FileFinding[]>>();

    const runs: CheckReport["runs"] = [];
    let anyJudged = false;
    for (const [s, checked] of stacks.entries()) {
      const { runs: stackRunList } = await stackRuns(install, checked, s, stacks.length, "default", options.resolveStack);
      for (const { id, stack } of stackRunList) {
        const run = summarizeStack(stack);
        runs.push({ id, order: run.order });
        const active = usage.activeIn({ gameVersion: run.gameVersion, layers: run.order, labels });
        for (const layer of stack.layers.filter((l) => judged.has(l.id))) {
          anyJudged = true;
          let read = byFolder.get(layer.folder);
          if (!read) byFolder.set(layer.folder, (read = layerFindings(layer)));
          for (const file of await read) findings.add(identity(file), id, { subject: { kind: "file", ...file }, ...judgeOne(file, active) });
        }
      }
    }
    if (!anyJudged) return notCheckedReport("layer-files", { code: "nothing-to-check", details: { judge: [...judged] } }, summary);
    return buildReport({ check: "layer-files", stack: summary, runs, findings: findings.list(), entries: usage.lists({ stale: true }) });

    function judgeOne(file: FileFinding, active: { entry: AllowlistEntry; index: number }[]): Pick<Finding, "verdict" | "entry"> {
      if (UNALLOWABLE_FILE_PROBLEMS.includes(file.problem)) return { verdict: "unallowed" };
      const match = active.find((e) => hasMatcher(e.entry, "file") && fileMatches(e.entry.file, file));
      if (!match) return { verdict: "unallowed" };
      usage.use(match.index);
      return { verdict: "allowed", entry: entryRef(match.entry, match.index) };
    }
  } catch (error) {
    if (isModkitError(error)) return notCheckedReport("layer-files", error, summary);
    throw error;
  }
}

function identity(file: FileFinding): string {
  const { at } = file;
  return JSON.stringify(["file", file.problem, at.layer, at.source, at.gamePath, at.line, file.detail]);
}

/** Every problem in one layer's shipped `.xml` files: its `content.xml` first, then each source's files, lowest source first. */
async function layerFindings(layer: Layer): Promise<FileFinding[]> {
  const found: FileFinding[] = [];
  const check = (bytes: Uint8Array, at: FileProvenance) => {
    let doc: XDocument;
    try {
      doc = parseXml(bytes, at, { fatal: true });
    } catch (error) {
      const broken = brokenFile(error);
      if (!broken) throw error;
      found.push(broken);
      return;
    }
    for (const rule of RULES) found.push(...rule({ layer, at, doc }));
  };

  if (layer.id !== VANILLA_ID) {
    const bytes = await readContentXml(layer.folder);
    if (bytes) check(bytes, { layer: layer.id, source: CONTENT_SOURCE, gamePath: CONTENT_XML });
  }
  for (const source of layer.sources) {
    for (const gamePath of await listSourceFiles(source)) {
      if (!gamePath.endsWith(".xml")) continue;
      const bytes = await readSourceFile(source, gamePath);
      if (bytes) check(bytes, { layer: layer.id, source: source.name, gamePath });
    }
  }
  return found;
}

async function readContentXml(folder: string): Promise<Uint8Array | undefined> {
  try {
    return await readFile(join(folder, CONTENT_XML));
  } catch (error) {
    if (isNotFound(error)) return undefined;
    throw error;
  }
}
