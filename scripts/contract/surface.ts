// Generates the contract lockfiles from the current code: the MCP tools/list
// snapshot, the plugin's names (plugin/), api-extractor reports (from the built
// .d.ts: run `npm run build` first), core's published JSON Schemas and the runner's
// lockfiles (runner.ts). Run under
// `node --conditions=x4-modkit-source` so the workspace packages load from source.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import apiExtractor from "@microsoft/api-extractor";
import { createServer } from "x4-mod-mcp";
import { pluginSnapshot } from "../plugin/read.ts";
import type { Lockfiles, ToolSnapshot } from "./classify.ts";
import { runnerSurface } from "./runner.ts";

const { Extractor, ExtractorConfig, ExtractorLogLevel } = apiExtractor;

/** The public entry points whose types are contract, by report name. */
export const API_ENTRY_POINTS = [
  { report: "x4-modkit", pkg: "packages/core", dts: "dist/index.d.ts" },
  { report: "x4-modkit-testing", pkg: "packages/core", dts: "dist/testing.d.ts" },
  { report: "x4-modkit-zod", pkg: "packages/core", dts: "dist/zod.d.ts" },
  { report: "x4-mod-mcp", pkg: "packages/mcp", dts: "dist/index.d.ts" },
] as const;

/** Every lockfile, by path under `contract/`. */
export async function currentSurface(root: string): Promise<Lockfiles> {
  const files: Lockfiles = new Map();
  files.set("tools.json", `${JSON.stringify(await toolsSnapshot(root), null, 2)}\n`);
  files.set("plugin.json", `${JSON.stringify(pluginSnapshot(join(root, "plugin")), null, 2)}\n`);
  for (const { report, text } of apiReports(root)) files.set(`api/${report}.api.md`, text);
  const schemas = join(root, "packages/core/schemas");
  for (const file of readdirSync(schemas).sort()) {
    if (file.endsWith(".json")) files.set(`schemas/${file}`, readFileSync(join(schemas, file), "utf8"));
  }
  for (const [path, text] of runnerSurface(root)) files.set(path, text);
  return files;
}

/** `tools/list` from an in-process server, sorted by name. Descriptions are kept: their changes are cosmetic. */
export async function toolsSnapshot(cwd: string): Promise<ToolSnapshot[]> {
  const server = createServer({ cwd, env: {} });
  const client = new Client({ name: "x4-modkit-contract", version: "0.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  await client.connect(a);
  try {
    const { tools } = await client.listTools();
    return tools
      .map((t) => ({
        name: t.name,
        ...(t.title === undefined ? {} : { title: t.title }),
        ...(t.description === undefined ? {} : { description: t.description }),
        ...(t.annotations === undefined ? {} : { annotations: t.annotations }),
        inputSchema: t.inputSchema as Record<string, unknown>,
        ...(t.outputSchema === undefined ? {} : { outputSchema: t.outputSchema as Record<string, unknown> }),
      }))
      .sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
  } finally {
    await client.close();
    await server.close();
  }
}

/** api-extractor reports for each public entry point. */
export function apiReports(root: string): { report: string; text: string }[] {
  const out = mkdtempSync(join(tmpdir(), "x4-modkit-api-"));
  try {
    return API_ENTRY_POINTS.map(({ report, pkg, dts }) => {
      const folder = join(root, pkg);
      const config = ExtractorConfig.prepare({
        configObject: {
          projectFolder: folder,
          mainEntryPointFilePath: join(folder, dts),
          compiler: {
            overrideTsconfig: {
              compilerOptions: {
                module: "nodenext",
                moduleResolution: "nodenext",
                target: "esnext",
                lib: ["esnext"],
                types: ["node"],
                strict: true,
                skipLibCheck: true,
              },
            },
          },
          apiReport: {
            enabled: true,
            reportFolder: out,
            reportTempFolder: join(out, "tmp"),
            reportFileName: report,
          },
          docModel: { enabled: false },
          dtsRollup: { enabled: false },
          tsdocMetadata: { enabled: false },
          messages: {
            compilerMessageReporting: { default: { logLevel: ExtractorLogLevel.Error } },
            extractorMessageReporting: { default: { logLevel: ExtractorLogLevel.None } },
            tsdocMessageReporting: { default: { logLevel: ExtractorLogLevel.None } },
          },
        },
        configObjectFullPath: undefined,
        packageJsonFullPath: join(folder, "package.json"),
      });
      const result = Extractor.invoke(config, { localBuild: true, messageCallback: (m) => void (m.handled = m.logLevel !== ExtractorLogLevel.Error) });
      if (!result.succeeded) throw new Error(`api-extractor failed for ${report} (${result.errorCount} errors); run npm run build first`);
      // localBuild writes the report to reportFolder; normalise line endings for Windows.
      return { report, text: readFileSync(join(out, `${report}.api.md`), "utf8").replaceAll("\r\n", "\n") };
    });
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}
