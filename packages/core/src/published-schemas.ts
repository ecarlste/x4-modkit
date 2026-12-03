import { ALLOWLIST_SCHEMA } from "./allowlist.ts";
import { CHECK_REPORT_SCHEMA } from "./report.ts";

/** Internal: the JSON Schemas committed under `schemas/` and shipped as `x4-modkit/schemas/<file>`. */
export const PUBLISHED_SCHEMAS: Record<string, Record<string, unknown>> = {
  "allowlist.schema.json": ALLOWLIST_SCHEMA,
  "check-report.schema.json": CHECK_REPORT_SCHEMA,
};
