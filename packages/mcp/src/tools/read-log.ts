import type { McpServer } from "@modelcontextprotocol/server";
import { checkLog, LOG_CHECK_REPORT_SCHEMA, type LogCheckReport } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { checkInput, checkOptions, judgedRunsInput, pageReport, pagedReportSchema } from "./check-tool.ts";
import { withModkitErrors } from "./errors.ts";
import { stackInput } from "./stack.ts";

const scopeInput = z
  .union([
    z.strictObject({
      marker: z.string().min(1).describe("Text that starts a run; the run ends before the next line containing it."),
      occurrence: z.number().int().optional().describe("Which run: 1-based, negative from the end. Default -1, the last."),
    }),
    z.strictObject({
      from: z.number().optional().describe("Earliest game time, seconds."),
      to: z.number().optional().describe("Latest game time, seconds."),
    }),
  ])
  .optional()
  .describe("Default the whole launch. Game time restarts at 0 on a new game or load, so a window can match several stretches.");

export function registerReadLogTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "read_log",
    {
      title: "Read log",
      description:
        "Reads one launch's X4 debug log (path, else X4_LOG; never guessed) and runs the log check: every line " +
        "at a judged level (default error; warnings come on the ERROR channel but are level warning) is " +
        "unallowed unless a log entry in the repo's x4-allowlist.json matches it. Each judged line is tagged " +
        "with the layer it names (folder, content id, MD script or aiscript name from the stack); with judge, a " +
        "line another layer owns is info (not-judged-layer); a line no layer owns is judged unless unowned is " +
        '"info", which makes it info (unowned). Returns the ' +
        "check report with the log header (start time, game version) and, with trace, the file-read trace; " +
        "findings are paged.",
      inputSchema: z.object({
        ...checkInput,
        stack: stackInput,
        path: z.string().optional().describe("The debug log. Default X4_LOG."),
        scope: scopeInput,
        levels: z.array(z.string()).optional().describe('The levels judged: "error", "warning", "info". Default ["error"].'),
        judge: judgedRunsInput.judge.describe(
          "The layer ids whose lines are judged. Default every line. A line owned by another layer is info with why " +
            "not-judged-layer; a line no layer owns is judged unless unowned is \"info\".",
        ),
        unowned: z
          .enum(["judge", "info"])
          .optional()
          .describe(
            'What happens to a line no layer owns. "judge" (default) judges it; "info" makes it info with why unowned, ' +
              "never matched against the allowlist. Beware: a judged layer's own error that names none of its names " +
              'is unowned too, so "info" stops it failing the check.',
          ),
        trace: z
          .boolean()
          .optional()
          .describe("Add the file-read trace of the scope: every file signature line, in order, paged with the findings."),
      }),
      outputSchema: pagedReportSchema<LogCheckReport>(LOG_CHECK_REPORT_SCHEMA),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (args) =>
      withModkitErrors(async () => {
        const report = await checkLog({
          ...checkOptions(context, args),
          path: args.path === undefined ? undefined : context.nativePath(args.path),
          scope: args.scope,
          labels: args.labels,
          levels: args.levels,
          judge: args.judge,
          unowned: args.unowned,
          trace: args.trace,
        });
        const { page, text } = pageReport(report, args.limit, args.cursor);
        return { content: [{ type: "text", text }], structuredContent: page };
      }),
  );
}
