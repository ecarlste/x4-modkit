import { SaxesParser } from "saxes";
import { ModkitError } from "../errors.ts";
import { CDATA, COMMENT, TEXT, XAttr, XCharData, XDocument, XElement, XProcessingInstruction, type Provenance, type XNode } from "./dom.ts";

/** Where a parsed file came from: element provenance, and the `install-xml-parse` details. */
export type XmlOrigin = { layer: string; source: string; gamePath: string };

/**
 * Parses one file into the own DOM with saxes (strict, with positions). A
 * leading BOM is stripped; comments, CDATA and processing instructions are
 * kept; whitespace outside the root and the DOCTYPE are dropped. Each
 * element's provenance is `origin` plus the line of its start tag.
 * Throws `install-xml-parse` (source, game path, line, column).
 */
export function parseXml(bytes: Uint8Array, origin: XmlOrigin): XDocument {
  const doc = new XDocument();
  let current: XNode = doc;
  const parser = new SaxesParser({ position: true, xmlns: false });
  let tagLine = 1;
  parser.on("opentagstart", () => {
    tagLine = parser.line;
  });
  parser.on("opentag", (tag) => {
    const at: Provenance = { ...origin, line: tagLine };
    const el = new XElement(tag.name, doc, at);
    for (const [name, value] of Object.entries(tag.attributes as Record<string, string>)) {
      el.attributes.push(new XAttr(name, value, el));
    }
    current.appendChild(el);
    if (!tag.isSelfClosing) current = el;
  });
  parser.on("closetag", (tag) => {
    if (!tag.isSelfClosing) current = current.parentNode!;
  });
  parser.on("text", (text) => {
    if (current !== doc) current.appendChild(new XCharData(TEXT, text, doc));
  });
  parser.on("cdata", (text) => void current.appendChild(new XCharData(CDATA, text, doc)));
  parser.on("comment", (text) => void current.appendChild(new XCharData(COMMENT, text, doc)));
  parser.on("processinginstruction", ({ target, body }) => {
    current.appendChild(new XProcessingInstruction(target, body, doc));
  });
  try {
    parser.write(decode(bytes)).close();
  } catch (error) {
    const { line, column } = parser;
    throw new ModkitError(
      "install-xml-parse",
      { source: origin.source, gamePath: origin.gamePath, line, column },
      `${origin.gamePath} (${origin.layer}, ${origin.source}) is not well-formed: ${(error as Error).message}`,
      { cause: error },
    );
  }
  return doc;
}

/**
 * Decodes by the XML declaration's encoding (UTF-8 unless it names another),
 * stripping a leading BOM.
 */
function decode(bytes: Uint8Array): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const encoding = /^(?:ï»¿)?<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/.exec(head)?.[1]?.toLowerCase();
  const label = encoding === undefined || encoding === "utf8" ? "utf-8" : encoding;
  const text = new TextDecoder(label, { ignoreBOM: true }).decode(bytes);
  return text.replace(/^﻿/, "");
}
