import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/server";
import { currentPathHost, toNativePath, type ResolveConfigOptions } from "x4-modkit";
import { registerCheckPatchesTool } from "./tools/check-patches.ts";
import { registerCheckReferencesTool } from "./tools/check-references.ts";
import { registerConfigTool } from "./tools/config.ts";
import { registerFindIdTool } from "./tools/find-id.ts";
import { registerGetMergedFileTool } from "./tools/get-merged-file.ts";
import { registerReadLogTool } from "./tools/read-log.ts";
import { registerListFilesTool } from "./tools/list-files.ts";
import { registerSchemaTool } from "./tools/schema.ts";
import { registerStackTool } from "./tools/stack.ts";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  name: string;
  version: string;
};

/** The server's own name and version, as reported to clients and by the `config` tool. */
export const SERVER_INFO = { name: pkg.name, version: pkg.version } as const;

export type CreateServerOptions = {
  /** The working folder config is resolved from. */
  cwd: string;
} & ResolveConfigOptions;

/** What every tool gets: how to resolve config, who the server is, and how to read path arguments. */
export type ToolContext = CreateServerOptions & {
  server: typeof SERVER_INFO;
  /** Makes a path argument native ({@link toNativePath}). Every tool runs every path argument through it. */
  nativePath: (path: string) => string;
};

/**
 * Builds the MCP server with every tool registered. It starts even when config
 * keys are missing; tools that need one report `config-missing-key`.
 */
export function createServer(options: CreateServerOptions): McpServer {
  const server = new McpServer(SERVER_INFO);
  const pathHost = options.pathHost ?? currentPathHost();
  const context: ToolContext = {
    ...options,
    pathHost,
    server: SERVER_INFO,
    nativePath: (path) => toNativePath(path, pathHost),
  };
  registerConfigTool(server, context);
  registerStackTool(server, context);
  registerListFilesTool(server, context);
  registerGetMergedFileTool(server, context);
  registerSchemaTool(server, context);
  registerCheckPatchesTool(server, context);
  registerReadLogTool(server, context);
  registerCheckReferencesTool(server, context);
  registerFindIdTool(server, context);
  return server;
}
