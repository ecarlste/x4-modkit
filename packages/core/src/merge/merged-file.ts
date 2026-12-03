import { ModkitError } from "../errors.ts";
import { toGamePath } from "../game-path.ts";
import { hasSourceFile, readSourceFile } from "../sources.ts";
import type { Layer, Stack } from "../stack.ts";
import { CDATA, TEXT, XAttr, XCharData, XElement, XProcessingInstruction, type XDocument, type XNode } from "../xml/dom.ts";
import { xpathEvaluator, type Evaluator } from "../xml/evaluate.ts";
import { createFastEvaluator } from "../xml/fast-path.ts";
import { parseXml } from "../xml/parse.ts";
import type { XsdSet } from "../xsd.ts";
import { applyDiff } from "./apply.ts";
import { lintDiff, loadDiffXsd } from "./lint.ts";
import { MERGE_RULES, type MergeRuleId } from "./rules.ts";
import type { DiffLint, MergedFile, MergedNode, OpOutcome } from "./types.ts";

export type MergeOptions = {
  /** Internal seam: how `sel` and `if` are evaluated. Default: the fast path over npm `xpath`. */
  evaluator?: Evaluator;
};

/** The merge as the own DOM, before it is turned into plain JSON. Internal. */
export type MergedDocument = {
  gamePath: string;
  doc: XDocument | undefined;
  outcomes: OpOutcome[];
  lints: DiffLint[];
  relied: Set<MergeRuleId>;
};

/** Rule 3 is verified for these folders; elsewhere it is inferred. */
const RULE_3_VERIFIED = /^(libraries|assets|aiscripts)\//;

/**
 * Merges one game path through the stack into the own DOM: every layer's
 * sources, lowest first, each by the merge rule its file falls under. Files
 * the layer marks unread are skipped. For a language file (`t/0001-lL.xml`),
 * a layer that doesn't ship one contributes its neutral `t/0001.xml` (rule 4). Throws `install-xml-parse` and the
 * install read errors.
 */
export async function mergeDocument(stack: Stack, gamePathArg: string, options: MergeOptions = {}): Promise<MergedDocument> {
  const gamePath = toGamePath(gamePathArg);
  const evaluator = options.evaluator ?? createFastEvaluator();
  const outcomes: OpOutcome[] = [];
  const relied = new Set<MergeRuleId>();
  const lints: DiffLint[] = [];
  // Loaded on the first diff; `null` once known to be absent.
  let diffXsd: XsdSet | null | undefined;
  let doc: XDocument | undefined;
  const textLanguage = languageFileLanguage(gamePath);
  for (const layer of stack.layers) {
    // Rule 4: a layer without the language file contributes its neutral text file instead.
    const path = textLanguage !== undefined && !(await shipsFile(layer, gamePath)) ? NEUTRAL_TEXT_FILE : gamePath;
    for (const source of layer.sources) {
      if (layer.unread.some((u) => u.source === source.name && u.gamePath === path)) continue;
      const bytes = await readSourceFile(source, path);
      if (bytes === undefined) continue;
      if (isEmpty(bytes)) {
        relied.add("empty-file");
        continue;
      }
      const at = { layer: layer.id, source: source.name, gamePath: path };
      const file = parseXml(bytes, at);
      const root = file.documentElement!;
      if (root.tagName === "diff") {
        // Lint before applying: lints never change the merge.
        if (diffXsd === undefined) diffXsd = (await loadDiffXsd(stack)) ?? null;
        lints.push(...lintDiff(root, { at, target: gamePath }, diffXsd ?? undefined));
        applyDiff(doc, root, {
          at,
          target: gamePath,
          evaluator,
          outcome: (o) => outcomes.push(o),
          relied: (r) => relied.add(r),
        });
      } else if (doc === undefined) {
        doc = file;
      } else {
        if (!RULE_3_VERIFIED.test(gamePath)) relied.add("3-inferred-path");
        appendRootChildren(doc, root, evaluator);
      }
    }
  }
  return { gamePath, doc, outcomes, lints, relied };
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
  const merged = await mergeDocument(stack, gamePath);
  const rules = MERGE_RULES.filter((r) => r.status !== "verified" && merged.relied.has(r.id));
  if (options.sel === undefined) {
    return {
      gamePath: merged.gamePath,
      nodes: merged.doc ? toMergedNodes(merged.doc) : [],
      outcomes: merged.outcomes,
      rules,
      lints: merged.lints,
    };
  }
  const nodes = merged.doc ? select(merged.doc, options.sel).flatMap(toMergedNode) : [];
  return { gamePath: merged.gamePath, nodes, matched: nodes.length, outcomes: merged.outcomes, rules, lints: merged.lints };
}

/** The nodes `sel` matches, attributes replaced by their elements, deduplicated and in document order. */
function select(doc: XDocument, sel: string): XNode[] {
  let value;
  try {
    value = xpathEvaluator.evaluate(sel, doc);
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

const NEUTRAL_TEXT_FILE = "t/0001.xml";

/** The language of a language file (`t/0001-l044.xml` → `"044"`), or `undefined` for any other game path. */
export function languageFileLanguage(gamePath: string): string | undefined {
  return /^t\/0001-l(\d+)\.xml$/.exec(gamePath)?.[1];
}

async function shipsFile(layer: Layer, gamePath: string): Promise<boolean> {
  for (const source of layer.sources) {
    if (layer.unread.some((u) => u.source === source.name && u.gamePath === gamePath)) continue;
    if (await hasSourceFile(source, gamePath)) return true;
  }
  return false;
}

/** Rule 3: the upper root's children go under the lower root; the lower root's attributes stay. */
function appendRootChildren(doc: XDocument, root: XElement, evaluator: Evaluator): void {
  const target = doc.documentElement;
  if (!target) return;
  for (let c = root.firstChild; c; ) {
    const next = c.nextSibling;
    target.appendChild(c);
    evaluator.inserted?.(doc, c);
    c = next;
  }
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
