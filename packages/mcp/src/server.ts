import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/server";
import { currentPathHost, toNativePath, type ResolveConfigOptions } from "x4-modkit";
import { StackCache, type CacheLimits } from "./cache.ts";
import { registerCheckLayerFilesTool } from "./tools/check-layer-files.ts";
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

/** Sent to clients on initialize: when to reach for these tools, and in what order. */
const SERVER_INSTRUCTIONS = [
  "Use these tools for X4: Foundations game data instead of grepping game files or searching the web: they read the install's catalogs and merge each layer's diff ops as the game does.",
  "Order: `config` (diagnose setup) → `stack` (the layer stack) → lookups (`get_merged_file`, `find_id`, `schema`, `list_files`) → checks (`check_patches`, `check_references`, `check_layer_files`, `read_log`).",
].join("\n");

export type CreateServerOptions = {
  /** The working folder config is resolved from. */
  cwd: string;
  /** Caps on the in-memory cache of stacks and results. */
  cache?: CacheLimits;
  /**
   * The clock, in milliseconds, the cache times its freshness window with (on
   * WSL, for an install on a Windows drive). Defaults to `performance.now`.
   */
  now?: () => number;
} & ResolveConfigOptions;

/** What every tool gets: how to resolve config, who the server is, and how to read path arguments. */
export type ToolContext = CreateServerOptions & {
  server: typeof SERVER_INFO;
  /** Makes a path argument native ({@link toNativePath}). Every tool runs every path argument through it. */
  nativePath: (path: string) => string;
  /** Stacks and results kept for the life of the server, keyed by stack fingerprint (see {@link StackCache} for freshness). */
  stacks: StackCache;
};

/**
 * Builds the MCP server with every tool registered. It starts even when config
 * keys are missing; tools that need one report `config-missing-key`.
 * Closing it also drops its cache and closes the catalog files it kept open.
 */
export function createServer(options: CreateServerOptions): McpServer {
  const pathHost = options.pathHost ?? currentPathHost();
  const stacks = new StackCache(options.cache, { pathHost, now: options.now });
  const server = new ModkitServer(SERVER_INFO, stacks);
  const context: ToolContext = {
    ...options,
    pathHost,
    server: SERVER_INFO,
    nativePath: (path) => toNativePath(path, pathHost),
    stacks,
  };
  registerConfigTool(server, context);
  registerStackTool(server, context);
  registerListFilesTool(server, context);
  registerGetMergedFileTool(server, context);
  registerSchemaTool(server, context);
  registerCheckPatchesTool(server, context);
  registerReadLogTool(server, context);
  registerCheckReferencesTool(server, context);
  registerCheckLayerFilesTool(server, context);
  registerFindIdTool(server, context);
  return server;
}

/** An `McpServer` that releases its cache on close (Windows can't remove a folder with an open `.dat`). */
class ModkitServer extends McpServer {
  readonly #stacks: StackCache;

  constructor(info: typeof SERVER_INFO, stacks: StackCache) {
    super(info, { instructions: SERVER_INSTRUCTIONS });
    this.#stacks = stacks;
  }

  override async close(): Promise<void> {
    try {
      await super.close();
    } finally {
      await this.#stacks.close();
    }
  }
}
