import { basename } from "node:path";
import { matchesGlob } from "node:path/posix";
import { toGamePath } from "../game-path.ts";
import { DEFINITIONS } from "../id-kinds.ts";
import { readSourceFile, type Source } from "../sources.ts";
import { VANILLA_ID, type Layer, type Stack } from "../stack.ts";
import { CDATA, TEXT, XCharData, XElement, XProcessingInstruction, type XDocument, type XNode } from "../xml/dom.ts";
import { xpathEvaluator, type Evaluator } from "../xml/evaluate.ts";
import { parseXml } from "../xml/parse.ts";
import { applyDiff } from "./apply.ts";
import { MERGE_RULES, type MergeRuleId } from "./rules.ts";
import type { FileContribution, Location, MergedFile, MergedNode, OpOutcome } from "./types.ts";

export type MergeOptions = {
  /** Internal seam: how `sel` and `if` are evaluated (the #46 fast path plugs in here). */
  evaluator?: Evaluator;
};

/** The merge as the own DOM, before it is turned into plain JSON. Internal. */
export type MergedDocument = {
  gamePath: string;
  doc: XDocument | undefined;
  outcomes: OpOutcome[];
  relied: Set<MergeRuleId>;
  /** Every source file that touched the path, in merge order, with the rule it fell under. */
  contributions: FileContribution[];
};

/**
 * Merges one game path through the stack into the own DOM, the way the game
 * loads it:
 *
 * 1. vanilla's copies, lowest catalog first;
 * 2. every `subst_` file at the path, from any layer, replaces it whole (rule 5);
 * 3. each extension in stack order contributes its own copies (rules 1-3),
 *    each first patched by every file at `extensions/<folder>/<path>` (and
 *    replaced by any `subst_` there), keyed by folder name.
 *
 * A game path `extensions/<folder>/<rel>` naming a layer in the stack merges
 * that extension's own file alone. Unread files (rule 6) contribute nothing
 * and give `unread` outcomes. Throws `install-xml-parse` and the install read
 * errors.
 */
export async function mergeDocument(stack: Stack, gamePathArg: string, options: MergeOptions = {}): Promise<MergedDocument> {
  const gamePath = toGamePath(gamePathArg);
  const merge = new Merge(stack, gamePath, options.evaluator ?? xpathEvaluator);
  const doc = await merge.run();
  return { gamePath, doc, outcomes: merge.outcomes, relied: merge.relied, contributions: merge.contributions };
}

/**
 * Merges one game path the way the game does, from the stack's layers lowest
 * first: the final tree with each element's provenance, an `OpOutcome` for
 * every diff op (plus `shadowed` and `unread` ones), and the rules relied on
 * that are not verified. Throws `install-xml-parse` (game path, line) for a
 * file that isn't well-formed, and the install read errors.
 */
export async function mergedFile(stack: Stack, gamePath: string): Promise<MergedFile> {
  const merged = await mergeDocument(stack, gamePath);
  return {
    gamePath: merged.gamePath,
    nodes: merged.doc ? toMergedNodes(merged.doc) : [],
    outcomes: merged.outcomes,
    rules: MERGE_RULES.filter((r) => r.status !== "verified" && merged.relied.has(r.id)),
  };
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

  private readonly stack: Stack;
  private readonly gamePath: string;
  private readonly evaluator: Evaluator;

  constructor(stack: Stack, gamePath: string, evaluator: Evaluator) {
    this.stack = stack;
    this.gamePath = gamePath;
    this.evaluator = evaluator;
  }

  async run(): Promise<XDocument | undefined> {
    const extension = EXTENSION_PATH.exec(this.gamePath);
    if (extension) {
      const owner = extensionLayer(this.stack, extension[1]!);
      const slot: Slot = owner
        ? { owner, rel: extension[2]!, path: this.gamePath }
        : { owner: undefined, rel: this.gamePath, path: this.gamePath };
      let doc: XDocument | undefined;
      for (const unit of await this.units(slot)) doc = this.contribute(doc, unit.doc, unit.contribution, this.gamePath);
      return doc;
    }
    const [vanilla, ...extensions] = this.stack.layers;
    let doc = (await this.units({ owner: vanilla, rel: this.gamePath, path: this.gamePath }))[0]?.doc;
    for (const layer of extensions) {
      const path = `extensions/${folderName(layer)}/${this.gamePath}`;
      for (const unit of await this.units({ owner: layer, rel: this.gamePath, path })) {
        doc = this.contribute(doc, unit.doc, unit.contribution, this.gamePath);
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
    if (owner?.id === VANILLA_ID) {
      let doc: XDocument | undefined;
      for (const source of owner.sources) {
        const file = await this.read(owner, source, slot.rel, this.gamePath);
        if (!file) continue;
        own.push(file.contribution);
        doc = this.contribute(doc, file.doc, file.contribution, slot.path);
      }
      if (doc) units.push({ doc });
    } else if (owner) {
      for (const source of owner.sources) {
        if (isSubst(source)) continue;
        const file = await this.read(owner, source, slot.rel, this.gamePath);
        if (!file) continue;
        own.push(file.contribution);
        units.push(file);
      }
    }

    const loose = owner?.sources.find((s) => s.kind === "loose");
    const looseWins =
      this.stack.preferLooseFiles && loose !== undefined && (await readSourceFile(loose, slot.rel)) !== undefined;
    let substs = 0;
    for (const layer of this.stack.layers) {
      for (const source of layer.sources) {
        if (!isSubst(source)) continue;
        if (looseWins) {
          if ((await readSourceFile(source, slot.path)) !== undefined) {
            this.contributions.push({ at: { layer: layer.id, source: source.name, gamePath: slot.path }, rule: "5-loose" });
          }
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
      for (const source of layer.sources) {
        if (isSubst(source)) continue;
        const file = await this.read(layer, source, slot.path, slot.path);
        if (!file) continue;
        if (owner) this.relied.add("ext-folder");
        if (units.length > 1) this.relied.add("ext-multi-copy");
        const target = units.at(-1);
        if (target?.doc.documentElement?.tagName === "diff") this.relied.add("ext-diff-file");
        const doc = this.contribute(target?.doc, file.doc, file.contribution, slot.path);
        if (!target && doc) units.push({ doc });
      }
    }
    return units;
  }

  /**
   * Reads one source's copy of `file`, recording its contribution. Returns
   * nothing for a file the source lacks, an unread file (an `unread` outcome),
   * a non-XML file, or an empty one.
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
    const contribution: FileContribution = { at, rule: "2" };
    this.contributions.push(contribution);
    return { doc: parseXml(bytes, at), contribution };
  }

  /** Applies one file to `doc` by rule 1 (diff), 2 (new file) or 3 (append); returns the result. */
  private contribute(
    doc: XDocument | undefined,
    file: XDocument,
    contribution: FileContribution | undefined,
    target: string,
  ): XDocument | undefined {
    const root = file.documentElement;
    // A file whose root a patch removed has nothing left to contribute.
    if (!root) return doc;
    const setRule = (rule: string) => {
      if (contribution && contribution.rule === "2") contribution.rule = rule;
    };
    if (root.tagName === "diff") {
      setRule("1");
      const { line: _, ...at } = root.at;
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
    const rows = DEFINITIONS.filter((d) => matchesGlob(rel, d.glob));
    const defined = new Map<string, Location>();
    const keyOf = (el: XElement) => {
      const row = rows.find((r) => r.element === el.tagName);
      const id = row && el.getAttribute(row.key);
      return row && id !== null && id !== undefined ? { row, id, key: `${row.kind}\0${id}` } : undefined;
    };
    if (rows.length > 0) {
      for (let c = lower.firstChild; c; c = c.nextSibling) {
        const key = c instanceof XElement ? keyOf(c) : undefined;
        if (key && !defined.has(key.key)) defined.set(key.key, { ...(c as XElement).at });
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
            definition: { kind: key.row.kind, id: key.id, winner },
          });
        } else if (key) {
          defined.set(key.key, { ...c.at });
        }
      }
      lower.appendChild(c);
      this.evaluator.inserted?.(doc, c);
      c = next;
    }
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

/** The document's children as plain JSON. */
export function toMergedNodes(parent: XNode): MergedNode[] {
  const nodes: MergedNode[] = [];
  for (let c = parent.firstChild; c; c = c.nextSibling) {
    if (c instanceof XElement) {
      nodes.push({
        type: "element",
        name: c.tagName,
        attributes: c.attributes.map((a) => [a.name, a.value]),
        children: toMergedNodes(c),
        at: { ...c.at },
      });
    } else if (c instanceof XCharData) {
      const type = c.nodeType === TEXT ? "text" : c.nodeType === CDATA ? "cdata" : "comment";
      nodes.push({ type, value: c.data });
    } else if (c instanceof XProcessingInstruction) {
      nodes.push({ type: "pi", target: c.target, value: c.data });
    }
  }
  return nodes;
}
