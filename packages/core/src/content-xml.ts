import type { LayerDependency } from "./stack.ts";

/** What core reads from a layer's `content.xml`: its content id, version and content-id dependencies. */
export type ContentInfo = { id: string | undefined; version: string; dependencies: LayerDependency[] };

/**
 * Reads the `<content>` element's `id` and `version` and each `<dependency>`
 * that names a content id. A dependency without `id` is a game-version
 * dependency and is skipped. `optional="true"` (or `"1"`) marks it optional.
 */
export function parseContentXml(text: string): ContentInfo {
  const body = text.replace(/^﻿/, "").replace(/<!--[\s\S]*?-->/g, "");
  const content = attributes(/<content\b([^>]*)>/.exec(body)?.[1] ?? "");
  const dependencies: LayerDependency[] = [];
  for (const match of body.matchAll(/<dependency\b([^>]*?)\/?>/g)) {
    const dep = attributes(match[1] ?? "");
    if (dep.id === undefined) continue;
    dependencies.push({ id: dep.id, optional: /^(true|1)$/i.test(dep.optional ?? "") });
  }
  return { id: content.id, version: content.version ?? "", dependencies };
}

function attributes(source: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const m of source.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    found[m[1]!] = decodeEntities(m[2] ?? m[3] ?? "");
  }
  return found;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, ref: string) => {
    if (/^#x/i.test(ref)) return String.fromCodePoint(Number.parseInt(ref.slice(2), 16));
    if (ref.startsWith("#")) return String.fromCodePoint(Number(ref.slice(1)));
    return NAMED[ref] ?? whole;
  });
}
