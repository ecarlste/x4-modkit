import type { McpServer } from "@modelcontextprotocol/server";
import { CHECK_REPORT_SCHEMA, checkPatches, type CheckReport } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { checkInput, checkOptions, judgedRunsInput, pageReport, pagedReportSchema } from "./check-tool.ts";
import { withModkitErrors } from "./errors.ts";

export function registerCheckPatchesTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "check_patches",
    {
      title: "Check patches",
      description:
        "Runs the patch check: merges every game path the judged layers (default: the top layer) patch with a " +
        "diff, and judges every op outcome against the repo's x4-allowlist.json. Unflagged no-match, multi-match " +
        "and orphan ops in a judged layer fail unless allowlisted; text-replace and bad-pos always fail; if-false, " +
        "silent skips and misses in other layers are info. Diff lints are findings too: a relative if in a judged " +
        "layer fails, diff.xsd conformance is info; neither is allowlistable. Allowlist entries outside their when " +
        "are inactive; an entry that matched nothing where active is stale and fails. With strictIf (or a top-level " +
        "strictIf: true in the allowlist; the argument overrides it), each op's if is also judged across all runs: " +
        "an if false in every run where the op is reached is an if finding never-runs, an if whose path (or the " +
        "path inside not(path)) matches more than one node in some run is ambiguous-if, and a guarded add (an add " +
        "whose if is not(path)) leaving other than one node at path in some run is guarded-add; each is unallowed " +
        "in a judged layer unless an if entry {layer, file, sel, problem} allows it. Returns a check report " +
        "(status pass, fail or not-checked with a reason); findings are paged.",
      inputSchema: z.object({
        ...checkInput,
        ...judgedRunsInput,
        strictIf: z
          .boolean()
          .optional()
          .describe("Strict if: also judge each op's if across all runs. Default: the allowlist's strictIf, else off."),
      }),
      outputSchema: pagedReportSchema<CheckReport>(CHECK_REPORT_SCHEMA),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (args) =>
      withModkitErrors(async () => {
        const report = await checkPatches({ ...checkOptions(context, args), judge: args.judge,
          labels: args.labels,
          orders: args.orders,
          strictIf: args.strictIf,
        });
        const { page, text } = pageReport(report, args.limit, args.cursor);
        return { content: [{ type: "text", text }], structuredContent: page };
      }),
  );
}
