import { readFileSync } from "node:fs";
import type { LogCheckReport } from "./check-log.ts";
import type { CheckReport } from "./report.ts";

/** A JSON Schema committed under `schemas/` (generated at dev time by `npm run schemas -w packages/core`). */
function published(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(new URL(`../schemas/${file}`, import.meta.url), "utf8")) as Record<string, unknown>;
}

/** The published JSON Schema of the allowlist file. Contract. */
export const ALLOWLIST_SCHEMA: Record<string, unknown> = published("allowlist.schema.json");

/**
 * The published JSON Schema of a {@link CheckReport}, also the MCP check
 * tools' `outputSchema`. Open enums carry `x-open-enum` with the values known
 * today. Contract.
 */
export const CHECK_REPORT_SCHEMA: Record<string, unknown> = published("check-report.schema.json");

/**
 * The published JSON Schema of a {@link LogCheckReport}: a check report plus
 * the log's path, header and optional file-read trace. The `read_log` tool's
 * `outputSchema`. Contract.
 */
export const LOG_CHECK_REPORT_SCHEMA: Record<string, unknown> = published("log-check-report.schema.json");
