import { readFileSync } from "node:fs";
import { SaxesParser } from "saxes";
import { parseDuration } from "./duration.ts";

/** The file a test extension declares its game tests in, at its root. */
export const TESTS_XML = "tests.xml";

/** A game test as `tests.xml` declares it. */
export type DeclaredTest = {
  id: string;
  cue: string;
  tiers: string[];
  speed: "seta" | "realtime";
  /** Each test limit by timing scale, in ms of game time. */
  limits: Map<string, number>;
  params: { name: string; value: string }[];
};

/** A test tier as `tests.xml` declares it. */
export type DeclaredTier = { name: string; gamestart: string; timing: string; hold?: "long" };

/** What a valid `tests.xml` declares. */
export type TestPlan = {
  marker: string;
  /** How long the harness waits for `Ready`, in ms. */
  readyLimit: number;
  tiers: DeclaredTier[];
  tests: DeclaredTest[];
};

const DEFAULT_READY_LIMIT = 120_000;

/** Reads and validates a `tests.xml`: the plan, or every problem found, each a sentence naming its line. */
export function readTestsXml(path: string): { plan: TestPlan } | { problems: string[] } {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    return { problems: [`can't be read: ${(error as Error).message}`] };
  }
  return parseTestsXml(text);
}

function parseTestsXml(text: string): { plan: TestPlan } | { problems: string[] } {
  const problems: string[] = [];
  const plan: TestPlan = { marker: "", readyLimit: DEFAULT_READY_LIMIT, tiers: [], tests: [] };
  const parser = new SaxesParser({ position: true });
  let test: DeclaredTest | undefined;

  parser.on("opentag", (node) => {
    const a = node.attributes as Record<string, string>;
    if (node.name === "tests") plan.marker = a.marker ?? "";
    else if (node.name === "ready") plan.readyLimit = parseDuration(a.limit ?? "") ?? DEFAULT_READY_LIMIT;
    else if (node.name === "tier") {
      plan.tiers.push({ name: a.name ?? "", gamestart: a.gamestart ?? "", timing: a.timing ?? "default", ...(a.hold === "long" && { hold: "long" as const }) });
    } else if (node.name === "test") {
      test = { id: a.id ?? "", cue: a.cue ?? "", tiers: (a.tiers ?? "").split(/\s+/).filter(Boolean), speed: a.speed === "realtime" ? "realtime" : "seta", limits: new Map(), params: [] };
      plan.tests.push(test);
    } else if (node.name === "limit" && test) test.limits.set(a.timing ?? "", parseDuration(a.value ?? "") ?? 0);
    else if (node.name === "param" && test) test.params.push({ name: a.name ?? "", value: a.value ?? "" });
  });
  parser.on("closetag", (node) => {
    if (node.name === "test") test = undefined;
  });
  parser.on("error", (error) => {
    problems.push(`isn't well-formed XML: ${error.message}`);
  });
  try {
    parser.write(text).close();
  } catch {
    // Reported through the error handler.
  }
  return problems.length ? { problems } : { plan };
}

/** The tests a tier runs, in `tests.xml` order. */
export function tierTests(plan: TestPlan, tier: DeclaredTier): DeclaredTest[] {
  return plan.tests.filter((t) => t.tiers.includes(tier.name));
}

const LAUNCH_MS = 60_000;
const SETTLE_MS = 5_000;
const GAP_MS = 3_000;
const MARGIN_MS = 60_000;
/** What the hold estimate adds for the deploy before launch and the cleanup after exit. */
export const DEPLOY_AND_CLEANUP_MS = 30_000;
/** SETA's time factor: a `seta` test's game time passes six times as fast. */
const SETA_FACTOR = 6;

/**
 * The run's kill limit, in ms, all at 1×: 60 s launch, the ready limit, 5 s
 * settle, each test's limit at the tier's timing (none for a test that would
 * skip for want of one), 3 s a test, and a 60 s margin.
 */
export function killLimit(plan: TestPlan, tier: DeclaredTier): number {
  return runTime(plan, tier, () => 1);
}

/**
 * How long the run is expected to hold the game lock, in ms: the kill limit's
 * formula with each `seta` test's limit at ⅙ and each `realtime` test's at 1×,
 * plus deploy and cleanup.
 */
export function holdEstimate(plan: TestPlan, tier: DeclaredTier): number {
  return runTime(plan, tier, (t) => (t.speed === "seta" ? SETA_FACTOR : 1)) + DEPLOY_AND_CLEANUP_MS;
}

function runTime(plan: TestPlan, tier: DeclaredTier, factor: (test: DeclaredTest) => number): number {
  const tests = tierTests(plan, tier);
  const limits = tests.reduce((sum, t) => sum + (t.limits.get(tier.timing) ?? 0) / factor(t), 0);
  return LAUNCH_MS + plan.readyLimit + SETTLE_MS + limits + GAP_MS * tests.length + MARGIN_MS;
}
