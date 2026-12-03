/** How well a merge rule is backed: seen in game, written down by Egosoft or others, or worked out. */
export type RuleStatus = "verified" | "documented" | "inferred";

/**
 * One row of the merge rule table. `id` is the spec's rule number (`"1"`…)
 * or a name for a finer behaviour the merge settles. `evidence` points at a
 * ticket, research doc or fixture case.
 */
export type MergeRule = { id: string; summary: string; status: RuleStatus; evidence: string };

/**
 * The rules the merge applies, held as data. New in-game evidence changes one
 * row (and its fixture case). Every merged file lists the rows it relied on
 * that are not `verified`.
 */
export const MERGE_RULES = [
  {
    id: "1",
    summary: "A <diff> root applies its ops to the merged file below; with nothing below, each op is an orphan.",
    status: "verified",
    evidence: "#14 (E1-E10, RIF, control); merged-file.test.ts",
  },
  {
    id: "2",
    summary: "A non-diff file at a path nothing below has is a new file.",
    status: "verified",
    evidence: "#14 (x4mk_difftarget's own md files); merged-file.test.ts",
  },
  {
    id: "3",
    summary:
      "A non-diff XML file at an existing path appends its root children under the root below, keeping the lower root's attributes.",
    status: "verified",
    evidence: "#14 L2, #24 A1, #29 S1 (libraries/, aiscripts/, assets/)",
  },
  {
    id: "3-inferred-path",
    summary: "Rule 3 at a path outside libraries/, assets/ and aiscripts/ (md/, index/, others).",
    status: "inferred",
    evidence: "#24 M1/M1p/M3 (md: append has no effect); spec Further Notes",
  },
  {
    id: "4",
    summary:
      "t/: for language L, each layer contributes its t/0001-lL.xml if it ships one, else its neutral t/0001.xml (diff or plain). Text is a flat map {language, page, t} -> string written in load order: the last write wins, across layers and within one file.",
    status: "verified",
    evidence: "#14 L6, #35 T1/T2a/T2b/T3/T3n/S1; merged-text.test.ts",
  },
  {
    id: "empty-file",
    summary: "A 0-byte file (or a BOM alone) holds no tree: it contributes nothing, as if absent.",
    status: "inferred",
    evidence: "#43; 0-byte catalog entries in base (research/rule5-scan)",
  },
  {
    id: "bad-sel",
    summary:
      "A sel that doesn't parse, evaluates to a non-node-set, or selects a node the op can't act on skips the op as bad-sel; silent doesn't hide it.",
    status: "inferred",
    evidence: "#43",
  },
  {
    id: "bad-if",
    summary: "An if that doesn't parse skips the op as bad-if; silent doesn't hide it.",
    status: "inferred",
    evidence: "#43",
  },
  {
    id: "relative-sel",
    summary: "A sel is evaluated from a void context, so a relative sel matches nothing (no-match), like a relative if.",
    status: "inferred",
    evidence: "#43; by analogy with #14 RIF",
  },
  {
    id: "root-replace-multi",
    summary: "A replace of the root element with several elements inserts them all, in order, as top-level nodes.",
    status: "inferred",
    evidence: "#43; by analogy with #14 E1 (no real case known)",
  },
  {
    id: "text-content",
    summary:
      "Op content keeps text, CDATA and comments next to elements, in order; whitespace-only text between nodes is dropped. An add of text-only content adds the text.",
    status: "inferred",
    evidence: "#43; Egosoft ships 16 text-only add/replace ops (research/xml-library-and-selectors)",
  },
  {
    id: "non-element-replace",
    summary: "A replace whose target is a text, CDATA, comment or PI node puts the op's content (text included) in its place.",
    status: "inferred",
    evidence: "#43 (no shipped sel ends in text())",
  },
] as const satisfies readonly MergeRule[];

export type MergeRuleId = (typeof MERGE_RULES)[number]["id"];

const byId = new Map<string, MergeRule>(MERGE_RULES.map((r) => [r.id, r]));

export function rule(id: MergeRuleId): MergeRule {
  return byId.get(id)!;
}
