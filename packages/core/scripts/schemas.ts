// Dev-time only: core's published JSON Schemas, generated from zod schemas that are type-checked against the
// hand-written TS types (see SameType), so the TS types stay the source of truth and the schemas can't drift from
// them. zod is a devDependency of core: nothing under src/ imports this file. `npm run schemas -w packages/core`
// writes the files to schemas/; a test fails when the committed files differ.
import { z } from "zod";
import {
  ALLOWLIST_FILE,
  type AllowlistEnvelope,
  type DefMatcher,
  type FileMatcher,
  type IfMatcher,
  type LogMatcher,
  type OpMatcher,
  type RefMatcher,
  UNALLOWABLE_FILE_PROBLEMS,
} from "../src/allowlist.ts";
import type { LogCheckReport } from "../src/check-log.ts";
import { CONFIG_FILE, CONFIG_KEYS, RUNNER_CONFIG_KEYS, type ConfigSource } from "../src/config.ts";
import { MODKIT_ERROR_CODES } from "../src/errors.ts";
import type { Reference } from "../src/id-index.ts";
import { ID_KINDS } from "../src/id-kinds.ts";
import type { FileRead, KnownLogMessage, LogHeader, LogLine } from "../src/log.ts";
import type { DiffLint, Location, OpOutcome } from "../src/merge/types.ts";
import { OP_OUTCOME_KINDS, type CheckReport, type EntryRef, type Finding } from "../src/report.ts";
import type { StackSummary } from "../src/stack.ts";
import { openEnum } from "../src/zod.ts";

/** `true` only when `A` and `B` are assignable both ways. Use as `const _: SameType<A, B> = true`. */
type SameType<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/** The JSON Schema (draft 2020-12) for a zod schema, as plain JSON. */
function jsonSchemaOf(schema: z.ZodType, io: "input" | "output"): Record<string, unknown> {
  return z.toJSONSchema(schema, { io, target: "draft-2020-12" }) as Record<string, unknown>;
}

// --- The allowlist file (input). src/allowlist.ts validates it at runtime, including what JSON Schema can't say. ---

const nonEmpty = z.string().min(1);

const opMatcher = z.discriminatedUnion("outcome", [
  z.strictObject({
    layer: nonEmpty,
    file: nonEmpty,
    sel: nonEmpty,
    outcome: z.enum(["no-match", "multi-match"]),
  }),
  z.strictObject({ layer: nonEmpty, file: nonEmpty, outcome: z.literal("orphan") }),
]);
const _opMatcher: SameType<z.infer<typeof opMatcher>, OpMatcher> = true;

/** The strict `if` problems, an open enum. */
const IF_PROBLEMS = ["never-runs", "ambiguous-if", "guarded-add"];

const ifMatcher = z.strictObject({
  layer: nonEmpty.describe("The content id of the layer shipping the diff."),
  file: nonEmpty.describe("The diff's game path in that layer."),
  sel: nonEmpty.describe("The op's sel, compared after trimming."),
  problem: nonEmpty.meta({ "x-open-enum": IF_PROBLEMS }).describe("The strict if problem it accepts. Judged only with strict if on."),
});
const _ifMatcher: SameType<z.infer<typeof ifMatcher>, IfMatcher> = true;

const logMatcher = z
  .strictObject({
    match: nonEmpty.describe("A JavaScript regex, tested against the line with its [channel] time prefix stripped."),
    example: nonEmpty.describe("A real log line the regex must match."),
  });
const _logMatcher: SameType<z.infer<typeof logMatcher>, LogMatcher> = true;

const defMatcher = z.strictObject({
  layer: nonEmpty.describe("The content id of the layer holding the losing copy."),
  kind: nonEmpty.describe("The id kind: macro, component, ware, faction, loadout, job, aiscript or text."),
  id: nonEmpty.describe("The id; for text, {page,t}."),
});
const _defMatcher: SameType<z.infer<typeof defMatcher>, DefMatcher> = true;

const refMatcher = z.strictObject({
  layer: nonEmpty.describe("The content id of the layer the reference is in (by provenance)."),
  kind: nonEmpty.describe("The id kind: macro, component, ware, faction, loadout, job, md-script, md-cue, aiscript or text."),
  id: nonEmpty.describe("The id; for text, {page,t}. Covers every language."),
});
const _refMatcher: SameType<z.infer<typeof refMatcher>, RefMatcher> = true;

/** The file problems a check reports, an open enum. */
const FILE_PROBLEMS = ["not-utf8", "not-well-formed", "content-id", "unknown-element", "script-name", "duplicate-cue", "elements-unchecked"];
/** The file problems only ever reported as `info`, which no allowlist entry needs. */
const INFO_FILE_PROBLEMS = ["elements-unchecked"];

const fileMatcher = z.strictObject({
  layer: nonEmpty.describe("The content id of the layer shipping the file."),
  file: nonEmpty.describe("The file's game path in that layer; content.xml for the layer's own."),
  problem: nonEmpty
    .meta({ "x-open-enum": FILE_PROBLEMS.filter((p) => !UNALLOWABLE_FILE_PROBLEMS.includes(p) && !INFO_FILE_PROBLEMS.includes(p)), not: { enum: [...UNALLOWABLE_FILE_PROBLEMS] } })
    .describe("The layer-files problem it accepts. not-utf8 and not-well-formed can never be allowlisted."),
});
const _fileMatcher: SameType<z.infer<typeof fileMatcher>, FileMatcher> = true;

const envelope = {
  reason: nonEmpty.describe("Why this exception is accepted."),
  issue: z
    .url({ protocol: /^https?$/ })
    .optional()
    .describe("The issue that will remove this entry; its presence marks the entry as temporary."),
  when: z
    .strictObject({
      version: z
        .string()
        .optional()
        .describe("A game-version range against version.dat: comparators (<, <=, >, >=, =) joined by spaces, || between alternatives. Versions dotted (8.00) or plain (800)."),
      layers: z.array(nonEmpty).optional().describe("Content ids that must all be in the stack."),
      labels: z.array(nonEmpty).optional().describe("Opaque labels that must all be among the caller's labels."),
    })
    .optional()
    .describe("Where the entry applies; outside it the entry is inactive: it allows nothing and can't go stale."),
};
const _envelope: SameType<z.infer<z.ZodObject<typeof envelope>>, AllowlistEnvelope> = true;

/** The matcher kinds, by key. Add a kind here and to {@link AllowlistMatcher}. */
const matchers = { op: opMatcher, if: ifMatcher, log: logMatcher, def: defMatcher, ref: refMatcher, file: fileMatcher };
const MATCHER_KEYS = Object.keys(matchers);

const entry = z
  .strictObject({ ...envelope, ...Object.fromEntries(MATCHER_KEYS.map((k) => [k, matchers[k as keyof typeof matchers].optional()])) })
  .meta({ oneOf: MATCHER_KEYS.map((k) => ({ required: [k] })) });

const allowlistFile = z
  .strictObject({
    $schema: z.string().optional(),
    strictIf: z
      .boolean()
      .optional()
      .describe("Strict if for the patch check: judge every op's if across all runs. An explicit strictIf option overrides it."),
    entries: z.array(entry).default([]),
  })
  .meta({ title: "x4-modkit allowlist", description: `The ${ALLOWLIST_FILE} at a mod repo's root.` });

const ALLOWLIST_SCHEMA = jsonSchemaOf(allowlistFile, "input");


// --- Check reports (output) ---


const int = z.number().int();

/** The id kinds known to this version, an open enum. */
const ID_KIND_NAMES = ID_KINDS.map((k) => k.kind);

const location = z.object({ layer: z.string(), source: z.string(), gamePath: z.string(), line: int.optional() });
const _location: SameType<z.infer<typeof location>, Location> = true;


const opOutcome = z.object({
  kind: openEnum(OP_OUTCOME_KINDS),
  op: z.enum(["add", "replace", "remove", "append", "file"]),
  sel: z.string(),
  if: z.string().optional(),
  ifMatched: int.optional(),
  guardAfter: int.optional(),
  silent: z.boolean(),
  matched: int.optional(),
  at: location,
  target: z.string(),
  opIndex: int,
  definition: z.object({ kind: openEnum(ID_KIND_NAMES), id: z.string(), winner: location, identical: z.boolean() }).optional(),
});
const _opOutcome: SameType<z.infer<typeof opOutcome>, OpOutcome> = true;

const stackSummary = z.object({
  install: z.string(),
  top: z.string(),
  gameVersion: z.string(),
  order: z.array(z.string()),
  orderVerified: z.boolean(),
  preferLooseFiles: z.boolean(),
  layers: z.array(
    z.object({
      id: z.string(),
      version: z.string(),
      folder: z.string(),
      dependencies: z.array(z.object({ id: z.string(), optional: z.boolean() })),
      sources: z.array(z.string()),
    }),
  ),
});
const _stackSummary: SameType<z.infer<typeof stackSummary>, StackSummary> = true;

const entryRefSchema = z.object({ index: int, reason: z.string(), issue: z.string().optional() });
const _entryRef: SameType<z.infer<typeof entryRefSchema>, EntryRef> = true;

const knownLogMessage = z.object({
  kind: openEnum([
    "no-match",
    "multi-match",
    "text-replace",
    "bad-pos",
    "duplicate-md-script",
    "duplicate-definition",
    "duplicate-attention-action",
  ]),
  sel: z.string().optional(),
  file: z.string().optional(),
  pos: z.string().optional(),
  name: z.string().optional(),
  firstFile: z.string().optional(),
  id: z.string().optional(),
});
const _knownLogMessage: SameType<z.infer<typeof knownLogMessage>, KnownLogMessage> = true;

const logLine = z.object({
  line: int,
  channel: z.string(),
  rawChannel: z.string(),
  level: openEnum(["error", "warning", "info"]),
  time: z.number(),
  text: z.string(),
  continuation: z.array(z.string()).optional(),
  known: knownLogMessage.optional(),
  layer: z.string().optional(),
});
const _logLine: SameType<z.infer<typeof logLine>, LogLine> = true;

const DIFF_LINT_KINDS = [
  "relative-if",
  "xsd-unknown-element",
  "xsd-unknown-attribute",
  "xsd-missing-attribute",
  "xsd-invalid-value",
  "xsd-too-many-children",
  "xsd-text",
];

const diffLint = z.object({
  kind: openEnum(DIFF_LINT_KINDS),
  element: z.string(),
  attribute: z.string().optional(),
  value: z.string().optional(),
  op: z.enum(["add", "replace", "remove"]).optional(),
  sel: z.string().optional(),
  opIndex: int.optional(),
  at: location,
  target: z.string(),
  message: z.string(),
});
const _diffLint: SameType<z.infer<typeof diffLint>, DiffLint> = true;

const reference = z.object({
  kind: openEnum(ID_KIND_NAMES),
  id: z.string(),
  at: location,
  path: z.string(),
  attribute: z.string().optional(),
  value: z.string(),
  via: z.enum(["attribute", "expression", "text"]),
  language: z.string().optional(),
});
const _reference: SameType<z.infer<typeof reference>, Reference> = true;

// The discriminator literals are marked by hand: openEnum is a z.string(), which would stop the union discriminating.
const SUBJECT_KINDS = ["op", "lint", "log", "reference", "test", "run", "file", "if"];
const subject = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("op").meta({ "x-open-enum": SUBJECT_KINDS }), outcome: opOutcome }),
  z.object({ kind: z.literal("lint").meta({ "x-open-enum": SUBJECT_KINDS }), lint: diffLint }),
  z.object({ kind: z.literal("log").meta({ "x-open-enum": SUBJECT_KINDS }), line: logLine }),
  z.object({
    kind: z.literal("reference").meta({ "x-open-enum": SUBJECT_KINDS }),
    reference,
    idKind: openEnum(ID_KIND_NAMES),
    languages: z.array(z.string()).optional(),
  }),
  z.object({
    kind: z.literal("test").meta({ "x-open-enum": SUBJECT_KINDS }),
    id: z.string(),
    result: openEnum(["PASS", "FAIL", "SKIP"]).optional(),
    detail: z.string(),
    line: int.optional(),
  }),
  z.object({
    kind: z.literal("run").meta({ "x-open-enum": SUBJECT_KINDS }),
    problem: openEnum(["no-run-start", "no-run-end", "missing-results"]).optional(),
    detail: z.string(),
    line: int.optional(),
  }),
  z.object({
    kind: z.literal("file").meta({ "x-open-enum": SUBJECT_KINDS }),
    problem: openEnum(FILE_PROBLEMS),
    at: location,
    offset: int.nonnegative().optional(),
    detail: z.string().optional(),
  }),
  z.object({
    kind: z.literal("if").meta({ "x-open-enum": SUBJECT_KINDS }),
    problem: openEnum(IF_PROBLEMS),
    op: z.enum(["add", "replace", "remove"]),
    sel: z.string(),
    if: z.string(),
    at: location,
    target: z.string(),
    opIndex: int,
  }),
]);

const finding = z.object({
  verdict: z.enum(["unallowed", "allowed", "info"]),
  subject,
  entry: entryRefSchema.optional(),
  why: openEnum(["not-judged-layer", "if-false", "silent", "identical", "lint", "run-info", "test-info", "no-schema"]).optional(),
  runs: z.array(z.string()),
});
const _finding: SameType<z.infer<typeof finding>, Finding> = true;

const count = int.nonnegative();
const checkReport = z.object({
  check: openEnum(["patches", "log", "references", "game-tests", "layer-files"]),
  status: z.enum(["pass", "fail", "not-checked"]),
  reason: z.object({ code: openEnum([...MODKIT_ERROR_CODES, "nothing-to-check"]), details: z.record(z.string(), z.unknown()) }).optional(),
  modkit: z.object({ version: z.string() }),
  stack: stackSummary.optional(),
  runs: z.array(z.object({ id: z.string(), order: z.array(z.string()) })),
  ordersTruncated: z.literal(true).optional(),
  findings: z.array(finding),
  entries: z.object({ stale: z.array(entryRefSchema), unused: z.array(entryRefSchema), inactive: z.array(entryRefSchema) }),
  counts: z.object({ unallowed: count, allowed: count, info: count, stale: count, unused: count, inactive: count }),
});
const _checkReport: SameType<z.infer<typeof checkReport>, CheckReport> = true;

const CHECK_REPORT_SCHEMA = jsonSchemaOf(
  checkReport.meta({ title: "x4-modkit check report" }),
  "output",
);

const logHeader = z.object({ started: z.string().optional(), gameVersion: z.string().optional(), build: z.string().optional() });
const _logHeader: SameType<z.infer<typeof logHeader>, LogHeader> = true;

const fileRead = z.object({
  line: int,
  path: z.string(),
  error: int.optional(),
  truncated: z.literal(true).optional(),
  layer: z.string().optional(),
});
const _fileRead: SameType<z.infer<typeof fileRead>, FileRead> = true;

const logCheckReport = checkReport.extend({
  log: z.object({ path: z.string(), header: logHeader, trace: z.array(fileRead).optional() }).optional(),
});
const _logCheckReport: SameType<z.infer<typeof logCheckReport>, LogCheckReport> = true;

const LOG_CHECK_REPORT_SCHEMA = jsonSchemaOf(
  logCheckReport.meta({ title: "x4-modkit log check report" }),
  "output",
);


// --- x4.env and errors ---

/** Where `resolveConfig` reads a key from, highest precedence first. Contract (ADR 0002). */
const CONFIG_PRECEDENCE = [
  "argument",
  "environment",
  "repo-file",
  "main-checkout-file",
  "user-file",
  "content-xml",
] as const satisfies readonly ConfigSource["kind"][];
const _precedence: Exclude<ConfigSource["kind"], (typeof CONFIG_PRECEDENCE)[number]> extends never ? true : false =
  true;

const ALL_CONFIG_KEYS = [...CONFIG_KEYS, ...RUNNER_CONFIG_KEYS];

const CONFIG_KEY_DESCRIPTIONS: Record<(typeof ALL_CONFIG_KEYS)[number], string> = {
  X4_PATH: "The game folder: the base game's catalogs plus extensions/.",
  X4_MOD_PATH:
    "The mod under development (a folder holding content.xml). Optional when the repo has a single content.xml " +
    "at its root or one folder down, else down to four folders (source content-xml). A test extension (a folder " +
    "with content.xml and tests.xml) is never the mod.",
  X4_LOG: "The debug log of one launch.",
  X4_EXE:
    "x4-mod-runner: the game executable to launch. Unset, the runner uses X4_nonsteam.exe under X4_PATH if it " +
    "exists, else X4.exe.",
  X4_PROFILE_ROOT:
    "x4-mod-runner: the folder holding X4's profiles. Unset, the runner uses the Windows Documents folder " +
    "(following redirects) plus \\Egosoft\\X4.",
  X4_TEST_PROFILE_ID:
    "x4-mod-runner: the numeric -personalfolderid of the test profile the runner owns. Unset, the runner uses " +
    "one modkit default shared by every repo.",
  X4_RUN_ARCHIVE:
    "x4-mod-runner: the folder run records are archived in. Unset, the runner uses " +
    "$XDG_STATE_HOME/x4-modkit/runs (%LOCALAPPDATA% on Windows).",
  X4_GAME_LOCK_WAIT: "x4-mod-runner: how long a run waits for the game lock. Unset, the runner's default.",
  X4_GAME_LOCK_STALE:
    "x4-mod-runner: how old the game lock's heartbeat must be before it is taken over as stale. Unset, the " +
    "runner's default.",
  X4_GAME_LOCK_POLL: "x4-mod-runner: how often a waiting run checks the game lock. Unset, the runner's default.",
  X4_GAME_LOCK_BUDGET:
    "x4-mod-runner: the game lock hold budget; a run over it only warns. Unset, the runner uses 5min.",
};

/**
 * The keys of `x4.env` (a dotenv file) and their precedence. The file is not
 * JSON; this schema describes its key/value pairs as an object. Other keys
 * are ignored, and left free for later tools.
 */
const X4_ENV_SCHEMA = {
  ...jsonSchemaOf(
    z
      .object(Object.fromEntries(ALL_CONFIG_KEYS.map((key) => [key, z.string().describe(CONFIG_KEY_DESCRIPTIONS[key]).optional()])))
      .catchall(z.string())
      .meta({
        title: `${CONFIG_FILE} keys`,
        description:
          `The keys read from ${CONFIG_FILE} (dotenv). Each key is resolved separately; x-precedence lists ` +
          "its sources, highest first. A worktree also reads the main checkout's file, and every repo falls back " +
          "to $XDG_CONFIG_HOME/x4-modkit/x4.env.",
      }),
    "input",
  ),
  "x-precedence": [...CONFIG_PRECEDENCE],
};

/** A tool error's `structuredContent` (`isError: true`) and a `ModkitError`'s contract fields. */
const MODKIT_ERROR_SCHEMA = jsonSchemaOf(
  z
    .object({
      error: z.object({
        code: openEnum(MODKIT_ERROR_CODES),
        message: z.string().describe("Not contract: the wording may change in any release."),
        details: z.record(z.string(), z.unknown()).describe("Typed per code (ModkitErrorDetailsMap)."),
      }),
    })
    .meta({ title: "x4-modkit error" }),
  "output",
);

/** The JSON Schemas committed under `schemas/` and shipped as `x4-modkit/schemas/<file>`. */
export const PUBLISHED_SCHEMAS: Record<string, Record<string, unknown>> = {
  "allowlist.schema.json": ALLOWLIST_SCHEMA,
  "check-report.schema.json": CHECK_REPORT_SCHEMA,
  "log-check-report.schema.json": LOG_CHECK_REPORT_SCHEMA,
  "modkit-error.schema.json": MODKIT_ERROR_SCHEMA,
  "x4-env.schema.json": X4_ENV_SCHEMA,
};
