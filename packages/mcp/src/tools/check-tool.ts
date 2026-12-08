import { fromJsonSchema, type JsonSchemaType } from "@modelcontextprotocol/server";
import { formatReport, type CheckReport, type CheckStackOptions, type LogCheckReport, type ResolveConfigOptions, type StackResolver } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { cursorInput, DEFAULT_LIMIT, limitInput, pageLists } from "./paging.ts";
import { nativeStackOptions, stackInput, stackOptionsInput } from "./stack.ts";

/** A check report schema plus `nextCursor`: the output schema of a check tool. */
export function pagedReportSchema<R extends CheckReport>(schema: Record<string, unknown>) {
  return fromJsonSchema<R & { nextCursor?: string }>({
    ...schema,
    properties: {
      ...(schema.properties as Record<string, unknown>),
      nextCursor: { type: "string", description: "Pass as cursor for the next page of findings; absent at the end." },
    },
  } as JsonSchemaType);
}

/** The arguments every check tool takes, beside its `stack`. */
export const checkInput = {
  labels: z
    .array(z.string())
    .optional()
    .describe("Opaque labels; an allowlist entry with when.labels is active only when all of them are given here."),
  allowlist: z.string().optional().describe("The allowlist file. Default: x4-allowlist.json at the repo root."),
  limit: limitInput("Findings"),
  cursor: cursorInput,
};

/** The arguments of the checks that judge layers over one or more stacks and load orders (patches, references). */
export const judgedRunsInput = {
  stack: z
    .union([stackOptionsInput, z.array(stackOptionsInput).min(1)])
    .optional()
    .describe(
      "The stack, or several judged together (e.g. one with an optional dependency disabled and one without): " +
        "an entry is stale only if it matched nothing in any of them. The report's stack is the first.",
    ),
  judge: z.array(z.string()).optional().describe(
      "The judged layers' content ids. Default: the top layer; with the default stack and a test extension, the mod and the test extension.",
    ),
  orders: z
    .enum(["default", "all"])
    .optional()
    .describe(
      "default: the stack's own load order. all: also every other order the dependencies allow, judged together " +
        "(findings name the runs that hit them; an entry is stale only if it matched nothing in every run where it was active).",
    ),
};

/** A check tool's `stack` argument: one stack, or (patches, references) several. */
type StackArgument = z.infer<typeof stackInput> | z.infer<typeof stackOptionsInput>[];
/** The core `stack` option for a `stack` argument: an array stays an array. */
type NativeStacks<S> = S extends unknown[] ? CheckStackOptions[] : CheckStackOptions | undefined;

/**
 * The core check options a check tool's common arguments give: config from
 * the server, paths made native, stacks resolved through the server's cache.
 */
export function checkOptions<S extends StackArgument>(
  context: ToolContext,
  args: { stack?: S; allowlist?: string },
): ResolveConfigOptions & { cwd: string; stack?: NativeStacks<S>; allowlist?: string; resolveStack: StackResolver } {
  return {
    cwd: context.cwd,
    args: context.args,
    env: context.env,
    pathHost: context.pathHost,
    stack: (Array.isArray(args.stack)
      ? args.stack.map((s) => nativeStackOptions(context, s)!)
      : nativeStackOptions(context, args.stack as z.infer<typeof stackInput>)) as NativeStacks<S>,
    allowlist: args.allowlist === undefined ? undefined : context.nativePath(args.allowlist),
    resolveStack: (install, top, options) => context.stacks.stack(install, top, options),
  };
}

/**
 * One page of a check report: `limit` findings from `cursor` on, and as many
 * entries of a log report's file-read trace, with `nextCursor` while either
 * has more. Returns the page and its text.
 */
export function pageReport<R extends CheckReport & Pick<LogCheckReport, "log">>(
  report: R,
  limit: number = DEFAULT_LIMIT,
  cursor: string | undefined,
): { page: R & { nextCursor?: string }; text: string } {
  const trace = report.log?.trace;
  const { pages, nextCursor } = pageLists({ findings: report.findings, trace: trace ?? [] }, limit, cursor);
  const page: R & { nextCursor?: string } = { ...report, findings: pages.findings };
  if (trace && report.log) page.log = { ...report.log, trace: pages.trace };
  if (nextCursor) page.nextCursor = nextCursor;
  const log = report.log;
  const text = [
    formatReport(page),
    ...(log ? [`log: ${log.path} (started ${log.header.started ?? "unknown"}, game ${log.header.gameVersion ?? "unknown"})`] : []),
    ...(trace ? [`file-read trace: ${trace.length} reads`] : []),
    ...(nextCursor ? [`more findings: pass cursor ${nextCursor}`] : []),
  ].join("\n");
  return { page, text };
}
