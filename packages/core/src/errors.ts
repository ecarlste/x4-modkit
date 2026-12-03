import type { ConfigKey } from "./config.ts";

/**
 * The typed `details` for each error code. Codes and details are contract;
 * `message` is not. Add a code by adding a property here.
 *
 * `ModkitError.code` is an open enum: consumers must handle codes they don't know.
 */
export interface ModkitErrorDetailsMap {
  "config-missing-key": { key: ConfigKey; searched: string[] };
  /** `X4_MOD_PATH` is unset and these `content.xml` files were all found. */
  "config-ambiguous-mod-path": { candidates: string[] };
}

export type ModkitErrorCode = keyof ModkitErrorDetailsMap;

/** An expected failure with a stable `code` and typed `details`. Any other throw is a bug. */
export class ModkitError<C extends ModkitErrorCode = ModkitErrorCode> extends Error {
  override readonly name = "ModkitError";
  readonly code: C;
  readonly details: ModkitErrorDetailsMap[C];

  constructor(code: C, details: ModkitErrorDetailsMap[C], message: string, options?: ErrorOptions) {
    super(message, options);
    this.code = code;
    this.details = details;
  }
}

/** Narrows `error` to a `ModkitError`, optionally of one code. */
export function isModkitError<C extends ModkitErrorCode>(error: unknown, code?: C): error is ModkitError<C> {
  return error instanceof ModkitError && (code === undefined || error.code === code);
}
