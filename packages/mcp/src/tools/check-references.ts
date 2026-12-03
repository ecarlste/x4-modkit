import { fromJsonSchema, type McpServer } from "@modelcontextprotocol/server";
import { checkReferences, formatReport, type CheckReport } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { decodeCursor, encodeCursor, pagedReportSchema } from "./check-patches.ts";
import { withModkitErrors } from "./errors.ts";
import { stackInput } from "./stack.ts";

const DEFAULT_LIMIT = 50;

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
        stack: stackInput,
        judge: z.array(z.string()).optional().describe("The judged layers' content ids. Default: the top layer."),
        labels: z
          .array(z.string())
          .optional()
          .describe("Opaque labels; an allowlist entry with when.labels is active only when all of them are given here."),
        orders: z
          .enum(["default", "all"])
          .optional()
          .describe(
            "default: the stack's own load order. all: also every other order the dependencies allow, judged together " +
              "(findings name the runs that hit them; an entry is stale only if it matched nothing in every run where it was active).",
          ),
        languages: z
          .array(z.string())
          .optional()
          .describe('The languages text references are judged in, as language file codes. Default ["044"] (English).'),
        allowlist: z.string().optional().describe("The allowlist file. Default: x4-allowlist.json at the repo root."),
        limit: z.number().int().min(1).optional().describe(`Findings per page (default ${DEFAULT_LIMIT}).`),
        cursor: z.string().optional().describe("A nextCursor from an earlier call with the same arguments."),
      }),
      outputSchema: fromJsonSchema<CheckReport & { nextCursor?: string }>(pagedReportSchema),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ stack: options, judge, labels, orders, languages, allowlist, limit = DEFAULT_LIMIT, cursor }) =>
      withModkitErrors(async () => {
        const report = await checkReferences({
          cwd: context.cwd,
          args: context.args,
          env: context.env,
          pathHost: context.pathHost,
          stack: options && {
            ...options,
            top: options.top === undefined ? undefined : context.nativePath(options.top),
            extraLayers: options.extraLayers?.map(context.nativePath),
          },
          judge,
          labels,
          orders,
          languages,
          allowlist: allowlist === undefined ? undefined : context.nativePath(allowlist),
        });
        const start = cursor === undefined ? 0 : decodeCursor(cursor, report.findings.length);
        const end = start + limit;
        const page: CheckReport & { nextCursor?: string } = { ...report, findings: report.findings.slice(start, end) };
        if (end < report.findings.length) page.nextCursor = encodeCursor(end, report.findings.length);
        const text = formatReport(page) + (page.nextCursor ? `\nmore findings: pass cursor ${page.nextCursor}` : "");
        return { content: [{ type: "text", text }], structuredContent: page };
      }),
  );
}
