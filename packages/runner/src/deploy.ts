// The deploy: what a run puts into the install's extensions\ for one in-game run, undone before the game
// lock is let go. 8.00 loads nothing from a test profile's own extensions\, so it goes into the install.
// The stash, the manifest and the markers that make cleanup safe after a crash come with #155.
import { cpSync, existsSync, rmSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { CouldNotRun } from "./exit-codes.ts";

/** One folder a run put into the install's `extensions\`. */
export type DeployedFolder = { id: string; source: string; folder: string };

/** What a run deployed. Undo it with {@link Deploy.cleanup}, inside the lock hold. */
export type Deploy = {
  folders: DeployedFolder[];
  /** Deletes every deployed folder. Safe to call twice. */
  cleanup(): void;
};

/**
 * Copies the mod's working tree, as it is, into `<install>/extensions/<id>`.
 * Dot-entries, `node_modules` and any nested extension (a subfolder with its
 * own `content.xml`, such as the test extension) stay behind. Refuses when the
 * install already has a folder of that name: setting one aside is #155's stash.
 */
export function deployMod(install: string, mod: { id: string; folder: string }): Deploy {
  const target = join(install, "extensions", mod.id);
  if (existsSync(target)) {
    throw new CouldNotRun(
      `The install already has ${target}, which the deploy would replace. Move it out of extensions\\ (the playthrough's copy, or a crashed run's leftover) and try again.`,
    );
  }
  const deployed: DeployedFolder[] = [{ id: mod.id, source: mod.folder, folder: target }];
  const deploy: Deploy = {
    folders: deployed,
    cleanup() {
      for (const { folder } of deployed) rmSync(folder, { recursive: true, force: true });
    },
  };
  try {
    cpSync(mod.folder, target, { recursive: true, filter: (source) => keep(mod.folder, source) });
  } catch (error) {
    deploy.cleanup();
    throw new CouldNotRun(`Couldn't deploy ${mod.folder} to ${target}: ${(error as Error).message}`, { cause: error });
  }
  return deploy;
}

/** Whether `source`, inside the mod folder `root`, belongs in the deploy. */
function keep(root: string, source: string): boolean {
  const rel = relative(root, source);
  if (rel === "") return true;
  const name = basename(source);
  if (name.startsWith(".") || name === "node_modules") return false;
  // A nested extension is deployed by its own run, never inside the mod.
  return !existsSync(join(source, "content.xml"));
}
