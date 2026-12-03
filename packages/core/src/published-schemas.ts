import { z } from "zod";
import { ALLOWLIST_SCHEMA } from "./allowlist.ts";
import { CONFIG_FILE, CONFIG_KEYS, type ConfigSource } from "./config.ts";
import { MODKIT_ERROR_CODES } from "./errors.ts";
import { jsonSchemaOf, openEnum } from "./json-schema.ts";
import { CHECK_REPORT_SCHEMA, LOG_CHECK_REPORT_SCHEMA } from "./report.ts";

/** Where `resolveConfig` reads a key from, highest precedence first. Contract (ADR 0002). */
const CONFIG_PRECEDENCE = [
  "argument",
  "environment",
  "repo-file",
  "main-checkout-file",
  "user-file",
  "content-xml",
] as const satisfies readonly ConfigSource["kind"][];
const _precedence: Exclude<ConfigSource["kind"], (typeof CONFIG_PRECEDENCE)[number]> extends never ? true : false =
  true;

const CONFIG_KEY_DESCRIPTIONS: Record<(typeof CONFIG_KEYS)[number], string> = {
  X4_PATH: "The game folder: the base game's catalogs plus extensions/.",
  X4_MOD_PATH:
    "The mod under development (a folder holding content.xml). Optional when the repo has a single content.xml " +
    "at its root or one folder down (source content-xml).",
  X4_LOG: "The debug log of one launch.",
};

/**
 * The keys of `x4.env` (a dotenv file) and their precedence. The file is not
 * JSON; this schema describes its key/value pairs as an object. Other keys
 * are ignored, and left free for later tools.
 */
const X4_ENV_SCHEMA = {
  ...jsonSchemaOf(
    z
      .object(Object.fromEntries(CONFIG_KEYS.map((key) => [key, z.string().describe(CONFIG_KEY_DESCRIPTIONS[key]).optional()])))
      .catchall(z.string())
      .meta({
        title: `${CONFIG_FILE} keys`,
        description:
          `The keys read from ${CONFIG_FILE} (dotenv). Each key is resolved separately; x-precedence lists ` +
          "its sources, highest first. A worktree also reads the main checkout's file, and every repo falls back " +
          "to $XDG_CONFIG_HOME/x4-modkit/x4.env.",
      }),
    "input",
  ),
  "x-precedence": [...CONFIG_PRECEDENCE],
};

/** A tool error's `structuredContent` (`isError: true`) and a `ModkitError`'s contract fields. */
const MODKIT_ERROR_SCHEMA = jsonSchemaOf(
  z
    .object({
      error: z.object({
        code: openEnum(MODKIT_ERROR_CODES),
        message: z.string().describe("Not contract: the wording may change in any release."),
        details: z.record(z.string(), z.unknown()).describe("Typed per code (ModkitErrorDetailsMap)."),
      }),
    })
    .meta({ title: "x4-modkit error" }),
  "output",
);

/** Internal: the JSON Schemas committed under `schemas/` and shipped as `x4-modkit/schemas/<file>`. */
export const PUBLISHED_SCHEMAS: Record<string, Record<string, unknown>> = {
  "allowlist.schema.json": ALLOWLIST_SCHEMA,
  "check-report.schema.json": CHECK_REPORT_SCHEMA,
  "log-check-report.schema.json": LOG_CHECK_REPORT_SCHEMA,
  "modkit-error.schema.json": MODKIT_ERROR_SCHEMA,
  "x4-env.schema.json": X4_ENV_SCHEMA,
};
