import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { fromJSONSchema, z } from "zod";
import { createServer, type CreateServerOptions } from "x4-mod-mcp";
import type { PathHost } from "x4-modkit";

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

/**
 * The far side of WSL from the OS running the tests, so a test can hand a tool
 * a path written for that side and check the tool made it native. Tests must
 * not pair a `wsl` host with Windows-native paths (or the reverse): the native
 * temp paths would themselves be converted.
 *
 * - On Windows the host is `windows`: the foreign form of `C:\a\b` is `/mnt/c/a/b`.
 * - Elsewhere the host is `wsl` under `automountRoot`: the foreign form of
 *   `<automountRoot>e/a/b` is `E:\a\b`. Point `automountRoot` at a temp
 *   directory to make real files reachable through Windows paths.
 *
 * `drive(letter)` is the native path of a drive letter's root.
 */
export function farSide(automountRoot = "/mnt/") {
  if (process.platform === "win32") {
    return {
      pathHost: { kind: "windows" } satisfies PathHost as PathHost,
      drive: (letter: string) => `${letter.toUpperCase()}:\\`,
      foreign(native: string) {
        const drive = /^([A-Za-z]):\\(.*)$/s.exec(native);
        if (!drive) throw new Error(`not a drive path: ${native}`);
        return `/mnt/${drive[1]!.toLowerCase()}/${drive[2]!.replaceAll("\\", "/")}`;
      },
    };
  }
  const root = automountRoot.endsWith("/") ? automountRoot : `${automountRoot}/`;
  return {
    pathHost: { kind: "wsl", automountRoot: root } satisfies PathHost as PathHost,
    drive: (letter: string) => `${root}${letter.toLowerCase()}`,
    foreign(native: string) {
      const drive = native.startsWith(root) ? /^([a-z])(?:\/(.*))?$/s.exec(native.slice(root.length)) : null;
      if (!drive) throw new Error(`not under ${root}<drive>: ${native}`);
      return `${drive[1]!.toUpperCase()}:\\${(drive[2] ?? "").replaceAll("/", "\\")}`;
    },
  };
}
