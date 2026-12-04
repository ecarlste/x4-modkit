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
const RULE_ROWS = [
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
      "A non-diff XML file at an existing path appends its root children under the root below, keeping the lower root's attributes. Consumers resolve duplicates by first definition wins, silently; a losing copy is shadowed.",
    status: "verified",
    evidence: "#14 L2 (libraries/ wares by id), #24 A1 (aiscripts/), #29 S1/S2/S2p (assets/ macros); merge-layers.test.ts",
  },
  {
    id: "3-inferred-path",
    summary:
      "Rule 3 where it is not verified: md/ (the MD loader reads only the first <cues>, so the append has no effect), index/, name-keyed libraries, assets/ files other than macros, and any other path.",
    status: "inferred",
    evidence: "#24 M1/M1p/M3 (md: append has no effect); spec Further Notes",
  },
  {
    id: "5",
    summary:
      "A subst_ file replaces the file at its game path whole, from the game root, and may target another extension (extensions/<folder>/...). All subst_ replacements apply before every extension's ext_ diffs.",
    status: "verified",
    evidence: "#14 L4 plain; #8 (SWI subst_03 replaces a timelines file); merge-layers.test.ts",
  },
  {
    id: "5-loose",
    summary:
      "With preferLooseFiles (-prefersinglefiles), a loose file beats a subst_ that targets it: the subst_ contributes nothing.",
    status: "verified",
    evidence: "#14 L4 with -prefersinglefiles; merge-layers.test.ts",
  },
  {
    id: "subst-last-wins",
    summary: "When several subst_ files target one path, the last in load order wins.",
    status: "inferred",
    evidence: "#44 (each subst_ replaces whole; no real case known)",
  },
  {
    id: "6",
    summary:
      "Unread paths (an extension's ui/addons/<addon>/ui.xml, files in subfolders of md/, libraries/, t/, and any text file for another extension at extensions/<folder>/t/) contribute nothing and become unread outcomes.",
    status: "verified",
    evidence:
      "#29 U1, #35 S1; x4-headhunter-swi-patch#42 (showcase run 10 read trace: nothing under extensions/<folder>/t/ read); merge-layers.test.ts, harvest.test.ts",
  },
  {
    id: "ext-folder",
    summary:
      "A file at extensions/<folder>/<rel> contributes to that extension's own file at <rel> by the same rules, keyed by folder name; the patched file then contributes at the extension's place in the stack.",
    status: "verified",
    evidence: "#14 (x4mk_diffpatch patches x4mk_difftarget's md files); #8 (SWI's extensions/ diffs, headhunter C1)",
  },
  {
    id: "md-own-diff",
    summary:
      "In md/, where the base game ships no file at the path, a <diff> in an extension's own copy never patches another extension's file there: the game loads it as a script of its own and ignores its root, so each op is an orphan. Patching that file takes extensions/<folder>/md/...",
    status: "verified",
    evidence:
      "x4-swi-bounty-hunter#26 (in-game log: Error loading MD file extensions\\<folder>\\md\\...: Ignoring root node 'diff'); harvest.test.ts",
  },
  {
    id: "catalog-overlay",
    summary:
      "When an extension ships a path in more than one of its ext_NN catalogs (its own file, or one at extensions/<folder>/<rel>), only the highest-numbered catalog's copy is read: it replaces the others whole, by path, and the lower copies contribute nothing. Its loose copy is not a catalog and still contributes (L5).",
    status: "verified",
    evidence:
      "#65 C2 (an extension's ext_01 and ext_02: ext_01's diff never applied, its md copy never loaded, an ext_01-only file loaded); merge-layers.test.ts",
  },
  {
    id: "vanilla-catalog-overlay",
    summary:
      "catalog-overlay for vanilla's NN catalogs: the top catalog's copy replaces the lower ones whole.",
    status: "inferred",
    evidence:
      "#65 C1 (vanilla 8.00: 05's entity_betty_macro and 07's weapon_arg_l_destroyer_01_mk1_macro win, which append would give too: every lower copy's definitions are a subset of the top one's, so no shipped path tells them apart); by the same file system as C2",
  },
  {
    id: "ext-diff-file",
    summary:
      "A file at extensions/<folder>/<rel> whose target is itself a <diff> patches or appends to that diff document, as the game's file system would.",
    status: "inferred",
    evidence: "#44 (by the same-rules wording of ext-folder; no probe)",
  },
  {
    id: "ext-multi-copy",
    summary:
      "When an extension ships a path both loose and packed, a file at extensions/<folder>/<rel> patches its top copy: the one read first (packed by default, loose with preferLooseFiles, by #14 L5).",
    status: "inferred",
    evidence: "#44 (no probe); merge-layers.test.ts",
  },
  {
    id: "vanilla-top-first",
    summary:
      "When the base game ships a path both loose and packed, the copy from its top source is read first (its top catalog's, by catalog-overlay; the loose file with preferLooseFiles) and the other contributes after it by rules 1-3, as an extension's copies do (#14 L5).",
    status: "inferred",
    evidence: "#14 L5 (verified for extensions only; 8.00 ships no base path both loose and packed); merge-layers.test.ts",
  },
  {
    id: "non-xml",
    summary: "A file that isn't XML (its game path doesn't end in .xml) is not parsed or merged.",
    status: "inferred",
    evidence: "research/rule5-scan (non-XML collisions are not judged)",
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
    summary:
      "A sel is evaluated from a void context, so a relative sel matches nothing (no-match, logged as No matching node), whatever its form, like a relative if.",
    status: "verified",
    evidence: "#65 R (mdscript/…, cues/…, .//…, descendant::…; control applied); merged-file.test.ts",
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

/**
 * The rule table as data. Typed as plain rows so that a summary or evidence
 * edit is not a change to the public types (the rows' text is not contract).
 */
export const MERGE_RULES: readonly MergeRule[] = RULE_ROWS;

export type MergeRuleId = (typeof RULE_ROWS)[number]["id"];

const byId = new Map<string, MergeRule>(MERGE_RULES.map((r) => [r.id, r]));

/** The rows a merge relied on that are not verified, in table order. */
export function unverifiedRules(relied: ReadonlySet<MergeRuleId>): MergeRule[] {
  return RULE_ROWS.filter((r) => r.status !== "verified" && relied.has(r.id));
}

export function rule(id: MergeRuleId): MergeRule {
  return byId.get(id)!;
}
