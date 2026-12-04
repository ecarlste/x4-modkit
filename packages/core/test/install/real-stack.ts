/**
 * The stack under test in the real-install project: the install at `X4_PATH`
 * (through `resolveConfig`, so arguments, environment and `x4.env` all work)
 * with SW Interworlds on top and every installed DLC beside it, and every XML
 * file its extensions ship merged once. The project runs its files in one module graph (`isolate: false`), so
 * each file shares these promises instead of merging again.
 */
import { readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { listSourceFiles, mergedFile, resolveConfig, resolveStack, type Layer, type MergedFile, type OpOutcome, type Stack } from "x4-modkit";

/** The total conversion the facts and digests are about. Its content id. */
export const SWI_ID = "SW Interworlds";

/** The install, from `X4_PATH`. Throws with the places it looked when the key is missing. */
function installPath(): string {
  const config = resolveConfig(process.cwd());
  const install = config.keys.X4_PATH?.value;
  if (!install) {
    throw new Error(
      "The real-install tests need X4_PATH: the game folder of an X4 install with SW Interworlds. " +
        `Set it in the environment, or in one of: ${config.searched.join(", ")}. ` +
        "See x4.env.example.",
    );
  }
  return install;
}

/**
 * How the stack under test is resolved: SWI on top, with every installed DLC
 * (`ego_dlc_*`) as an extra layer. SWI depends on only some of the DLC, but a
 * player has all of them enabled, as the game log's launch does; a DLC left
 * out turns SWI's ops on its wares into no-matches the game never logs.
 */
export async function realStackOptions(): Promise<{ top: string; extraLayers: string[] }> {
  const folders = await readdir(join(installPath(), "extensions"), { withFileTypes: true });
  const dlc = folders.filter((d) => d.isDirectory() && d.name.startsWith("ego_dlc_")).map((d) => d.name).sort();
  return { top: SWI_ID, extraLayers: dlc };
}

let stackPromise: Promise<Stack> | undefined;

/** 8.00 + DLC + SWI: see {@link realStackOptions}. */
export function realStack(): Promise<Stack> {
  return (stackPromise ??= realStackOptions().then(({ top, extraLayers }) => resolveStack(installPath(), top, { extraLayers })));
}

/** The SWI layer of the stack. */
export async function swiLayer(): Promise<Layer> {
  return (await realStack()).layers.find((l) => l.id === SWI_ID)!;
}

/** The key of committed digests: the game and SWI versions, then each DLC's, since every installed DLC is in the stack. */
export async function versionKey(): Promise<string> {
  const stack = await realStack();
  const dlc = stack.layers.filter((l) => l.id.startsWith("ego_dlc_")).map((l) => `${l.id.slice("ego_dlc_".length)} ${l.version}`);
  return `x4 ${stack.gameVersion.trim()} / swi ${(await swiLayer()).version} / dlc ${dlc.sort().join(", ")}`;
}

/** One merged game path, or the error its merge threw. */
type MergeResult = { gamePath: string; file?: MergedFile; error?: unknown };

let mergesPromise: Promise<MergeResult[]> | undefined;

/**
 * Every XML game path an extension layer ships, merged, sorted by path. A
 * file at `extensions/<folder>/<path>` of a layer in the stack patches that
 * layer's `<path>`, so it is merged once, as `<path>`.
 */
export function mergeEveryShippedFile(): Promise<MergeResult[]> {
  return (mergesPromise ??= (async () => {
    const stack = await realStack();
    const folders = new Set(stack.layers.slice(1).map((l) => basename(l.folder).toLowerCase()));
    const paths = new Set<string>();
    for (const layer of stack.layers.slice(1)) {
      for (const source of layer.sources) {
        for (const p of await listSourceFiles(source)) {
          if (!p.endsWith(".xml") || p === "content.xml") continue;
          const m = /^extensions\/([^/]+)\/(.+)$/.exec(p);
          paths.add(m && folders.has(m[1]!.toLowerCase()) ? m[2]! : p);
        }
      }
    }
    const results: MergeResult[] = [];
    for (const path of [...paths].sort()) {
      try {
        results.push({ gamePath: path, file: await mergedFile(stack, path) });
      } catch (error) {
        results.push({ gamePath: path, error });
      }
    }
    return results;
  })());
}

/** Every op outcome of {@link mergeEveryShippedFile}, in path order. */
export async function allOutcomes(): Promise<OpOutcome[]> {
  return (await mergeEveryShippedFile()).flatMap((r) => r.file?.outcomes ?? []);
}
