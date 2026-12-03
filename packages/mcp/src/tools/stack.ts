import type { McpServer } from "@modelcontextprotocol/server";
import { requireConfigKey, resolveConfig, resolveStack, summarizeStack, type StackSummary } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { withModkitErrors } from "./errors.ts";

/** The `stack` argument every stack-based tool takes. */
export const stackInput = z
  .object({
    top: z
      .string()
      .optional()
      .describe('The top layer: a layer folder or content id. Default "vanilla" (only vanilla is supported so far).'),
    preferLooseFiles: z.boolean().optional().describe("Mirror -prefersinglefiles: loose files beat each layer's catalogs."),
  })
  .optional();

const dependency = z.object({ id: z.string(), optional: z.boolean() });

/** The stack summary every stack-based result repeats. */
export const stackSummary = z.object({
  install: z.string(),
  top: z.string(),
  gameVersion: z.string(),
  order: z.array(z.string()),
  orderVerified: z.boolean(),
  preferLooseFiles: z.boolean(),
  layers: z.array(
    z.object({
      id: z.string(),
      version: z.string(),
      folder: z.string(),
      dependencies: z.array(dependency),
      sources: z.array(z.string()),
    }),
  ),
}) satisfies z.ZodType<StackSummary>;

export function registerStackTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "stack",
    {
      title: "Stack",
      description:
        "Shows the layer stack the game would load from the install at X4_PATH: each layer with its version, " +
        "dependencies, folder and sources (loose files and catalogs, lowest first), the load order, whether " +
        "that order is verified, and the game version from version.dat.",
      inputSchema: z.object({ stack: stackInput }),
      outputSchema: stackSummary,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ stack: options }) =>
      withModkitErrors(async () => {
        const install = requireConfigKey(resolveConfig(context.cwd, context), "X4_PATH");
        const top = options?.top === undefined ? undefined : context.nativePath(options.top);
        const preferLooseFiles = options?.preferLooseFiles;
        const summary = summarizeStack(await resolveStack(install, top, { preferLooseFiles }));
        const text = [
          `X4 ${summary.gameVersion} at ${summary.install}`,
          ...summary.layers.map((l, i) => `${i + 1}. ${l.id} ${l.version}: ${l.sources.join(", ")}`),
        ].join("\n");
        return { content: [{ type: "text", text }], structuredContent: summary };
      }),
  );
}
