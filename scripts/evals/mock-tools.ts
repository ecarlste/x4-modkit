// The mocked MCP server's tool list for the eval cases, from the contract's snapshot of the real server's tools.
// Usage: node scripts/evals/mock-tools.ts   (rewrites evals/mocks/x4-modkit/_tools.json)
//
// Without it, `claude plugin eval` serves a mocked tool with a permissive schema and no description, so the model
// guesses its arguments and a mock's `expect:` aborts the run. Output schemas are left out: a mock answers from its
// own file, and the model calls a tool by its input schema.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type Tool = { name: string; outputSchema?: unknown } & Record<string, unknown>;

export const MOCK_TOOLS_PATH = join("evals", "mocks", "x4-modkit", "_tools.json");

/** `_tools.json`'s text: a tools/list result holding the contract's tools without their output schemas. */
export function mockTools(contractTools: Tool[]): string {
  const tools = contractTools.map(({ outputSchema: _, ...tool }) => tool);
  return `${JSON.stringify({ tools }, null, 2)}\n`;
}

if (import.meta.main) {
  const contract = JSON.parse(readFileSync(join("contract", "tools.json"), "utf8")) as Tool[];
  writeFileSync(MOCK_TOOLS_PATH, mockTools(contract));
}
