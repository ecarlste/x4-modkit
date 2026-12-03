import type { LayerDependency } from "./stack.ts";
import { XElement, type XNode } from "./xml/dom.ts";
import { parseXml, type FileProvenance } from "./xml/parse.ts";

/** What core reads from a layer's `content.xml`: its content id, version and content-id dependencies. */
export type ContentInfo = { id: string | undefined; version: string; dependencies: LayerDependency[] };

/**
 * Parses a `content.xml` and reads the `<content>` root's `id` and `version`
 * and each `<dependency>` element that names a content id. A dependency
 * without `id` is a game-version dependency and is skipped.
 * `optional="true"` (or `"1"`) marks it optional. Throws `install-xml-parse`.
 */
export function parseContentXml(bytes: Uint8Array, file: FileProvenance): ContentInfo {
  const root = parseXml(bytes, file).documentElement;
  const dependencies: LayerDependency[] = [];
  const walk = (node: XNode) => {
    for (const child of node.childNodes) {
      if (!(child instanceof XElement)) continue;
      const id = child.getAttribute("id");
      if (child.tagName === "dependency" && id !== null) {
        dependencies.push({ id, optional: /^(true|1)$/i.test(child.getAttribute("optional") ?? "") });
      }
      walk(child);
    }
  };
  if (root) walk(root);
  const content = root?.tagName === "content" ? root : undefined;
  return { id: content?.getAttribute("id") ?? undefined, version: content?.getAttribute("version") ?? "", dependencies };
}
