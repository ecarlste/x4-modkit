import { COMMENT, XCharData, XElement } from "../xml/dom.ts";

/**
 * Whether two elements are the same definition canonically: the same name,
 * the same attributes in any order, and the same content, descendants
 * included. Comments and processing instructions are ignored, adjacent text
 * and CDATA join into one run, and a run that is only whitespace (between
 * elements) is ignored. Any other text compares exactly.
 */
export function canonicallyEqual(a: XElement, b: XElement): boolean {
  if (a.tagName !== b.tagName || a.attributes.length !== b.attributes.length) return false;
  for (const attr of a.attributes) if (b.getAttribute(attr.name) !== attr.value) return false;
  const ca = content(a);
  const cb = content(b);
  if (ca.length !== cb.length) return false;
  return ca.every((x, i) => {
    const y = cb[i]!;
    return typeof x === "string" || typeof y === "string" ? x === y : canonicallyEqual(x, y);
  });
}

/** The element's child elements and non-blank text runs, in order. */
function content(element: XElement): (XElement | string)[] {
  const out: (XElement | string)[] = [];
  let text = "";
  const flush = () => {
    if (text.trim() !== "") out.push(text);
    text = "";
  };
  for (let c = element.firstChild; c; c = c.nextSibling) {
    if (c instanceof XElement) {
      flush();
      out.push(c);
    } else if (c instanceof XCharData && c.nodeType !== COMMENT) {
      text += c.data;
    }
  }
  flush();
  return out;
}
