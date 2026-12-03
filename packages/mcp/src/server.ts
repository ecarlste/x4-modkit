import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/server";
import type { ResolveConfigOptions } from "x4-modkit";
import { registerConfigTool } from "./tools/config.ts";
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

/** What every tool gets: how to resolve config, and who the server is. */
export type ToolContext = CreateServerOptions & { server: typeof SERVER_INFO };

/**
 * Builds the MCP server with every tool registered. It starts even when config
 * keys are missing; tools that need one report `config-missing-key`.
 */
export function createServer(options: CreateServerOptions): McpServer {
  const server = new McpServer(SERVER_INFO);
  const context: ToolContext = { ...options, server: SERVER_INFO };
  registerConfigTool(server, context);
  registerStackTool(server, context);
  return server;
}
