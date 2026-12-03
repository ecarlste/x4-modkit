/**
 * The definition side of the id-kind table, held as data: where each
 * first-wins kind is defined (a game-path glob), and the root-child element
 * and attribute that key a definition. Rule 3 uses it to mark the losing
 * copies `shadowed`. The reference side and the remaining kinds (MD script
 * and cue, text) come with the id index.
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

export const DEFINITIONS = [
  { kind: "macro", glob: "assets/**/*.xml", element: "macro", key: "name" },
  { kind: "component", glob: "assets/**/*.xml", element: "component", key: "name" },
  { kind: "ware", glob: "libraries/wares.xml", element: "ware", key: "id" },
  { kind: "faction", glob: "libraries/factions.xml", element: "faction", key: "id" },
  { kind: "loadout", glob: "libraries/loadouts.xml", element: "loadout", key: "id" },
  { kind: "job", glob: "libraries/jobs.xml", element: "job", key: "id" },
  { kind: "aiscript", glob: "aiscripts/*.xml", element: "aiscript", key: "name", root: true },
] as const satisfies readonly DefinitionRow[];
