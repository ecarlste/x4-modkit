import { readdir, readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { isMissing, isNotFound } from "./catalog.ts";
import { CONTENT_XML, parseContentXml } from "./content-xml.ts";
import { isModkitError, ModkitError } from "./errors.ts";
import { retryRefused } from "./refused.ts";
import { discoverSources, listSourceFiles, type Source } from "./sources.ts";

/** A dependency named in a layer's `content.xml`. */
export type LayerDependency = { id: string; optional: boolean };

/** A file a layer ships at a path the game never reads from that layer. */
export type UnreadFile = { source: string; gamePath: string };

/**
 * One source of game files in load order. Vanilla, DLC, total conversions and
 * the mod under development share this shape and differ only in their sources.
 */
export type Layer = {
  /** The content id; `"vanilla"` for the base game. */
  id: string;
  version: string;
  /** Every content-id dependency its `content.xml` declares, installed or not. */
  dependencies: LayerDependency[];
  folder: string;
  /** Lowest first. */
  sources: Source[];
  /**
   * Files the game never reads from this layer, marked at stack time: an
   * extension's `ui/addons/<addon>/ui.xml`, and any file in a subfolder of
   * `md/`, `libraries/` or `t/`. Merges and checks never parse them.
   */
  unread: UnreadFile[];
};

/** The content id of the base game's layer. */
export const VANILLA_ID = "vanilla";

export type ResolveStackOptions = {
  /** Peers to add beside `top`: layer folders or content ids. Their dependencies come too. */
  extraLayers?: string[];
  /** Content ids to leave out, with any dependency only they bring in. Never removes vanilla or `top`. */
  disabled?: string[];
  /**
   * An explicit load order: every non-vanilla layer's content id, lowest
   * first (a leading `"vanilla"` is allowed). It must respect dependencies.
   */
  order?: string[];
  /** Mirrors `-prefersinglefiles`: loose files go on top of each layer's catalogs. */
  preferLooseFiles?: boolean;
};

/** An ordered list of layers, lowest first, as the game would load them. */
export type Stack = {
  install: string;
  /** The content id of the top layer the stack was built up from. */
  top: string;
  /** From `version.dat`, as written there (e.g. `"800"`). */
  gameVersion: string;
  layers: Layer[];
  /**
   * Whether every step of the order is backed by in-game evidence: false when
   * the order is not the game's own (an `order` was forced), or when it
   * depends on comparing folder names case-insensitively (inferred).
   */
  orderVerified: boolean;
  preferLooseFiles: boolean;
};

/** A layer found on disk. `parseError`: its `content.xml` isn't well-formed, which fails only a stack that needs it. */
type Candidate = { id: string; version: string; dependencies: LayerDependency[]; folder: string; parseError?: ModkitError };

/**
 * Builds the layer stack the game would load from `installPath`, up to `top`
 * (a layer folder or content id; default vanilla): vanilla plus every layer
 * `top` depends on through `content.xml`, transitively. Optional dependencies
 * come in only when installed. Dependencies load first, peers by folder name.
 * Never reads the profile's `content.xml`. Throws `stack-missing-dependency`,
 * `stack-dependency-cycle` and `stack-invalid-order`.
 */
export async function resolveStack(
  installPath: string,
  topArg: string = VANILLA_ID,
  options: ResolveStackOptions = {},
): Promise<Stack> {
  const preferLooseFiles = options.preferLooseFiles ?? false;
  const disabled = new Set(options.disabled ?? []);
  // Vanilla first, so that a folder that is no install fails as one.
  const vanillaSources = await discoverSources(installPath, { vanilla: true, preferLooseFiles });
  const gameVersion = await readGameVersion(installPath);
  const installed = await installedLayers(installPath);
  const top = await findLayer(installPath, installed, topArg);
  const extras: (Candidate | undefined)[] = [];
  for (const arg of options.extraLayers ?? []) extras.push(await findLayer(installPath, installed, arg));
  const roots = [top, ...extras.filter((c) => c === undefined || !disabled.has(c.id))].filter(
    (c): c is Candidate => c !== undefined,
  );

  const chosen = collect(roots, installed, disabled);
  const broken = chosen.find((c) => c.parseError !== undefined);
  if (broken) throw broken.parseError;
  const { layers: final, orderVerified } = orderLayers(chosen, options.order);

  const vanilla: Layer = {
    id: VANILLA_ID,
    version: gameVersion,
    dependencies: [],
    folder: installPath,
    sources: vanillaSources,
    unread: [],
  };
  const layers = [vanilla];
  for (const c of final) {
    const sources = await discoverSources(c.folder, { vanilla: false, preferLooseFiles });
    layers.push({ ...c, sources, unread: await findUnread(sources) });
  }
  return { install: installPath, top: top?.id ?? VANILLA_ID, gameVersion, layers, orderVerified, preferLooseFiles };
}

/**
 * The reordered stacks kept per stack, so that a check repeated on a cached
 * stack (each page of an MCP result) reuses the id indexes cached on them. Only
 * the first few orders are kept: an index of a big install takes a lot of memory.
 */
const reordered = new WeakMap<Stack, Map<string, Stack>>();
const KEPT_ORDERS = 8;

/**
 * The stack `resolveStack` would give for the same layers in another `order`,
 * without reading the install again: its layers are the same objects, so what
 * was read and cached for one order serves them all. Throws
 * `stack-invalid-order`. Internal.
 */
export function reorderStack(stack: Stack, order: string[]): Stack {
  let kept = reordered.get(stack);
  if (!kept) reordered.set(stack, (kept = new Map()));
  const key = order.join("\u0000");
  const known = kept.get(key);
  if (known) return known;
  const [vanilla, ...extensions] = stack.layers as [Layer, ...Layer[]];
  const { layers, orderVerified } = orderLayers(extensions, order);
  const result: Stack = { ...stack, layers: [vanilla, ...layers], orderVerified };
  if (kept.size < KEPT_ORDERS) kept.set(key, result);
  return result;
}

/**
 * Lists every load order the stack's dependencies allow, as content ids lowest
 * first, starting with the game's own order (peers by folder name). Stops at
 * `cap` orders; `truncated` says whether more exist.
 */
export function allowedOrders(stack: Stack, cap = 100): { orders: string[][]; truncated: boolean } {
  const layers = stack.layers.filter((l) => l.id !== VANILLA_ID).sort(byFolderIgnoringCase);
  const ids = new Set(layers.map((l) => l.id));
  const placed = new Set<string>();
  const orders: string[][] = [];
  let truncated = false;
  const walk = (prefix: string[]) => {
    if (truncated) return;
    if (prefix.length === layers.length) {
      if (orders.length >= cap) truncated = true;
      else orders.push([VANILLA_ID, ...prefix]);
      return;
    }
    for (const layer of layers) {
      if (placed.has(layer.id)) continue;
      if (layer.dependencies.some((d) => ids.has(d.id) && !placed.has(d.id))) continue;
      placed.add(layer.id);
      walk([...prefix, layer.id]);
      placed.delete(layer.id);
    }
  };
  walk([]);
  return { orders, truncated };
}

/** Every extension under `<install>/extensions` with a `content.xml`, by content id (the first by folder name wins). */
async function installedLayers(installPath: string): Promise<Map<string, Candidate>> {
  const root = join(installPath, "extensions");
  let entries;
  try {
    entries = await retryRefused(() => readdir(root, { withFileTypes: true }));
  } catch (error) {
    if (isNotFound(error)) return new Map();
    throw error;
  }
  const candidates = await Promise.all(entries.filter((e) => e.isDirectory()).map((e) => readLayer(join(root, e.name))));
  const found = new Map<string, Candidate>();
  for (const c of candidates.filter((c): c is Candidate => c !== undefined).sort(byFolderIgnoringCase)) {
    if (!found.has(c.id)) found.set(c.id, c);
  }
  return found;
}

/** Reads a layer folder's `content.xml`, or `undefined` when there is none. */
async function readLayer(folder: string): Promise<Candidate | undefined> {
  let bytes;
  try {
    bytes = await retryRefused(() => readFile(join(folder, CONTENT_XML)));
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
  try {
    const info = parseContentXml(bytes, { layer: basename(folder), source: "loose", gamePath: CONTENT_XML });
    return { id: info.id ?? basename(folder), version: info.version, dependencies: info.dependencies, folder };
  } catch (error) {
    if (!isModkitError(error, "install-xml-parse")) throw error;
    return { id: basename(folder), version: "", dependencies: [], folder, parseError: error };
  }
}

/**
 * Finds the layer a `top` or `extraLayers` argument names: vanilla (as
 * `undefined`), a layer folder with a `content.xml`, or an installed content
 * id. A folder takes the place of an installed layer with the same content id.
 */
async function findLayer(
  installPath: string,
  installed: Map<string, Candidate>,
  arg: string,
): Promise<Candidate | undefined> {
  if (arg === VANILLA_ID || resolve(arg) === resolve(installPath)) return undefined;
  const folder = await readLayer(resolve(arg));
  if (folder !== undefined) {
    installed.set(folder.id, folder);
    return folder;
  }
  const byId = installed.get(arg);
  if (byId === undefined) {
    throw new ModkitError(
      "stack-missing-dependency",
      { dependency: arg, requiredBy: null },
      `${arg} is neither a layer folder with a content.xml nor an installed content id`,
    );
  }
  return byId;
}

/** Follows dependencies from the roots. Installed optional ones come in; missing optional ones are skipped. */
function collect(roots: Candidate[], installed: Map<string, Candidate>, disabled: Set<string>): Candidate[] {
  const done = new Map<string, Candidate>();
  const path: string[] = [];
  const visit = (layer: Candidate) => {
    const loop = path.indexOf(layer.id);
    if (loop !== -1) {
      const cycle = [...path.slice(loop), layer.id];
      throw new ModkitError("stack-dependency-cycle", { cycle }, `Dependency cycle: ${cycle.join(" -> ")}`);
    }
    if (done.has(layer.id)) return;
    path.push(layer.id);
    for (const dep of layer.dependencies) {
      if (disabled.has(dep.id)) continue;
      const target = installed.get(dep.id);
      if (target !== undefined) visit(target);
      else if (!dep.optional) {
        throw new ModkitError(
          "stack-missing-dependency",
          { dependency: dep.id, requiredBy: layer.id },
          `${layer.id} depends on ${dep.id}, which is not installed`,
        );
      }
    }
    path.pop();
    done.set(layer.id, layer);
  };
  for (const root of roots) visit(root);
  return [...done.values()];
}

/** What putting layers in order looks at. */
type Orderable = Pick<Layer, "id" | "folder" | "dependencies">;

/** The non-vanilla layers in `order`, or in the game's own order without one, and whether that order is verified. */
function orderLayers<L extends Orderable>(layers: L[], order: string[] | undefined): { layers: L[]; orderVerified: boolean } {
  const gameOrder = defaultOrder(layers, byFolderIgnoringCase);
  const final = order === undefined ? gameOrder : explicitOrder(layers, order);
  return { layers: final, orderVerified: sameIds(gameOrder, defaultOrder(layers, byFolderExact)) && sameIds(final, gameOrder) };
}

/** Peers by folder name, ignoring case (inferred), then exactly. */
function byFolderIgnoringCase(a: { folder: string }, b: { folder: string }): number {
  return compare(basename(a.folder).toLowerCase(), basename(b.folder).toLowerCase()) || byFolderExact(a, b);
}

/** Peers by folder name, by UTF-16 code unit. */
function byFolderExact(a: { folder: string }, b: { folder: string }): number {
  return compare(basename(a.folder), basename(b.folder));
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Dependencies first; among the layers ready to load, the lowest folder name goes next. */
function defaultOrder<L extends Orderable>(layers: L[], byFolder: (a: L, b: L) => number): L[] {
  const ids = new Set(layers.map((l) => l.id));
  const placed = new Set<string>();
  const remaining = [...layers].sort(byFolder);
  const ordered: L[] = [];
  while (remaining.length > 0) {
    const next = remaining.findIndex((l) => l.dependencies.every((d) => !ids.has(d.id) || placed.has(d.id)));
    const [layer] = remaining.splice(next, 1) as [L];
    ordered.push(layer);
    placed.add(layer.id);
  }
  return ordered;
}

function explicitOrder<L extends Orderable>(layers: L[], order: string[]): L[] {
  const ids = order[0] === VANILLA_ID ? order.slice(1) : order;
  const byId = new Map(layers.map((l) => [l.id, l]));
  const invalid = (reason: string) =>
    new ModkitError(
      "stack-invalid-order",
      { order, layers: [VANILLA_ID, ...layers.map((l) => l.id)] },
      `Invalid order: ${reason}`,
    );
  if (ids.length !== layers.length || new Set(ids).size !== ids.length || !ids.every((id) => byId.has(id))) {
    throw invalid("it must name every layer in the stack exactly once");
  }
  const placed = new Set<string>();
  for (const id of ids) {
    const early = byId.get(id)!.dependencies.find((d) => byId.has(d.id) && !placed.has(d.id));
    if (early !== undefined) throw invalid(`${id} comes before its dependency ${early.id}`);
    placed.add(id);
  }
  return ids.map((id) => byId.get(id)!);
}

function sameIds(a: Orderable[], b: Orderable[]): boolean {
  return a.length === b.length && a.every((l, i) => l.id === b[i]!.id);
}

/**
 * The files the game never reads from an extension (*verified*): its
 * `ui/addons/<addon>/ui.xml`, and any file in a subfolder of `md/`,
 * `libraries/` or `t/`. A path under `extensions/<folder>/` (a file for
 * another extension) is judged by the same rules below that prefix, except
 * that text there (`extensions/<folder>/t/…`) is never read at all: each
 * extension's text comes only from its own `t/`.
 */
async function findUnread(sources: Source[]): Promise<UnreadFile[]> {
  const unread: UnreadFile[] = [];
  for (const source of sources) {
    for (const gamePath of await listSourceFiles(source)) {
      const local = gamePath.replace(/^extensions\/[^/]+\//, "");
      const forAnotherExtensionsText = /^extensions\/[^/]+\/t\//.test(gamePath);
      if (
        forAnotherExtensionsText ||
        /^(md|libraries|t)\/[^/]+\/./.test(local) ||
        /^ui\/addons\/[^/]+\/ui\.xml$/.test(local)
      ) {
        unread.push({ source: source.name, gamePath });
      }
    }
  }
  return unread;
}

/**
 * What every result repeats about the stack it used: each layer with its
 * source names (lowest first), the order of layer ids, and the game version.
 */
export type StackSummary = {
  install: string;
  top: string;
  gameVersion: string;
  order: string[];
  orderVerified: boolean;
  preferLooseFiles: boolean;
  layers: { id: string; version: string; folder: string; dependencies: LayerDependency[]; sources: string[] }[];
};

export function summarizeStack(stack: Stack): StackSummary {
  return {
    install: stack.install,
    top: stack.top,
    gameVersion: stack.gameVersion,
    order: stack.layers.map((l) => l.id),
    orderVerified: stack.orderVerified,
    preferLooseFiles: stack.preferLooseFiles,
    layers: stack.layers.map((l) => ({
      id: l.id,
      version: l.version,
      folder: l.folder,
      dependencies: l.dependencies,
      sources: l.sources.map((s) => s.name),
    })),
  };
}

/** The game version as `version.dat` writes it (`"800"` for 8.00). */
async function readGameVersion(installPath: string): Promise<string> {
  const path = join(installPath, "version.dat");
  try {
    return (await retryRefused(() => readFile(path, "utf8"))).trim();
  } catch (error) {
    if (!isNotFound(error)) throw error;
    throw new ModkitError("install-missing-catalog", { path }, `${path} is missing`, { cause: error });
  }
}
