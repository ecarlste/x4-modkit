import type { McpServer } from "@modelcontextprotocol/server";
import { CONFIG_KEYS, resolveConfig, RUNNER_CONFIG_KEYS, type ConfigKey, type ResolvedKey, type RunnerConfigKey } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";

const source = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("argument") }),
  z.object({ kind: z.literal("environment") }),
  z.object({ kind: z.literal("repo-file"), path: z.string() }),
  z.object({ kind: z.literal("main-checkout-file"), path: z.string() }),
  z.object({ kind: z.literal("user-file"), path: z.string() }),
  z.object({ kind: z.literal("content-xml"), path: z.string() }),
]);

const resolvedKey = z.object({ value: z.string(), source });

export const configOutput = z.object({
  server: z.object({ name: z.string(), version: z.string() }),
  keys: z.object({
    X4_PATH: resolvedKey.optional(),
    X4_MOD_PATH: resolvedKey.optional(),
    X4_LOG: resolvedKey.optional(),
    ...(Object.fromEntries(RUNNER_CONFIG_KEYS.map((key) => [key, resolvedKey.optional()])) as Record<
      RunnerConfigKey,
      z.ZodOptional<typeof resolvedKey>
    >),
  }),
  missing: z.array(z.enum(CONFIG_KEYS)),
  searched: z.array(z.string()),
  modCandidates: z.array(z.string()),
  modSearched: z.array(z.string()),
  testExtensions: z.array(z.string()),
});

export type ConfigOutput = z.infer<typeof configOutput>;

export function registerConfigTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "config",
    {
      title: "Config",
      description:
        "Shows each x4.env key (X4_PATH, X4_MOD_PATH, X4_LOG) as resolved for the server's working folder, " +
        "where each came from (argument, environment, an x4.env file, the per-user file, or the mod's " +
        "content.xml), which are missing, the config files searched, any content.xml files found when " +
        "looking for the mod folder (at the repo root or one folder down, else down to four folders) and " +
        "the folders that search looked in, the " +
        "repo's test extensions (folders with content.xml and tests.xml: never the mod; the checks stack " +
        "a single one on the mod and judge both), and the server version. Also shows x4-mod-runner's keys (X4_EXE, " +
        "X4_PROFILE_ROOT, X4_TEST_PROFILE_ID, X4_RUN_ARCHIVE, X4_GAME_LOCK_*) that are set; an unset one " +
        "takes the runner's default and is never missing. Use it to diagnose setup.",
      outputSchema: configOutput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => {
      const { keys, runnerKeys = {}, searched, modCandidates, modSearched = [], testExtensions = [] } = resolveConfig(context.cwd, context);
      const missing = CONFIG_KEYS.filter((key: ConfigKey) => !keys[key]);
      const output: ConfigOutput = {
        server: { ...context.server },
        keys: { ...keys, ...runnerKeys },
        missing,
        searched,
        modCandidates,
        modSearched,
        testExtensions,
      };
      const line = (key: string, resolved: ResolvedKey | undefined, unset: string) => {
        if (!resolved) return `${key}: ${unset}`;
        const from = "path" in resolved.source ? resolved.source.path : resolved.source.kind;
        return `${key}=${resolved.value} (from ${from})`;
      };
      const lines = [
        `${context.server.name} ${context.server.version}`,
        ...CONFIG_KEYS.map((key) => line(key, keys[key], "missing")),
        ...RUNNER_CONFIG_KEYS.map((key) => line(key, runnerKeys[key], "unset (x4-mod-runner's default)")),
      ];
      if (!keys.X4_MOD_PATH && modCandidates.length === 0 && modSearched.length > 0) {
        const folders = modSearched.length === 1 ? "1 folder" : `${modSearched.length} folders`;
        lines.push(`No mod found: no content.xml in the ${folders} searched under ${modSearched[0]}`);
      }
      if (modCandidates.length > 1) lines.push(`Several content.xml files found: ${modCandidates.join(", ")}`);
      if (testExtensions.length === 1) lines.push(`Test extension: ${testExtensions[0]} (stacked on the mod and judged by the checks)`);
      if (testExtensions.length > 1) lines.push(`Several test extensions found, none stacked by the checks: ${testExtensions.join(", ")}`);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: output };
    },
  );
}
