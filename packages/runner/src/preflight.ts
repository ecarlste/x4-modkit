import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { planLaunch, probeSide, type ProcessSide } from "./process.ts";
import type { RunnerSettings } from "./settings.ts";

/** The deploy manifest a run writes into the install, and deletes last when it cleans up. */
export const DEPLOY_MANIFEST = "x4modkit.deploy.json";

/** A leftover deploy: a manifest a dead run never deleted. */
export type LeftoverDeploy = { manifest: string; runId?: string };

/** What preflight found. A run can start only when `refusals` is empty. */
export type PreflightResult = {
  settings: RunnerSettings;
  /** Why a run couldn't start, each a sentence for the human. */
  refusals: string[];
  /** The game version as `version.dat` writes it (`"800"`), if it was readable. */
  gameVersion?: string;
  leftoverDeploy?: LeftoverDeploy;
  /** The side that would launch the game, when it can be launched. */
  side?: ProcessSide;
};

/**
 * Decides whether a run could start. It only looks: a running X4 is named and
 * left alone, and a leftover deploy is reported, not undone. There is no
 * version gate.
 */
export function preflight(settings: RunnerSettings): PreflightResult {
  const refusals: string[] = [];
  let side: ProcessSide | undefined;
  if (!isFile(settings.exe)) {
    refusals.push(`X4_EXE not found: ${settings.exe}`);
  } else {
    const plan = planLaunch(settings.exe, settings.host);
    if ("refusal" in plan) refusals.push(plan.refusal);
    else side = plan.side;
  }

  if (settings.profileRoot === undefined) {
    refusals.push("Couldn't find the Windows Documents folder for the profile root. Set X4_PROFILE_ROOT to the folder holding X4's profiles.");
  } else if (!isDirectory(settings.profileRoot)) {
    refusals.push(`Profile root not found: ${settings.profileRoot}. Set X4_PROFILE_ROOT to the folder holding X4's profiles.`);
  }

  if (!/^\d+$/.test(settings.profileId)) {
    refusals.push(
      `X4_TEST_PROFILE_ID must be a number, not ${JSON.stringify(settings.profileId)}: X4 falls back to the playthrough's profile for any other -personalfolderid.`,
    );
  }

  const probe = side ?? probeSide(settings.exe, settings.host);
  const running = probe?.running();
  if (probe && running === undefined) {
    refusals.push("Couldn't check for a running X4 (tasklist failed). Make sure no X4 is running, then try again.");
  }
  for (const p of running ?? []) {
    refusals.push(`X4 is running: ${p.name} (pid ${p.pid}). Quit it first; the runner leaves it alone.`);
  }

  return { settings, refusals, ...gameVersion(settings.install), ...leftoverDeploy(settings.install), ...(side && { side }) };
}

/** Readable preflight output: the settings and findings, then each refusal. */
export function formatPreflight(result: PreflightResult): string {
  const { settings } = result;
  const rows: [string, string][] = [
    ["Install", settings.install],
    ["X4_EXE", settings.exe],
    ["Profile root", settings.profileRoot ?? "(unknown)"],
    ["Test profile", settings.profileId],
    ["Run archive", settings.runArchive],
    ["Game version", result.gameVersion === undefined ? "unknown (no version.dat)" : describeVersion(result.gameVersion)],
    [
      "Leftover deploy",
      result.leftoverDeploy
        ? `${result.leftoverDeploy.manifest}${result.leftoverDeploy.runId ? ` (run ${result.leftoverDeploy.runId})` : ""}, left as found`
        : "none",
    ],
  ];
  const width = Math.max(...rows.map(([label]) => label.length)) + 1;
  const lines = rows.map(([label, value]) => `  ${`${label}:`.padEnd(width)} ${value}`);
  if (result.refusals.length === 0) return [...lines, "Preflight passed: a run can start."].join("\n");
  return [...lines, "Preflight refused:", ...result.refusals.map((r) => `  - ${r}`)].join("\n");
}

/** `"800"` → `"8.00 (version.dat 800)"`; anything else as written. */
function describeVersion(raw: string): string {
  if (!/^\d{3,}$/.test(raw)) return raw;
  const n = Number(raw);
  return `${Math.floor(n / 100)}.${String(n % 100).padStart(2, "0")} (version.dat ${raw})`;
}

function gameVersion(install: string): { gameVersion?: string } {
  try {
    return { gameVersion: readFileSync(join(install, "version.dat"), "utf8").trim() };
  } catch {
    return {};
  }
}

function leftoverDeploy(install: string): { leftoverDeploy?: LeftoverDeploy } {
  const manifest = join(install, DEPLOY_MANIFEST);
  if (!existsSync(manifest)) return {};
  let runId: unknown;
  try {
    runId = (JSON.parse(readFileSync(manifest, "utf8")) as { runId?: unknown }).runId;
  } catch {
    // A torn or foreign manifest is still a leftover deploy.
  }
  return { leftoverDeploy: { manifest, ...(typeof runId === "string" && { runId }) } };
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}
