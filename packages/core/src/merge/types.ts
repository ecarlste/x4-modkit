import type { MergeRule } from "./rules.ts";

/**
 * Where something is in the install: the layer (content id), the source
 * inside it (`"08.cat"`, `"ext_01.cat"`, `"loose"`…), the game path of the
 * file, and the line in that file when known. Shared by provenance, op
 * outcomes, `findId` results and log ownership.
 */
export type Location = { layer: string; source: string; gamePath: string; line?: number };

/**
 * What happened to one diff op. An open enum: consumers must handle kinds
 * they don't know.
 *
 * - `applied`: exactly one node matched (or the `if` held) and the op ran.
 * - `if-false`: `if` was false; `sel` was not evaluated.
 * - `no-match` / `multi-match`: `sel` matched 0 or several nodes; skipped.
 *   `silent` hides both in the game's log.
 * - `orphan`: the diff has no file below it to patch.
 * - `text-replace`: a `replace` of an element whose content is text only; skipped.
 * - `bad-pos`: an `add` with a `pos` other than `before`, `after` or `prepend`; skipped.
 * - `bad-sel` / `bad-if`: the XPath doesn't parse, or `sel` gives no node-set
 *   or a node the op can't act on; skipped (inferred).
 * - `shadowed`: a definition appended by rule 3 whose id a lower copy already
 *   defines; the first definition wins, silently. `op` is `"append"`, `sel`
 *   the lower root's path, `at` the losing element, `opIndex` its index among
 *   its file's root element children, and `definition` names the winner.
 * - `unread`: a file at a path the game never reads from its layer (rule 6);
 *   it contributes nothing. `op` is `"file"`, `sel` is empty, `at` the file.
 */
export type OpOutcomeKind =
  | "applied"
  | "if-false"
  | "no-match"
  | "multi-match"
  | "orphan"
  | "text-replace"
  | "bad-pos"
  | "bad-sel"
  | "bad-if"
  | "shadowed"
  | "unread"
  | (string & {});

export type OpKind = "add" | "replace" | "remove";

/** The definition a `shadowed` outcome lost to. */
export type ShadowedDefinition = {
  /** The id kind, e.g. `"ware"` or `"macro"`. */
  kind: string;
  id: string;
  /** Where the winning definition is. */
  winner: Location;
  /**
   * Whether the losing copy equals the winner canonically: attribute order,
   * whitespace between elements and comments ignored, descendants compared.
   * For text, whether the two strings are equal.
   */
  identical: boolean;
};

export type OpOutcome = {
  kind: OpOutcomeKind;
  /** The diff op; `"append"` for a rule-3 `shadowed` outcome, `"file"` for an `unread` one. */
  op: OpKind | "append" | "file";
  sel: string;
  /** The op's `if`, when it has one. */
  if?: string;
  /**
   * How many nodes the `if` matched: its path, or the path inside
   * `not(path)`. Absent when the `if` is neither, or wasn't evaluated.
   */
  ifMatched?: number;
  /**
   * For a guarded add (an `add` whose `if` is `not(path)`): how many nodes are
   * at `path` after the op, whether it ran or was skipped.
   */
  guardAfter?: number;
  /** The op's `silent` (`1`/`true`). */
  silent: boolean;
  /** How many nodes `sel` matched, when it was evaluated to a node-set. */
  matched?: number;
  /** The op itself: its layer, source, the diff file's game path and the op's line. */
  at: Location;
  /** The game path the op patches. */
  target: string;
  /** The op's index among the diff root's element children, from 0. */
  opIndex: number;
  /** For `shadowed`: the id that lost and the definition that won. */
  definition?: ShadowedDefinition;
};

/**
 * What a diff lint flags. An open enum: consumers must handle kinds they don't know.
 *
 * - `relative-if`: an `if` holding a path from the context node (`cues`, `not(cues)`).
 *   The game evaluates that path from no context node, so it is empty (verified, RIF).
 * - `xsd-*`: the diff doesn't conform to the install's `libraries/diff.xsd`.
 *   The game runs it anyway, so these never change the merge.
 *   - `xsd-unknown-element`: an element the schema doesn't allow there.
 *   - `xsd-unknown-attribute`: an attribute the element doesn't declare (`xmlns` and `xsi:` aside).
 *   - `xsd-missing-attribute`: a required attribute is absent.
 *   - `xsd-invalid-value`: an attribute value outside its type (a `sel` off the
 *     path grammar, a `pos` not in the enumeration, a `silent` that isn't `xs:boolean`).
 *   - `xsd-too-many-children`: more child elements than allowed (a `replace` with several).
 *   - `xsd-text`: text where the element allows none.
 */
export type DiffLintKind =
  | "relative-if"
  | "xsd-unknown-element"
  | "xsd-unknown-attribute"
  | "xsd-missing-attribute"
  | "xsd-invalid-value"
  | "xsd-too-many-children"
  | "xsd-text"
  | (string & {});

/**
 * Something malformed in a diff that the game still runs. Lints never change
 * the merge; they sit beside its outcomes.
 */
export type DiffLint = {
  kind: DiffLintKind;
  /** The element the lint is about: the diff root, an op, or a child of one. */
  element: string;
  /** The attribute it is about, with its value when present. */
  attribute?: string;
  value?: string;
  /** The op it is in, when the element is or sits in an `add`, `replace` or `remove`. */
  op?: OpKind;
  sel?: string;
  /** The index among the diff root's element children, as on {@link OpOutcome}; absent for the root itself. */
  opIndex?: number;
  /** The diff file and the element's line. */
  at: Location;
  /** The game path the diff patches. */
  target: string;
  /** A human-readable explanation. Not contract. */
  message: string;
};

/** A node of a merged file, as plain JSON. */
export type MergedNode =
  | MergedElement
  | { type: "text"; value: string }
  | { type: "cdata"; value: string }
  | { type: "comment"; value: string }
  | { type: "pi"; target: string; value: string };

export type MergedElement = {
  type: "element";
  name: string;
  /** In document order. */
  attributes: [name: string, value: string][];
  children: MergedNode[];
  /** Provenance: the last layer that created this element or changed its attributes or text. */
  at: Location;
};

/** What a layer stack makes of one game path. Plain JSON. */
export type MergedFile = {
  gamePath: string;
  /**
   * The document's top-level nodes: the root element, with any comments or
   * processing instructions around it. Empty when no layer has the file.
   * With a `sel`, the subtrees it matched instead, in document order.
   */
  nodes: MergedNode[];
  /** With a `sel`: how many subtrees it matched (the length of `nodes`). */
  matched?: number;
  /** One for every diff op in the stack at this path, in the order they ran. */
  outcomes: OpOutcome[];
  /** The rules this merge relied on that are not `verified`. */
  rules: MergeRule[];
  /**
   * Lints on every diff in the stack at this path, in the order the diffs
   * ran: relative `if`s always, `diff.xsd` conformance when the base game
   * ships `libraries/diff.xsd`.
   */
  lints: DiffLint[];
};

/** One source file that touches a game path, and the merge rule it fell under. */
export type FileContribution = {
  /** The file: its layer, source and its own game path there (with any `extensions/<folder>/` prefix). */
  at: Location;
  /** A merge rule id (`"1"`, `"2"`, `"3"`, `"5"`, `"6"`, …); see `MERGE_RULES`. */
  rule: string;
};

/**
 * A file that isn't well-formed XML: its layer, source and game path, and
 * where parsing stopped. Operations over a whole stack skip it and list it.
 */
export type UnparsedFile = { layer: string; source: string; gamePath: string; line: number; column: number };

/**
 * A game path and every file that touches it, in the order the merge takes
 * them. `unparsed`: a file there isn't well-formed, so the path couldn't be
 * merged and `contributions` is empty.
 */
export type ListedFile = { gamePath: string; contributions: FileContribution[]; unparsed?: UnparsedFile };

/** A page of `listFiles` results. `nextCursor` is set when more paths follow. */
export type FileList = { files: ListedFile[]; nextCursor?: string };
