import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { MOCK_TOOLS_PATH, mockTools } from "../evals/mock-tools.ts";

const root = join(import.meta.dirname, "..", "..");

test("the eval mocks list the real server's tools, as the contract snapshots them (rewrite with node scripts/evals/mock-tools.ts)", async () => {
  const contract = JSON.parse(await readFile(join(root, "contract", "tools.json"), "utf8"));
  // Parsed, not as text: a Windows checkout may have CRLF line endings.
  expect(JSON.parse(await readFile(join(root, MOCK_TOOLS_PATH), "utf8"))).toEqual(JSON.parse(mockTools(contract)));
});

test("a mocked tool keeps its name, description and input schema, and drops its output schema", () => {
  const text = mockTools([{ name: "t", description: "d", inputSchema: { type: "object" }, outputSchema: { type: "object" } }]);
  expect(JSON.parse(text)).toEqual({ tools: [{ name: "t", description: "d", inputSchema: { type: "object" } }] });
});
