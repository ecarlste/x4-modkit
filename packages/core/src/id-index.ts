import { matchesGlob } from "node:path/posix";
import { ModkitError } from "./errors.ts";
import { toGamePath } from "./game-path.ts";
import {
  DEFAULT_ID_SCOPE,
  EXPRESSION_FILES,
  ID_KINDS,
  type IdKind,
  type IdKindName,
} from "./id-kinds.ts";
import { gamePathOf } from "./merge/list-files.ts";
import {
  languageFileLanguage,
  mergeDocument,
  skipBrokenFile,
  unparsedFile,
} from "./merge/merged-file.ts";
import { mergedTextWithOptions, type MergedText } from "./merge/text.ts";
import type { Location, UnparsedFile } from "./merge/types.ts";
import { listSourceFiles } from "./sources.ts";
import type { BrokenFile } from "./report.ts";
import type { Stack } from "./stack.ts";
import {
  literalTextIds,
  nestedTextIds,
  parseTextId,
  textId,
} from "./text-references.ts";
import {
  CDATA,
  TEXT,
  XCharData,
  XElement,
  type XDocument,
} from "./xml/dom.ts";

/**
 * The element in a merged file that defines an id. `at` is the element's
 * provenance, `path` its XPath in the merged file.
 */
export type Definition = {
  kind: IdKindName;
  id: string;
  at: Location;
  path: string;
  /**
   * For an index kind (macro, component), the index entry that names the file:
   * its provenance, XPath, `name` (the id, a glob or `*`) and `value`.
   */
  entry?: { at: Location; path: string; name: string; value: string };
  /**
   * A broken definition: the index entry names a file no layer has
   * (`missing-file`), one that doesn't define the id (`not-in-file`), or one
   * that isn't well-formed (`unparsed-file`). `at` and `path` are then the entry's.
   */
  broken?: "missing-file" | "not-in-file" | "unparsed-file";
  /** Text: the language (`"044"`) this definition is in. */
  language?: string;
};

/**
 * A place in a merged file that names an id: the element's provenance and
 * XPath, the attribute, its raw value, and how the id is written:
 *
 * - `attribute`: the attribute's value (or an item of it) is the id; for
 *   text, the whole value is `{p,t}`, or `page=` + `line=` (attribute `line`);
 * - `expression`: a literal token in an expression (`faction.argon`,
 *   `readtext.{p}.{t}`, a `{p,t}` inside a longer value);
 * - `text`: a `{p,t}` in an element's own text, or a nested ref inside a
 *   text entry (`language` set, `value` the entry's raw text, `at` the entry,
 *   so the layer is the one that provided it). No `attribute`.
 */
export type Reference = {
  kind: IdKindName;
  id: string;
  at: Location;
  path: string;
  /** The attribute; absent for a reference in element or entry text. */
  attribute?: string;
  value: string;
  via: "attribute" | "expression" | "text";
  /** A nested ref in a text entry: the entry's language. */
  language?: string;
};

export type BuildIdIndexOptions = {
  /** The id kinds to index. Default: every row of `ID_KINDS`. */
  kinds?: string[];
  /** Top-level folders references are read from. Default `md`, `aiscripts`, `libraries`, `index`; add `maps` to read it. */
  scope?: string[];
  /**
   * Text: the languages (`"044"`) to resolve definitions and read text
   * entries in. Default: every language a layer ships a language file for,
   * plus `"044"` when a layer ships the neutral `t/0001.xml`.
   */
  languages?: string[];
};

/**
 * Where every id of the indexed kinds is defined, and every reference to one.
 * Plain JSON. Cached per stack and options.
 */
export type IdIndex = {
  kinds: IdKindName[];
  scope: string[];
  /** The text languages indexed, sorted. */
  languages: string[];
  /** Every reference found, by game path, then document order. */
  references: Reference[];
  /**
   * Every definition of every indexed id (broken ones included): by kind in
   * `kinds` order, then (text) language, then id sorted as {@link findId}
   * lists near matches; each id's winner first, then its shadowed duplicates.
   * Text: the last write first, earlier writes after it in write order.
   */
  definitions: Definition[];
  /** Files that aren't well-formed XML: skipped, their definitions and references unread. */
  unparsed: UnparsedFile[];
};

/**
 * The id index as {@link findId} and the reference check use it: definitions
 * looked up per id, index kinds' files read when first needed. Internal.
 */
export type LazyIdIndex = {
  /** Files skipped as not well-formed so far (index kinds' files are read when first needed). */
  unparsed: UnparsedFile[];
  /** Every file skipped so far, as not well-formed or (in a judged layer) not UTF-8. */
  broken: BrokenFile[];
  kinds: IdKindName[];
  scope: string[];
  /** The text languages indexed, sorted. */
  languages: string[];
  /** Every reference found, by game path, then document order. */
  references: Reference[];
  /**
   * The definitions of one id: the winner first, then the shadowed
   * duplicates. A broken definition (macro, component) comes alone. Empty when
   * the id is not defined. Text (`{page,t}`): in `language` only, the last
   * write first and earlier writes after it in write order; with no
   * `language`, each indexed language's group in turn.
   */
  definitions(
    kind: string,
    id: string,
    language?: string,
  ): Promise<Definition[]>;
  /**
   * Every id of a kind that has a definition (broken ones included), sorted.
   * Text: in `language`, or in any indexed language; by page, then `t`.
   */
  ids(kind: string, language?: string): Promise<string[]>;
};

export type FindIdOptions = {
  /** Only this id kind. Default: every kind. */
  kind?: string;
  /** As for {@link buildIdIndex}. */
  scope?: string[];
  /** As for {@link buildIdIndex}. */
  languages?: string[];
};

/** What `findId` found for one id kind. Plain JSON. */
export type IdKindMatch = {
  kind: IdKindName;
  /**
   * Text: the language of this group. Text comes one match per language;
   * a reference outside text entries appears in every language's group.
   */
  language?: string;
  /** The winning definition, absent when the id is not defined. */
  definition?: Definition;
  /** Definitions that lost to the winner (first definition wins). */
  shadowed: Definition[];
  references: Reference[];
  /** When the id has no definition of this kind: up to 5 defined ids close to it. */
  nearMatches?: string[];
};

/** The result of `findId`, grouped by id kind because ids collide across kinds. Plain JSON. */
export type FindIdResult = {
  id: string;
  kinds: IdKindMatch[];
  /** Files skipped as not well-formed: an answer may miss what they define or reference. Absent when none. */
  unparsed?: UnparsedFile[];
};

const NEAR_MATCHES = 5;
const indexes = new WeakMap<Stack, Map<string, Promise<LazyIdIndex>>>();
const plainIndexes = new WeakMap<LazyIdIndex, Promise<IdIndex>>();

/**
 * Builds the id index over the requested kinds: every definition from the
 * merged files each kind row names, and every reference in the merged files
 * under `scope`. Text definitions come from the merged text of each language
 * (rule 4), and with `t` in scope, the text entries are read for nested refs.
 * A file that isn't well-formed is skipped and listed in `unparsed`; a
 * text file is skipped alone, so the rest of its language still defines ids.
 * Built on first use and cached per stack. Throws `id-unknown-kind`,
 * `text-invalid-language`, `install-xml-parse` and the install read errors.
 */
export async function buildIdIndex(stack: Stack, options: BuildIdIndexOptions = {}): Promise<IdIndex> {
  const index = await idIndex(stack, options);
  let plain = plainIndexes.get(index);
  if (!plain) plainIndexes.set(index, (plain = listDefinitions(index)));
  return await plain;
}

/** Every definition of a lazy index, eagerly, as plain data. */
async function listDefinitions(index: LazyIdIndex): Promise<IdIndex> {
  const definitions: Definition[] = [];
  for (const kind of index.kinds) {
    const languages = "perLanguage" in kindRow(kind).definition ? index.languages : [undefined];
    for (const language of languages) {
      for (const id of await index.ids(kind, language)) definitions.push(...(await index.definitions(kind, id, language)));
    }
  }
  const { kinds, scope, languages, references } = index;
  return { kinds, scope, languages, references, definitions, unparsed: [...index.unparsed] };
}

/** The lazy id index's options: {@link BuildIdIndexOptions}, and the judged layers, whose files are decoded with a fatal UTF-8 decoder. Internal. */
export type IdIndexOptions = BuildIdIndexOptions & { judged?: readonly string[] };

/** The lazy id index {@link buildIdIndex} lists, cached per stack and options. Internal. */
export function idIndex(
  stack: Stack,
  options: IdIndexOptions = {},
): Promise<LazyIdIndex> {
  const kinds =
    options.kinds === undefined ? ID_KINDS : options.kinds.map(kindRow);
  const scope = [
    ...new Set(
      (options.scope ?? DEFAULT_ID_SCOPE).map((s) =>
        toGamePath(s).replace(/\/+$/, ""),
      ),
    ),
  ].sort();
  let languages: string[] | undefined;
  if (options.languages !== undefined) {
    const invalid = options.languages.find((l) => !/^\d{1,3}$/.test(l));
    if (invalid !== undefined) {
      return Promise.reject(
        new ModkitError(
          "text-invalid-language",
          { language: invalid },
          `${invalid}: a language is a number of up to 3 digits, like "044"`,
        ),
      );
    }
    languages = [
      ...new Set(options.languages.map((l) => l.padStart(3, "0"))),
    ].sort();
  }
  const judged = [...new Set(options.judged ?? [])].sort();
  const key = JSON.stringify([
    kinds.map((k) => k.kind).sort(),
    scope,
    languages ?? null,
    judged,
  ]);
  let cache = indexes.get(stack);
  if (!cache) indexes.set(stack, (cache = new Map()));
  let index = cache.get(key);
  if (!index) {
    index = build(stack, kinds, scope, languages, judged);
    cache.set(key, index);
    index.catch(() => cache.delete(key));
  }
  return index;
}

/**
 * Where `id` is defined and who references it, grouped by id kind: the
 * winning definition, its shadowed duplicates and every reference. A kind
 * without a definition gets up to 5 near matches; with no `kind` and no match
 * in any kind, each kind with near matches is listed. Throws `id-unknown-kind`
 * and the errors of {@link buildIdIndex}.
 */
export async function findId(
  stack: Stack,
  id: string,
  options: FindIdOptions = {},
): Promise<FindIdResult> {
  const rows: readonly IdKind[] =
    options.kind === undefined ? ID_KINDS : [kindRow(options.kind)];
  const index = await idIndex(stack, {
    ...(options.scope === undefined ? {} : { scope: options.scope }),
    ...(options.languages === undefined
      ? {}
      : { languages: options.languages }),
  });
  // One group per kind, or per language for a per-language kind (text).
  const groups = rows.flatMap((row): { row: IdKind; language?: string }[] =>
    "perLanguage" in row.definition
      ? index.languages.map((language) => ({ row, language }))
      : [{ row }],
  );
  const lookup = (row: IdKind) =>
    "perLanguage" in row.definition ? (parseTextId(id) ?? id) : id;
  const near = async (match: IdKindMatch, wanted: string) => {
    if (!match.definition)
      match.nearMatches = nearMatches(
        wanted,
        await index.ids(match.kind, match.language),
      );
    return match;
  };
  const matches: IdKindMatch[] = [];
  for (const { row, language } of groups) {
    const wanted = lookup(row);
    const [definition, ...shadowed] = await index.definitions(
      row.kind,
      wanted,
      language,
    );
    const key = idKey(row, wanted);
    const references = index.references.filter(
      (r) =>
        r.kind === row.kind &&
        idKey(row, r.id) === key &&
        (r.language === undefined || r.language === language),
    );
    if (definition || references.length > 0 || options.kind !== undefined) {
      matches.push(
        await near(
          {
            kind: row.kind,
            ...(language === undefined ? {} : { language }),
            ...(definition ? { definition } : {}),
            shadowed,
            references,
          },
          wanted,
        ),
      );
    }
  }
  if (matches.length === 0) {
    // A miss in every kind: list the kinds that have something close.
    for (const { row, language } of groups) {
      const match = await near(
        {
          kind: row.kind,
          ...(language === undefined ? {} : { language }),
          shadowed: [],
          references: [],
        },
        lookup(row),
      );
      if (match.nearMatches!.length > 0) matches.push(match);
    }
  }
  return index.unparsed.length > 0 ? { id, kinds: matches, unparsed: [...index.unparsed] } : { id, kinds: matches };
}

/** The key an id is looked up by: folded to lower case for a kind whose ids match without case. */
function idKey(row: IdKind, id: string): string {
  return row.ignoreCase ? id.toLowerCase() : id;
}

function kindRow(kind: string): IdKind {
  const row = ID_KINDS.find((k) => k.kind === kind);
  if (!row) {
    throw new ModkitError(
      "id-unknown-kind",
      { kind, kinds: ID_KINDS.map((k) => k.kind) },
      `unknown id kind ${JSON.stringify(kind)}`,
    );
  }
  return row;
}

/** Up to 5 ids within an edit distance of about a third of `id`'s length, or starting with it; closest first. */
function nearMatches(id: string, ids: string[]): string[] {
  const wanted = id.toLowerCase();
  const limit = Math.max(2, Math.ceil(wanted.length / 3));
  const scored: [string, number][] = [];
  for (const candidate of ids) {
    const lower = candidate.toLowerCase();
    if (candidate === id) continue;
    const distance = editDistance(wanted, lower, limit);
    if (distance <= limit) scored.push([candidate, distance]);
    else if (wanted.length >= 3 && lower.startsWith(wanted))
      scored.push([candidate, limit + 1]);
  }
  return scored
    .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, NEAR_MATCHES)
    .map(([c]) => c);
}

/** Levenshtein distance, or anything above `limit` once it is certain to exceed it. */
function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      best = Math.min(best, current[j]!);
    }
    if (best > limit) return limit + 1;
    previous = current;
  }
  return previous[b.length]!;
}

/** One entry of a merged index (`index/macros.xml`). */
type IndexEntry = {
  name: string;
  file: string;
  pattern?: RegExp;
  entry: NonNullable<Definition["entry"]>;
};

async function build(
  stack: Stack,
  kinds: readonly IdKind[],
  scope: string[],
  requestedLanguages: string[] | undefined,
  judged: readonly string[],
): Promise<LazyIdIndex> {
  const text = kinds.find((k) => "perLanguage" in k.definition);
  const plain = kinds.filter(
    (k) => !("index" in k.definition) && !("perLanguage" in k.definition),
  );
  const indexed = kinds.filter((k) => "index" in k.definition);

  // Every game path any layer touches, sorted; then the ones we read.
  const all = new Set<string>();
  for (const layer of stack.layers) {
    for (const source of layer.sources) {
      for (const file of await listSourceFiles(source))
        all.add(gamePathOf(stack, file));
    }
  }
  const languages = requestedLanguages ?? shippedLanguages(all);
  // Text files are read per language through rule 4, never as plain files.
  const inScope = (path: string) =>
    !path.startsWith("t/") && scope.some((s) => path.startsWith(`${s}/`));
  const defines = (path: string) =>
    plain.filter((k) => matchesGlob(path, k.definition.glob));
  const paths = [...all]
    .filter((p) => p.endsWith(".xml") && (inScope(p) || defines(p).length > 0))
    .sort();

  const definitions = new Map<string, Map<string, Definition[]>>(
    kinds.map((k) => [k.kind, new Map()]),
  );
  const references: Reference[] = [];
  // A file that isn't well-formed is skipped and listed: one broken file
  // elsewhere in the stack must not stop the whole index.
  const unparsed: UnparsedFile[] = [];
  const broken: BrokenFile[] = [];
  const skip = skipBrokenFile((file, error) => {
    const { at } = file;
    if (broken.some((b) => b.at.layer === at.layer && b.at.source === at.source && b.at.gamePath === at.gamePath)) return;
    broken.push(file);
    const notWellFormed = unparsedFile(error);
    if (notWellFormed) unparsed.push(notWellFormed);
  });
  const merge = async (gamePath: string) => {
    try {
      return (await mergeDocument(stack, gamePath, { judged })).doc;
    } catch (error) {
      skip(error);
      return "unparsed" as const;
    }
  };
  for (const gamePath of paths) {
    const doc = await merge(gamePath);
    if (doc === "unparsed") continue;
    if (!doc) continue;
    for (const row of defines(gamePath))
      collectDefinitions(doc, row, definitions.get(row.kind)!);
    if (inScope(gamePath))
      collectReferences(doc, gamePath, kinds, text !== undefined, references);
  }

  // Text: each language's merged text, read when first needed.
  const texts = new Map<string, Promise<TextDefinitions>>();
  const textOf = (language: string) => {
    let found = texts.get(language);
    if (!found) {
      // A broken text file is skipped alone: the rest of its language still defines ids.
      found = mergedTextWithOptions(stack, language, { judged, skipBroken: skip }).then((t) => textDefinitions(text!.kind, t));
      texts.set(language, found);
    }
    return found;
  };
  if (text && scope.includes("t")) {
    for (const language of languages)
      references.push(...(await textOf(language)).references);
  }

  // Index kinds: entries from the merged index; files read when first needed.
  const entries = new Map<string, IndexEntry[]>();
  for (const row of indexed)
    entries.set(row.kind, await readIndex(stack, row));
  const files = new Map<
    string,
    Promise<Map<string, Definition[]> | undefined | "unparsed">
  >();
  const fileDefinitions = (row: IdKind, file: string) => {
    const key = `${row.kind}\0${file}`;
    let found = files.get(key);
    if (!found) {
      found = merge(file).then((doc) => {
        if (doc === "unparsed") return doc;
        if (!doc) return undefined;
        const map = new Map<string, Definition[]>();
        collectDefinitions(doc, row, map);
        return map;
      });
      files.set(key, found);
    }
    return found;
  };

  // The entry a lookup of `id` picks: an exact entry; else the first glob whose file defines it,
  // the catch-all `*` last; else the first glob, for a broken definition. A catch-all whose file
  // lacks the id is never picked.
  const pickEntry = async (row: IdKind, id: string): Promise<IndexEntry | undefined> => {
    const list = entries.get(row.kind) ?? [];
    const key = idKey(row, id);
    const exact = list.find((e) => !e.pattern && idKey(row, e.name) === key);
    if (exact) return exact;
    const globs = list.filter((e) => e.pattern?.test(id));
    for (const e of [...globs.filter((g) => g.name !== "*"), ...globs.filter((g) => g.name === "*")]) {
      const defs = await fileDefinitions(row, e.file);
      if (defs instanceof Map && defs.has(key)) return e;
    }
    return globs.find((g) => g.name !== "*");
  };

  // The opened files (#106), in entry order, each with the first entry that opened it: a file is
  // opened when the entry a lookup picks names it, for a reference the index read or a definition
  // in a file some entry names. The game registers every id in a file it opens.
  type OpenedFile = { entry: IndexEntry; defs: Map<string, Definition[]> };
  const openedByKind = new Map<string, Promise<OpenedFile[]>>();
  const openedFiles = (row: IdKind) => {
    let found = openedByKind.get(row.kind);
    if (!found) {
      found = (async () => {
        const list = entries.get(row.kind) ?? [];
        const ids = new Set(references.filter((r) => r.kind === row.kind).map((r) => r.id));
        for (const file of new Set(list.map((e) => e.file))) {
          const defs = await fileDefinitions(row, file);
          for (const [first] of defs instanceof Map ? defs.values() : []) ids.add(first!.id);
        }
        const picked = new Set<IndexEntry>();
        for (const id of ids) {
          const e = await pickEntry(row, id);
          if (e) picked.add(e);
        }
        const files: OpenedFile[] = [];
        for (const e of list) {
          if (!picked.has(e) || files.some((f) => f.entry.file === e.file)) continue;
          const defs = await fileDefinitions(row, e.file);
          if (defs instanceof Map) files.push({ entry: e, defs });
        }
        return files;
      })();
      openedByKind.set(row.kind, found);
    }
    return found;
  };

  // An index kind's definitions of `id`: from the file its picked entry names, else from the first
  // opened file that defines it, else the picked entry's broken definition.
  const indexedDefinitions = async (row: IdKind, id: string): Promise<Definition[]> => {
    const key = idKey(row, id);
    const picked = await pickEntry(row, id);
    const defs = picked && (await fileDefinitions(row, picked.file));
    if (picked && defs instanceof Map && defs.has(key))
      return defs.get(key)!.map((d) => ({ ...d, entry: picked.entry }));
    const opened = (await openedFiles(row)).find((f) => f.defs.has(key));
    if (opened) return opened.defs.get(key)!.map((d) => ({ ...d, entry: opened.entry.entry }));
    if (!picked) return [];
    const broken = defs === "unparsed" ? "unparsed-file" : defs ? "not-in-file" : "missing-file";
    return [{ kind: row.kind, id, at: picked.entry.at, path: picked.entry.path, entry: picked.entry, broken }];
  };

  const idLists = new Map<string, Promise<string[]>>();
  const textLanguages = (language: string | undefined) =>
    language === undefined
      ? languages
      : languages.includes(language.padStart(3, "0"))
        ? [language.padStart(3, "0")]
        : [];
  return {
    unparsed,
    broken,
    kinds: kinds.map((k) => k.kind),
    scope,
    languages,
    references,
    async definitions(kind, id, language) {
      const row = kinds.find((k) => k.kind === kind);
      if (!row) return [];
      if ("index" in row.definition) return await indexedDefinitions(row, id);
      if ("perLanguage" in row.definition) {
        const found: Definition[] = [];
        for (const l of textLanguages(language))
          found.push(...((await textOf(l)).definitions.get(id) ?? []));
        return found;
      }
      return definitions.get(kind)?.get(idKey(row, id)) ?? [];
    },
    ids(kind, language) {
      const cacheKey = `${kind}\0${language ?? ""}`;
      let list = idLists.get(cacheKey);
      if (!list) {
        const row = kinds.find((k) => k.kind === kind);
        list = (async () => {
          if (!row) return [];
          if ("perLanguage" in row.definition) {
            const ids = new Map<string, [number, number]>();
            for (const l of textLanguages(language))
              for (const d of (await textOf(l)).winners)
                ids.set(textId(d.page, d.t), [d.page, d.t]);
            return [...ids]
              .sort(([, a], [, b]) => a[0] - b[0] || a[1] - b[1])
              .map(([id]) => id);
          }
          // Each list's first definition carries the id as the file spells it; the map key may be folded.
          if (!("index" in row.definition))
            return [...(definitions.get(kind)?.values() ?? [])].map((d) => d[0]!.id).sort();
          // By lookup key, so one id an exact entry and a glob name in different case is listed once,
          // spelled as its file defines it when a glob's file was read, else as the exact entry names it.
          const ids = new Map<string, string>();
          for (const e of entries.get(kind) ?? []) {
            if (!e.pattern) {
              if (!ids.has(idKey(row, e.name))) ids.set(idKey(row, e.name), e.name);
            } else {
              const defs = await fileDefinitions(row, e.file);
              // Each list's first definition carries the id as the file spells it; the map key may be folded.
              for (const [first] of defs instanceof Map ? defs.values() : [])
                if (e.pattern.test(first!.id)) ids.set(idKey(row, first!.id), first!.id);
            }
          }
          // Every macro an opened file defines, those no entry matches included.
          for (const { defs } of await openedFiles(row))
            for (const [key, [first]] of defs) if (!ids.has(key)) ids.set(key, first!.id);
          return [...ids.values()].sort();
        })();
        idLists.set(cacheKey, list);
      }
      return list;
    },
  };
}

/**
 * The entries of an index kind's merged index file: `<entry name value>`
 * children of its root, value made a game path. A glob entry matches as {@link idKey} does.
 */
async function readIndex(
  stack: Stack,
  row: IdKind,
): Promise<IndexEntry[]> {
  const { doc } = await mergeDocument(stack, row.definition.index!);
  const entries: IndexEntry[] = [];
  walk(doc, (el, path) => {
    if (el.parentNode !== doc?.documentElement || el.tagName !== "entry")
      return;
    const name = el.getAttribute("name");
    const value = el.getAttribute("value");
    if (name === null || value === null) return;
    let file = toGamePath(value);
    if (!file.endsWith(".xml")) file += ".xml";
    const isGlob = /[*?]/.test(name);
    entries.push({
      name,
      file,
      ...(isGlob ? { pattern: globPattern(row, name) } : {}),
      entry: { at: { ...el.at }, path, name, value },
    });
  });
  return entries;
}

function globPattern(row: IdKind, glob: string): RegExp {
  const source = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replaceAll("*", ".*")
    .replaceAll("?", ".");
  return new RegExp(`^${source}$`, row.ignoreCase ? "i" : "");
}

/** Adds the definitions a row finds in one merged file, in document order, keyed by {@link idKey}. */
function collectDefinitions(
  doc: XDocument,
  row: IdKind,
  into: Map<string, Definition[]>,
): void {
  const { elements, key, depth } = row.definition;
  const script =
    doc.documentElement?.tagName === "mdscript"
      ? doc.documentElement.getAttribute("name")
      : null;
  walk(doc, (el, path, level) => {
    if (!(elements as readonly string[]).includes(el.tagName)) return;
    if (
      depth === "root"
        ? level !== 0
        : depth === "child"
          ? level !== 1
          : level === 0
    )
      return;
    const name = el.getAttribute(key);
    if (name === null || name === "") return;
    let id = name;
    if ("qualified" in row.definition) {
      if (script === null) return;
      id = `${script}.${name}`;
    }
    const lookup = idKey(row, id);
    const list = into.get(lookup) ?? [];
    list.push({ kind: row.kind, id, at: { ...el.at }, path });
    into.set(lookup, list);
  });
}

/** Adds every reference of the requested kinds in one merged file. */
function collectReferences(
  doc: XDocument,
  gamePath: string,
  kinds: readonly IdKind[],
  text: boolean,
  into: Reference[],
): void {
  const expressions = matchesGlob(gamePath, EXPRESSION_FILES);
  const shapes = kinds.flatMap((row) =>
    row.attributes
      .filter((s) => matchesGlob(gamePath, s.in))
      .map((shape) => ({ row, shape })),
  );
  const prefixes = new Map<string, IdKind>();
  if (expressions)
    for (const row of kinds) for (const p of row.prefixes) prefixes.set(p, row);
  const script =
    doc.documentElement?.tagName === "mdscript"
      ? doc.documentElement.getAttribute("name")
      : null;

  walk(doc, (el, path) => {
    for (const attr of el.attributes) {
      const add = (row: IdKind, id: string, via: Reference["via"]) => {
        if (id === "" || (row.notReferences as readonly string[]).includes(id))
          return;
        into.push({
          kind: row.kind,
          id,
          at: { ...el.at },
          path,
          attribute: attr.name,
          value: attr.value,
          via,
        });
      };
      for (const { row, shape } of shapes) {
        if (
          shape.attribute !== attr.name ||
          (shape.elements && !shape.elements.includes(el.tagName))
        )
          continue;
        for (const id of attributeIds(attr.value, shape.form, script))
          add(row, id, "attribute");
      }
      if (expressions && prefixes.size > 0 && attr.name !== "comment") {
        for (const [prefix, id] of expressionTokens(attr.value)) {
          const row = prefixes.get(prefix);
          if (row) add(row, id, "expression");
        }
      }
      if (text && attr.name !== "comment") {
        for (const { id, form, whole } of literalTextIds(attr.value)) {
          into.push({
            kind: "text",
            id,
            at: { ...el.at },
            path,
            attribute: attr.name,
            value: attr.value,
            via: form === "pair" && whole ? "attribute" : "expression",
          });
        }
      }
    }
    if (text) collectTextReferences(el, path, into);
  });
}

const INTEGER = /^\s*\d+\s*$/;

/** The text references of one element outside its attribute values: `page=` + `line=`, and its own text. */
function collectTextReferences(
  el: XElement,
  path: string,
  into: Reference[],
): void {
  const page = el.getAttribute("page");
  const line = el.getAttribute("line");
  // A `line=` without `page=` takes its page from the actor: not literal.
  if (page !== null && line !== null && INTEGER.test(page) && INTEGER.test(line)) {
    into.push({
      kind: "text",
      id: textId(page.trim(), line.trim()),
      at: { ...el.at },
      path,
      attribute: "line",
      value: line,
      via: "attribute",
    });
  }
  let own = "";
  for (let c = el.firstChild; c; c = c.nextSibling)
    if (c instanceof XCharData && (c.nodeType === TEXT || c.nodeType === CDATA))
      own += c.data;
  for (const { id } of literalTextIds(own)) {
    into.push({
      kind: "text",
      id,
      at: { ...el.at },
      path,
      value: own,
      via: "text",
    });
  }
}

/** The languages the stack ships a language file for, plus English when a layer ships the neutral file. */
function shippedLanguages(paths: Set<string>): string[] {
  const languages = new Set<string>();
  for (const path of paths) {
    const language = languageFileLanguage(toGamePath(path));
    if (language !== undefined && language.length <= 3)
      languages.add(language.padStart(3, "0"));
  }
  if (paths.has("t/0001.xml")) languages.add("044");
  return [...languages].sort();
}

/** One language's text definitions (winner first, then earlier writes) and its text entries' nested refs. */
type TextDefinitions = {
  winners: MergedText["entries"];
  definitions: Map<string, Definition[]>;
  references: Reference[];
};

function textDefinitions(kind: IdKindName, text: MergedText): TextDefinitions {
  const { language } = text;
  const located = (e: MergedText["entries"][number]) => ({
    kind,
    id: textId(e.page, e.t),
    at: { ...e.at },
    path: `/language/page[@id='${e.page}']/t[@id='${e.t}']`,
  });
  const definitions = new Map<string, Definition[]>();
  for (const e of text.entries) {
    const d = located(e);
    definitions.set(d.id, [{ ...d, language }]);
  }
  for (const e of text.overwritten) {
    const d = located(e);
    definitions.get(d.id)!.push({ ...d, language });
  }
  const references: Reference[] = [];
  for (const e of text.entries) {
    const { at, path } = located(e);
    for (const id of nestedTextIds(e.text, e.page))
      references.push({
        kind,
        id,
        at: { ...at },
        path,
        value: e.text,
        via: "text",
        language,
      });
  }
  return { winners: text.entries, definitions, references };
}

const IDENTIFIER = /^[A-Za-z_]\w*$/;

/** The ids an attribute value names in one reference form. */
function attributeIds(
  value: string,
  form: IdKind["attributes"][number]["form"],
  script: string | null,
): string[] {
  const trimmed = value.trim();
  switch (form) {
    case "id":
      return /^[\w.-]+$/.test(trimmed) ? [trimmed] : [];
    case "list":
      return trimmed
        .replace(/^\[(.*)\]$/s, "$1")
        .split(/[\s,]+/)
        .filter((item) => /^[\w.-]+$/.test(item));
    case "literal": {
      const m = /^'([^'{}$]+)'$/.exec(trimmed);
      return m ? [m[1]!] : [];
    }
    case "local-cue":
      return script !== null && IDENTIFIER.test(trimmed)
        ? [`${script}.${trimmed}`]
        : [];
  }
}

/**
 * The literal `prefix.id` tokens of an expression: `faction.argon` gives
 * `["faction", "argon"]`, `md.Script.Cue` gives `["md", "Script.Cue"]`.
 * String literals are skipped, as are property access (`$ship.macro`), a
 * trailing property (`ware.x.name` still names `x`) aside, and ids built from
 * variables (`macro.{$x}`, `macro.ship_{$x}`).
 */
export function expressionTokens(
  expression: string,
): [prefix: string, id: string][] {
  const tokens: [string, string][] = [];
  let i = 0;
  while (i < expression.length) {
    const ch = expression[i]!;
    if (ch === "'") {
      const end = expression.indexOf("'", i + 1);
      i = end === -1 ? expression.length : end + 1;
      continue;
    }
    if (!/[\w]/.test(ch)) {
      i++;
      continue;
    }
    // A chain of word segments joined by dots; a segment followed by `{` is spliced from a variable.
    const start = i;
    const segments: { word: string; spliced: boolean }[] = [];
    for (;;) {
      const word = /^\w*/.exec(expression.slice(i))![0];
      i += word.length;
      segments.push({ word, spliced: word === "" || expression[i] === "{" });
      if (expression[i] !== "." || word === "") break;
      i++;
    }
    while (i < expression.length && /[\w.{}$@]/.test(expression[i]!)) i++;
    const before = expression[start - 1];
    if (before !== undefined && /[\w.$@]/.test(before)) continue;
    const [prefix, ...rest] = segments;
    const need = prefix!.word === "md" ? 2 : 1;
    const id = rest.slice(0, need);
    if (
      id.length < need ||
      id.some((s) => s.spliced || !IDENTIFIER.test(s.word))
    )
      continue;
    tokens.push([prefix!.word, id.map((s) => s.word).join(".")]);
  }
  return tokens;
}

/** Visits every element in document order with its XPath (`[n]` only among same-named siblings) and depth (root 0). */
function walk(
  doc: XDocument | undefined,
  visit: (el: XElement, path: string, level: number) => void,
): void {
  if (!doc) return;
  const children = (
    parent: XDocument | XElement,
    prefix: string,
    level: number,
  ) => {
    const counts = new Map<string, number>();
    for (let c = parent.firstChild; c; c = c.nextSibling) {
      if (c instanceof XElement)
        counts.set(c.tagName, (counts.get(c.tagName) ?? 0) + 1);
    }
    const seen = new Map<string, number>();
    for (let c = parent.firstChild; c; c = c.nextSibling) {
      if (!(c instanceof XElement)) continue;
      const n = (seen.get(c.tagName) ?? 0) + 1;
      seen.set(c.tagName, n);
      const path = `${prefix}/${c.tagName}${counts.get(c.tagName)! > 1 ? `[${n}]` : ""}`;
      visit(c, path, level);
      children(c, path, level + 1);
    }
  };
  children(doc, "", 0);
}
