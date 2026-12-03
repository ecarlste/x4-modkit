import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { fromJSONSchema, z } from "zod";
import { createServer, type CreateServerOptions } from "x4-mod-mcp";

const toolError = z.strictObject({
  error: z.strictObject({ code: z.string(), message: z.string(), details: z.record(z.string(), z.unknown()) }),
});

/**
 * Connects an in-process MCP client to a fresh server over an in-memory
 * transport. Dispose it (`await using`) to close both ends.
 */
export async function connect(options: CreateServerOptions) {
  const server = createServer(options);
  const client = new Client({ name: "x4-mod-mcp-test", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return {
    client,
    /**
     * Calls a tool and checks its `structuredContent` against the tool's advertised `outputSchema`
     * (or, for a tool error, against the `{ error: { code, message, details } }` shape).
     */
    async call(name: string, args: Record<string, unknown> = {}) {
      const { tools } = await client.listTools();
      const tool = tools.find((t) => t.name === name);
      if (!tool?.outputSchema) throw new Error(`tool ${name} has no outputSchema`);
      const result = await client.callTool({ name, arguments: args });
      if (result.isError) toolError.parse(result.structuredContent);
      else fromJSONSchema(tool.outputSchema as Parameters<typeof fromJSONSchema>[0]).parse(result.structuredContent);
      return result;
    },
    async [Symbol.asyncDispose]() {
      await client.close();
      await server.close();
    },
  };
}
