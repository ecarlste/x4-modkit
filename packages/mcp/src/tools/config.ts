import type { McpServer } from "@modelcontextprotocol/server";
import { CONFIG_KEYS, resolveConfig, type ConfigKey } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";

const source = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("argument") }),
  z.object({ kind: z.literal("environment") }),
  z.object({ kind: z.literal("repo-file"), path: z.string() }),
]);

const resolvedKey = z.object({ value: z.string(), source });

export const configOutput = z.object({
  server: z.object({ name: z.string(), version: z.string() }),
  keys: z.object({
    X4_PATH: resolvedKey.optional(),
    X4_MOD_PATH: resolvedKey.optional(),
    X4_LOG: resolvedKey.optional(),
  }),
  missing: z.array(z.enum(CONFIG_KEYS)),
  searched: z.array(z.string()),
});

export type ConfigOutput = z.infer<typeof configOutput>;

export function registerConfigTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "config",
    {
      title: "Config",
      description:
        "Shows each x4.env key (X4_PATH, X4_MOD_PATH, X4_LOG) as resolved for the server's working folder, " +
        "where each came from (argument, environment or x4.env file), which are missing, the config files " +
        "searched, and the server version. Use it to diagnose setup.",
      outputSchema: configOutput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => {
      const { keys, searched } = resolveConfig(context.cwd, context);
      const missing = CONFIG_KEYS.filter((key: ConfigKey) => !keys[key]);
      const output: ConfigOutput = { server: { ...context.server }, keys, missing, searched };
      const lines = [
        `${context.server.name} ${context.server.version}`,
        ...CONFIG_KEYS.map((key) => {
          const resolved = keys[key];
          if (!resolved) return `${key}: missing`;
          const from = resolved.source.kind === "repo-file" ? resolved.source.path : resolved.source.kind;
          return `${key}=${resolved.value} (from ${from})`;
        }),
      ];
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: output };
    },
  );
}
