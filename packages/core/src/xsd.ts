import { posix } from "node:path";
import { SaxesParser } from "saxes";
import { ModkitError } from "./errors.ts";
import { toGamePath } from "./game-path.ts";

/** One XSD element, by local name (`xs:element` → `element`). Only what the schema resolver reads. */
export type XsdNode = {
  name: string;
  attrs: Record<string, string>;
  children: XsdNode[];
  /** Text directly inside the node (used for `xs:documentation`). */
  text: string;
};

/** The global definitions of one XSD and everything it includes, by local name. First definition wins. */
export type XsdSet = {
  elements: Map<string, XsdNode>;
  complexTypes: Map<string, XsdNode>;
  simpleTypes: Map<string, XsdNode>;
  groups: Map<string, XsdNode>;
  attributeGroups: Map<string, XsdNode>;
  attributes: Map<string, XsdNode>;
};

/** Where an XSD's bytes came from, for errors. */
export type XsdFile = { bytes: Uint8Array; source: string };

/**
 * Loads the XSD at `gamePath` and, recursively, every `xs:include`, resolving
 * each `schemaLocation` relative to the including file. `read` returns
 * `undefined` for a missing file, which throws `schema-missing-xsd`.
 */
export async function loadXsdSet(
  gamePath: string,
  read: (gamePath: string) => Promise<XsdFile | undefined>,
): Promise<XsdSet> {
  const set: XsdSet = {
    elements: new Map(),
    complexTypes: new Map(),
    simpleTypes: new Map(),
    groups: new Map(),
    attributeGroups: new Map(),
    attributes: new Map(),
  };
  const seen = new Set<string>();
  const load = async (path: string, includedFrom?: string) => {
    if (seen.has(path)) return;
    seen.add(path);
    const file = await read(path);
    if (file === undefined) {
      const details = includedFrom === undefined ? { xsd: path } : { xsd: path, includedFrom };
      throw new ModkitError("schema-missing-xsd", details, `${path} is not in the install`);
    }
    const root = parseXsd(file, path);
    for (const child of root.children) {
      const name = child.attrs["name"];
      const table = name === undefined ? undefined : tableFor(set, child.name);
      if (table && name !== undefined && !table.has(name)) table.set(name, child);
    }
    for (const child of root.children) {
      if (child.name !== "include") continue;
      const location = child.attrs["schemaLocation"];
      if (location === undefined) continue;
      await load(toGamePath(posix.normalize(posix.join(posix.dirname(path), location))), path);
    }
  };
  await load(toGamePath(gamePath));
  return set;
}

function tableFor(set: XsdSet, kind: string): Map<string, XsdNode> | undefined {
  switch (kind) {
    case "element":
      return set.elements;
    case "complexType":
      return set.complexTypes;
    case "simpleType":
      return set.simpleTypes;
    case "group":
      return set.groups;
    case "attributeGroup":
      return set.attributeGroups;
    case "attribute":
      return set.attributes;
    default:
      return undefined;
  }
}

/** Parses one XSD file into a tree of local names. Throws `install-xml-parse` if it isn't well-formed. */
export function parseXsd(file: XsdFile, gamePath: string): XsdNode {
  const xml = expandInternalEntities(decode(file.bytes));
  const parser = new SaxesParser({ position: true });
  const root: XsdNode = { name: "#document", attrs: {}, children: [], text: "" };
  const open: XsdNode[] = [root];
  parser.on("opentag", (tag) => {
    const node: XsdNode = { name: localName(tag.name), attrs: tag.attributes as Record<string, string>, children: [], text: "" };
    open.at(-1)!.children.push(node);
    open.push(node);
  });
  parser.on("closetag", () => void open.pop());
  parser.on("text", (text) => void (open.at(-1)!.text += text));
  parser.on("cdata", (text) => void (open.at(-1)!.text += text));
  try {
    parser.write(xml).close();
  } catch (error) {
    const { line, column } = parser;
    throw new ModkitError(
      "install-xml-parse",
      { source: file.source, gamePath, line, column },
      `${gamePath} (${file.source}) is not well-formed: ${(error as Error).message}`,
      { cause: error },
    );
  }
  const schema = root.children[0];
  if (schema === undefined) throw new Error(`${gamePath}: no root element`);
  return schema;
}

function localName(qname: string): string {
  return qname.slice(qname.indexOf(":") + 1);
}

/** Decodes by the XML declaration's encoding: the base XSDs are UTF-8, DLC stubs ISO-8859-1. */
function decode(bytes: Uint8Array): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const encoding = /^(?:﻿|ï»¿)?<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/.exec(head)?.[1]?.toLowerCase();
  const label = encoding === undefined || encoding === "utf8" ? "utf-8" : encoding;
  return new TextDecoder(label, { fatal: label === "utf-8", ignoreBOM: false }).decode(bytes);
}

/**
 * Expands the general entities declared in an internal DTD subset and drops
 * the DOCTYPE, which saxes can't do. `diff.xsd` builds its `xs:pattern`s from
 * nested entities this way.
 */
export function expandInternalEntities(xml: string): string {
  const doctype = /<!DOCTYPE[^[>]*\[([\s\S]*?)\]\s*>/.exec(xml);
  if (doctype === null) return xml;
  const entities = new Map<string, string>();
  for (const m of doctype[1]!.matchAll(/<!ENTITY\s+([^\s%"']+)\s+(["'])([\s\S]*?)\2\s*>/g)) {
    if (!entities.has(m[1]!)) entities.set(m[1]!, m[3]!);
  }
  const substitute = (text: string) =>
    text.replace(/&([A-Za-z_][\w.-]*);/g, (ref, name: string) => entities.get(name) ?? ref);
  for (let round = 0; round < 64; round++) {
    let changed = false;
    for (const [name, value] of entities) {
      const next = substitute(value);
      if (next !== value) {
        entities.set(name, next);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const escaped = new Map(
    [...entities].map(([name, value]) => [
      name,
      value
        .replace(/&(?!#|[A-Za-z_][\w.-]*;)/g, "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&apos;"),
    ]),
  );
  const body = xml.slice(0, doctype.index) + xml.slice(doctype.index + doctype[0].length);
  return body.replace(/&([A-Za-z_][\w.-]*);/g, (ref, name: string) => escaped.get(name) ?? ref);
}
