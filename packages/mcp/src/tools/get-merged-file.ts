import type { McpServer } from "@modelcontextprotocol/server";
import { mergedFile, mergedXml, summarizeStack, type MergeRule } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { withModkitErrors } from "./errors.ts";
import { stackFromInput, stackInput, stackSummary } from "./stack.ts";

const mergeRule = z.object({
  id: z.string(),
  summary: z.string(),
  status: z.enum(["verified", "documented", "inferred"]),
  evidence: z.string(),
}) satisfies z.ZodType<MergeRule>;

const output = z.object({
  stack: stackSummary,
  gamePath: z.string(),
  /** Empty when no layer has the file. */
  xml: z.string(),
  outcomeCounts: z
    .record(z.string(), z.record(z.string(), z.number().int()))
    .describe("Op outcomes by layer id, then by kind (an open enum), for every diff op at this path."),
  rules: z.array(mergeRule).describe("The merge rules this file relied on that are not verified in game."),
});

export function registerGetMergedFileTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "get_merged_file",
    {
      title: "Get merged file",
      description:
        "Merges one game path through the layer stack the way the game does and returns the merged XML, the " +
        "count of diff-op outcomes by layer (applied, if-false, no-match, multi-match, orphan, text-replace, " +
        "bad-pos, …) and the rules relied on that are not verified in game.",
      inputSchema: z.object({
        gamePath: z.string().describe("The game path, e.g. libraries/wares.xml (case and slashes don't matter)."),
        stack: stackInput,
      }),
      outputSchema: output,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ gamePath, stack: options }) =>
      withModkitErrors(async () => {
        const stack = await stackFromInput(context, options);
        const file = await mergedFile(stack, gamePath);
        const outcomeCounts: Record<string, Record<string, number>> = {};
        for (const o of file.outcomes) {
          const counts = (outcomeCounts[o.at.layer] ??= {});
          counts[o.kind] = (counts[o.kind] ?? 0) + 1;
        }
        const result: z.infer<typeof output> = {
          stack: summarizeStack(stack),
          gamePath: file.gamePath,
          xml: mergedXml(file),
          outcomeCounts,
          rules: file.rules,
        };
        const text = [
          `${file.gamePath}: ${result.xml.length} characters${result.xml ? "" : " (no layer has this file)"}`,
          ...Object.entries(outcomeCounts).map(
            ([layer, counts]) =>
              `${layer}: ${Object.entries(counts)
                .map(([kind, n]) => `${n} ${kind}`)
                .join(", ")}`,
          ),
          ...file.rules.map((r) => `relies on ${r.status} rule ${r.id}: ${r.summary}`),
        ].join("\n");
        return { content: [{ type: "text", text }], structuredContent: result };
      }),
  );
}
