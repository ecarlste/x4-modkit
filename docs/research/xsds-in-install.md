# XSDs in the install

Research for [#6](https://github.com/ecarlste/x4-modkit/issues/6), on the map [#1](https://github.com/ecarlste/x4-modkit/issues/1).

**Question:** can `schema(element, parent_path)` be answered from the schema files that ship with X4?

**Answer:** yes. The real schemas ship in the base game's `08.cat`, under `libraries/`. They are plain, single-namespace XSD 1.0 with no substitution groups and no `xs:any` (except in `diff.xsd`). DLC schemas are stub files that only include the base ones, and SWI ships no schemas. Core needs a small resolver that handles about seven XSD constructs. It must work from the parent path, not the element name alone, because some names are declared more than once with different content (`set_value` is both a condition and an action).

## Sources

The primary sources are the X4 8.00 install at `/mnt/e/SteamLibrary/steamapps/common/X4 Foundations - 8.00` (the `X4_INSTALL_DIR` in ship-builder's `.env`, and the `X4_PATH` in bounty-hunter's `test.config` and pirates-life's `deploy.config`), its unpacked copy at `E:\x4-dev\reference\x4-8.00` (`X4_UNPACKED`), and an unpacked 9.00 at `E:\x4-dev\reference\x4-9.00`. I read the catalogs directly: a `.cat` line is `path size mtime md5`, and each file's offset in the `.dat` is the running total of the sizes before it. The extracted schemas were analysed in a scratch folder outside this repo. No game files are committed here.

## 1. Where the schemas live

### Base game (8.00)

All XSDs are in **`08.cat`** (plus two UI ones in `06.cat`):

| Path in the VFS | Size (bytes) | What it is |
|---|---|---|
| `libraries/md.xsd` | 191,585 | MD schema. It `xs:include`s `common.xsd` |
| `libraries/aiscripts.xsd` | 154,244 | AI script schema. It `xs:include`s `common.xsd` |
| `libraries/common.xsd` | 1,647,108 | Shared types, plus the `commonactions` (884 elements) and `commonconditions_event` (379) / `commonconditions_nonevent` (27) groups |
| `libraries/diff.xsd` | 4,740 | The `<diff>` patch format (`add` / `replace` / `remove`) |
| `md/md.xsd` | 202 | Stub: `<xs:include schemaLocation="../libraries/md.xsd"/>` |
| `aiscripts/aiscripts.xsd` | 209 | Stub: includes `../libraries/aiscripts.xsd` |
| `libraries/*.xsd` (about 30 more) | | One per library file, for example `gamestarts.xsd`, `parameters.xsd`, `libraries.xsd` (which includes `common.xsd`), `factions.xsd`, `diplomacy.xsd`, `unlocks.xsd` |
| `cutscenes/cutscenes.xsd` | 105,103 | |
| `ui/core/addon.xsd`, `ui/core/coreaddon.xsd` (`06.cat`) | | |

The stubs exist because vanilla scripts point at a schema next to themselves. 221 vanilla `md/*.xml` files carry `xsi:noNamespaceSchemaLocation="md.xsd"`, and 175 `aiscripts/*.xml` files carry `"aiscripts.xsd"`. There is **no `md/diff.xsd` in base 8.00**. The only `diff.xsd` is in `libraries/`.

### DLC

Every `ego_dlc_*` ships XSDs only in `ext_03.cat`, and every one is a **213–228 byte stub** that includes the base file through `../../../libraries/…` (iso-8859-1 encoded, while the base files are utf-8). Examples are `md/md.xsd`, `md/diff.xsd`, `libraries/diff.xsd`, `libraries/libraries.xsd`, `libraries/region_definitions.xsd` and `cutscenes/cutscenes.xsd`. Which stubs exist varies slightly by DLC: `ego_dlc_mini_02` and `ego_dlc_timelines` have no `md/diff.xsd`. **No DLC extends or overrides a schema.** The base `common.xsd` / `md.xsd` already declare every DLC action, condition and event.

### SWI and other mods

`starwarsmod_m1` (all `ext_*` and `subst_*` catalogs), `starwars_rsp` and `sn_mod_support_apis` ship **no `.xsd`**. (The ten `xsd` hits in SWI's `ext_01.cat` are `l_xsdock_hatch-*.xmf` model files.) So the effective schema for the test layer stack is just base `libraries/*.xsd`. In a layer-stack view, the right rule is to resolve `libraries/<x>.xsd` from the base layer and follow `xs:include` relative to the including file.

### Version drift

`md.xsd`, `common.xsd` and `aiscripts.xsd` all differ between 8.00 and the unpacked 9.00 (different md5s), while `diff.xsd` is identical. The schema is versioned with the game, so core must read it from the install at runtime, and a version-compare hook (map "Not yet specified") could diff the schemas themselves.

## 2. How the schemas express "what may go here"

Construct counts (from parsing the 8.00 files):

| | `md.xsd` | `aiscripts.xsd` | `common.xsd` | `diff.xsd` |
|---|---|---|---|---|
| global `xs:element` (roots) | 1 (`mdscript`) | 1 (`aiscript`) | 0 | 1 (`diff`) |
| named `xs:group` | 10 | 9 | 15 | 0 |
| `group ref` + `attributeGroup ref` | ~200 | ~100 | ~1,600 | 0 |
| named `complexType` / `simpleType` | 19 / 10 | 22 / 13 | 70 / 248 | 3 / 5 |
| `complexContent/extension` | 0 | 7 | 66 | 0 (2 `restriction` of `xs:anyType`) |
| `xs:documentation` | 524 | 381 | 4,173 | 4 |
| `substitutionGroup`, `abstract`, `element ref`, `import`, `redefine` | none | none | none | none |
| `xs:any` | none | none | none | 2 (`processContents="lax"`, in `add` / `replace`) |

The content model works like this:

- **Children come from named groups of local elements.** For example, MD's `actions` group is a choice of `do_all`, `do_if`, `do_while` … plus `<xs:group ref="commonactions"/>` and `<xs:group ref="specificactions"/>` (120 MD-only actions). `conditions` = `conditions_single_event` (→ `commonconditions_event` + `specificconditions_event`) | `check_all` | `check_any` | `conditions_single_nonevent`. Groups nest several levels deep and are recursive (`doif`'s type refs `actions`).
- **Attributes come mostly from `attributeGroup` refs.** For example, `doif` = `group ref="actions"` + `attributeGroup ref="action"` + `attributeGroup ref="conditionalaction"`. Attribute values are typed with `simpleType`s built from `enumeration`, `union` (for example `booleanexpression` = `boolean | expression`), `list` and `pattern`.
- **Inheritance** shows up only as `complexContent/extension` (aiscripts' `interrupt_handler`, `matchbase`, and common's `matchtrade`, `rangefilter`, …).
- **Identity constraints** (`xs:key`, `keyref`) exist but don't affect "what may go here".
- **Names are not globally unique.** In `common.xsd`, 18 names have more than one declaration (`select` ×5, `debug_text` and `set_value` once as a condition and once as an action). `aiscripts.xsd` has 5 such names (`actions` ×4). `md.xsd` has 2. A name-only lookup (what headhunter does) is ambiguous. `schema(element, parent_path)` has to walk from the root element down the path.
- **Docs ship inline:** nearly every element and attribute has `xs:documentation`, so `schema()` can return a description for free.

### `diff.xsd` is the exception

`diff.xsd` starts with an **internal DTD subset** that defines entities (`&ncname;`, `&step;`, `&path;` …) used inside `xs:pattern` regexes for the `sel` / `if` XPath subset. Its `add` and `replace` content is `xs:any processContents="lax"`. So under `<diff><add sel="…">`, "what may go here" isn't in `diff.xsd` at all. It depends on the *target* document's schema at the `sel` location: switch to `md.xsd` / `aiscripts.xsd` / `<library>.xsd` and resolve from the node that `sel` selects. The parser also has to expand internal DTD entities. .NET needs `DtdProcessing.Parse` for this (see bounty-hunter below). Whether `@xmldom/xmldom` or `saxes` expand internal entity declarations is unverified and worth checking.

### How much XSD core must resolve

To answer "what children and attributes may go under this path, with docs", core needs to handle:

1. `xs:include` (relative `schemaLocation`, one level from the stubs and one from `md.xsd` / `aiscripts.xsd` to `common.xsd`)
2. global `xs:element` as roots, and local `xs:element name=… type=…` or with an anonymous `complexType`
3. named `xs:group` + `group ref`, through `sequence` / `choice` / `all`, recursively, with `minOccurs` / `maxOccurs`
4. named `xs:attributeGroup` + `attributeGroup ref`, plus `xs:attribute` (`use`, `type`)
5. `complexContent/extension` (merge the base's particles and attributes) and `restriction` of `xs:anyType`
6. `simpleType` `restriction` / `enumeration` / `union` / `list` / `pattern`, only to describe attribute value types and enum values
7. `xs:annotation/xs:documentation`
8. For diffs: `xs:any lax` → delegate to the target file's schema at the `sel` node, and the DTD entities in `diff.xsd`

That is a few hundred lines on top of a DOM parser. It is not a full XSD validator. Full validation (occurrence counts, order inside `sequence`, pattern facets) is a separate, optional job that an off-the-shelf validator can do, and does not need to come from core's resolver.

## 3. What the source repos already do

- **headhunter** `tools/offline-check/check.mjs` `xsdElementNames(xsdDir)` regex-scans `md.xsd` + `common.xsd` for `<xs:element name="…">` into a flat `Set`. `checkOwnMd` then flags any tag in the extension's own `md/*.xml` that isn't in the set ("not an element in X4's md.xsd or common.xsd"). This catches typos only: there is no parent context, no attributes and no diffs. The schema folder is `X4_XSD_PATH`, default `/mnt/e/x4-dev/reference/x4-8.00/base/libraries` (`paths.mjs`), so it needs an unpacked folder.
- **bounty-hunter** `tools/validate-xml.ps1` does full validation with .NET `XmlSchemaSet` (Windows PowerShell): `md/*.xml` against `md.xsd` (or `diff.xsd` if the root is `<diff>`), `aiscripts/*.xml` against `aiscripts.xsd`, `extensions/*/md/*.xml` and `libraries/*.xml` against `diff.xsd`. It also re-wraps the `<gamestart>`s added by a `gamestarts.xml` diff in a `<gamestarts>` root and validates them against `gamestarts.xsd`, which hand-solves the `xs:any lax` problem for one library. It sets `DtdProcessing.Parse` because of `diff.xsd`'s DTD, and reports warnings only on the root line, because the lax content of a diff otherwise produces "no schema information" warnings. The schema folder is `X4_UNPACKED/libraries`. It runs from `make` through WSL → PowerShell, on three extension folders.
- **ship-builder** and **pirates-life** don't use the XSDs. (pirates-life docs mention them, but `tools/check-diff-patches.ts` checks diffs against unpacked game XML, not schemas.)

Both existing tools read XSDs from an **unpacked** folder. Neither reads them from the catalogs, but core can, because the XSDs are ordinary catalog entries in `08.cat`.

## Implications for the map

- `schema(element, parent_path)` is answerable from the install alone. There's no need for Egosoft's (unshipped) docs or a hand-written schema.
- For the test stack, the schema layer is just base `08.cat`. DLC stubs and SWI add nothing. Core should still resolve `xs:include` through the layer VFS so that a mod that ships its own XSD would work.
- Schema-aware validation of diff *content* needs the target-schema switch, so it pairs naturally with core's merge and XPath machinery (#12's `schema` tool could take a diff path and resolve through `sel`).
- Replacing bounty-hunter's .NET validator in Node would need an XSD validator library, or core's resolver plus a light occurrence and order check. That is an open choice and should not be assumed.
