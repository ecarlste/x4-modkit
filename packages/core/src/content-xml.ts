import type { LayerDependency } from "./stack.ts";
import { XElement, type XNode } from "./xml/dom.ts";
import type { Location } from "./merge/types.ts";
import { parseXml } from "./xml/parse.ts";

/** A layer's `content.xml`: its file name in the layer's folder, and its game path. Internal. */
export const CONTENT_XML = "content.xml";

/**
 * What core reads from a layer's `content.xml`: its content id, version,
 * whether it is enabled by default (`enabled`, true unless the attribute is
 * `0` or `false`) and its content-id dependencies.
 */
export type ContentInfo = { id: string | undefined; version: string; enabled: boolean; dependencies: LayerDependency[] };

/**
 * Parses a `content.xml` and reads the `<content>` root's `id`, `version` and
 * `enabled`, and each `<dependency>` element that names a content id. A dependency
 * without `id` is a game-version dependency and is skipped.
 * `optional="true"` (or `"1"`) marks it optional. Throws `install-xml-parse`,
 * naming `file` (default: a loose `content.xml` of an unnamed layer).
 */
export function parseContentXml(
  bytes: Uint8Array,
  file: Omit<Location, "line"> = { layer: "", source: "loose", gamePath: CONTENT_XML },
): ContentInfo {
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
  return {
    id: content?.getAttribute("id") ?? undefined,
    version: content?.getAttribute("version") ?? "",
    enabled: !/^(0|false)$/i.test(content?.getAttribute("enabled")?.trim() ?? ""),
    dependencies,
  };
}
