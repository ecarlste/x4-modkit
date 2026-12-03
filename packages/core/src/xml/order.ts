/**
 * Document-order labels for the own DOM, so npm `xpath` (and the fast path)
 * can sort node-sets cheaply while the merge keeps changing the tree.
 *
 * Labels are floats in preorder, assigned lazily: the first comparison in a
 * document labels it whole with wide gaps, and a node inserted later is
 * labelled on first use together with its run of unlabelled siblings (and
 * their subtrees), spread evenly in the gap between its labelled neighbours.
 * Only when a gap runs out is the whole document relabelled.
 *
 * Invariant: a labelled node's ancestors are labelled, since labelling always
 * covers whole subtrees and a moved node loses its labels (`clearLabels`).
 * Removed nodes keep stale labels; they are never compared with nodes in the
 * tree. An attribute sorts after its element, by its index in `attributes`,
 * keyed off `ownerElement` rather than `ownerDocument` (immune to the xmldom
 * attribute bug, #15).
 */
import type { XAttr, XNode } from "./dom.ts";

const GAP = 65536;
const DOCUMENT = 9;

/** Counters for the bench: how often a whole document was relabelled. */
export const orderStats = { relabels: 0 };

/** Removes the labels of a subtree about to move, keeping the invariant. */
export function clearLabels(node: XNode): void {
  if (node.orderLabel === undefined) return;
  node.orderLabel = undefined;
  for (let c = node.firstChild; c; c = c.nextSibling) clearLabels(c);
}

function fullLabel(root: XNode): void {
  orderStats.relabels++;
  let i = 0;
  const walk = (n: XNode) => {
    n.orderLabel = i++ * GAP;
    for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
  };
  walk(root);
}

/** The node's label, or `undefined` when it is not in a document. */
function labelOf(n: XNode): number | undefined {
  if (n.orderLabel !== undefined) return n.orderLabel;
  let top = n;
  while (top.parentNode && top.parentNode.orderLabel === undefined) top = top.parentNode;
  if (!top.parentNode) {
    if (top.nodeType !== DOCUMENT) return undefined;
    fullLabel(top);
    return n.orderLabel;
  }
  // The run of unlabelled siblings around `top`.
  let first = top;
  let last = top;
  while (first.previousSibling && first.previousSibling.orderLabel === undefined) first = first.previousSibling;
  while (last.nextSibling && last.nextSibling.orderLabel === undefined) last = last.nextSibling;
  // The last labelled node before the run in document order.
  let p: XNode = first.previousSibling ?? first.parentNode!;
  if (first.previousSibling) {
    for (;;) {
      let c = p.lastChild;
      while (c && c.orderLabel === undefined) c = c.previousSibling;
      if (!c) break;
      p = c;
    }
  }
  const prev = p.orderLabel!;
  // The first labelled node after the run.
  let next = Infinity;
  for (let m: XNode | null = last; m && m.nodeType !== DOCUMENT; m = m.parentNode) {
    let s = m.nextSibling;
    while (s && s.orderLabel === undefined) s = s.nextSibling;
    if (s) {
      next = s.orderLabel!;
      break;
    }
  }
  const nodes: XNode[] = [];
  const walk = (x: XNode) => {
    nodes.push(x);
    for (let c = x.firstChild; c; c = c.nextSibling) walk(c);
  };
  for (let x: XNode = first; ; x = x.nextSibling!) {
    walk(x);
    if (x === last) break;
  }
  const step = next === Infinity ? GAP : (next - prev) / (nodes.length + 1);
  if (!(step > 1e-6 * Math.max(1, Math.abs(prev)))) {
    let root: XNode = top;
    while (root.parentNode) root = root.parentNode;
    fullLabel(root);
    return n.orderLabel;
  }
  nodes.forEach((x, i) => (x.orderLabel = prev + (i + 1) * step));
  return n.orderLabel;
}

type Ordered = XNode | XAttr;

function keyOf(n: Ordered): [number | undefined, number] {
  if (n.nodeType === 2) {
    const attr = n as XAttr;
    const owner = attr.ownerElement;
    return owner ? [labelOf(owner), 1 + owner.attributes.indexOf(attr)] : [undefined, 0];
  }
  return [labelOf(n as XNode), 0];
}

/**
 * DOM `compareDocumentPosition`, as far as npm `xpath` reads it: 4 when
 * `other` follows `node`, 2 when it precedes, 0 for the same node, and
 * 1 | 32 (disconnected) when either is outside a document.
 */
export function compareDocumentPosition(node: Ordered, other: Ordered): number {
  if (node === other) return 0;
  const [a, ai] = keyOf(node);
  const [b, bi] = keyOf(other);
  if (a === undefined || b === undefined) return 1 | 32;
  if (a !== b) return a < b ? 4 : 2;
  return ai < bi ? 4 : ai > bi ? 2 : 0;
}

/** Sorts nodes of one document into document order, in place. */
export function sortInDocumentOrder<T extends Ordered>(nodes: T[]): T[] {
  return nodes.sort((x, y) => {
    const c = compareDocumentPosition(x, y);
    return c & 4 ? -1 : c & 2 ? 1 : 0;
  });
}
