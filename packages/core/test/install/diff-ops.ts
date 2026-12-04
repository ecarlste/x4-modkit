/**
 * Counts a diff file's ops without core's parser, so "every op gets an
 * outcome" is checked against an independent count: the element children of
 * a `<diff>` root. Undefined when the root isn't `<diff>`.
 */
export function countDiffOps(xml: string): number | undefined {
  const body = xml.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>/g, "");
  // A tag, with quoted attribute values that may hold `>` or `/`.
  const tag = /<(\/?)([^\s/>]+)(?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*\s*(\/?)>/g;
  let depth = 0;
  let ops = 0;
  for (const m of body.matchAll(tag)) {
    const [, close, name, selfClose] = m;
    if (close) {
      depth--;
      continue;
    }
    if (depth === 0 && name !== "diff") return undefined;
    if (depth === 1) ops++;
    if (!selfClose) depth++;
  }
  return ops;
}
