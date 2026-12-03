// Behavioural contract tests (ADR 0002). Each release tag's copy of this folder is
// replayed against later code (`npm run contract:replay`), so these files import
// the packages only by their published names and nothing outside this folder.
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fromJSONSchema } from "zod";
import { createServer, type CreateServerOptions } from "x4-mod-mcp";

const require = createRequire(import.meta.url);

/** A JSON Schema core publishes as `x4-modkit/schemas/<file>`. */
export function publishedSchema(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(require.resolve(`x4-modkit/schemas/${file}`), "utf8"));
}

/**
 * An in-process MCP client on a fresh server. `call` checks `structuredContent`
 * against the tool's advertised `outputSchema`, or a tool error against the
 * published error schema.
 */
export async function connect(options: CreateServerOptions) {
  const server = createServer(options);
  const client = new Client({ name: "x4-modkit-contract", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const errorSchema = fromJSONSchema(publishedSchema("modkit-error.schema.json") as never);
  return {
    client,
    async call(name: string, args: Record<string, unknown> = {}) {
      const { tools } = await client.listTools();
      const tool = tools.find((t) => t.name === name);
      if (!tool?.outputSchema) throw new Error(`tool ${name} has no outputSchema`);
      const result = await client.callTool({ name, arguments: args });
      if (result.isError) errorSchema.parse(result.structuredContent);
      else fromJSONSchema(tool.outputSchema as never).parse(result.structuredContent);
      return result as typeof result & { structuredContent: Record<string, unknown> };
    },
    async [Symbol.asyncDispose]() {
      await client.close();
      await server.close();
    },
  };
}
