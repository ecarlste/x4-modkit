/**
 * Typed in the README GIF, last: the merged file at a game path with each element's provenance inline
 * (`mk:layer`, `mk:src`), optionally sliced by an XPath, on the stack `./x4.env` names.
 * Usage: node merged.ts <game path> [sel]
 */
import { mergedFile, mergedXml, PROVENANCE_NAMESPACE, requireConfigKey, resolveConfig, resolveStack } from "x4-modkit";

const [gamePath, sel] = process.argv.slice(2);
if (!gamePath) {
  console.error("usage: node merged.ts <game path> [sel]");
  process.exit(2);
}
const config = resolveConfig(process.cwd(), { env: {} });
const stack = await resolveStack(requireConfigKey(config, "X4_PATH"), requireConfigKey(config, "X4_MOD_PATH"));
const file = await mergedFile(stack, gamePath, { sel });
// One slice per line, without the namespace declaration each repeats: it only adds width.
for (const node of file.nodes) console.log(mergedXml(node, { provenance: true }).replace(` xmlns:mk="${PROVENANCE_NAMESPACE}"`, ""));
