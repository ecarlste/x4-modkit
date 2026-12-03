import type { MergedFile, MergedNode } from "./types.ts";

/**
 * Serializes a merged file (or some of its nodes) to XML text, keeping text,
 * comments and attribute order as they are. No XML declaration is written.
 */
export function mergedXml(file: MergedFile | MergedNode | MergedNode[]): string {
  const out: string[] = [];
  const nodes = Array.isArray(file) ? file : "nodes" in file ? file.nodes : [file];
  for (const node of nodes) write(node, out);
  return out.join("");
}

function write(node: MergedNode, out: string[]): void {
  switch (node.type) {
    case "element":
      out.push("<", node.name);
      for (const [name, value] of node.attributes) out.push(" ", name, '="', escape(value, true), '"');
      if (node.children.length === 0) {
        out.push("/>");
        return;
      }
      out.push(">");
      for (const child of node.children) write(child, out);
      out.push("</", node.name, ">");
      return;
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

function escape(text: string, attribute: boolean): string {
  const s = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  if (!attribute) return s.replaceAll("\r", "&#13;");
  return s.replaceAll('"', "&quot;").replace(/[\t\n\r]/g, (c) => `&#${c.charCodeAt(0)};`);
}
