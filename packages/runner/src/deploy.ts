// The deploy: what a run puts into the install's extensions\ for one in-game run, undone before the game
// lock is let go. 8.00 loads nothing from a test profile's own extensions\, so it goes into the install.
//
// Install hygiene: a target folder already there is stashed into x4modkit.stash/<run id>/ (same volume, outside
// extensions\) and put back by cleanup. The manifest, x4modkit.deploy.json, is written before the first change and
// names every deployed and stashed folder; each deployed folder carries a .x4modkit-deploy marker with the run id.
// Cleanup deletes only a folder the manifest lists *and* whose marker matches, restores the stashes, and deletes
// the manifest last, so a run killed at any point leaves a leftover deploy the next run (or `clean`) can finish.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join, normalize, relative, sep } from "node:path";
import { SaxesParser } from "saxes";
import { CouldNotRun } from "./exit-codes.ts";
import { localClock, runIdFromClock } from "./run-record.ts";

/** The deploy manifest a run writes into the install, and deletes last when it cleans up. */
export const DEPLOY_MANIFEST = "x4modkit.deploy.json";
/** The marker file in each deployed folder, holding the deploy's run id. */
export const DEPLOY_MARKER = ".x4modkit-deploy";
/** The folder under the install that stashes live in, one subfolder per run id. */
export const STASH_FOLDER = "x4modkit.stash";

/** What a run deploys: an extension folder from the repo, copied to `extensions/<id>`. */
export type DeploySource = {
  /** The extension's content id: its folder name in the install. */
  id: string;
  folder: string;
  /** Force `enabled="0"` in the deployed `content.xml`, so no profile but the test profile switches it on. */
  disable?: boolean;
};

/** One folder a run put into the install's `extensions\`. */
export type DeployedFolder = { id: string; source: string; folder: string };

/**
 * The manifest's contents. Paths are relative to the install with `/`, so a
 * runner on Windows can clean up after one on WSL and back.
 */
type Manifest = {
  /** The deploy's run id, taken from the runner's clock when it deploys (the record's id comes later, from the log). */
  runId: string;
  deployed: string[];
  stashed: { folder: string; stash: string }[];
};

/** What a cleanup did, with native absolute paths. */
export type CleanupReport = {
  /** The run id of the deploy it undid, when the manifest named one. */
  runId?: string;
  /** Deployed folders it deleted. */
  removed: string[];
  /** Folders it put back from the stash. */
  restored: string[];
  /** What it found but didn't touch, and why: a sentence each. */
  leftAlone: string[];
};

/** What a run deployed. Undo it with {@link Deploy.cleanup}, inside the lock hold. */
export type Deploy = {
  runId: string;
  folders: DeployedFolder[];
  /** Deletes the deployed folders, restores the stashes, deletes the manifest. Safe to call twice. */
  cleanup(): CleanupReport;
};

/**
 * Deploys each source's working tree, as it is, into `<install>/extensions/<id>`.
 * Dot-entries, `node_modules` and any nested extension (a subfolder with its
 * own `content.xml`, such as the test extension) stay behind. Whatever already
 * has a target's name is stashed first. Refuses when a manifest is already
 * there: undo that leftover deploy first ({@link cleanUpLeftoverDeploy}).
 */
export function deploy(install: string, sources: DeploySource[]): Deploy {
  const manifestPath = join(install, DEPLOY_MANIFEST);
  if (existsSync(manifestPath)) throw new CouldNotRun(`${manifestPath} is a leftover deploy: run x4-mod-runner clean first.`);
  const runId = freeRunId(install);
  const target = (id: string) => `extensions/${id}`;
  const manifest: Manifest = {
    runId,
    deployed: sources.map((s) => target(s.id)),
    stashed: sources.filter((s) => existsSync(join(install, target(s.id)))).map((s) => ({ folder: target(s.id), stash: `${STASH_FOLDER}/${runId}/${s.id}` })),
  };
  writeManifest(manifestPath, manifest);
  const result: Deploy = {
    runId,
    folders: sources.map((s) => ({ id: s.id, source: s.folder, folder: join(install, target(s.id)) })),
    cleanup: () => undo(install, manifest),
  };
  try {
    for (const { folder, stash } of manifest.stashed) {
      mkdirSync(join(install, stash, ".."), { recursive: true });
      renameSync(join(install, folder), join(install, stash));
    }
    for (const source of sources) {
      const folder = join(install, target(source.id));
      mkdirSync(folder);
      writeFileSync(join(folder, DEPLOY_MARKER), `${runId}\n`);
      cpSync(source.folder, folder, { recursive: true, filter: (path) => keep(source.folder, path) });
      if (source.disable) switchOff(join(folder, "content.xml"));
    }
  } catch (error) {
    const report = result.cleanup();
    const left = report.leftAlone.length ? ` Cleanup left alone:\n${report.leftAlone.map((l) => `  - ${l}`).join("\n")}` : "";
    throw new CouldNotRun(`Couldn't deploy to ${install}: ${(error as Error).message}.${left}`, { cause: error });
  }
  return result;
}

/**
 * Undoes the deploy a dead run left, if `<install>/x4modkit.deploy.json` is
 * there. Run it holding the game lock, with no X4 running. Returns what it
 * did, or `undefined` when there was nothing to undo.
 */
export function cleanUpLeftoverDeploy(install: string): CleanupReport | undefined {
  const manifestPath = join(install, DEPLOY_MANIFEST);
  if (!existsSync(manifestPath)) return undefined;
  const manifest = readManifest(manifestPath);
  if (manifest) return undo(install, manifest);
  const aside = join(install, `x4modkit.deploy.unreadable-${Date.now()}.json`);
  renameSync(manifestPath, aside);
  return {
    removed: [],
    restored: [],
    leftAlone: [`${manifestPath} was unreadable: moved it to ${aside}. Check extensions\\ and ${join(install, STASH_FOLDER)} by hand.`],
  };
}

/** Readable lines for a cleanup report. */
export function formatCleanup(report: CleanupReport): string {
  const lines = [
    ...report.removed.map((f) => `  Removed ${f}`),
    ...report.restored.map((f) => `  Restored ${f}`),
    ...report.leftAlone.map((l) => `  Left alone: ${l}`),
  ];
  return lines.length ? lines.join("\n") : "  Nothing was left to undo.";
}

/** Deletes the marked deployed folders, restores the stashes, then deletes the manifest. */
function undo(install: string, manifest: Manifest): CleanupReport {
  const manifestPath = join(install, DEPLOY_MANIFEST);
  const report: CleanupReport = { runId: manifest.runId, removed: [], restored: [], leftAlone: [] };
  if (!existsSync(manifestPath)) return report;
  for (const rel of manifest.deployed) {
    const folder = inside(install, rel, "extensions");
    if (!folder) {
      report.leftAlone.push(`${rel}, listed in the manifest, is outside the install's extensions\\`);
      continue;
    }
    if (!existsSync(folder)) continue;
    const marker = readMarker(folder);
    if (marker !== manifest.runId) {
      report.leftAlone.push(
        `${folder} is listed in the manifest but ${marker === undefined ? `carries no ${DEPLOY_MARKER} marker` : `its marker says run ${marker}, not ${manifest.runId}`}: not the runner's to delete`,
      );
      continue;
    }
    removeMarked(folder);
    report.removed.push(folder);
  }
  for (const { folder: rel, stash: relStash } of manifest.stashed) {
    const folder = inside(install, rel, "extensions");
    const stash = inside(install, relStash, STASH_FOLDER);
    if (!folder || !stash) {
      report.leftAlone.push(`the stash ${relStash} for ${rel}, listed in the manifest, is outside the install's ${STASH_FOLDER} or extensions\\`);
      continue;
    }
    if (!existsSync(stash)) continue;
    if (existsSync(folder)) {
      report.leftAlone.push(`${stash} can't go back to ${folder}, which is taken: kept in the stash`);
      continue;
    }
    renameSync(stash, folder);
    report.restored.push(folder);
  }
  removeIfEmpty(join(install, STASH_FOLDER, manifest.runId));
  removeIfEmpty(join(install, STASH_FOLDER));
  rmSync(manifestPath, { force: true });
  return report;
}

/** Deletes a deployed folder, its marker last, so a cleanup killed halfway still finds it marked. */
function removeMarked(folder: string): void {
  for (const name of readdirSync(folder)) {
    if (name !== DEPLOY_MARKER) rmSync(join(folder, name), { recursive: true, force: true });
  }
  rmSync(join(folder, DEPLOY_MARKER), { force: true });
  rmdirSync(folder);
}

function readMarker(folder: string): string | undefined {
  try {
    return readFileSync(join(folder, DEPLOY_MARKER), "utf8").trim();
  } catch {
    return undefined;
  }
}

/** `rel` as a native path under `<install>/<under>/`, or `undefined` when it would leave it. */
function inside(install: string, rel: string, under: string): string | undefined {
  if (typeof rel !== "string" || isAbsolute(rel)) return undefined;
  const path = normalize(join(install, rel));
  const fromUnder = relative(join(install, under), path);
  if (fromUnder === "" || fromUnder.startsWith("..") || isAbsolute(fromUnder) || fromUnder.includes(`..${sep}`)) return undefined;
  return path;
}

function removeIfEmpty(folder: string): void {
  try {
    rmdirSync(folder);
  } catch {
    // Not empty, or not there.
  }
}

/** The run id from the clock, with `-2`, `-3`… when a stash of that id is still there. */
function freeRunId(install: string): string {
  const base = runIdFromClock(localClock(new Date()));
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    if (!existsSync(join(install, STASH_FOLDER, id))) return id;
  }
}

function writeManifest(path: string, manifest: Manifest): void {
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(manifest, null, 2)}\n`);
  renameSync(tmp, path);
}

function readManifest(path: string): Manifest | undefined {
  try {
    const data = JSON.parse(readFileSync(path, "utf8")) as Partial<Manifest>;
    if (typeof data.runId !== "string" || !Array.isArray(data.deployed) || !Array.isArray(data.stashed)) return undefined;
    return { runId: data.runId, deployed: data.deployed, stashed: data.stashed };
  } catch {
    return undefined;
  }
}

/**
 * Rewrites the `enabled` attribute of a `content.xml`'s root element to `"0"`,
 * adding it when absent, and leaves every other byte as it was.
 */
function switchOff(path: string): void {
  const text = readFileSync(path, "utf8");
  let end: number | undefined;
  const parser = new SaxesParser();
  parser.on("opentag", () => {
    end ??= parser.position;
  });
  parser.write(text).close();
  const start = end === undefined ? -1 : text.lastIndexOf("<content", end);
  if (end === undefined || start < 0) throw new Error(`${path} has no <content> root element`);
  const tag = text.slice(start, end);
  const forced = /\senabled\s*=\s*(["'])[^"']*\1/.test(tag)
    ? tag.replace(/\senabled\s*=\s*(["'])[^"']*\1/, ' enabled="0"')
    : tag.replace(/^<content/, '<content enabled="0"');
  writeFileSync(path, text.slice(0, start) + forced + text.slice(end));
}

/** Whether `source`, inside the extension folder `root`, belongs in the deploy. */
function keep(root: string, source: string): boolean {
  const rel = relative(root, source);
  if (rel === "") return true;
  const name = basename(source);
  if (name.startsWith(".") || name === "node_modules") return false;
  // A nested extension is deployed by its own run, never inside the mod.
  return !existsSync(join(source, "content.xml"));
}
