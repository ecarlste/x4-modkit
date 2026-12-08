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
  /**
   * A check names no top layer, `X4_MOD_PATH` is unset and no `content.xml`
   * was found: `searched` lists the config files read, `folders` each folder
   * whose `content.xml` was looked for.
   */
  "mod-not-found": { searched: string[]; folders: string[] };
  /** A file the install needs is missing: a catalog's `.dat`, vanilla's `01.cat`, or `version.dat`. */
  "install-missing-catalog": { path: string };
  /** A catalog entry's bytes in the `.dat` don't match the MD5 on its `.cat` line. */
  "install-md5-mismatch": { catalog: string; gamePath: string; expected: string; actual: string };
  /** A `subst_v###` or `ext_v###` catalog: none ships, and its version rule is unknown. */
  "install-unsupported-catalog": { path: string };
  /**
   * A file read from the install isn't well-formed XML. `source` is the catalog or loose folder it came from;
   * `layer` its layer's content id, when known.
   */
  "install-xml-parse": { layer?: string; source: string; gamePath: string; line: number; column: number };
  /** A paging `cursor` that no earlier result of this query returned, or that the data has since outgrown. */
  "invalid-cursor": { cursor: string };
  /** A `sel` for slicing a merged file that doesn't parse, or doesn't give a node-set. */
  "merge-bad-sel": { sel: string };
  /** A `schema` query that gives `path` and `sel` both or neither (`given` lists those given). */
  "schema-invalid-query": { given: ("path" | "sel")[] };
  /** `schema` has no XSD for this file: it isn't MD, an aiscript, a library or an XSD. */
  "schema-unknown-file": { file: string };
  /** An XSD `schema` needs, or one it includes, is not in the install. */
  "schema-missing-xsd": { xsd: string; includedFrom?: string };
  /** The element at `path[at]` is not allowed where the path puts it (or, at 0, is no root element). */
  "schema-unknown-path": { xsd: string; path: string[]; at: number };
  /** A diff `sel` that `schema` can't resolve to an element path (see `reason`). */
  "schema-unsupported-sel": { sel: string; reason: string };
  /** A diff `sel` that selects nothing in the merged `file`. */
  "schema-sel-no-match": { file: string; sel: string };
  /** A diff `sel` that selects elements at different element paths in the merged `file` (each root first). */
  "schema-ambiguous-sel": { file: string; sel: string; paths: string[][] };
  /** `findId` or `buildIdIndex` was given a kind that is not a row of `ID_KINDS`. */
  "id-unknown-kind": { kind: string; kinds: string[] };
  /** `mergedText` was given a language that isn't a number of up to 3 digits (`"044"`). */
  "text-invalid-language": { language: string };
  /**
   * A layer the stack needs is not installed. `dependency` is the content id
   * (or the `top`/`extraLayers` argument); `requiredBy` is the content id that
   * names it, or `null` for an argument.
   */
  "stack-missing-dependency": { dependency: string; requiredBy: string | null };
  /** Layers that depend on each other in a loop, by content id; the first is repeated at the end. */
  "stack-dependency-cycle": { cycle: string[] };
  /** An explicit `order` that doesn't name every layer of the stack once, or puts a layer before a dependency. */
  "stack-invalid-order": { order: string[]; layers: string[] };
  /** The debug log at `path` can't be read (missing, a folder, no permission). */
  "log-unreadable": { path: string };
  /**
   * The allowlist file at `path` isn't valid: each problem with where it is
   * (`at`, a JSON path into the file; empty for the whole file).
   */
  "allowlist-invalid": { path: string; problems: { at: (string | number)[]; message: string }[] };
}

export type ModkitErrorCode = keyof ModkitErrorDetailsMap;

/**
 * The error codes known to this version, in no particular order. `ModkitError.code`
 * is an open enum: a later minor release may add codes.
 */
export const MODKIT_ERROR_CODES: readonly ModkitErrorCode[] = Object.keys({
  "config-missing-key": true,
  "config-ambiguous-mod-path": true,
  "mod-not-found": true,
  "install-missing-catalog": true,
  "install-md5-mismatch": true,
  "install-unsupported-catalog": true,
  "install-xml-parse": true,
  "invalid-cursor": true,
  "merge-bad-sel": true,
  "schema-invalid-query": true,
  "schema-unknown-file": true,
  "schema-missing-xsd": true,
  "schema-unknown-path": true,
  "schema-unsupported-sel": true,
  "schema-sel-no-match": true,
  "schema-ambiguous-sel": true,
  "id-unknown-kind": true,
  "text-invalid-language": true,
  "stack-missing-dependency": true,
  "stack-dependency-cycle": true,
  "stack-invalid-order": true,
  "log-unreadable": true,
  "allowlist-invalid": true,
} satisfies Record<ModkitErrorCode, true>) as ModkitErrorCode[];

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
