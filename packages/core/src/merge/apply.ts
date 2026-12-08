import { cloneInto, TEXT, XCharData, XDocument, XElement, type Provenance, type XChild, type XNode } from "../xml/dom.ts";
import { hasRelativePath, isAttr, truthy, XPathSyntaxError, type Evaluator, type Selected, type XPathValue } from "../xml/evaluate.ts";
import type { MergeRuleId } from "./rules.ts";
import type { OpKind, OpOutcome, OpOutcomeKind } from "./types.ts";

/** What the applier needs besides the documents: where the diff is, and where results go. */
export type ApplyContext = {
  /** The diff file: layer, source and its own game path. */
  at: Omit<Provenance, "line">;
  /** The game path being merged. */
  target: string;
  evaluator: Evaluator;
  outcome(outcome: OpOutcome): void;
  /** Notes a merge rule the result relied on. */
  relied(rule: MergeRuleId): void;
};

const OPS = new Set<string>(["add", "replace", "remove"]);
const POSITIONS = new Set(["before", "after", "prepend"]);

/**
 * Applies the ops of one `<diff>` root to `doc`, in order, as the game does:
 * `if` first (skips without evaluating `sel`), then `sel` must match exactly
 * one node. A skipped op never stops the file. With no `doc` below, every op
 * is an `orphan`. Unknown op elements are ignored, as are unknown attributes.
 */
export function applyDiff(doc: XDocument | undefined, diff: XElement, ctx: ApplyContext): void {
  let opIndex = -1;
  for (let node = diff.firstChild; node; node = node.nextSibling) {
    if (!(node instanceof XElement)) continue;
    opIndex++;
    if (!OPS.has(node.tagName)) continue;
    const op = node;
    const sel = op.getAttribute("sel") ?? "";
    const condition = op.getAttribute("if");
    const base = {
      op: op.tagName as OpKind,
      sel,
      ...(condition === null ? {} : { if: condition }),
      silent: /^(1|true)$/i.test(op.getAttribute("silent") ?? ""),
      at: { ...ctx.at, line: op.at.line },
      target: ctx.target,
      opIndex,
    };
    const guard = condition === null ? undefined : guardPath(condition);
    let ifMatched: number | undefined;
    const record = (kind: OpOutcomeKind, matched?: number) => {
      const guardAfter = doc && guard !== undefined && op.tagName === "add" ? countNodes(doc, guard, ctx) : undefined;
      ctx.outcome({
        kind,
        ...base,
        ...(matched === undefined ? {} : { matched }),
        ...(ifMatched === undefined ? {} : { ifMatched }),
        ...(guardAfter === undefined ? {} : { guardAfter }),
      });
    };

    if (!doc) {
      record("orphan");
      continue;
    }
    if (condition !== null) {
      let value: XPathValue;
      try {
        value = ctx.evaluator.evaluate(condition, doc);
      } catch (error) {
        if (!(error instanceof XPathSyntaxError)) throw error;
        ctx.relied("bad-if");
        ctx.outcome({ kind: "bad-if", ...base });
        continue;
      }
      ifMatched = "nodes" in value ? value.nodes.length : guard === undefined ? undefined : countNodes(doc, guard, ctx);
      if (!truthy(value)) {
        record("if-false");
        continue;
      }
    }
    let nodes: Selected[];
    try {
      const value = ctx.evaluator.evaluate(sel, doc);
      if (!("nodes" in value)) throw new XPathSyntaxError(`sel ${JSON.stringify(sel)} is not a node-set`);
      nodes = value.nodes;
    } catch (error) {
      if (!(error instanceof XPathSyntaxError)) throw error;
      ctx.relied("bad-sel");
      record("bad-sel");
      continue;
    }
    if (nodes.length !== 1) {
      if (nodes.length === 0 && hasRelativePath(sel)) ctx.relied("relative-sel");
      record(nodes.length === 0 ? "no-match" : "multi-match", nodes.length);
      continue;
    }
    const kind = applyOp(doc, op, nodes[0]!, { ...ctx.at, line: op.at.line }, ctx);
    record(kind, 1);
  }
}

/**
 * The path inside an `if` of the form `not(path)`, the whole `if` being that
 * one call (`not(a) and not(b)` is not); else `undefined`.
 */
function guardPath(condition: string): string | undefined {
  const text = condition.trim();
  const open = /^not\s*\(/.exec(text);
  if (!open) return undefined;
  let depth = 0;
  let quote: string | undefined;
  for (let i = open[0].length - 1; i < text.length; i++) {
    const ch = text[i]!;
    if (quote) {
      if (ch === quote) quote = undefined;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === "(") {
      depth++;
    } else if (ch === ")" && --depth === 0) {
      return i === text.length - 1 ? text.slice(open[0].length, i).trim() : undefined;
    }
  }
  return undefined;
}

/** How many nodes `path` matches in `doc`, or `undefined` when it isn't a node-set (or doesn't parse). */
function countNodes(doc: XDocument, path: string, ctx: ApplyContext): number | undefined {
  try {
    const value = ctx.evaluator.evaluate(path, doc);
    return "nodes" in value ? value.nodes.length : undefined;
  } catch (error) {
    if (!(error instanceof XPathSyntaxError)) throw error;
    return undefined;
  }
}

/** Runs one op on its single target and says how it went. */
function applyOp(doc: XDocument, op: XElement, target: Selected, at: Provenance, ctx: ApplyContext): OpOutcomeKind {
  const content = () => opContent(doc, op, ctx);
  const inserted = (parent: XNode, node: XChild, before: XNode | null) => {
    parent.insertBefore(node, before);
    if (!(node instanceof XElement)) touch(parent, at);
    ctx.evaluator.inserted?.(doc, node);
  };

  if (op.tagName === "remove") {
    if (isAttr(target)) {
      const owner = target.ownerElement!;
      owner.removeAttributeNode(target);
      owner.at = at;
    } else {
      const parent = target.parentNode!;
      parent.removeChild(target);
      if (!(target instanceof XElement)) touch(parent, at);
    }
    return "applied";
  }

  if (op.tagName === "replace") {
    if (isAttr(target)) {
      target.value = op.textContent;
      target.ownerElement!.at = at;
      return "applied";
    }
    if (target instanceof XDocument) return badSel(ctx);
    if (target instanceof XElement) {
      const elements = op.childNodes.filter((n) => n instanceof XElement).length;
      if (elements === 0) return "text-replace";
      if (target.parentNode === doc && elements > 1) ctx.relied("root-replace-multi");
    } else {
      ctx.relied("non-element-replace");
    }
    const parent = target.parentNode!;
    for (const n of content()) inserted(parent, n, target);
    parent.removeChild(target);
    if (!(target instanceof XElement)) touch(parent, at);
    return "applied";
  }

  // add
  const type = op.getAttribute("type");
  if (type?.startsWith("@")) {
    if (!(target instanceof XElement)) return badSel(ctx);
    target.setAttribute(type.slice(1), op.textContent);
    target.at = at;
    return "applied";
  }
  const pos = op.getAttribute("pos");
  if (pos !== null && !POSITIONS.has(pos)) return "bad-pos";
  if (isAttr(target)) return badSel(ctx);
  const sibling = pos === "before" || pos === "after";
  if (sibling ? target.parentNode === null || target.parentNode === doc : !(target instanceof XElement)) {
    return badSel(ctx);
  }
  const parent = sibling ? target.parentNode! : target;
  const before = pos === "before" ? target : pos === "after" ? target.nextSibling : pos === "prepend" ? target.firstChild : null;
  for (const n of content()) inserted(parent, n, before);
  return "applied";
}

function badSel(ctx: ApplyContext): OpOutcomeKind {
  ctx.relied("bad-sel");
  return "bad-sel";
}

/** Marks an element changed by this op: its own text changed. */
function touch(node: XNode, at: Provenance): void {
  if (node instanceof XElement) node.at = at;
}

/**
 * The op's content, cloned into `doc`: every child node in order, except
 * whitespace-only text. Elements keep their own lines in the diff file.
 */
function opContent(doc: XDocument, op: XElement, ctx: ApplyContext): XChild[] {
  const nodes: XChild[] = [];
  for (let c = op.firstChild; c; c = c.nextSibling) {
    if (c instanceof XCharData && c.nodeType === TEXT && c.data.trim() === "") continue;
    if (!(c instanceof XElement)) ctx.relied("text-content");
    nodes.push(cloneInto(c, doc, (original) => ({ ...ctx.at, line: original.at.line })));
  }
  return nodes;
}
