import { fromJsonSchema, type JsonSchemaType, type McpServer } from "@modelcontextprotocol/server";
import { CHECK_REPORT_SCHEMA, checkPatches, formatReport, ModkitError, type CheckReport } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { withModkitErrors } from "./errors.ts";
import { stackInput } from "./stack.ts";

const DEFAULT_LIMIT = 50;

/** The check report schema plus `nextCursor`: the output of every check tool. */
export const pagedReportSchema = {
  ...CHECK_REPORT_SCHEMA,
  properties: {
    ...(CHECK_REPORT_SCHEMA.properties as Record<string, unknown>),
    nextCursor: { type: "string", description: "Pass as cursor for the next page of findings; absent at the end." },
  },
} as JsonSchemaType;

export function registerCheckPatchesTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "check_patches",
    {
      title: "Check patches",
      description:
        "Runs the patch check: merges every game path the judged layers (default: the top layer) patch with a " +
        "diff, and judges every op outcome against the repo's x4-allowlist.json. Unflagged no-match, multi-match " +
        "and orphan ops in a judged layer fail unless allowlisted; text-replace and bad-pos always fail; if-false, " +
        "silent skips and misses in other layers are info. Returns a check report (status pass, fail or " +
        "not-checked with a reason); findings are paged.",
      inputSchema: z.object({
        stack: stackInput,
        judge: z.array(z.string()).optional().describe("The judged layers' content ids. Default: the top layer."),
        labels: z.array(z.string()).optional().describe("Opaque labels matched against allowlist entries' when.labels."),
        allowlist: z.string().optional().describe("The allowlist file. Default: x4-allowlist.json at the repo root."),
        limit: z.number().int().min(1).optional().describe(`Findings per page (default ${DEFAULT_LIMIT}).`),
        cursor: z.string().optional().describe("A nextCursor from an earlier call with the same arguments."),
      }),
      outputSchema: fromJsonSchema<CheckReport & { nextCursor?: string }>(pagedReportSchema),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ stack: options, judge, labels, allowlist, limit = DEFAULT_LIMIT, cursor }) =>
      withModkitErrors(async () => {
        const report = await checkPatches({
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

type Position = { f: number; n: number };

export function encodeCursor(f: number, n: number): string {
  return Buffer.from(JSON.stringify({ f, n } satisfies Position)).toString("base64url");
}

/** The findings offset a cursor names; `invalid-cursor` if it isn't one this check returned for `total` findings. */
export function decodeCursor(cursor: string, total: number): number {
  try {
    const p = JSON.parse(Buffer.from(cursor, "base64url").toString()) as Partial<Position>;
    if (Number.isInteger(p.f) && p.n === total && p.f! >= 0 && p.f! <= total) return p.f!;
  } catch {
    // fall through
  }
  throw new ModkitError("invalid-cursor", { cursor }, `cursor ${JSON.stringify(cursor)} is not one this check returned`);
}
