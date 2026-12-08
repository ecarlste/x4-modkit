import { basename } from "node:path";
import { matchesGlob } from "node:path/posix";
import { isModkitError, ModkitError } from "../errors.ts";
import { toGamePath } from "../game-path.ts";
import { DEFINITIONS, type DefinitionRow } from "../id-kinds.ts";
import { hasSourceFile, readSourceFile, type Source } from "../sources.ts";
import { VANILLA_ID, type Layer, type Stack } from "../stack.ts";
import { CDATA, TEXT, XAttr, XCharData, XElement, XProcessingInstruction, type XDocument, type XNode } from "../xml/dom.ts";
import type { BrokenFile } from "../report.ts";
import type { Evaluator } from "../xml/evaluate.ts";
import { createFastEvaluator } from "../xml/fast-path.ts";
import { NotUtf8Error, parseXml } from "../xml/parse.ts";
import type { XsdSet } from "../xsd.ts";
import { applyDiff } from "./apply.ts";
import { canonicallyEqual } from "./canonical.ts";
import { lintDiff, loadDiffXsd } from "./lint.ts";
import { unverifiedRules, type MergeRuleId } from "./rules.ts";
import type { DiffLint, FileContribution, MergedFile, MergedNode, OpOutcome, UnparsedFile } from "./types.ts";

export type MergeOptions = {
  /** Internal seam: how `sel` and `if` are evaluated. Default: the fast path over npm `xpath`. */
  evaluator?: Evaluator;
  /**
   * The judged layers, by content id: their files are decoded with a fatal
   * UTF-8 decoder, so one that isn't UTF-8 throws `NotUtf8Error` rather than
   * being repaired. Other layers' files are decoded leniently. Default: none.
   */
  judged?: readonly string[];
  /**
   * Called with a file's parse or decode error (`install-xml-parse`,
   * `NotUtf8Error`) instead of throwing it: that file alone is skipped and
   * contributes nothing. Default: the error is thrown.
   */
  skipBroken?: (error: unknown) => void;
};

/** The merge as the own DOM, before it is turned into plain JSON. Internal. */
export type MergedDocument = {
  gamePath: string;
  doc: XDocument | undefined;
  outcomes: OpOutcome[];
  lints: DiffLint[];
  relied: Set<MergeRuleId>;
  /** Every source file that touched the path, in merge order, with the rule it fell under. */
  contributions: FileContribution[];
};

/**
 * Merges one game path through the stack into the own DOM, the way the game
 * loads it:
 *
 * 1. vanilla's copies, its top source first as for an extension, each layer's
 *    top catalog copy replacing its lower ones (for a language file
 *    `t/0001-lL.xml`, each layer that doesn't ship one contributes its
 *    neutral `t/0001.xml` instead: rule 4);
 * 2. every `subst_` file at the path, from any layer, replaces it whole (rule 5);
 * 3. each extension in stack order contributes its own copies (rules 1-3),
 *    each first patched by every file at `extensions/<folder>/<path>` (and
 *    replaced by any `subst_` there), keyed by folder name. In `md/` with no
 *    base file, an extension's own diff never patches another extension's
 *    file: its ops are orphans (`md-own-diff`).
 *
 * A game path `extensions/<folder>/<rel>` naming a layer in the stack merges
 * that extension's own file alone. Unread files (rule 6) contribute nothing
 * and give `unread` outcomes. Throws `install-xml-parse` and the install read
 * errors.
 */
export async function mergeDocument(stack: Stack, gamePathArg: string, options: MergeOptions = {}): Promise<MergedDocument> {
  const gamePath = toGamePath(gamePathArg);
  const merge = new Merge(stack, gamePath, options.evaluator ?? createFastEvaluator(), options.judged ?? [], options.skipBroken);
  const doc = await merge.run();
  return {
    gamePath,
    doc,
    outcomes: merge.outcomes,
    lints: merge.lints,
    relied: merge.relied,
    contributions: merge.contributions,
  };
}

export type MergedFileOptions = {
  /**
   * An XPath that slices the result: `nodes` become the subtrees it matches,
   * in document order (a selected attribute gives its element). The outcomes
   * and rules stay those of the whole file.
   */
  sel?: string;
};

/**
 * Merges one game path the way the game does, from the stack's layers lowest
 * first: the final tree with each element's provenance, an `OpOutcome` for
 * every diff op, and the rules relied on that are not verified. Throws
 * `install-xml-parse` (game path, line) for a file that isn't well-formed,
 * the install read errors, and `merge-bad-sel` for a `sel` that doesn't
 * parse or give a node-set.
 */
export async function mergedFile(stack: Stack, gamePath: string, options: MergedFileOptions = {}): Promise<MergedFile> {
  // The merge's evaluator also slices: its tag index is already built and current.
  const evaluator = createFastEvaluator();
  const merged = await mergeDocument(stack, gamePath, { evaluator });
  const rules = unverifiedRules(merged.relied);
  if (options.sel === undefined) {
    return {
      gamePath: merged.gamePath,
      nodes: merged.doc ? toMergedNodes(merged.doc) : [],
      outcomes: merged.outcomes,
      rules,
      lints: merged.lints,
    };
  }
  const nodes = merged.doc ? select(merged.doc, options.sel, evaluator).flatMap(toMergedNode) : [];
  return { gamePath: merged.gamePath, nodes, matched: nodes.length, outcomes: merged.outcomes, rules, lints: merged.lints };
}

/** The nodes `sel` matches, attributes replaced by their elements, deduplicated and in document order. */
function select(doc: XDocument, sel: string, evaluator: Evaluator): XNode[] {
  let value;
  try {
    value = evaluator.evaluate(sel, doc);
  } catch (error) {
    throw new ModkitError("merge-bad-sel", { sel }, `cannot evaluate sel ${JSON.stringify(sel)}`, { cause: error });
  }
  if (!("nodes" in value)) {
    throw new ModkitError("merge-bad-sel", { sel }, `sel ${JSON.stringify(sel)} doesn't give a node-set`);
  }
  const wanted = new Set<XNode>();
  for (const n of value.nodes) {
    const node = n instanceof XAttr ? n.ownerElement : n;
    if (node) wanted.add(node);
  }
  const ordered: XNode[] = [];
  const walk = (node: XNode): void => {
    if (wanted.has(node)) ordered.push(node);
    for (let c = node.firstChild; c; c = c.nextSibling) walk(c);
  };
  walk(doc);
  return ordered;
}

/**
 * The {@link UnparsedFile} an `install-xml-parse` error names, or `undefined`
 * for any other error. Internal: whole-stack operations skip such a file.
 */
export function unparsedFile(error: unknown): UnparsedFile | undefined {
  if (!isModkitError(error, "install-xml-parse")) return undefined;
  const { layer = "", source, gamePath, line, column } = error.details;
  return { layer, source, gamePath, line, column };
}

/**
 * The broken file a merge error names: `not-well-formed` for
 * `install-xml-parse` (with the parser's line and reason), `not-utf8` for a
 * fatal decode (with the byte offset). `undefined` for any other error.
 * Internal: the checks report such a file of a judged layer as a finding.
 */
export function brokenFile(error: unknown): BrokenFile | undefined {
  if (error instanceof NotUtf8Error) {
    const { layer, source, gamePath } = error.file;
    return { problem: "not-utf8", at: { layer, source, gamePath }, offset: error.offset };
  }
  if (!isModkitError(error, "install-xml-parse")) return undefined;
  const { layer = "", source, gamePath, line } = error.details;
  const reason = error.cause instanceof Error ? error.cause.message.replace(/^\d+:\d+: /, "") : undefined;
  return { problem: "not-well-formed", at: { layer, source, gamePath, line }, ...(reason === undefined ? {} : { detail: reason }) };
}

/**
 * An error handler for a whole-stack operation: passes the broken file an
 * error names to `onBroken` (with the error), and rethrows any other error.
 * Internal.
 */
export function skipBrokenFile(onBroken: (file: BrokenFile, error: unknown) => void): (error: unknown) => void {
  return (error) => {
    const file = brokenFile(error);
    if (!file) throw error;
    onBroken(file, error);
  };
}

const NEUTRAL_TEXT_FILE = "t/0001.xml";

/** The language of a language file (`t/0001-l044.xml` → `"044"`), or `undefined` for any other game path. */
export function languageFileLanguage(gamePath: string): string | undefined {
  return /^t\/0001-l(\d+)\.xml$/.exec(gamePath)?.[1];
}

/** Rule 4: the path a layer's own copy is read from; a language file falls back to the neutral one. */
async function ownPath(layer: Layer, rel: string): Promise<string> {
  return languageFileLanguage(rel) !== undefined && !(await shipsFile(layer, rel)) ? NEUTRAL_TEXT_FILE : rel;
}

async function shipsFile(layer: Layer, gamePath: string): Promise<boolean> {
  for (const source of layer.sources) {
    // A layer's subst_ files target the game root, not its own copy.
    if (isSubst(source) || layer.unread.some((u) => u.source === source.name && u.gamePath === gamePath)) continue;
    if (await hasSourceFile(source, gamePath)) return true;
  }
  return false;
}

/**
 * catalog-overlay: the layer's highest-numbered catalog (not a `subst_`) that
 * ships `gamePath`. Its copy replaces every lower catalog's, by path.
 */
async function topCatalog(layer: Layer, gamePath: string): Promise<Source | undefined> {
  for (const source of layer.sources.toReversed()) {
    if (source.kind === "catalog" && !isSubst(source) && (await hasSourceFile(source, gamePath))) return source;
  }
  return undefined;
}

/** One parsed copy that contributes as a whole: a file, or a `subst_` replacement. */
type Unit = { doc: XDocument; contribution?: FileContribution };

/** A slot: one file the game's file system addresses, and the layer that owns it (none for a folder not in the stack). */
type Slot = { owner: Layer | undefined; rel: string; path: string };

const EXTENSION_PATH = /^extensions\/([^/]+)\/(.+)$/;

class Merge {
  readonly outcomes: OpOutcome[] = [];
  readonly relied = new Set<MergeRuleId>();
  readonly contributions: FileContribution[] = [];
  readonly lints: DiffLint[] = [];
  /** Loaded on the first diff; `null` once known to be absent. */
  private diffXsd: XsdSet | null | undefined;

  private readonly stack: Stack;
  private readonly gamePath: string;
  private readonly evaluator: Evaluator;
  private readonly judged: readonly string[];
  private readonly skipBroken: ((error: unknown) => void) | undefined;

  constructor(stack: Stack, gamePath: string, evaluator: Evaluator, judged: readonly string[], skipBroken?: (error: unknown) => void) {
    this.stack = stack;
    this.gamePath = gamePath;
    this.evaluator = evaluator;
    this.judged = judged;
    this.skipBroken = skipBroken;
  }

  async run(): Promise<XDocument | undefined> {
    const extension = EXTENSION_PATH.exec(this.gamePath);
    if (extension) {
      const owner = extensionLayer(this.stack, extension[1]!);
      const slot: Slot = owner
        ? { owner, rel: extension[2]!, path: this.gamePath }
        : { owner: undefined, rel: this.gamePath, path: this.gamePath };
      let doc: XDocument | undefined;
      for (const unit of await this.units(slot)) doc = await this.contribute(doc, unit.doc, unit.contribution, this.gamePath);
      return doc;
    }
    const [vanilla, ...extensions] = this.stack.layers;
    let doc = (await this.units({ owner: vanilla, rel: this.gamePath, path: this.gamePath }))[0]?.doc;
    // md-own-diff: with no base file, the game loads an extension's own md
    // diff as a script of its own, so it never patches another extension's file.
    const mdWithoutBase = doc === undefined && this.gamePath.startsWith("md/");
    let docLayer: Layer | undefined;
    for (const layer of extensions) {
      const path = `extensions/${folderName(layer)}/${this.gamePath}`;
      for (const unit of await this.units({ owner: layer, rel: this.gamePath, path })) {
        if (mdWithoutBase && docLayer !== layer && unit.doc.documentElement?.tagName === "diff") {
          await this.contribute(undefined, unit.doc, unit.contribution, this.gamePath);
          if (unit.contribution) unit.contribution.rule = "md-own-diff";
          continue;
        }
        const before = doc;
        doc = await this.contribute(doc, unit.doc, unit.contribution, this.gamePath);
        if (!before && doc) docLayer = layer;
      }
    }
    return doc;
  }

  /**
   * The copies a slot contributes: its owner's own (vanilla's merged into one),
   * replaced by any `subst_` targeting it, then patched by every other layer's
   * file at the slot's path.
   */
  private async units(slot: Slot): Promise<Unit[]> {
    const { owner } = slot;
    let units: Unit[] = [];
    const own: FileContribution[] = [];
    const ownRel = owner ? await ownPath(owner, slot.rel) : slot.rel;
    if (owner) {
      // The copy from the layer's top source is read first and wins (L5): the
      // packed copy by default, the loose one with preferLooseFiles. The game
      // still reads the loose and packed copies both: an extension's as
      // separate copies, vanilla's merged into one (inferred for vanilla).
      // Among the catalogs, only the top one's copy is read at all
      // (catalog-overlay; vanilla-catalog-overlay, inferred). A layer's subst_
      // files target the game root, never its own copy.
      let doc: XDocument | undefined;
      const top = await topCatalog(owner, ownRel);
      for (const source of owner.sources.toReversed()) {
        if (isSubst(source)) continue;
        if (source.kind === "catalog" && source !== top) {
          const passed = await this.passOver(owner, source, ownRel, "catalog-overlay");
          if (passed) own.push(passed);
          continue;
        }
        const file = await this.read(owner, source, ownRel, this.gamePath);
        if (!file) continue;
        own.push(file.contribution);
        if (owner.id !== VANILLA_ID) units.push(file);
        else {
          if (doc) this.relied.add("vanilla-top-first");
          doc = await this.contribute(doc, file.doc, file.contribution, slot.path);
        }
      }
      if (doc) units.push({ doc });
    }

    const loose = owner?.sources.find((s) => s.kind === "loose");
    const looseWins =
      this.stack.preferLooseFiles && loose !== undefined && (await readSourceFile(loose, slot.rel)) !== undefined;
    let substs = 0;
    for (const layer of this.stack.layers) {
      for (const source of layer.sources) {
        if (!isSubst(source)) continue;
        if (looseWins) {
          await this.passOver(layer, source, slot.path, "5-loose");
          continue;
        }
        const file = await this.read(layer, source, slot.path, slot.path);
        if (!file) continue;
        file.contribution.rule = "5";
        for (const c of own.splice(0)) c.rule = "5";
        units = [{ doc: file.doc }];
        if (++substs > 1) this.relied.add("subst-last-wins");
      }
    }

    if (owner?.id === VANILLA_ID) return units;
    for (const layer of this.stack.layers) {
      if (layer === owner) continue;
      const top = await topCatalog(layer, slot.path);
      for (const source of layer.sources) {
        if (isSubst(source)) continue;
        if (source.kind === "catalog" && source !== top) {
          await this.passOver(layer, source, slot.path, "catalog-overlay");
          continue;
        }
        const file = await this.read(layer, source, slot.path, slot.path);
        if (!file) continue;
        if (owner) this.relied.add("ext-folder");
        if (units.length > 1) this.relied.add("ext-multi-copy");
        const target = units[0];
        if (target?.doc.documentElement?.tagName === "diff") this.relied.add("ext-diff-file");
        const doc = await this.contribute(target?.doc, file.doc, file.contribution, slot.path);
        if (!target && doc) units.push({ doc });
      }
    }
    return units;
  }

  /**
   * Records a source's copy of `file` that the game never reads, under `rule`
   * (`catalog-overlay` or `5-loose`), and returns its contribution; nothing if
   * the source has no such file.
   */
  private async passOver(
    layer: Layer,
    source: Source,
    file: string,
    rule: "catalog-overlay" | "5-loose",
  ): Promise<FileContribution | undefined> {
    if (!(await hasSourceFile(source, file))) return undefined;
    const contribution: FileContribution = { at: { layer: layer.id, source: source.name, gamePath: file }, rule };
    this.contributions.push(contribution);
    if (rule === "catalog-overlay" && layer.id === VANILLA_ID) this.relied.add("vanilla-catalog-overlay");
    return contribution;
  }

  /**
   * Reads one source's copy of `file`, recording its contribution. Returns
   * nothing for a file the source lacks, an unread file (an `unread` outcome),
   * a non-XML file, an empty one, or (with `skipBroken`) one that doesn't parse.
   */
  private async read(
    layer: Layer,
    source: Source,
    file: string,
    target: string,
  ): Promise<{ doc: XDocument; contribution: FileContribution } | undefined> {
    const at = { layer: layer.id, source: source.name, gamePath: file };
    if (layer.unread.some((u) => u.source === source.name && u.gamePath === file)) {
      this.contributions.push({ at, rule: "6" });
      this.outcomes.push({ kind: "unread", op: "file", sel: "", silent: false, at, target, opIndex: 0 });
      return undefined;
    }
    const bytes = await readSourceFile(source, file);
    if (bytes === undefined) return undefined;
    if (!file.endsWith(".xml")) {
      this.contributions.push({ at, rule: "non-xml" });
      this.relied.add("non-xml");
      return undefined;
    }
    if (isEmpty(bytes)) {
      this.contributions.push({ at, rule: "empty-file" });
      this.relied.add("empty-file");
      return undefined;
    }
    let doc: XDocument;
    try {
      doc = parseXml(bytes, at, { fatal: this.judged.includes(layer.id) });
    } catch (error) {
      if (!this.skipBroken) throw error;
      this.skipBroken(error);
      return undefined;
    }
    const contribution: FileContribution = { at, rule: "2" };
    this.contributions.push(contribution);
    return { doc, contribution };
  }

  /** Applies one file to `doc` by rule 1 (diff), 2 (new file) or 3 (append); returns the result. */
  private async contribute(
    doc: XDocument | undefined,
    file: XDocument,
    contribution: FileContribution | undefined,
    target: string,
  ): Promise<XDocument | undefined> {
    const root = file.documentElement;
    // A file whose root a patch removed has nothing left to contribute.
    if (!root) return doc;
    const setRule = (rule: string) => {
      if (contribution && contribution.rule === "2") contribution.rule = rule;
    };
    if (root.tagName === "diff") {
      setRule("1");
      const { line: _, ...at } = root.at;
      // Lint before applying: lints never change the merge.
      if (this.diffXsd === undefined) this.diffXsd = (await loadDiffXsd(this.stack)) ?? null;
      this.lints.push(...lintDiff(root, { at, target }, this.diffXsd ?? undefined));
      applyDiff(doc, root, {
        at,
        target,
        evaluator: this.evaluator,
        outcome: (o) => this.outcomes.push(o),
        relied: (r) => this.relied.add(r),
      });
      return doc;
    }
    if (!doc) return file;
    setRule("3");
    this.append(doc, root, target);
    return doc;
  }

  /**
   * Rule 3: the upper root's children go under the lower root; the lower
   * root's attributes stay. A definition whose id the merged file already
   * defines is `shadowed`: the first one wins.
   */
  private append(doc: XDocument, root: XElement, target: string): void {
    const lower = doc.documentElement;
    if (!lower) return;
    const rel = target.replace(EXTENSION_PATH, "$2");
    if (!rule3Verified(rel, lower, root)) this.relied.add("3-inferred-path");
    const matching: readonly DefinitionRow[] = DEFINITIONS.filter((d) => matchesGlob(rel, d.glob));
    this.shadowRoot(matching, lower, root, target);
    const rows = matching.filter((d) => !d.root);
    const defined = new Map<string, XElement>();
    const keyOf = (el: XElement) => {
      const row = rows.find((r) => r.element === el.tagName);
      const id = row && el.getAttribute(row.key);
      return row && id !== null && id !== undefined ? { row, id, key: `${row.kind}\0${id}` } : undefined;
    };
    if (rows.length > 0) {
      for (let c = lower.firstChild; c; c = c.nextSibling) {
        const key = c instanceof XElement ? keyOf(c) : undefined;
        if (key && !defined.has(key.key)) defined.set(key.key, c as XElement);
      }
    }
    let opIndex = -1;
    for (let c = root.firstChild; c; ) {
      const next = c.nextSibling;
      if (c instanceof XElement) {
        opIndex++;
        const key = rows.length > 0 ? keyOf(c) : undefined;
        const winner = key && defined.get(key.key);
        if (key && winner) {
          this.outcomes.push({
            kind: "shadowed",
            op: "append",
            sel: `/${lower.tagName}`,
            silent: false,
            at: { ...c.at },
            target,
            opIndex,
            definition: { kind: key.row.kind, id: key.id, winner: { ...winner.at }, identical: canonicallyEqual(c, winner) },
          });
        } else if (key) {
          defined.set(key.key, c);
        }
      }
      lower.appendChild(c);
      this.evaluator.inserted?.(doc, c);
      c = next;
    }
  }

  /**
   * A kind defined by a whole file (aiscript): an upper root defining the
   * same id as the lower root is `shadowed`. Its children still append (A1);
   * only the definition itself, the root and its attributes, loses. Compared
   * before the append.
   */
  private shadowRoot(rows: readonly DefinitionRow[], lower: XElement, upper: XElement, target: string): void {
    const row = rows.find((r) => r.root && r.element === lower.tagName && r.element === upper.tagName);
    const id = row && upper.getAttribute(row.key);
    if (!row || id === null || id === undefined || lower.getAttribute(row.key) !== id) return;
    this.outcomes.push({
      kind: "shadowed",
      op: "append",
      sel: `/${lower.tagName}`,
      silent: false,
      at: { ...upper.at },
      target,
      opIndex: 0,
      definition: { kind: row.kind, id, winner: { ...lower.at }, identical: canonicallyEqual(upper, lower) },
    });
  }
}

/**
 * Rule 3 is verified for `aiscripts/`, `assets/` macro files and id-keyed
 * libraries (every appended definition has an `id`); elsewhere it is inferred.
 */
function rule3Verified(rel: string, lower: XElement, upper: XElement): boolean {
  if (rel.startsWith("aiscripts/")) return true;
  if (rel.startsWith("assets/")) return lower.tagName === "macros";
  if (rel.startsWith("libraries/")) {
    for (let c = upper.firstChild; c; c = c.nextSibling) {
      if (c instanceof XElement && !c.hasAttribute("id")) return false;
    }
    return true;
  }
  return false;
}

function isSubst(source: Source): boolean {
  return source.kind === "catalog" && /^subst_/i.test(source.name);
}

/** The lowercase folder name an extension is addressed by under `extensions/`. */
export function folderName(layer: Layer): string {
  return basename(layer.folder).toLowerCase();
}

/** The extension (not vanilla) whose folder is named `folder`, ignoring case. */
export function extensionLayer(stack: Stack, folder: string): Layer | undefined {
  return stack.layers.find((l) => l.id !== VANILLA_ID && folderName(l) === folder.toLowerCase());
}

function isEmpty(bytes: Uint8Array): boolean {
  return bytes.length === 0 || (bytes.length === 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf);
}

/** The node's children as plain JSON. */
export function toMergedNodes(parent: XNode): MergedNode[] {
  const nodes: MergedNode[] = [];
  for (let c = parent.firstChild; c; c = c.nextSibling) nodes.push(...toMergedNode(c));
  return nodes;
}

/** One node as plain JSON: the document gives its children; an attribute gives nothing. */
function toMergedNode(c: XNode): MergedNode[] {
  if (c instanceof XElement) {
    return [
      {
        type: "element",
        name: c.tagName,
        attributes: c.attributes.map((a) => [a.name, a.value]),
        children: toMergedNodes(c),
        at: { ...c.at },
      },
    ];
  }
  if (c instanceof XCharData) {
    const type = c.nodeType === TEXT ? "text" : c.nodeType === CDATA ? "cdata" : "comment";
    return [{ type, value: c.data }];
  }
  if (c instanceof XProcessingInstruction) return [{ type: "pi", target: c.target, value: c.data }];
  return toMergedNodes(c);
}
