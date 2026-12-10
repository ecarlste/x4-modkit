import type { RuleStatus } from "./merge/rules.ts";

/**
 * The id kinds, held as data. Each row says where an id of that kind is
 * defined and how references to it look. New in-game evidence changes one row
 * (and its fixture case).
 *
 * An open enum: consumers must handle kinds they don't know.
 */
export type IdKindName =
  | "macro"
  | "component"
  | "ware"
  | "faction"
  | "loadout"
  | "job"
  | "md-script"
  | "md-cue"
  | "aiscript"
  | "text"
  | (string & {});

/**
 * Where definitions of a kind live: files matching `glob` (game paths,
 * without any `extensions/<folder>/` prefix), the defining `elements` at
 * `depth` (the file's root, a child of the root, or anywhere), keyed by `key`.
 */
export type DefinitionSpec = {
  glob: string;
  elements: readonly string[];
  key: string;
  depth: "root" | "child" | "any";
  /**
   * The merged index that decides which files define ids
   * (`index/macros.xml`). A file is opened when an entry names it and a
   * lookup picks that entry (exact, then glob, then catch-all) for some
   * reference the index reads (its scope) or definition in a file an entry
   * names; an id is defined when an opened file defines it. Opening a file registers every id in it (verified, #106);
   * that every lookup in the stack runs is inferred, as the game opens files
   * in lookup order.
   */
  index?: string;
  /** The id is qualified by the enclosing `<mdscript>`'s name: `Script.Cue`. */
  qualified?: "mdscript";
  /**
   * Defined per language by merge rule 4 (`t/0001-lNNN.xml`, else the
   * neutral `t/0001.xml`): the id is `{page,t}`, the last write wins, and
   * earlier writes are its shadowed copies.
   */
  perLanguage?: true;
};

/**
 * One way a reference to a kind is written in an attribute:
 *
 * - `id`: the whole value is the id;
 * - `list`: the value is a list (`[a, b]` or `a b`), each item an id;
 * - `literal`: the value is one quoted string literal (`'move.generic'`);
 * - `local-cue`: a bare cue name in the same `<mdscript>` (`md.` forms are expressions).
 */
export type ReferenceShape = {
  attribute: string;
  /** Only on these elements; any element when absent. */
  elements?: readonly string[];
  /** Only in files matching this glob. */
  in: string;
  form: "id" | "list" | "literal" | "local-cue";
};

export type IdKind = {
  kind: IdKindName;
  definition: DefinitionSpec;
  /** Attribute references. */
  attributes: readonly ReferenceShape[];
  /**
   * Expression references: the literal token `<prefix>.<id>` in an attribute
   * value of an {@link EXPRESSION_FILES} file. `md` takes two segments (`md.Script.Cue`).
   */
  prefixes: readonly string[];
  /**
   * Whether merge rule 3 marks a losing copy `shadowed` (first definition
   * wins, silently). False for MD: a reused script name is logged instead.
   */
  shadowing: boolean;
  /** Ids that are keywords, never references (faction `player`). */
  notReferences: readonly string[];
  /**
   * Ids of this kind match without case: in the merged index's entries, in the
   * defining file and in references (`cluster_23_macro` names `Cluster_23_macro`).
   */
  ignoreCase?: true;
  status: RuleStatus;
  evidence: string;
};

/** The files whose attribute values are expressions: references there come from expression tokens. */
export const EXPRESSION_FILES = "{md,aiscripts}/**";

/** The files whose attribute values are plain data: references there come from {@link ReferenceShape}s. */
const DATA_FILES = "{libraries,index,maps,assets}/**";

const ID_KIND_ROWS = [
  {
    kind: "macro",
    definition: {
      glob: "assets/**/*.xml",
      elements: ["macro"],
      key: "name",
      depth: "child",
      index: "index/macros.xml",
    },
    attributes: [
      { attribute: "macro", in: DATA_FILES, form: "id" },
      { attribute: "ship_macro", in: DATA_FILES, form: "id" },
      {
        attribute: "ref",
        elements: ["component"],
        in: "libraries/wares.xml",
        form: "id",
      },
      {
        attribute: "ref",
        elements: ["macro"],
        in: "{assets,maps}/**",
        form: "id",
      },
    ],
    prefixes: ["macro"],
    shadowing: true,
    notReferences: [],
    ignoreCase: true,
    status: "inferred",
    evidence:
      "#32 (macro index scale: exact, glob and catch-all entries); " +
      "#106 run 2 (in game, 8.00: opening a file registers every macro in it, those no entry names included, and a file " +
      "is opened only by a lookup whose entry names it; static reading assumes every lookup in the stack runs, inferred " +
      "as the game opens files in lookup order); " +
      "#105 (without case: 8.00 + DLC ship 689 macro references that differ from their definition only in case, e.g. md/ cluster_23_macro for Cluster_23_macro)",
  },
  {
    kind: "component",
    definition: {
      glob: "assets/**/*.xml",
      elements: ["component"],
      key: "name",
      depth: "child",
      index: "index/components.xml",
    },
    attributes: [
      {
        attribute: "ref",
        elements: ["component"],
        in: "assets/**",
        form: "id",
      },
    ],
    prefixes: [],
    shadowing: true,
    notReferences: [],
    status: "inferred",
    evidence: "#10 (component: index/components.xml); resolved like macros, opened files included (#106 verified them for macros only)",
  },
  {
    kind: "ware",
    definition: {
      glob: "libraries/wares.xml",
      elements: ["ware"],
      key: "id",
      depth: "child",
    },
    attributes: [
      { attribute: "ware", in: DATA_FILES, form: "id" },
      { attribute: "wares", in: DATA_FILES, form: "list" },
    ],
    prefixes: ["ware"],
    shadowing: true,
    notReferences: [],
    status: "verified",
    evidence:
      "#14 L2 (wares keyed by id, first wins); #10 (bounty-hunter wares= list gap)",
  },
  {
    kind: "faction",
    definition: {
      glob: "libraries/factions.xml",
      elements: ["faction"],
      key: "id",
      depth: "child",
    },
    attributes: [
      { attribute: "faction", in: DATA_FILES, form: "list" },
      { attribute: "factions", in: DATA_FILES, form: "list" },
      { attribute: "exact", elements: ["owner"], in: DATA_FILES, form: "id" },
    ],
    prefixes: ["faction"],
    shadowing: true,
    notReferences: ["player", "ownerless"],
    status: "inferred",
    evidence:
      '#10, #32 (faction row, factions="[a,b]" lists, keywords player and ownerless)',
  },
  {
    kind: "loadout",
    definition: {
      glob: "libraries/loadouts.xml",
      elements: ["loadout"],
      key: "id",
      depth: "child",
    },
    attributes: [
      { attribute: "loadout", in: DATA_FILES, form: "id" },
      { attribute: "ref", elements: ["loadout"], in: DATA_FILES, form: "id" },
    ],
    prefixes: [],
    shadowing: true,
    notReferences: [],
    status: "inferred",
    evidence: "#10 (bounty-hunter <loadout ref> gap)",
  },
  {
    kind: "job",
    definition: {
      glob: "libraries/jobs.xml",
      elements: ["job"],
      key: "id",
      depth: "child",
    },
    attributes: [{ attribute: "job", in: DATA_FILES, form: "id" }],
    prefixes: [],
    shadowing: true,
    notReferences: [],
    status: "inferred",
    evidence: "#10 (job: libraries/*.xml by id)",
  },
  {
    kind: "md-script",
    definition: {
      glob: "md/*.xml",
      elements: ["mdscript"],
      key: "name",
      depth: "root",
    },
    attributes: [],
    prefixes: [],
    shadowing: false,
    notReferences: [],
    status: "inferred",
    evidence:
      "#10 (MD script by name); a reused name is logged, which checkLog covers",
  },
  {
    kind: "md-cue",
    definition: {
      glob: "md/*.xml",
      elements: ["cue", "library"],
      key: "name",
      depth: "any",
      qualified: "mdscript",
    },
    attributes: [
      {
        attribute: "ref",
        elements: ["cue", "library"],
        in: "md/**",
        form: "local-cue",
      },
    ],
    prefixes: ["md"],
    shadowing: false,
    notReferences: [],
    status: "inferred",
    evidence: "#10 (cues keyed by script and cue name; md.Script.Cue)",
  },
  {
    kind: "aiscript",
    definition: {
      glob: "aiscripts/*.xml",
      elements: ["aiscript"],
      key: "name",
      depth: "root",
    },
    attributes: [
      {
        attribute: "name",
        elements: ["run_script", "run_interrupt_script"],
        in: "aiscripts/**",
        form: "literal",
      },
    ],
    prefixes: [],
    shadowing: true,
    notReferences: [],
    status: "inferred",
    evidence: "#10 (aiscript by name); #24 A1 (aiscripts append, first wins)",
  },
  {
    kind: "text",
    definition: {
      glob: "t/*.xml",
      elements: ["t"],
      key: "id",
      depth: "any",
      perLanguage: true,
    },
    // Text references have their own literal forms (`{p,t}`, `readtext.{p}.{t}`,
    // `page=`+`line=`, nested refs in text entries): see text-references.ts.
    attributes: [],
    prefixes: [],
    shadowing: false,
    notReferences: [],
    status: "inferred",
    evidence:
      "#35 T1-T3 (rule 4 per language, last write wins: verified); #34 (literal reference forms from an install scan; comments stripped from text entries is inferred)",
  },
] as const satisfies readonly IdKind[];

/** The id-kind table as data, typed as plain rows: a row's evidence or glob is not part of the public types. */
export const ID_KINDS: readonly IdKind[] = ID_KIND_ROWS;

/**
 * The folders `buildIdIndex` reads references from by default. `maps` is
 * opt-in. `t` means the merged text entries (nested refs), per language.
 */
export const DEFAULT_ID_SCOPE: readonly string[] = [
  "md",
  "aiscripts",
  "libraries",
  "index",
  "t",
];

/**
 * The definition side used by merge rule 3 to mark losing copies `shadowed`:
 * the first-wins kinds defined by a child of the file's root, or by the root
 * itself (one id per file).
 */
export type DefinitionRow = {
  kind: string;
  /** A glob over game paths, matched without any `extensions/<folder>/` prefix. */
  glob: string;
  /** The element, a child of the file's root, that defines one id. */
  element: string;
  /** The attribute holding the id. */
  key: string;
  /** The file's root element is the definition (one id per file), not its children. */
  root?: boolean;
};

export const DEFINITIONS: readonly DefinitionRow[] = ID_KINDS.flatMap(
  (k): DefinitionRow[] => {
    const { glob, elements, key, depth } = k.definition;
    if (!k.shadowing || depth === "any") return [];
    return elements.map((element) => ({
      kind: k.kind,
      glob,
      element,
      key,
      ...(depth === "root" ? { root: true } : {}),
    }));
  },
);
