// Default import: npm `xpath` is CommonJS, and plain Node exposes its result classes only on `module.exports`.
import xpath from "xpath";
import { XAttr, XElement, type XDocument, type XNode } from "./dom.ts";

const { XNumber, XString } = xpath as unknown as { XNumber: Function; XString: Function };

/** What npm `xpath` evaluates to: an `XNodeSet`, `XString`, `XNumber` or `XBoolean`. */
type RawResult = { toArray?: () => unknown[]; numberValue(): number; stringValue(): string; booleanValue(): boolean };

/** A node `sel` can select: anything in the tree, or an attribute. */
export type Selected = XNode | XAttr;

/** What an XPath expression evaluated to. */
export type XPathValue = { nodes: Selected[] } | { value: string | number | boolean };

/**
 * Evaluates `sel` and `if` against a merged document. This is the seam the
 * fast path (#46) plugs into: an evaluator that answers simple paths itself
 * and falls back to {@link xpathEvaluator}, and that keeps its indexes
 * current through `inserted`.
 *
 * Expressions are evaluated from a **void context node**: an element outside
 * the document with no parent, children or attributes. Absolute paths reach
 * the document through its `ownerDocument`; relative paths see nothing, so a
 * relative `if` is false (verified, RIF) and a relative `sel` matches nothing
 * (inferred).
 *
 * `evaluate` throws {@link XPathSyntaxError} when the expression doesn't parse
 * or names an unknown function or variable.
 */
export interface Evaluator {
  evaluate(expression: string, doc: XDocument): XPathValue;
  /** Called after the applier inserts `node` (and its subtree) into `doc`. */
  inserted?(doc: XDocument, node: XNode): void;
}

export class XPathSyntaxError extends Error {
  override readonly name = "XPathSyntaxError";
}

/**
 * Inserts the space the game tolerates missing and npm `xpath` needs, as in
 * `…'a' or.='b'` (Egosoft's `md/scenario_combat.xml`).
 */
export function fixExpression(expression: string): string {
  return expression.replace(/(?<=[\s\])'"])(or|and)(?=[.@(])/g, "$1 ");
}

const VOID_NAME = "#void";

/** Full XPath 1.0 through npm `xpath`, on the own DOM. */
export const xpathEvaluator: Evaluator = {
  evaluate(expression, doc) {
    const context = new XElement(VOID_NAME, doc, { layer: "", source: "", gamePath: "" });
    let result: RawResult;
    try {
      const parsed = xpath.parse(fixExpression(expression));
      result = parsed.evaluate({ node: context as unknown as Node, isHtml: false }) as unknown as RawResult;
    } catch (error) {
      // A parse error, or an unknown function or variable at evaluation time.
      throw new XPathSyntaxError(`cannot evaluate XPath ${JSON.stringify(expression)}`, { cause: error });
    }
    if (typeof result.toArray === "function") {
      return { nodes: (result.toArray() as Selected[]).filter((n) => n !== context) };
    }
    if (result instanceof XNumber) return { value: result.numberValue() };
    if (result instanceof XString) return { value: result.stringValue() };
    return { value: result.booleanValue() };
  },
};

/** XPath `boolean()` of a value: a non-empty node-set, a non-zero non-NaN number, a non-empty string. */
export function truthy(value: XPathValue): boolean {
  if ("nodes" in value) return value.nodes.length > 0;
  if (typeof value.value === "number") return value.value !== 0 && !Number.isNaN(value.value);
  if (typeof value.value === "string") return value.value !== "";
  return value.value;
}

export function isAttr(node: Selected): node is XAttr {
  return node instanceof XAttr;
}

/**
 * Whether the expression holds a location path that starts from the context
 * node (outside any predicate), such as `mdscript`, `self::x` or `not(x)`.
 * False when it doesn't parse.
 */
export function hasRelativePath(expression: string): boolean {
  let tree: unknown;
  try {
    tree = (xpath.parse(fixExpression(expression)) as unknown as { expression: unknown }).expression;
  } catch {
    return false;
  }
  const walk = (node: unknown): boolean => {
    if (node === null || typeof node !== "object") return false;
    if (Array.isArray(node)) return node.some(walk);
    const n = node as Record<string, unknown>;
    const path = n["locationPath"] as { absolute?: boolean } | undefined;
    // A path after a filter, as in `(//a)[2]/b`, starts from the filter's nodes.
    if (path && !n["filter"] && !path.absolute) return true;
    return ["expression", "filter", "arguments", "lhs", "rhs"].some((key) => walk(n[key]));
  };
  return walk(tree);
}
