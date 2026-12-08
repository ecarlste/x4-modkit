import { SaxesParser } from "saxes";
import { ModkitError } from "../errors.ts";
import { CDATA, COMMENT, TEXT, XAttr, XCharData, XDocument, XElement, XProcessingInstruction, type Provenance, type XNode } from "./dom.ts";

/** A parsed file's provenance (no line): each element's, with its line added, and the `install-xml-parse` details. */
export type FileProvenance = Omit<Provenance, "line">;

export type ParseXmlOptions = {
  /** Decode UTF-8 with a fatal decoder: a file that isn't valid UTF-8 throws {@link NotUtf8Error} instead of being repaired. */
  fatal?: boolean;
};

/**
 * A file read with a fatal decoder that isn't valid UTF-8, with the byte
 * offset of its first bad byte. Internal: only the checks decode fatally, for
 * their judged layers' files, and they report it as a finding.
 */
export class NotUtf8Error extends Error {
  override readonly name = "NotUtf8Error";
  readonly file: FileProvenance;
  readonly offset: number;

  constructor(file: FileProvenance, offset: number) {
    super(`${file.gamePath} (${file.layer}, ${file.source}) is not UTF-8: bad byte at offset ${offset}`);
    this.file = file;
    this.offset = offset;
  }
}

/**
 * Parses one file into the own DOM with saxes (strict, with positions). A
 * leading BOM is stripped; comments, CDATA and processing instructions are
 * kept; whitespace outside the root and the DOCTYPE are dropped. Each
 * element's provenance is `file` plus the line of its start tag.
 * Throws `install-xml-parse` (source, game path, line, column), and with
 * `fatal`, {@link NotUtf8Error}.
 */
export function parseXml(bytes: Uint8Array, file: FileProvenance, options: ParseXmlOptions = {}): XDocument {
  const doc = new XDocument();
  let current: XNode = doc;
  const parser = new SaxesParser({ position: true, xmlns: false });
  let tagLine = 1;
  parser.on("opentagstart", () => {
    tagLine = parser.line;
  });
  parser.on("opentag", (tag) => {
    const at: Provenance = { ...file, line: tagLine };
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
  const text = decode(bytes, file, options.fatal ?? false);
  try {
    parser.write(text).close();
  } catch (error) {
    const { line, column } = parser;
    throw new ModkitError(
      "install-xml-parse",
      { layer: file.layer, source: file.source, gamePath: file.gamePath, line, column },
      `${file.gamePath} (${file.layer}, ${file.source}) is not well-formed: ${(error as Error).message}`,
      { cause: error },
    );
  }
  return doc;
}

/**
 * Decodes by the XML declaration's encoding (UTF-8 unless it names another),
 * stripping a leading BOM. With `fatal`, UTF-8 that isn't valid throws
 * {@link NotUtf8Error}; otherwise bad bytes become U+FFFD.
 */
function decode(bytes: Uint8Array, file: FileProvenance, fatal: boolean): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const encoding = /^(?:ï»¿)?<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/.exec(head)?.[1]?.toLowerCase();
  const label = encoding === undefined || encoding === "utf8" ? "utf-8" : encoding;
  if (fatal && label === "utf-8") {
    const offset = firstBadUtf8Byte(bytes);
    if (offset !== undefined) throw new NotUtf8Error(file, offset);
  }
  const text = new TextDecoder(label, { ignoreBOM: true }).decode(bytes);
  return text.replace(/^﻿/, "");
}

/**
 * The offset of the first byte of the first ill-formed UTF-8 sequence, or
 * `undefined` for valid UTF-8. Rejects overlong forms, surrogates and code
 * points past U+10FFFF, as a fatal `TextDecoder` does.
 */
function firstBadUtf8Byte(bytes: Uint8Array): number | undefined {
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i]!;
    if (b < 0x80) {
      i++;
      continue;
    }
    // The continuation bytes a lead byte needs, and the range its first one must fall in.
    let length: number;
    let low = 0x80;
    let high = 0xbf;
    if (b >= 0xc2 && b <= 0xdf) length = 1;
    else if (b >= 0xe0 && b <= 0xef) {
      length = 2;
      if (b === 0xe0) low = 0xa0;
      if (b === 0xed) high = 0x9f;
    } else if (b >= 0xf0 && b <= 0xf4) {
      length = 3;
      if (b === 0xf0) low = 0x90;
      if (b === 0xf4) high = 0x8f;
    } else return i;
    for (let k = 1; k <= length; k++) {
      const c = bytes[i + k];
      if (c === undefined || c < (k === 1 ? low : 0x80) || c > (k === 1 ? high : 0xbf)) return i;
    }
    i += length + 1;
  }
  return undefined;
}
