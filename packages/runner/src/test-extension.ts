import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SaxesParser } from "saxes";

/**
 * The `enabled` value of the test extension's source `content.xml` when it
 * switches the extension on (`true` or `1`), else `undefined`, also for a
 * file that can't be read or parsed.
 */
export function enabledInSource(folder: string): string | undefined {
  let enabled: string | undefined;
  const parser = new SaxesParser();
  parser.on("opentag", (node) => {
    if (node.name === "content") enabled ??= (node.attributes as Record<string, string>).enabled ?? "";
  });
  try {
    parser.write(readFileSync(join(folder, "content.xml"), "utf8")).close();
  } catch {
    // A broken content.xml is the game's to report, not this warning's.
  }
  return enabled === "true" || enabled === "1" ? enabled : undefined;
}
