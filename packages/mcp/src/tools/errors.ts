import type { CallToolResult } from "@modelcontextprotocol/server";
import { isModkitError } from "x4-modkit";

/**
 * Runs a tool body and turns a `ModkitError` into a tool error:
 * `isError: true` with `structuredContent: { error: { code, message, details } }`.
 * Any other throw is a bug and propagates.
 */
export async function withModkitErrors(body: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await body();
  } catch (error) {
    if (!isModkitError(error)) throw error;
    const { code, message, details } = error;
    return {
      isError: true,
      content: [{ type: "text", text: `${code}: ${message}` }],
      structuredContent: { error: { code, message, details } },
    };
  }
}
