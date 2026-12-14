import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileMatches, hasMatcher, type Allowlist, type AllowlistEntry } from "./allowlist.ts";
import { isNotFound } from "./catalog.ts";
import { CONTENT_XML } from "./content-xml.ts";
import { checkAllowlist, resolveCheckStacks, stackRuns, type CheckRunsOptions, type CheckStackOptions, type StackResolver } from "./check-runs.ts";
import { isModkitError } from "./errors.ts";
import { skipBrokenFile } from "./merge/merged-file.ts";
import { baseXsdSet } from "./schema.ts";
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
  type FileProblem,
} from "./report.ts";
import { listSourceFiles, readSourceFile } from "./sources.ts";
import { summarizeStack, VANILLA_ID, type Layer, type Stack, type StackSummary } from "./stack.ts";
import { XElement, type XDocument } from "./xml/dom.ts";
import type { XsdNode, XsdSet } from "./xsd.ts";
import { parseXml, type FileProvenance } from "./xml/parse.ts";

/**
 * What a layer-files rule found in one shipped file: a `file` finding's
 * subject, without its `kind`. With `why`, it is reported as `info`
 * and never judged: a rule that couldn't run on the file says so.
 */
type FileFinding = BrokenFile & { why?: FindingWhy };

/** A judged layer's shipped `.xml` file, parsed. */
type ShippedXml = { layer: Layer; at: FileProvenance; doc: XDocument };

/** A script kind's schemas in the base layer: the element names they declare, or the first schema the base layer lacks. */
type ScriptSchemas = { declared: ReadonlySet<string> } | { missing: string };

/** What the rules know beyond the file: each script kind's schemas. */
type RuleContext = { schemas: ReadonlyMap<ScriptKind, ScriptSchemas> };

/**
 * One rule over a parsed shipped file: the problems it finds there, if any.
 * Every rule sees every parsed file and picks the ones it applies to.
 */
type FileRule = (file: ShippedXml, context: RuleContext) => FileFinding[];

/** A script folder the check lints: `md/` (MD scripts) or `aiscripts/` (AI scripts). */
type ScriptKind = "md" | "aiscripts";

/** Each script kind's schema in the base layer, beside `libraries/common.xsd`. */
const SCRIPT_XSD: Record<ScriptKind, string> = { md: "libraries/md.xsd", aiscripts: "libraries/aiscripts.xsd" };
const COMMON_XSD = "libraries/common.xsd";

/**
 * The script folder of an MD or AI script or a diff of one: `md` or
 * `aiscripts` for a file directly in it, also below an `extensions/<folder>/`
 * prefix (a file for another extension, which X4 reads by the same rules).
 * Else undefined.
 */
function scriptFolder({ at }: ShippedXml): ScriptKind | undefined {
  return /^(?:extensions\/[^/]+\/)?(md|aiscripts)\/[^/]+\.xml$/.exec(at.gamePath)?.[1] as ScriptKind | undefined;
}

/** The script kind of a file directly under the layer's own `md/` or `aiscripts/` (not `extensions/<folder>/`'s) that isn't a diff, else undefined. */
function scriptKind(file: ShippedXml): ScriptKind | undefined {
  const { at, doc } = file;
  if (at.gamePath === CONTENT_XML && at.source === CONTENT_SOURCE) return undefined;
  if (at.gamePath.startsWith("extensions/") || doc.documentElement?.tagName === "diff") return undefined;
  return scriptFolder(file);
}

/** A diff's ops: its root's child elements. None for a file that isn't a diff. */
function diffOps(doc: XDocument): ReadonlySet<XElement> {
  const root = doc.documentElement;
  return new Set(root?.tagName === "diff" ? root.childNodes.filter((n) => n instanceof XElement) : []);
}

/** Every element in a document, or an element and every element below it, in document order. */
function* elementsOf(node: XDocument | XElement): Generator<XElement> {
  const walk = function* (element: XElement): Generator<XElement> {
    yield element;
    for (let child = element.firstChild; child; child = child.nextSibling) if (child instanceof XElement) yield* walk(child);
  };
  const top = node instanceof XElement ? node : node.documentElement;
  if (top) yield* walk(top);
}

/**
 * `unknown-element`: a script's element whose name its kind's schemas don't
 * declare, once per name at its first line. Element names only, not content
 * models. Without the schemas, `elements-unchecked` (info) instead.
 */
const unknownElement: FileRule = (file, { schemas }) => {
  const kind = scriptKind(file);
  const schema = kind && schemas.get(kind);
  if (!kind || !schema) return [];
  if ("missing" in schema) {
    const root = file.doc.documentElement;
    return [
      {
        problem: "elements-unchecked",
        at: { ...file.at, ...lineOf(root) },
        detail: `element names not checked: the base layer has no ${schema.missing}`,
        why: "no-schema",
      },
    ];
  }
  const first = new Map<string, XElement>();
  const { declared } = schema;
  for (const element of elementsOf(file.doc)) if (!declared.has(element.tagName) && !first.has(element.tagName)) first.set(element.tagName, element);
  const xsds = `${basename(SCRIPT_XSD[kind])} or ${basename(COMMON_XSD)}`;
  return [...first.values()].map((element) => ({
    problem: "unknown-element",
    at: { ...file.at, ...lineOf(element) },
    detail: `<${element.tagName}> is not declared in ${xsds}`,
  }));
};

/** `content-id`: a layer's `content.xml` `id` is its folder name. */
const contentId: FileRule = ({ layer, at, doc }) => {
  if (at.source !== CONTENT_SOURCE || at.gamePath !== CONTENT_XML) return [];
  const root = doc.documentElement;
  const id = root?.tagName === "content" ? root.getAttribute("id") : null;
  const folder = basename(layer.folder);
  if (id === folder) return [];
  const detail = id === null ? `no id; the folder name is "${folder}"` : `id "${id}" is not the folder name "${folder}"`;
  return [{ problem: "content-id", at: { ...at, ...lineOf(root) }, detail }];
};

/** Each script kind's root element, whose `name` is the script's name. */
const SCRIPT_ROOT: Record<ScriptKind, string> = { md: "mdscript", aiscripts: "aiscript" };

/**
 * `script-name`: a script's root is `<mdscript>` (or `<aiscript>`), and its
 * `name` is the file name, ignoring case. A script with another root has no
 * script name, and is reported too.
 */
const scriptName: FileRule = (file) => {
  const kind = scriptKind(file);
  const root = file.doc.documentElement;
  if (!kind || !root) return [];
  const fileName = basename(file.at.gamePath, ".xml");
  if (root.tagName !== SCRIPT_ROOT[kind]) {
    const detail = `the root is <${root.tagName}>, not <${SCRIPT_ROOT[kind]} name="${fileName}">`;
    return [{ problem: "script-name", at: { ...file.at, ...lineOf(root) }, detail }];
  }
  const name = root.getAttribute("name");
  if (name?.toLowerCase() === fileName.toLowerCase()) return [];
  const detail = name === null ? `no name; the file name is "${fileName}"` : `name "${name}" is not the file name "${fileName}"`;
  return [{ problem: "script-name", at: { ...file.at, ...lineOf(root) }, detail }];
};

/** `duplicate-cue`: an MD script's cue whose name an earlier cue in the same script already has, at any depth. */
const duplicateCue: FileRule = (file) => {
  if (scriptKind(file) !== "md") return [];
  const first = new Map<string, XElement>();
  const found: FileFinding[] = [];
  for (const cue of elementsOf(file.doc)) {
    const name = cue.tagName === "cue" ? cue.getAttribute("name") : null;
    if (name === null) continue;
    const earlier = first.get(name);
    if (!earlier) first.set(name, cue);
    else found.push({ problem: "duplicate-cue", at: { ...file.at, ...lineOf(cue) }, detail: `cue "${name}" is also at line ${earlier.at.line ?? "?"}` });
  }
  return found;
};

/** A number or a closing parenthesis, then a unit, then a property lookup: `($x)Cr.formatted`, `100Cr.formatted`. */
const UNIT_LOOKUP = /(?:\)|(?<![\w$.])\d+(?:\.\d+)?)\s*(?:Cr|ct|km|ms|min|mps|deg|rad|m|s|h)\.[A-Za-z_$]/;


/**
 * The attribute a diff op sets from its text: a `replace` whose `sel` ends
 * in `/@name`, or an `add` with `type="@name"`. Else undefined.
 */
function opAttribute(op: XElement): string | undefined {
  if (op.tagName === "replace") return /\/@([^/]+)$/.exec(op.getAttribute("sel") ?? "")?.[1];
  if (op.tagName === "add") return /^@(.+)$/.exec(op.getAttribute("type") ?? "")?.[1];
  return undefined;
}

/**
 * The expressions an MD or AI script, or a diff of one, holds: every
 * attribute value of an element that isn't a diff op, and the text of an
 * op that sets an attribute from it (named `@name`). A diff's ops' own
 * attributes are XPath and aren't expressions.
 */
function* expressions(doc: XDocument): Generator<{ element: XElement; name: string; value: string }> {
  const ops = diffOps(doc);
  for (const element of elementsOf(doc)) {
    if (!ops.has(element)) {
      for (const { name, value } of element.attributes) yield { element, name, value };
      continue;
    }
    const attribute = opAttribute(element);
    if (attribute !== undefined) yield { element, name: `@${attribute}`, value: element.textContent.trim() };
  }
}

/**
 * A rule over the expressions of MD and AI scripts and diffs of them (also
 * for another extension, under `extensions/<folder>/`): one `problem`
 * finding per expression that `pattern` matches with its quoted strings
 * left out, its detail the expression as written then `explanation`.
 */
function expressionRule(problem: FileProblem, pattern: RegExp, explanation: string): FileRule {
  return (file) => {
    if (!scriptFolder(file)) return [];
    const found: FileFinding[] = [];
    for (const { element, name, value } of expressions(file.doc)) {
      if (!pattern.test(value.replace(/'[^']*'/g, "''"))) continue;
      found.push({ problem, at: { ...file.at, ...lineOf(element) }, detail: `${name}="${value}": ${explanation}` });
    }
    return found;
  };
}

/**
 * `unit-lookup`: an expression with a property lookup straight on a unit
 * value.
 * X4 refuses it at load ("Property lookup on numeric unit expression not
 * allowed, parentheses required"): `($x)Cr.formatted` must be
 * `(($x)Cr).formatted`.
 */
const unitLookup = expressionRule("unit-lookup", UNIT_LOOKUP, "a property lookup on a numeric unit expression needs parentheses");

/**
 * A term that starts with `@` and ends in `?`: no space, `,`, `(`, `)`, `[`, `]`, `=`, quote or
 * operator (`+ - * / < > ! : | &`) in it outside a `{…}` lookup (nested once at most), and one of
 * those or the end after it. An operator ends a term, so `@$a+$b?` is two terms, as in
 * x4-headhunter-swi-patch#52's own check, but `@$x.{$y-1}?` is one.
 */
const AT_OPTIONAL = /@(?:[^\s,()[\]='"+\-*/<>!:|&{}]|\{(?:[^{}]|\{[^{}]*\})*\})+\?(?=[\s,()[\]='"+\-*/<>!:|&]|$)/;

/**
 * `at-optional`: an expression term that combines `@` with `?`. X4 refuses it at load ("'@' cannot
 * be combined with '?'") and never loads the script; `?` alone already
 * tolerates a missing value.
 */
const atOptional = expressionRule("at-optional", AT_OPTIONAL, "'@' cannot be combined with '?': drop the '@', since '?' alone tolerates a missing value");

/** A cue's attributes that check its non-event conditions by time or once, so it needs no event condition. */
const CHECKED_BY = ["checkinterval", "checktime", "onfail"];

/**
 * `nonevent-cue`: a cue in an MD script or a diff of one (also for another
 * extension, under `extensions/<folder>/`) whose conditions are all non-event ones (none `event_*`, at any depth) and which has no
 * `checkinterval`, `checktime` or `onfail`. X4 refuses it at load ("Found
 * non-event condition ..., event condition required"). Only cues written
 * whole in the file: a diff that changes a cue elsewhere isn't merged here.
 */
const noneventCue: FileRule = (file) => {
  if (scriptFolder(file) !== "md") return [];
  const found: FileFinding[] = [];
  for (const cue of elementsOf(file.doc)) {
    if (cue.tagName !== "cue" || CHECKED_BY.some((name) => cue.hasAttribute(name))) continue;
    const conditions = cue.childNodes.find((n): n is XElement => n instanceof XElement && n.tagName === "conditions");
    const conditionElements = conditions ? [...elementsOf(conditions)].slice(1) : [];
    if (!conditionElements.length || conditionElements.some((condition) => condition.tagName.startsWith("event_"))) continue;
    const detail = `cue "${cue.getAttribute("name") ?? "?"}" has only non-event conditions: give it checkinterval, checktime or onfail (X4: event condition required)`;
    found.push({ problem: "nonevent-cue", at: { ...file.at, ...lineOf(cue) }, detail });
  }
  return found;
};

/**
 * Whether a shipped file is a language file or neutral text file X4 reads:
 * directly under `t/` at the layer's top, not `extensions/<folder>/t/`
 * (which X4 never reads).
 */
const isTextFile = ({ at }: ShippedXml) => /^t\/[^/]+\.xml$/.test(at.gamePath);

/**
 * The `<t>` id a diff op sets the text of, from its text: a `replace` whose
 * `sel` ends in `/text()`, its id read from a `t[@id='…']` step right before
 * that, else `?`. Undefined for any other op.
 */
function opTextId(op: XElement): string | undefined {
  const sel = op.tagName === "replace" ? op.getAttribute("sel") : null;
  if (!sel?.endsWith("/text()")) return undefined;
  return /\bt\[@id=(['"])([^'"]*)\1\]\/text\(\)$/.exec(sel)?.[2] ?? "?";
}

/**
 * `text-paren`: a `<t>`'s text in a language file or neutral text file,
 * written whole or in a diff (a `<t>` an op adds, or a `replace` of a `<t>`'s
 * `text()`), with a parenthesis not escaped as `\(` or `\)`. X4 reads
 * `(...)` in text as a comment and drops it.
 */
const textParen: FileRule = (file) => {
  if (!isTextFile(file)) return [];
  const ops = diffOps(file.doc);
  const found: FileFinding[] = [];
  for (const element of elementsOf(file.doc)) {
    const id = ops.has(element) ? opTextId(element) : element.tagName === "t" ? (element.getAttribute("id") ?? "?") : undefined;
    if (id === undefined || !/(?<!\\)[()]/.test(element.textContent)) continue;
    const detail = `t ${id} has an unescaped parenthesis (X4 drops "(...)" as a comment; write \\( and \\)): ${element.textContent}`;
    found.push({ problem: "text-paren", at: { ...file.at, ...lineOf(element) }, detail });
  }
  return found;
};

/** An element's `line`, as a location's optional field: none for no element (a document without a root). */
function lineOf(element: XElement | null): { line?: number } {
  return element?.at.line !== undefined ? { line: element.at.line } : {};
}

/** The rules run on every parsed shipped file, in order. */
const RULES: readonly FileRule[] = [contentId, unknownElement, scriptName, duplicateCue, textParen, unitLookup, atOptional, noneventCue];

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
 * - `content-id` when `content.xml`'s `id` isn't the layer's folder name;
 * - for MD and AI scripts (`md/*.xml`, `aiscripts/*.xml` that aren't diffs:
 *   diffs are `checkPatches`' to judge): `unknown-element` for an element name
 *   the base layer's `md.xsd` (or `aiscripts.xsd`) and `common.xsd` don't
 *   declare, `script-name` when `<mdscript name>` (or `<aiscript name>`) isn't
 *   the file name, ignoring case, or the root is another element, and in MD scripts `duplicate-cue` for a cue
 *   name used twice. Without those schemas, each script gets an `info`
 *   `elements-unchecked` (why `no-schema`) instead of the element-name rule;
 * - four load-error lints that read diffs too, each file as shipped:
 *   `text-paren` for a `<t>`'s text in a language file or neutral text file
 *   (`t/*.xml` at the layer's top, not `extensions/<folder>/t/`, which X4
 *   never reads), written whole or set by a `replace` of its `text()`, with a
 *   parenthesis not escaped as `\(` or `\)`; `unit-lookup` for an attribute
 *   value in `md/*.xml` or `aiscripts/*.xml` (also below an
 *   `extensions/<folder>/` prefix) with a property lookup straight on a unit
 *   value (`($x)Cr.formatted`), a diff op's own XPath attributes left out and
 *   the text of an op that sets an attribute read; `at-optional` for an
 *   expression term in the same values that combines `@` with `?` (`@$x?`);
 *   `nonevent-cue` for a cue in
 *   `md/*.xml` (also below `extensions/<folder>/`) whose conditions are all
 *   non-event ones, with no `checkinterval`, `checktime` or `onfail` (only
 *   cues written whole in the file: a diff that changes a cue elsewhere isn't
 *   merged here).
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
    const byFolder = new Map<string, Promise<LayerFinding[]>>();
    // The schemas are the base layer's, the same in every stack of one install.
    const context = await ruleContext(stacks[0]!.stack);

    const runs: CheckReport["runs"] = [];
    let anyJudged = false;
    for (const [index, checkStack] of stacks.entries()) {
      for (const { id, stack } of (await stackRuns(install, checkStack, index, stacks.length, "default", options.resolveStack)).runs) {
        const run = summarizeStack(stack);
        runs.push({ id, order: run.order });
        const active = usage.activeIn({ gameVersion: run.gameVersion, layers: run.order, labels });
        for (const layer of stack.layers.filter((l) => judged.has(l.id))) {
          anyJudged = true;
          let read = byFolder.get(layer.folder);
          if (!read) byFolder.set(layer.folder, (read = layerFindings(layer, context)));
          for (const finding of await read) {
            if ("broken" in finding) addBrokenFiles(findings, id, [finding.broken], judged);
            else findings.add(identity(finding.file), id, { subject: fileSubject(finding.file), ...judgeOne(finding.file, active) });
          }
        }
      }
    }
    if (!anyJudged) return notCheckedReport("layer-files", { code: "nothing-to-check", details: { judge: [...judged] } }, summary);
    return buildReport({ check: "layer-files", stack: summary, runs, findings: findings.list(), entries: usage.lists({ stale: true }) });

    function judgeOne(file: FileFinding, active: { entry: AllowlistEntry; index: number }[]): Pick<Finding, "verdict" | "entry" | "why"> {
      if (file.why !== undefined) return { verdict: "info", why: file.why };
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

function fileSubject({ why: _why, ...file }: FileFinding): FindingSubject {
  return { kind: "file", ...file };
}

function identity(file: FileFinding): string {
  const { at } = file;
  return JSON.stringify(["file", file.problem, at.layer, at.source, at.gamePath, at.line, file.detail]);
}

/** What the check found in one shipped `.xml` file: the file is broken, or a rule found something in it. */
type LayerFinding = { broken: BrokenFile } | { file: FileFinding };

/** Every finding in one layer's shipped `.xml` files: its `content.xml` first, then each source's files, lowest source first. */
async function layerFindings(layer: Layer, context: RuleContext): Promise<LayerFinding[]> {
  const found: LayerFinding[] = [];
  const skip = skipBrokenFile((broken) => {
    found.push({ broken });
  });
  const check = (bytes: Uint8Array, at: FileProvenance) => {
    let doc: XDocument;
    try {
      doc = parseXml(bytes, at, { fatal: true });
    } catch (error) {
      skip(error);
      return;
    }
    for (const rule of RULES) for (const file of rule({ layer, at, doc }, context)) found.push({ file });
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

/** Each script kind's element names, from its schema and `common.xsd` in the stack's base layer, or the first one missing. */
async function ruleContext(stack: Stack): Promise<RuleContext> {
  const schemas = new Map<ScriptKind, ScriptSchemas>();
  for (const kind of Object.keys(SCRIPT_XSD) as ScriptKind[]) {
    const declared = new Set<string>();
    try {
      for (const xsd of [SCRIPT_XSD[kind], COMMON_XSD]) for (const name of declaredElementNames(await baseXsdSet(stack, xsd))) declared.add(name);
      schemas.set(kind, { declared });
    } catch (error) {
      if (!isModkitError(error, "schema-missing-xsd")) throw error;
      schemas.set(kind, { missing: error.details.xsd });
    }
  }
  return { schemas };
}

/** Every element name an XSD set declares, globally or locally (inside a type, group or element). */
function declaredElementNames(set: XsdSet): string[] {
  const names: string[] = [];
  const walk = (node: XsdNode) => {
    if (node.name === "element" && node.attrs["name"] !== undefined) names.push(node.attrs["name"]);
    node.children.forEach(walk);
  };
  for (const table of [set.elements, set.complexTypes, set.groups]) table.forEach(walk);
  return names;
}

async function readContentXml(folder: string): Promise<Uint8Array | undefined> {
  try {
    return await readFile(join(folder, CONTENT_XML));
  } catch (error) {
    if (isNotFound(error)) return undefined;
    throw error;
  }
}
