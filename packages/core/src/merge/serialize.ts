import type { Location, MergedFile, MergedNode } from "./types.ts";

/** The namespace of the `mk:` provenance attributes. */
export const PROVENANCE_NAMESPACE = "urn:x4-modkit:provenance";

export type MergedXmlOptions = {
  /**
   * Annotate provenance inline: each top-level element gets `xmlns:mk`,
   * `mk:layer` (the layer id) and `mk:src` (`<source>/<game path>:<line>`),
   * and below it only elements whose layer differs from their parent
   * element's get `mk:layer` and `mk:src`.
   */
  provenance?: boolean;
};

/**
 * Serializes a merged file (or some of its nodes) to XML text, keeping text,
 * comments and attribute order as they are. No XML declaration is written.
 */
export function mergedXml(file: MergedFile | MergedNode | MergedNode[], options: MergedXmlOptions = {}): string {
  const out: string[] = [];
  const nodes = Array.isArray(file) ? file : "nodes" in file ? file.nodes : [file];
  for (const node of nodes) write(node, out, options.provenance ? null : undefined);
  return out.join("");
}

/** `parentLayer`: undefined without provenance, null for a top-level node. */
function write(node: MergedNode, out: string[], parentLayer: string | null | undefined): void {
  switch (node.type) {
    case "element": {
      out.push("<", node.name);
      if (parentLayer === null) out.push(' xmlns:mk="', PROVENANCE_NAMESPACE, '"');
      if (parentLayer !== undefined && parentLayer !== node.at.layer) {
        out.push(' mk:layer="', escape(node.at.layer, true), '" mk:src="', escape(src(node.at), true), '"');
      }
      for (const [name, value] of node.attributes) out.push(" ", name, '="', escape(value, true), '"');
      if (node.children.length === 0) {
        out.push("/>");
        return;
      }
      out.push(">");
      const layer = parentLayer === undefined ? undefined : node.at.layer;
      for (const child of node.children) write(child, out, layer);
      out.push("</", node.name, ">");
      return;
    }
    case "text":
      out.push(escape(node.value, false));
      return;
    case "cdata":
      out.push("<![CDATA[", node.value, "]]>");
      return;
    case "comment":
      out.push("<!--", node.value, "-->");
      return;
    case "pi":
      out.push("<?", node.target, node.value ? ` ${node.value}` : "", "?>");
      return;
  }
}

function src(at: Location): string {
  return `${at.source}/${at.gamePath}${at.line === undefined ? "" : `:${at.line}`}`;
}

function escape(text: string, attribute: boolean): string {
  const s = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  if (!attribute) return s.replaceAll("\r", "&#13;");
  return s.replaceAll('"', "&quot;").replace(/[\t\n\r]/g, (c) => `&#${c.charCodeAt(0)};`);
}
