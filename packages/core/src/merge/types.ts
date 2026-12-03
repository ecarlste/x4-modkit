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
 * - `shadowed`, `unread`: from the non-diff and unread rules (later tickets).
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

export type OpOutcome = {
  kind: OpOutcomeKind;
  op: OpKind;
  sel: string;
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
};
