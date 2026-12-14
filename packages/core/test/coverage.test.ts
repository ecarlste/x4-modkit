/**
 * Structural coverage (spec, Testing Decisions): no percentage, but a named
 * fixture case for every merge rule, op kind, op-outcome kind, id kind and
 * in-game experiment, and every finding subject kind. A case is `"<file>.test.ts > <test title>"`; this test
 * fails when a table row has no case, a case names a test that doesn't
 * exist, or a table lists a key the data no longer has.
 *
 * Adding a rule, outcome kind or id kind means adding its row here and the
 * fixture case it points at.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { ID_KINDS, MERGE_RULES } from "x4-modkit";

type Case = `${string}.test.ts > ${string}`;

const MF = "merged-file.test.ts";
const ML = "merge-layers.test.ts";
const MT = "merged-text.test.ts";
const ID = "id-index.test.ts";
const HV = "harvest.test.ts";

const c = (file: string, title: string): Case => `${file} > ${title}` as Case;

// Titles used by several tables.
const CONTROL = c(MF, "Control: a skipped op never stops the file; later ops still run");
const E1 = c(MF, "E1: a replace with two children inserts both, in order");
const E2 = c(MF, "E2: replacing an element with text only is skipped as text-replace, node unchanged");
const E3 = c(MF, "E3a/E3b: a pos other than before, after or prepend, append included, is bad-pos");
const E4 = c(MF, "E4: a sel matching several nodes is multi-match and never applied to the first");
const E5 = c(MF, "E5: silent (true or 1) is recorded on multi-match and no-match");
const E7 = c(MF, "E7: an if matching several nodes is true");
const E8 = c(MF, "E8: a false if skips the op without evaluating sel");
const E9 = c(MF, "E9: if is full XPath with XPath truthiness");
const E10 = c(MF, "E10: if sees the file as patched so far in the same diff");
const RIF = c(MF, "RIF: a relative if is false, whatever its form");
const ORPHAN = c(MF, "rule 1: a diff over nothing makes each op an orphan");
const ADD_POS = c(MF, "add appends by default; before, after and prepend place the content");
const REPLACE_REMOVE = c(MF, "replace sets an attribute value; remove removes an element or an attribute");
const BAD_SEL = c(MF, "a sel that doesn't parse or isn't a node-set is bad-sel, even when silent");
const BAD_IF = c(MF, "an if that doesn't parse is bad-if");
const L1 = c("stack.test.ts", "L1: peers with no dependency between them load by folder name, not content id");
const L2 = c(ML, "L2: a ware defined twice keeps the first; the later copy is shadowed");
const L4 = c(ML, "L4 plain: the subst_ replaces the extension's file, then the d1, s and d2 diffs apply");
const L4_FLAG = c(ML, "L4 with preferLooseFiles: the loose file beats the subst_; all three diffs still apply");
const L5 = c(ML, "L5: the packed copy is read first and wins; with preferLooseFiles the loose one does");
const L6 = c(MT, "L6: a layer's language file takes the place of its own neutral file, with no per-id merge");
const M1 = c(ML, "M1/M1p/M3: an md file appends (a second <cues> the loader never reads); rule 3 is inferred there");
const M2 = c(ML, "M2: an md file at a new path reusing a base script name is a new file, not shadowed (the game logs it)");
const A0 = c(ML, "A0: an aiscript with a new name at a new path is a new file");
const A1 = c(ML, "A1: an aiscript's root children append under the base root, keeping its attributes (verified)");
const C29 = c(ML, "C (#29): a base macro file no layer touches merges as the base file");
const S29 = c(ML, "S1/S2/S2p (#29): an assets/ macro file appends new macros; a copy of an existing macro is shadowed (verified)");
const U1 = c(ML, "U1: an extension's ui/addons/<addon>/ui.xml is unread");
const S35 = c(ML, "S1 (#35): files in subfolders of md/, libraries/ and t/ are unread, also under extensions/<folder>/");
const S35_TEXT = c(MT, "S1 (#35): a language file in a subfolder of t/ is unread and contributes nothing");
const T1 = c(MT, "T1: a later layer's diff re-adding a base page overrides per t, adds new ids and leaves the rest");
const T2A = c(MT, "T2a: within one page, the later of two writes of a t wins");
const T2B = c(MT, "T2b: a page repeated in one file merges per t, the later write winning");
const T3 = c(MT, "T3: a layer with only a neutral diff feeds the language, its duplicate page overriding the base");
const T3N = c(MT, "T3n: a layer with only a plain neutral file feeds the language");
const HH_OPS = c(HV, "x4-headhunter-swi-patch#25: every op kind and pos in one diff");
const HH_TEXT = c(HV, "x4-headhunter-swi-patch#42: text for another extension at extensions/<folder>/t/ is never read");

/** Every row of `MERGE_RULES`. */
const RULES: Record<(typeof MERGE_RULES)[number]["id"], Case[]> = {
  "1": [ORPHAN, CONTROL, E1],
  "2": [c(MF, "rule 2: a non-diff file at a path nothing below has is a new file, and later diffs patch it"), A0, M2],
  "3": [L2, S29, A1],
  "3-inferred-path": [M1, c(ML, "index/ files and name-keyed libraries rely on the inferred rule 3")],
  "5": [L4, c(ML, "a subst_ at a root path replaces vanilla's file, before an earlier extension's diff")],
  "5-loose": [L4_FLAG],
  "subst-last-wins": [c(ML, "with several subst_ files on one path the last wins (inferred)")],
  "6": [U1, S35, S35_TEXT, HH_TEXT],
  "ext-folder": [c(ML, "a diff at extensions/<folder>/<rel> patches that extension's own file, keyed by folder name")],
  "md-own-diff": [
    c(HV, "x4-swi-bounty-hunter#26: a diff in an extension's own md/ over a file only another extension ships patches nothing"),
  ],
  "ext-diff-file": [c(ML, "the patched extension file contributes at the extension's place: a diff of a diff (inferred)")],
  "ext-multi-copy": [c(ML, "an extension shipping the path both loose and packed is patched in its top copy (inferred)")],
  "catalog-overlay": [
    c(ML, "C2 (#65): an extension's ext_02 copy replaces its ext_01 copy whole; ext_01's is never read"),
    c(ML, "C2 (#65) applied to extensions/<folder>/<rel>: only the patching layer's ext_02 copy patches"),
  ],
  "vanilla-catalog-overlay": [
    c(ML, "C1 (#65): vanilla's top catalog copy wins, as on 8.00's entity_betty_macro; the lower ones are dropped (inferred)"),
  ],
  "vanilla-top-first": [c(ML, "vanilla's loose copy still contributes beside its top catalog copy (inferred), on top with preferLooseFiles")],
  "non-xml": [c(ML, "are neither parsed nor merged (inferred)")],
  "4": [L6, T1, T2A, T2B, T3, T3N],
  "empty-file": [c(MF, "an empty (0-byte) file contributes nothing, so a diff over it is orphan")],
  "bad-sel": [BAD_SEL, c(MF, "an op on a node it can't act on is bad-sel")],
  "bad-if": [BAD_IF],
  "relative-sel": [c(MF, "R (#65): a relative sel matches nothing, whatever its form; a later absolute op still applies")],
  "root-replace-multi": [c(MF, "a root replace with several elements inserts them all, in order")],
  "text-content": [
    c(MF, "an add of text-only content adds the text"),
    c(MF, "op content keeps comments, and whitespace between content elements is dropped"),
  ],
  "non-element-replace": [c(MF, "a replace whose sel ends in text() replaces the text node")],
};

/** Every op kind, `add` with each `pos` and `type="@x"`, `replace` with the root, and the `if` and `silent` attributes. */
const OPS: Record<string, Case[]> = {
  "add (append)": [ADD_POS, HH_OPS],
  'add pos="before"': [ADD_POS, HH_OPS],
  'add pos="after"': [ADD_POS, HH_OPS, E10],
  'add pos="prepend"': [ADD_POS, HH_OPS],
  'add pos="<other>"': [E3],
  'add type="@x"': [c(MF, 'add type="@x" adds or sets an attribute from the op text')],
  replace: [REPLACE_REMOVE, E1, E2],
  "replace (root)": [c(MF, "replace of the root element works")],
  remove: [REPLACE_REMOVE, CONTROL],
  if: [E7, E8, E9, E10, RIF],
  silent: [E5],
};

/** Every op-outcome kind, as published in the check report schema's open enum. */
const OUTCOMES: Record<string, Case[]> = {
  applied: [E1, ADD_POS],
  "if-false": [E8, RIF],
  "no-match": [E9, c(HV, "x4-headhunter-swi-patch#21: a sel that matches nothing is skipped and the file is unchanged")],
  "multi-match": [E4, E5],
  orphan: [ORPHAN],
  "text-replace": [E2],
  "bad-pos": [E3],
  "bad-sel": [BAD_SEL],
  "bad-if": [BAD_IF],
  shadowed: [L2, S29],
  unread: [U1, S35],
};

/** Every row of `ID_KINDS`. */
const LIBRARY_KINDS = c(ID, "component, loadout and job ids: each defined in its file and referenced by its attributes");
const SCRIPT_KINDS = c(ID, "MD scripts, cues (keyed Script.Cue) and aiscripts are defined by name");
const ID_KIND_CASES: Record<(typeof ID_KINDS)[number]["kind"], Case[]> = {
  macro: [
    c(ID, "an exact entry defines the macro in its file; the entry rides along"),
    c(ID, "macro ids resolve without case: in the index entry, its file and references"),
    S29,
  ],
  component: [LIBRARY_KINDS],
  ware: [c(ID, "a ware's winning definition, a shadowed copy and references, each with layer from provenance"), L2],
  faction: [c(ID, "faction keywords player and ownerless are not references")],
  loadout: [LIBRARY_KINDS],
  job: [LIBRARY_KINDS],
  "md-script": [SCRIPT_KINDS],
  "md-cue": [SCRIPT_KINDS],
  aiscript: [SCRIPT_KINDS, A1],
  text: [c("text-references.test.ts", "findId groups text definitions by language: the last write wins, earlier writes are shadowed")],
};

/**
 * Every in-game experiment, by issue and id (research/ingame-experiments).
 * #14 ran no E6: its numbering goes from E5 to E7. L3 was inconclusive and
 * superseded by M1, which pins the same question.
 */
const EXPERIMENTS: Record<string, Case[]> = {
  "#14 Control": [CONTROL],
  "#14 E1": [E1],
  "#14 E2": [E2],
  "#14 E3a": [E3],
  "#14 E3b": [E3],
  "#14 E4": [E4],
  "#14 E5": [E5],
  "#14 E7": [E7],
  "#14 E8": [E8],
  "#14 E9": [E9],
  "#14 E10": [E10],
  "#14 RIF": [RIF],
  "#14 L1": [L1],
  "#14 L2": [L2],
  "#14 L3": [M1],
  "#14 L4": [L4, L4_FLAG],
  "#14 L5": [L5],
  "#14 L6": [L6],
  "#24 M1": [M1],
  "#24 M1p": [M1],
  "#24 M2": [M2],
  "#24 M3": [M1],
  "#24 A1": [A1],
  "#24 A0": [A0],
  "#29 C": [C29],
  "#29 S1": [S29],
  "#29 S2": [S29],
  "#29 S2p": [S29],
  "#29 U1": [U1],
  "#29 A1": [A1],
  "#35 T1": [T1],
  "#35 T2a": [T2A],
  "#35 T2b": [T2B],
  "#35 T3": [T3],
  "#35 T3n": [T3N],
  "#35 S1": [S35, S35_TEXT],
};

/** Every finding subject kind, as published in the check report schema's open enum. */
const GT = "judge-game-tests.test.ts";
const LF = "check-layer-files.test.ts";
const SUBJECT_KIND_CASES: Record<string, Case[]> = {
  op: [c("judge-outcomes.test.ts", "an unflagged miss in the top layer fails the check")],
  lint: [c("diff-lint.test.ts", "relative if and conformance lints on one op both appear")],
  log: [c("judge-log.test.ts", "error lines are unallowed unless a log entry matches; other levels are not judged")],
  reference: [c("judge-references.test.ts", "a defined reference is no finding; a dangling one in the top layer fails")],
  test: [
    c(GT, "FAIL is unallowed; PASS and SKIP are info"),
    c(GT, "an unknown result counts as FAIL: as the harness logs it, and in any other word the judge reads"),
    c(GT, "a partial run's SKIP: not selected results are judged like any SKIP"),
    c("check-game-tests.test.ts", "test results are not allowlistable: an allowlist entry matching a FAIL line allows nothing"),
  ],
  if: [c("check-patches.test.ts", "an op whose if is false in every load order never runs; a guard true in one order is no finding")],
  run: [
    c(GT, "a test that started and never reported is unallowed, as are a missing run end and fewer results than announced"),
    c(GT, "a log with no harness lines has no run start and no run end, and fails"),
    c(GT, "run info and test info lines are reported as info and never judged, a late report included"),
  ],
  file: [
    c("check-patches.test.ts", "a judged diff that isn't well-formed is one unallowed file finding; the rest is judged as usual"),
    c("check-patches.test.ts", "a judged file that isn't UTF-8 is one unallowed file finding with the offset of its first bad byte"),
    c("check-references.test.ts", "a judged file that isn't UTF-8 is skipped as one unallowed file finding; the rest is judged as usual"),
    c(LF, "content-id: content.xml's id isn't its folder name"),
  ],
};

/** Every file problem, as published in the check report schema's open enum. */
const LF_FORMS = c(LF, "not-utf8 and not-well-formed: every .xml in the judged layer's loose folder and catalogs, with offset or line and reason");
const FILE_PROBLEM_CASES: Record<string, Case[]> = {
  "not-utf8": [LF_FORMS],
  "not-well-formed": [LF_FORMS],
  "content-id": [c(LF, "content-id: content.xml's id isn't its folder name")],
  "unknown-element": [
    c(LF, "unknown-element: an MD script element md.xsd and common.xsd don't declare, once per name at its first line"),
    c(LF, "unknown-element: an AI script's elements against aiscripts.xsd and common.xsd"),
  ],
  "script-name": [
    c(LF, "script-name: <mdscript name> and <aiscript name> are the file name, ignoring case"),
    c(LF, "script-name: an MD or AI script whose root isn't its kind's script root has no script name"),
  ],
  "duplicate-cue": [c(LF, "duplicate-cue: a cue name used again in one MD script, nested or not; AI scripts and other scripts don't count")],
  "text-paren": [
    c(LF, "text-paren: a <t> with an unescaped parenthesis in a language file, written whole or in a diff; escaped ones and other folders don't count"),
    c(LF, "text-paren: a replace of a <t>'s text() in a language file diff sets text that counts; escaped ones don't"),
    c(LF, "the file matcher allows text-paren, unit-lookup, at-optional and nonevent-cue in one file each"),
  ],
  "unit-lookup": [
    c(LF, "unit-lookup: a property lookup straight on a unit value in an MD or AI script or a diff of one; parenthesised and quoted ones don't count"),
    c(LF, "unit-lookup, at-optional and nonevent-cue judge a script or a diff for another extension, under extensions/<folder>/md/ or aiscripts/; text-paren never reads its t/"),
    c(LF, "the file matcher allows text-paren, unit-lookup, at-optional and nonevent-cue in one file each"),
  ],
  "at-optional": [
    c(LF, "at-optional: an expression term combining @ with ? in an MD or AI script or a diff of one; quoted ones and a diff op's own XPath don't count"),
    c(LF, "unit-lookup, at-optional and nonevent-cue judge a script or a diff for another extension, under extensions/<folder>/md/ or aiscripts/; text-paren never reads its t/"),
    c(LF, "the file matcher allows text-paren, unit-lookup, at-optional and nonevent-cue in one file each"),
  ],
  "nonevent-cue": [
    c(LF, "nonevent-cue: an MD cue, written whole in a script or added by a diff, whose conditions are all non-event ones with no checkinterval, checktime or onfail"),
    c(LF, "unit-lookup, at-optional and nonevent-cue judge a script or a diff for another extension, under extensions/<folder>/md/ or aiscripts/; text-paren never reads its t/"),
    c(LF, "the file matcher allows text-paren, unit-lookup, at-optional and nonevent-cue in one file each"),
  ],
  "elements-unchecked": [
    c(LF, "elements-unchecked: with no md.xsd or aiscripts.xsd, that element-name rule is skipped as an info finding per script; the other rules still run"),
  ],
};

/** Every strict `if` problem, as published in the check report schema's open enum. */
const CONVERGENCE = c("check-patches.test.ts", "an if matching several nodes is ambiguous, and a guarded add leaving zero or several is a guarded-add, in the runs where it happens");
const CONVERGENCE_ALLOWED = c("check-patches.test.ts", "if entries with problem ambiguous-if and guarded-add allow those findings");
const IF_PROBLEM_CASES: Record<string, Case[]> = {
  "never-runs": [
    c("check-patches.test.ts", "an op whose if is false in every load order never runs; a guard true in one order is no finding"),
    c("check-patches.test.ts", "an if entry with problem never-runs allows it; one for an op that runs in some order is stale"),
  ],
  "ambiguous-if": [CONVERGENCE, CONVERGENCE_ALLOWED],
  "guarded-add": [CONVERGENCE, CONVERGENCE_ALLOWED],
};

/** Experiments whose case is another experiment's (named in the case title instead). */
const SUPERSEDED: Record<string, string> = { "#14 L3": "M1" };

const TEST_DIR = new URL(".", import.meta.url);

/** Every test title in a test file: `test("…")`, `test.fails("…")` and `test.each(…)("…")`. */
function titles(file: string): Set<string> {
  const source = readFileSync(new URL(file, TEST_DIR), "utf8");
  const found = new Set<string>();
  for (const m of source.matchAll(/(?:\btest(?:\.fails)?\(|\]\)\()\s*(["'`])((?:\\.|(?!\1)[\s\S])*?)\1/g)) {
    found.add(m[2]!.replaceAll(/\\(.)/g, "$1"));
  }
  return found;
}

const cache = new Map<string, Set<string>>();
function exists(ref: Case): boolean {
  const [file, title] = ref.split(" > ", 2) as [string, string];
  if (!cache.has(file)) cache.set(file, titles(file));
  return cache.get(file)!.has(title);
}

function expectCovered(table: Record<string, Case[]>, keys: readonly string[]) {
  expect(Object.keys(table).sort(), "rows in the table but not in the data, or the other way round").toEqual([...keys].sort());
  for (const [key, cases] of Object.entries(table)) {
    expect(cases.length, `${key} has no named case`).toBeGreaterThan(0);
    for (const ref of cases) expect(exists(ref), `${key}: no test titled ${ref}`).toBe(true);
  }
}

/** The values of the open enum, among those in the published check report schema, that holds `member`. */
function publishedOpenEnum(member: string): string[] {
  const schema: unknown = JSON.parse(readFileSync(new URL("../schemas/check-report.schema.json", TEST_DIR), "utf8"));
  const found: string[][] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") {
      const values = (node as Record<string, unknown>)["x-open-enum"];
      if (Array.isArray(values) && values.includes(member)) found.push(values as string[]);
      Object.values(node).forEach(walk);
    }
  };
  walk(schema);
  return found[0] ?? [];
}

const EVIDENCE = /#\d+|research\/|\.test\.ts/;

describe("structural coverage", () => {
  test("every merge rule has a named fixture case", () => {
    expectCovered(RULES, MERGE_RULES.map((r) => r.id));
  });

  test('every op kind has a named fixture case: add with each pos and type="@x", replace incl. root, remove, if, silent', () => {
    expect(Object.keys(OPS)).toEqual(expect.arrayContaining(["add (append)", "replace (root)", "remove", "if", "silent"]));
    expectCovered(OPS, Object.keys(OPS));
  });

  test("every op-outcome kind has a named fixture case", () => {
    const kinds = publishedOpenEnum("text-replace");
    expect(kinds).toContain("applied");
    expectCovered(OUTCOMES, kinds);
  });

  test("every finding subject kind has a named fixture case", () => {
    const kinds = publishedOpenEnum("reference");
    expect(kinds).toContain("test");
    expectCovered(SUBJECT_KIND_CASES, kinds);
  });

  test("every file problem has a named fixture case", () => {
    const problems = publishedOpenEnum("not-well-formed");
    expect(problems).toContain("content-id");
    expectCovered(FILE_PROBLEM_CASES, problems);
  });

  test("every strict if problem has a named fixture case", () => {
    expectCovered(IF_PROBLEM_CASES, publishedOpenEnum("never-runs"));
  });

  test("every id kind has a named fixture case", () => {
    expectCovered(ID_KIND_CASES, ID_KINDS.map((k) => k.kind));
  });

  test("every in-game experiment has a fixture case named after it", () => {
    expectCovered(EXPERIMENTS, Object.keys(EXPERIMENTS));
    for (const [experiment, cases] of Object.entries(EXPERIMENTS)) {
      const id = SUPERSEDED[experiment] ?? experiment.split(" ")[1]!;
      for (const ref of cases) {
        const label = ref.split(" > ")[1]!.split(":")[0]!;
        expect(label.split(/[/ ]/), `${experiment}: ${ref}`).toContain(id);
      }
    }
  });

  test("every rule and id kind is flagged and points at its evidence: a ticket, research doc or test file that exists", () => {
    const testFiles = new Set(readdirSync(TEST_DIR));
    for (const row of [...MERGE_RULES, ...ID_KINDS]) {
      const name = "id" in row ? `rule ${row.id}` : `id kind ${row.kind}`;
      expect(["verified", "documented", "inferred"], name).toContain(row.status);
      expect(row.evidence, name).toMatch(EVIDENCE);
      for (const [file] of row.evidence.matchAll(/[\w-]+\.test\.ts/g)) expect(testFiles.has(file), `${name}: ${file}`).toBe(true);
    }
  });

  test("the harvested regression cases each name their source repo and number", () => {
    const harvest = readFileSync(new URL(HV, TEST_DIR), "utf8");
    const repos = ["x4-headhunter-swi-patch", "x4-swi-bounty-hunter", "x4-pirates-life-mod", "x4-swi-ship-builder"];
    for (const title of titles(HV)) expect(title, title).toMatch(new RegExp(`^(${repos.join("|")})#\\d+: `));
    for (const repo of repos) expect(harvest, repo).toMatch(new RegExp(`// from ${repo}#\\d+`));
  });
});
