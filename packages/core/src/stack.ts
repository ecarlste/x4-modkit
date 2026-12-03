import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { isNotFound } from "./catalog.ts";
import { ModkitError } from "./errors.ts";
import { discoverSources, type Source } from "./sources.ts";

/** A dependency named in a layer's `content.xml`. */
export type LayerDependency = { id: string; optional: boolean };

/**
 * One source of game files in load order. Vanilla, DLC, total conversions and
 * the mod under development share this shape and differ only in their sources.
 */
export type Layer = {
  /** The content id; `"vanilla"` for the base game. */
  id: string;
  version: string;
  dependencies: LayerDependency[];
  folder: string;
  /** Lowest first. */
  sources: Source[];
};

/** The content id of the base game's layer. */
export const VANILLA_ID = "vanilla";

export type ResolveStackOptions = {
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
  /** Whether every step of the order is backed by in-game evidence. */
  orderVerified: boolean;
  preferLooseFiles: boolean;
};

/**
 * Builds the layer stack the game would load from `installPath`, up to `top`
 * (a layer folder or content id; default vanilla). Only vanilla (`"vanilla"`
 * or the install folder) is supported as `top` so far: the stack is then
 * vanilla alone.
 */
export async function resolveStack(
  installPath: string,
  topArg: string = VANILLA_ID,
  options: ResolveStackOptions = {},
): Promise<Stack> {
  const isVanilla = topArg === VANILLA_ID || resolve(topArg) === resolve(installPath);
  if (!isVanilla) throw new Error(`resolveStack: a top layer other than "${VANILLA_ID}" is not supported yet`);
  const top = VANILLA_ID;
  const preferLooseFiles = options.preferLooseFiles ?? false;
  const sources = await discoverSources(installPath, { vanilla: true, preferLooseFiles });
  const gameVersion = await readGameVersion(installPath);
  const vanilla: Layer = { id: VANILLA_ID, version: gameVersion, dependencies: [], folder: installPath, sources };
  return { install: installPath, top, gameVersion, layers: [vanilla], orderVerified: true, preferLooseFiles };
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
    return (await readFile(path, "utf8")).trim();
  } catch (error) {
    if (!isNotFound(error)) throw error;
    throw new ModkitError("install-missing-catalog", { path }, `${path} is missing`, { cause: error });
  }
}
