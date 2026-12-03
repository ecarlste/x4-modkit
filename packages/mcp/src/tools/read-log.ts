import { fromJsonSchema, type JsonSchemaType, type McpServer } from "@modelcontextprotocol/server";
import { checkLog, formatReport, LOG_CHECK_REPORT_SCHEMA, type LogCheckReport } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { decodeCursor, encodeCursor } from "./check-patches.ts";
import { withModkitErrors } from "./errors.ts";
import { stackInput } from "./stack.ts";

const DEFAULT_LIMIT = 50;

/** The log check report schema plus `nextCursor`. */
const pagedLogReportSchema = {
  ...LOG_CHECK_REPORT_SCHEMA,
  properties: {
    ...(LOG_CHECK_REPORT_SCHEMA.properties as Record<string, unknown>),
    nextCursor: { type: "string", description: "Pass as cursor for the next page of findings; absent at the end." },
  },
} as JsonSchemaType;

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
        "with the layer it names (folder, content id, MD script or aiscript name from the stack). Returns the " +
        "check report with the log header (start time, game version) and, with trace, the file-read trace; " +
        "findings are paged.",
      inputSchema: z.object({
        path: z.string().optional().describe("The debug log. Default X4_LOG."),
        stack: stackInput,
        scope: scopeInput,
        labels: z.array(z.string()).optional().describe("Opaque labels matched against allowlist entries' when.labels."),
        levels: z.array(z.string()).optional().describe('The levels judged: "error", "warning", "info". Default ["error"].'),
        trace: z.boolean().optional().describe("Add the file-read trace of the scope: every file signature line, in order."),
        allowlist: z.string().optional().describe("The allowlist file. Default: x4-allowlist.json at the repo root."),
        limit: z.number().int().min(1).optional().describe(`Findings per page (default ${DEFAULT_LIMIT}).`),
        cursor: z.string().optional().describe("A nextCursor from an earlier call with the same arguments."),
      }),
      outputSchema: fromJsonSchema<LogCheckReport & { nextCursor?: string }>(pagedLogReportSchema),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ path, stack: options, scope, labels, levels, trace, allowlist, limit = DEFAULT_LIMIT, cursor }) =>
      withModkitErrors(async () => {
        const report = await checkLog({
          cwd: context.cwd,
          args: context.args,
          env: context.env,
          pathHost: context.pathHost,
          path: path === undefined ? undefined : context.nativePath(path),
          stack: options && {
            ...options,
            top: options.top === undefined ? undefined : context.nativePath(options.top),
            extraLayers: options.extraLayers?.map(context.nativePath),
          },
          scope,
          labels,
          levels,
          trace,
          allowlist: allowlist === undefined ? undefined : context.nativePath(allowlist),
        });
        const start = cursor === undefined ? 0 : decodeCursor(cursor, report.findings.length);
        const end = start + limit;
        const page: LogCheckReport & { nextCursor?: string } = { ...report, findings: report.findings.slice(start, end) };
        if (end < report.findings.length) page.nextCursor = encodeCursor(end, report.findings.length);
        const log = report.log;
        const text = [
          formatReport(page),
          ...(log ? [`log: ${log.path} (started ${log.header.started ?? "unknown"}, game ${log.header.gameVersion ?? "unknown"})`] : []),
          ...(log?.trace ? [`file-read trace: ${log.trace.length} reads`] : []),
          ...(page.nextCursor ? [`more findings: pass cursor ${page.nextCursor}`] : []),
        ].join("\n");
        return { content: [{ type: "text", text }], structuredContent: page };
      }),
  );
}
