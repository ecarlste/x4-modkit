import type { McpServer } from "@modelcontextprotocol/server";
import { CHECK_REPORT_SCHEMA, checkReferences, type CheckReport } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { checkInput, checkOptions, judgedRunsInput, pageReport, pagedReportSchema } from "./check-tool.ts";
import { withModkitErrors } from "./errors.ts";

export function registerCheckReferencesTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "check_references",
    {
      title: "Check references",
      description:
        "Runs the reference check: builds the id index over the merged files and finds every id (macro, component, " +
        "ware, faction, loadout, job, MD script and cue, aiscript, text) that a reference names but nothing in the " +
        "stack defines. A dangling reference in a judged layer (default: the top layer; a reference a diff adds to a " +
        "base file is the diff's layer) fails unless an x4-allowlist.json ref entry {layer, kind, id} allows it; in " +
        "other layers it is info. References built from variables are skipped. Text references are judged per " +
        "language, one finding naming the languages they dangle in. An entry that matched nothing where active is " +
        "stale and fails. Returns a check report (status pass, fail or not-checked with a reason); findings are paged.",
      inputSchema: z.object({
        ...checkInput,
        ...judgedRunsInput,
        languages: z
          .array(z.string())
          .optional()
          .describe('The languages text references are judged in, as language file codes. Default ["044"] (English).'),
      }),
      outputSchema: pagedReportSchema<CheckReport>(CHECK_REPORT_SCHEMA),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (args) =>
      withModkitErrors(async () => {
        const report = await checkReferences({
          ...checkOptions(context, args),
          judge: args.judge,
          labels: args.labels,
          orders: args.orders,
          languages: args.languages,
        });
        const { page, text } = pageReport(report, args.limit, args.cursor);
        return { content: [{ type: "text", text }], structuredContent: page };
      }),
  );
}
