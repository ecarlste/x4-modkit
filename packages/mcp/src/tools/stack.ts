import type { McpServer } from "@modelcontextprotocol/server";
import {
  CHECK_REPORT_SCHEMA,
  requireConfigKey,
  resolveConfig,
  summarizeStack,
  VANILLA_ID,
  type CheckStackOptions,
  type ResolvedConfig,
  type Stack,
  type StackSummary,
} from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { withModkitErrors } from "./errors.ts";

/** One stack's options: its top layer and how to build it. */
export const stackOptionsInput = z.object({
  top: z
    .string()
    .optional()
    .describe(
      'The top layer: a layer folder or content id. Default X4_MOD_PATH, else "vanilla". For a check: the repo\'s ' +
        "one test extension (content.xml and tests.xml) with X4_MOD_PATH as an extra layer, else X4_MOD_PATH, " +
        "else not-checked with mod-not-found.",
    ),
  extraLayers: z
    .array(z.string())
    .optional()
    .describe("Peers to add beside top (layer folders or content ids); their dependencies come too."),
  disabled: z
    .array(z.string())
    .optional()
    .describe("Content ids to leave out, with any dependency only they bring in."),
  order: z
    .array(z.string())
    .optional()
    .describe("An explicit load order: every non-vanilla layer's content id, lowest first, respecting dependencies."),
  preferLooseFiles: z.boolean().optional().describe("Mirror -prefersinglefiles: loose files beat each layer's catalogs."),
});

/** The `stack` argument every stack-based tool takes (the patch and reference checks also take several). */
export const stackInput = stackOptionsInput.optional();

/** The stack summary every stack-based result repeats: core's schema for a check report's `stack`. */
export const stackSummary = z.fromJSONSchema(
  (CHECK_REPORT_SCHEMA.properties as Record<string, Parameters<typeof z.fromJSONSchema>[0]>).stack!,
) as z.ZodType<StackSummary>;

/**
 * Resolves the stack a tool's `stack` argument names: `X4_PATH` from config,
 * `top` defaulting to `X4_MOD_PATH` (else vanilla), every path made native.
 * The stack comes from the server's cache while its fingerprint holds (see
 * `StackCache` for how fresh that check is on WSL).
 * Throws `config-missing-key` and the stack errors.
 */
export async function stackFromInput(context: ToolContext, options: z.infer<typeof stackInput>): Promise<Stack> {
  const config = resolveConfig(context.cwd, context);
  const install = requireConfigKey(config, "X4_PATH");
  const { top = defaultTop(config), ...rest } = nativeStackOptions(context, options) ?? {};
  return await context.stacks.stack(install, top, rest);
}

/** The top layer when the `stack` argument names none: `X4_MOD_PATH`, else vanilla. */
export function defaultTop(config: ResolvedConfig): string {
  return config.keys.X4_MOD_PATH || config.modCandidates.length > 1 ? requireConfigKey(config, "X4_MOD_PATH") : VANILLA_ID;
}

/** A `stack` argument with its paths (`top`, `extraLayers`) made native. */
export function nativeStackOptions(context: ToolContext, options: z.infer<typeof stackInput>): CheckStackOptions | undefined {
  return (
    options && {
      ...options,
      top: options.top === undefined ? undefined : context.nativePath(options.top),
      extraLayers: options.extraLayers?.map(context.nativePath),
    }
  );
}

export function registerStackTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "stack",
    {
      title: "Stack",
      description:
        "Shows the layer stack the game would load from the install at X4_PATH, built from the top layer's " +
        "content.xml dependencies: each layer with its version, dependencies, folder and sources (loose files " +
        "and catalogs, lowest first), the load order, whether that order is verified, and the game version " +
        "from version.dat.",
      inputSchema: z.object({ stack: stackInput }),
      outputSchema: stackSummary,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ stack: options }) =>
      withModkitErrors(async () => {
        const summary = summarizeStack(await stackFromInput(context, options));
        const text = [
          `X4 ${summary.gameVersion} at ${summary.install}; order ${summary.orderVerified ? "verified" : "unverified"}`,
          ...summary.layers.map((l, i) => `${i + 1}. ${l.id} ${l.version}: ${l.sources.join(", ")}`),
        ].join("\n");
        return { content: [{ type: "text", text }], structuredContent: summary };
      }),
  );
}
