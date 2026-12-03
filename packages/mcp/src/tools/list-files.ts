import type { McpServer } from "@modelcontextprotocol/server";
import { listFiles, summarizeStack, type FileList, type UnparsedFile } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { withModkitErrors } from "./errors.ts";
import { stackFromInput, stackInput, stackSummary } from "./stack.ts";

const location = z.object({
  layer: z.string(),
  source: z.string(),
  gamePath: z.string(),
  line: z.number().int().optional(),
});

/** A file that isn't well-formed XML: skipped by whole-stack tools, and listed. */
export const unparsedFile = z
  .object({ layer: z.string(), source: z.string(), gamePath: z.string(), line: z.number().int(), column: z.number().int() })
  .describe("A file that isn't well-formed XML (where parsing stopped); skipped.") satisfies z.ZodType<UnparsedFile>;

const fileList = z.object({
  files: z.array(
    z.object({
      gamePath: z.string(),
      contributions: z.array(
        z.object({
          at: location.describe("The contributing file: its layer, source and game path within that layer."),
          rule: z.string().describe("The merge rule id it fell under (1, 2, 3, 5, 6, …); see get_merged_file's rules."),
        }),
      ),
      unparsed: unparsedFile.optional().describe("A file at this path isn't well-formed, so it couldn't be merged."),
    }),
  ),
  nextCursor: z.string().optional().describe("Pass as cursor to get the next page; absent on the last page."),
}) satisfies z.ZodType<FileList>;

const output = fileList.extend({ stack: stackSummary });

export function registerListFilesTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "list_files",
    {
      title: "List files",
      description:
        "Lists the game paths matching a glob that any layer in the stack touches, each with every file that " +
        "contributes to it (layer, source, path) in merge order and the merge rule it used: 1 diff, 2 new file, " +
        "3 non-diff append, 5 subst_ replace, 6 unread, and the finer rows such as non-xml or empty-file. Paged.",
      inputSchema: z.object({
        glob: z.string().describe("A glob over game paths, e.g. libraries/*.xml or md/** (case doesn't matter)."),
        limit: z.number().int().positive().default(50).describe("Paths per page (default 50)."),
        cursor: z.string().optional().describe("The nextCursor of the previous page."),
        stack: stackInput,
      }),
      outputSchema: output,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ glob, limit, cursor, stack: options }) =>
      withModkitErrors(async () => {
        const stack = await stackFromInput(context, options);
        const list = await context.stacks.memo(stack, "list_files", [glob, limit ?? null, cursor ?? null], () =>
          listFiles(stack, glob, { limit, cursor }),
        );
        const result: z.infer<typeof output> = { stack: summarizeStack(stack), ...list };
        const text = [
          `${list.files.length} path(s) matching ${glob}${list.nextCursor ? ` (more: cursor ${list.nextCursor})` : ""}`,
          ...list.files.map(
            (f) =>
              `${f.gamePath}: ${
                f.unparsed
                  ? `not well-formed (${f.unparsed.layer}/${f.unparsed.source} line ${f.unparsed.line})`
                  : f.contributions.map((c) => `${c.at.layer}/${c.at.source} rule ${c.rule}`).join(", ")
              }`,
          ),
        ].join("\n");
        return { content: [{ type: "text", text }], structuredContent: result };
      }),
  );
}
