import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { DEPLOY_MANIFEST } from "./deploy.ts";
import { planLaunch, probeSide, type ProcessSide } from "./process.ts";
import type { RunnerSettings } from "./settings.ts";
import { formatDuration, parseDuration } from "./duration.ts";
import { enabledInSource, findTestExtensions } from "./test-extension.ts";
import { holdEstimate, killLimit, readTestsXml, TESTS_XML, tierTests, type TestPlan } from "./tests-xml.ts";

/** What every hold budget warning ends with: the fix is the mod's own. */
export const HOLD_BUDGET_FIX = "A tier is one launch and one hold: move slow tests out of it.";

/** A leftover deploy: a manifest a dead run never deleted. */
export type LeftoverDeploy = { manifest: string; runId?: string };

/** The repo's test extension, and its plan when its `tests.xml` is valid. */
export type FoundTestExtension = { folder: string; plan?: TestPlan };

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
  testExtension?: FoundTestExtension;
  /** What a run could start with but the human should fix, each a sentence. */
  warnings: string[];
  /** `X4_GAME_LOCK_BUDGET` in ms, when it is a duration. */
  holdBudget?: number;
};

export type PreflightOptions = {
  /** The folder the runner runs from: its repo is searched for the test extension. */
  cwd: string;
};

/**
 * Decides whether a run could start. It only looks: a running X4 is named and
 * left alone, and a leftover deploy is reported, not undone. There is no
 * version gate.
 */
export function preflight(settings: RunnerSettings, options: PreflightOptions): PreflightResult {
  const refusals: string[] = [];
  const warnings: string[] = [];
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

  refusals.push(...runningX4(settings, side));

  const holdBudget = parseBudget(settings.holdBudget);
  if (holdBudget === undefined) refusals.push(`X4_GAME_LOCK_BUDGET must be a duration such as 5min, not ${JSON.stringify(settings.holdBudget)}`);

  const testExtension = checkTestExtension(options.cwd, refusals);
  const enabled = testExtension && enabledInSource(testExtension.folder);
  if (testExtension && enabled) {
    warnings.push(
      `${join(testExtension.folder, "content.xml")} says enabled="${enabled}": switched on in every profile, a leftover copy takes over the main menu. Set enabled="0"; the runner switches it on in the test profile only.`,
    );
  }
  const plan = testExtension?.plan;
  if (plan && holdBudget !== undefined) {
    for (const tier of plan.tiers) {
      const estimate = holdEstimate(plan, tier);
      if (tier.hold === "long" || estimate <= holdBudget) continue;
      warnings.push(
        `tier ${tier.name}'s hold estimate, ${formatDuration(estimate)}, is over the ${formatDuration(holdBudget)} budget (X4_GAME_LOCK_BUDGET). ${HOLD_BUDGET_FIX}`,
      );
    }
  }

  return { settings, refusals, warnings, ...(holdBudget !== undefined && { holdBudget }), ...(testExtension && { testExtension }), ...gameVersion(settings.install), ...leftoverDeploy(settings.install), ...(side && { side }) };
}

/**
 * A refusal for each X4 running (on POSIX, each process of `X4_EXE` itself),
 * or one when that can't be checked. `side` is the launch side, if known.
 */
export function runningX4(settings: RunnerSettings, side?: ProcessSide): string[] {
  const plan = side === undefined && isFile(settings.exe) ? planLaunch(settings.exe, settings.host) : undefined;
  const probe = side ?? (plan && "side" in plan ? plan.side : probeSide(settings.exe, settings.host));
  const running = probe?.running();
  if (probe && running === undefined) return ["Couldn't check for a running X4 (tasklist failed). Make sure no X4 is running, then try again."];
  return (running ?? []).map((p) => `X4 is running: ${p.name} (pid ${p.pid}). Quit it first; the runner leaves it alone.`);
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
    ["Test extension", result.testExtension?.folder ?? "none found"],
    ...(result.testExtension?.plan ? tierRows(result.testExtension.plan, result.holdBudget) : []),
  ];
  const width = Math.max(...rows.map(([label]) => label.length)) + 1;
  const lines = [
    ...rows.map(([label, value]) => `  ${`${label}:`.padEnd(width)} ${value}`),
    ...result.warnings.map((warning) => `Warning: ${warning}`),
  ];
  if (result.refusals.length === 0) return [...lines, "Preflight passed: a run can start."].join("\n");
  return [...lines, "Preflight refused:", ...result.refusals.map((r) => `  - ${r}`)].join("\n");
}

/** One row a tier: its tests, kill limit, and hold estimate against the budget. */
function tierRows(plan: TestPlan, budget: number | undefined): [string, string][] {
  return plan.tiers.map((tier) => {
    const count = tierTests(plan, tier).length;
    const tests = `${count} test${count === 1 ? "" : "s"} on gamestart ${tier.gamestart}, timing ${tier.timing}`;
    const against = tier.hold === "long" ? ` (hold="long": no budget)` : budget === undefined ? "" : ` of the ${formatDuration(budget)} budget`;
    return [`Tier ${tier.name}`, `${tests}; kill limit ${formatDuration(killLimit(plan, tier))}, hold estimate ${formatDuration(holdEstimate(plan, tier))}${against}`];
  });
}

/** A duration such as `5min`, or a bare number of seconds as pirates' lock settings take. */
function parseBudget(text: string): number | undefined {
  return /^\d+$/.test(text) ? Number(text) * 1000 : parseDuration(text);
}

function checkTestExtension(cwd: string, refusals: string[]): FoundTestExtension | undefined {
  const [folder, ...more] = findTestExtensions(cwd);
  if (folder === undefined) return undefined;
  if (more.length) {
    refusals.push(`More than one test extension in the repo (a folder with content.xml and ${TESTS_XML}): ${[folder, ...more].join(", ")}. Keep one.`);
    return undefined;
  }
  const read = readTestsXml(join(folder, TESTS_XML));
  if ("problems" in read) {
    refusals.push(...read.problems.map((problem) => `Invalid ${join(folder, TESTS_XML)}: ${problem}`));
    return { folder };
  }
  return { folder, plan: read.plan };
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
