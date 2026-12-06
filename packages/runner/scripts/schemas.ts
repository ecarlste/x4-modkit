// Dev-time only: the runner's published JSON Schemas, generated from zod schemas type-checked against the hand-written
// TS types (see SameType), as core's are. The run summary embeds core's published schemas for the parts core owns
// (the stack summary and the log check report), so the two can't drift. `npm run schemas -w packages/runner` writes
// the files to schemas/; a test fails when the committed files differ.
import { LOG_CHECK_REPORT_SCHEMA } from "x4-modkit";
import { openEnum } from "x4-modkit/zod";
import { z } from "zod";
import type { CleanupReport } from "../src/deploy.ts";
import type { HumanResult, RepoState, RunSummary, RunTier } from "../src/run-record.ts";
import { RUN_SUMMARY_VERSION } from "../src/run-record.ts";

/** `true` only when `A` and `B` are assignable both ways. Use as `const _: SameType<A, B> = true`. */
type SameType<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

const repoState = z.object({ commit: z.string(), branch: z.string(), dirty: z.boolean() });
const _repoState: SameType<z.infer<typeof repoState>, RepoState> = true;

const humanResult = z.object({ result: z.enum(["pass", "fail"]), note: z.string().optional(), at: z.string() });
const _humanResult: SameType<z.infer<typeof humanResult>, HumanResult> = true;

const cleanupReport = z.object({
  runId: z.string().optional(),
  removed: z.array(z.string()),
  restored: z.array(z.string()),
  leftAlone: z.array(z.string()),
});
const _cleanupReport: SameType<z.infer<typeof cleanupReport>, CleanupReport> = true;

const runTier = z.object({ name: z.string(), gamestart: z.string(), timing: z.string(), selection: z.array(z.string()).optional() });
const _runTier: SameType<z.infer<typeof runTier>, RunTier> = true;

/** Stand-ins for the parts core's schemas describe; replaced by those schemas below. */
const fromCore = z.object({});

const runSummary = z.object({
  schemaVersion: z.literal(RUN_SUMMARY_VERSION),
  kind: openEnum(["run", "manual"]),
  runId: z.string(),
  profileId: z.string(),
  mod: z.string(),
  repo: repoState.optional(),
  stack: fromCore,
  gameVersion: z.string(),
  tier: runTier.optional(),
  endReason: openEnum(["normal", "exited-early", "launch-failed", "timeout", "player-died", "restarted", "interrupted"]),
  hint: z.string().optional(),
  started: z.string(),
  ended: z.string(),
  hold: z.number().int().nonnegative(),
  leftoverDeploy: cleanupReport.optional(),
  humanResult: humanResult.optional(),
  checks: z.object({ log: fromCore, gameTests: fromCore.optional() }),
});
type Core = z.infer<typeof fromCore>;
type OwnParts = Omit<RunSummary, "stack" | "checks"> & { stack: Core; checks: { log: Core; gameTests?: Core } };
const _runSummary: SameType<z.infer<typeof runSummary>, OwnParts> = true;

/** Core's published schema for a part, without its own `$schema` and title. */
function corePart(schema: Record<string, unknown>): Record<string, unknown> {
  const { $schema: _, title: __, ...rest } = schema;
  return rest;
}

function runSummarySchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(runSummary.meta({ title: "x4-mod-runner run summary" }), { io: "output", target: "draft-2020-12" }) as {
    properties: Record<string, Record<string, unknown> & { properties?: Record<string, unknown> }>;
  };
  const logReport = LOG_CHECK_REPORT_SCHEMA as { properties: Record<string, Record<string, unknown>> };
  schema.properties.stack = corePart(logReport.properties.stack!);
  schema.properties.checks!.properties!.log = corePart(LOG_CHECK_REPORT_SCHEMA);
  schema.properties.checks!.properties!.gameTests = corePart(LOG_CHECK_REPORT_SCHEMA);
  return schema;
}

export const PUBLISHED_SCHEMAS: Record<string, Record<string, unknown>> = {
  "run-summary.schema.json": runSummarySchema(),
};
