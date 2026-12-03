/**
 * The merge engine's own minimal DOM. Internal, not contract.
 *
 * It implements exactly the members npm `xpath`, the op applier and the
 * the XPath fast path use. Children are a linked list, not live arrays.
 * `implementation.hasFeature()` returns `false`: otherwise npm `xpath` treats
 * the DOM as HTML and matches names case-insensitively. An insert adopts a
 * subtree from another document, so no node keeps a stale `ownerDocument`
 * (the xmldom attribute bug, #15). Provenance is plain fields on elements.
 */

export const ELEMENT = 1;
export const ATTRIBUTE = 2;
export const TEXT = 3;
export const CDATA = 4;
export const PI = 7;
export const COMMENT = 8;
export const DOCUMENT = 9;

import { clearLabels, compareDocumentPosition } from "./order.ts";

const NS_XMLNS = "http://www.w3.org/2000/xmlns/";
const NS_XML = "http://www.w3.org/XML/1998/namespace";

/** Where an element was last created or changed: the public `Location` shape. */
export type Provenance = { layer: string; source: string; gamePath: string; line?: number };

/** Hooks run after the DOM changes, so an evaluator can keep an index current (the #46 fast path). */
export type DomHooks = { inserted?(node: XNode): void };

export abstract class XNode {
  abstract readonly nodeType: number;
  abstract readonly nodeName: string;
  ownerDocument: XDocument | null;
  parentNode: XNode | null = null;
  firstChild: XNode | null = null;
  lastChild: XNode | null = null;
  previousSibling: XNode | null = null;
  nextSibling: XNode | null = null;
  /** Document-order label, assigned lazily by `order.ts`. */
  orderLabel: number | undefined = undefined;

  constructor(doc: XDocument | null) {
    this.ownerDocument = doc;
  }

  /** A snapshot array with `.item(i)`, as npm `xpath` expects. */
  get childNodes(): XNode[] & { item(i: number): XNode | null } {
    const list: XNode[] = [];
    for (let c = this.firstChild; c; c = c.nextSibling) list.push(c);
    return Object.assign(list, { item: (i: number) => list[i] ?? null });
  }

  get prefix(): string | null {
    return null;
  }

  get namespaceURI(): string | null {
    return null;
  }

  get localName(): string | null {
    return null;
  }

  get nodeValue(): string | null {
    return null;
  }

  get textContent(): string {
    let s = "";
    for (let c = this.firstChild; c; c = c.nextSibling) if (c.nodeType !== COMMENT && c.nodeType !== PI) s += c.textContent;
    return s;
  }

  /** For npm `xpath`'s node-set sorting: document order from gap labels. */
  compareDocumentPosition(other: XNode | XAttr): number {
    return compareDocumentPosition(this, other);
  }

  insertBefore<N extends XNode>(node: N, ref: XNode | null): N {
    node.parentNode?.removeChild(node);
    clearLabels(node);
    const doc = this instanceof XDocument ? this : this.ownerDocument;
    if (node.ownerDocument !== doc && doc) adopt(node, doc);
    node.parentNode = this;
    if (!ref) {
      node.previousSibling = this.lastChild;
      node.nextSibling = null;
      if (this.lastChild) this.lastChild.nextSibling = node;
      else this.firstChild = node;
      this.lastChild = node;
    } else {
      node.previousSibling = ref.previousSibling;
      node.nextSibling = ref;
      if (ref.previousSibling) ref.previousSibling.nextSibling = node;
      else this.firstChild = node;
      ref.previousSibling = node;
    }
    return node;
  }

  appendChild<N extends XNode>(node: N): N {
    return this.insertBefore(node, null);
  }

  removeChild<N extends XNode>(node: N): N {
    if (node.previousSibling) node.previousSibling.nextSibling = node.nextSibling;
    else this.firstChild = node.nextSibling;
    if (node.nextSibling) node.nextSibling.previousSibling = node.previousSibling;
    else this.lastChild = node.previousSibling;
    node.parentNode = node.previousSibling = node.nextSibling = null;
    return node;
  }
}

export class XAttr {
  readonly nodeType = ATTRIBUTE;
  readonly name: string;
  readonly prefix: string | null;
  readonly localName: string;
  readonly namespaceURI: string | null;
  value: string;
  ownerElement: XElement | null;
  ownerDocument: XDocument | null;
  readonly parentNode = null;
  readonly firstChild = null;
  readonly nextSibling = null;
  readonly previousSibling = null;

  constructor(name: string, value: string, owner: XElement) {
    this.name = name;
    this.value = value;
    this.ownerElement = owner;
    this.ownerDocument = owner.ownerDocument;
    const i = name.indexOf(":");
    this.prefix = i < 0 ? null : name.slice(0, i);
    this.localName = i < 0 ? name : name.slice(i + 1);
    this.namespaceURI = name === "xmlns" || this.prefix === "xmlns" ? NS_XMLNS : this.prefix === "xml" ? NS_XML : null;
  }

  get nodeName(): string {
    return this.name;
  }

  get nodeValue(): string {
    return this.value;
  }

  set nodeValue(v: string) {
    this.value = v;
  }

  get textContent(): string {
    return this.value;
  }

  get childNodes(): never[] {
    return [];
  }

  compareDocumentPosition(other: XNode | XAttr): number {
    return compareDocumentPosition(this, other);
  }
}

export class XElement extends XNode {
  readonly nodeType = ELEMENT;
  readonly tagName: string;
  readonly attributes: XAttr[] & { item(i: number): XAttr | null };
  /** The last layer that created or changed this element. */
  at: Provenance;

  constructor(name: string, doc: XDocument | null, at: Provenance) {
    super(doc);
    this.tagName = name;
    this.at = at;
    const attributes: XAttr[] = [];
    this.attributes = Object.assign(attributes, { item: (i: number) => attributes[i] ?? null });
  }

  override get nodeName(): string {
    return this.tagName;
  }

  override get localName(): string {
    return this.tagName;
  }

  getAttributeNode(name: string): XAttr | null {
    return this.attributes.find((a) => a.name === name) ?? null;
  }

  getAttribute(name: string): string | null {
    return this.getAttributeNode(name)?.value ?? null;
  }

  getAttributeNS(ns: string | null, name: string): string | null {
    return ns ? null : this.getAttribute(name);
  }

  hasAttribute(name: string): boolean {
    return this.getAttributeNode(name) !== null;
  }

  setAttribute(name: string, value: string): void {
    const a = this.getAttributeNode(name);
    if (a) a.value = value;
    else this.attributes.push(new XAttr(name, value, this));
  }

  removeAttributeNode(attr: XAttr): XAttr {
    const i = this.attributes.indexOf(attr);
    if (i >= 0) this.attributes.splice(i, 1);
    attr.ownerElement = null;
    return attr;
  }
}

/** Text, CDATA and comments. */
export class XCharData extends XNode {
  readonly nodeType: typeof TEXT | typeof CDATA | typeof COMMENT;
  data: string;

  constructor(type: typeof TEXT | typeof CDATA | typeof COMMENT, data: string, doc: XDocument | null) {
    super(doc);
    this.nodeType = type;
    this.data = data;
  }

  get nodeName(): string {
    return this.nodeType === TEXT ? "#text" : this.nodeType === CDATA ? "#cdata-section" : "#comment";
  }

  override get nodeValue(): string {
    return this.data;
  }

  override get textContent(): string {
    return this.data;
  }
}

export class XProcessingInstruction extends XNode {
  readonly nodeType = PI;
  readonly target: string;
  data: string;

  constructor(target: string, data: string, doc: XDocument | null) {
    super(doc);
    this.target = target;
    this.data = data;
  }

  get nodeName(): string {
    return this.target;
  }

  override get localName(): string {
    return this.target;
  }

  override get nodeValue(): string {
    return this.data;
  }

  override get textContent(): string {
    return this.data;
  }
}

export class XDocument extends XNode {
  readonly nodeType = DOCUMENT;
  readonly nodeName = "#document";
  readonly implementation = { hasFeature: () => false };

  constructor() {
    super(null);
  }

  /** The first element child. A root `replace` with several children can leave more than one (inferred). */
  get documentElement(): XElement | null {
    for (let c = this.firstChild; c; c = c.nextSibling) if (c instanceof XElement) return c;
    return null;
  }
}

export type XChild = XElement | XCharData | XProcessingInstruction;

/** Sets `ownerDocument` on a moved subtree, attributes included. */
function adopt(node: XNode, doc: XDocument): void {
  node.ownerDocument = doc;
  if (node instanceof XElement) for (const a of node.attributes) a.ownerDocument = doc;
  for (let c = node.firstChild; c; c = c.nextSibling) adopt(c, doc);
}

/**
 * Deep-clones `node` into `doc`. `at` gives each cloned element its
 * provenance from the original (op content keeps its line in the diff file).
 */
export function cloneInto(node: XNode, doc: XDocument, at: (original: XElement) => Provenance): XChild {
  if (node instanceof XElement) {
    const copy = new XElement(node.tagName, doc, at(node));
    for (const a of node.attributes) copy.attributes.push(new XAttr(a.name, a.value, copy));
    for (let c = node.firstChild; c; c = c.nextSibling) copy.appendChild(cloneInto(c, doc, at));
    return copy;
  }
  if (node instanceof XCharData) return new XCharData(node.nodeType, node.data, doc);
  if (node instanceof XProcessingInstruction) return new XProcessingInstruction(node.target, node.data, doc);
  throw new Error(`cannot clone node type ${node.nodeType}`);
}
