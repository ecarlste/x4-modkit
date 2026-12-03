import { toGamePath } from "../game-path.ts";
import { hasSourceFile, readSourceFile } from "../sources.ts";
import type { Layer, Stack } from "../stack.ts";
import { CDATA, TEXT, XCharData, XElement, XProcessingInstruction, type XDocument, type XNode } from "../xml/dom.ts";
import { xpathEvaluator, type Evaluator } from "../xml/evaluate.ts";
import { parseXml } from "../xml/parse.ts";
import { applyDiff } from "./apply.ts";
import { MERGE_RULES, type MergeRuleId } from "./rules.ts";
import type { MergedFile, MergedNode, OpOutcome } from "./types.ts";

export type MergeOptions = {
  /** Internal seam: how `sel` and `if` are evaluated (the #46 fast path plugs in here). */
  evaluator?: Evaluator;
};

/** The merge as the own DOM, before it is turned into plain JSON. Internal. */
export type MergedDocument = { gamePath: string; doc: XDocument | undefined; outcomes: OpOutcome[]; relied: Set<MergeRuleId> };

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
  const evaluator = options.evaluator ?? xpathEvaluator;
  const outcomes: OpOutcome[] = [];
  const relied = new Set<MergeRuleId>();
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
  return { gamePath, doc, outcomes, relied };
}

/**
 * Merges one game path the way the game does, from the stack's layers lowest
 * first: the final tree with each element's provenance, an `OpOutcome` for
 * every diff op, and the rules relied on that are not verified. Throws
 * `install-xml-parse` (game path, line) for a file that isn't well-formed,
 * and the install read errors.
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
