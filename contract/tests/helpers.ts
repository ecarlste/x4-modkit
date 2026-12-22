// Behavioural contract tests (ADR 0002). Each release tag's copy of this folder is
// replayed against later code (`npm run contract:replay`), so these files import
// the packages only by their published names and nothing outside this folder; the
// runner, a CLI only, by its package's `bin`.
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fromJSONSchema } from "zod";
import { createServer, type CreateServerOptions } from "x4-mod-mcp";

const require = createRequire(import.meta.url);

/**
 * Node's compile cache for the bin: the contributor's own, else the folder the runner's tests keep under
 * `node_modules` (named again here, since this folder imports nothing outside itself).
 */
const COMPILE_CACHE = process.env.NODE_COMPILE_CACHE || join(import.meta.dirname, "../../node_modules/.cache/x4-modkit-compile-cache");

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

/**
 * Runs the `x4-mod-runner` bin as `npx x4-mod-runner` would, from the
 * workspace package. Unbuilt (plain `npm test`), its `dist/*.js` bin runs from
 * the matching `src/*.ts` under the `x4-modkit-source` condition. The
 * environment is bare: only `env`, the PATH and Windows' own variables, a
 * compile cache, the C locale (git starts faster in it on Windows), and a home
 * inside `cwd`.
 */
export function runnerCli(args: string[], { cwd, env = {} }: { cwd: string; env?: Record<string, string> }) {
  const pkg = require.resolve("x4-mod-runner/package.json");
  const { bin } = JSON.parse(readFileSync(pkg, "utf8")) as { bin: Record<string, string> };
  const built = join(dirname(pkg), bin["x4-mod-runner"]!);
  const script = existsSync(built) ? built : built.replace(/([\\/])dist([\\/])/, "$1src$2").replace(/\.js$/, ".ts");
  const keep = ["PATH", "Path", "SystemRoot", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "TEMP", "TMP"];
  const base = Object.fromEntries(keep.flatMap((k) => (process.env[k] === undefined ? [] : [[k, process.env[k]!]])));
  const home = join(cwd, ".home");
  return spawnSync(process.execPath, ["--conditions=x4-modkit-source", script, ...args], {
    cwd,
    env: {
      ...base,
      NODE_COMPILE_CACHE: COMPILE_CACHE,
      LC_ALL: "C",
      HOME: home,
      USERPROFILE: home,
      XDG_CONFIG_HOME: join(home, ".config"),
      XDG_STATE_HOME: join(home, ".state"),
      ...env,
    },
    encoding: "utf8",
  });
}
