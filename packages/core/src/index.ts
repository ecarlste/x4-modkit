export {
  CONFIG_FILE,
  CONFIG_KEYS,
  requireConfigKey,
  resolveConfig,
  RUNNER_CONFIG_KEYS,
  type ConfigKey,
  type ConfigSource,
  type ResolveConfigOptions,
  type ResolvedConfig,
  type ResolvedKey,
  type RunnerConfigKey,
} from "./config.ts";
export { currentPathHost, detectPathHost, toNativePath, type PathHost, type PathHostInputs } from "./paths.ts";
export { toGamePath } from "./game-path.ts";
export { closeCatalogs, listSourceFiles, readSourceFile, type Source } from "./sources.ts";
export { stackFingerprint } from "./fingerprint.ts";
export { parseContentXml, type ContentInfo } from "./content-xml.ts";
export {
  allowedOrders,
  resolveStack,
  summarizeStack,
  VANILLA_ID,
  type StackSummary,
  type Layer,
  type LayerDependency,
  type ResolveStackOptions,
  type Stack,
  type UnreadFile,
} from "./stack.ts";
export {
  schema,
  type SchemaAttribute,
  type SchemaChild,
  type SchemaQuery,
  type SchemaResult,
  type SchemaValue,
} from "./schema.ts";
export { isModkitError, MODKIT_ERROR_CODES, ModkitError, type ModkitErrorCode, type ModkitErrorDetailsMap } from "./errors.ts";
export {
  buildIdIndex,
  findId,
  type BuildIdIndexOptions,
  type Definition,
  type FindIdOptions,
  type FindIdResult,
  type IdIndex,
  type IdKindMatch,
  type Reference,
} from "./id-index.ts";
export {
  DEFAULT_ID_SCOPE,
  ID_KINDS,
  type DefinitionSpec,
  type IdKind,
  type IdKindName,
  type ReferenceShape,
} from "./id-kinds.ts";
export { parseTextId, textId } from "./text-references.ts";
export { mergedFile, type MergedFileOptions } from "./merge/merged-file.ts";
export { listFiles, type ListFilesOptions } from "./merge/list-files.ts";
export { mergedText, type MergedText, type TextEntry } from "./merge/text.ts";
export { mergedXml, PROVENANCE_NAMESPACE, type MergedXmlOptions } from "./merge/serialize.ts";
export { MERGE_RULES, type MergeRule, type RuleStatus } from "./merge/rules.ts";
export type {
  DiffLint,
  DiffLintKind,
  FileContribution,
  FileList,
  ListedFile,
  UnparsedFile,
  ShadowedDefinition,
  Location,
  MergedElement,
  MergedFile,
  MergedNode,
  OpKind,
  OpOutcome,
  OpOutcomeKind,
} from "./merge/types.ts";
export {
  ALLOWLIST_FILE,
  loadAllowlist,
  type AllowableOpOutcome,
  type Allowlist,
  type AllowlistEntry,
  type AllowlistEnvelope,
  type AllowlistMatcher,
  type DefMatcher,
  type FileMatcher,
  type IfMatcher,
  type LogMatcher,
  type AllowlistWhen,
  type OpMatcher,
  type RefMatcher,
} from "./allowlist.ts";
export { ALLOWLIST_SCHEMA, CHECK_REPORT_SCHEMA, LOG_CHECK_REPORT_SCHEMA } from "./published-schemas.ts";
export {
  formatReport,
  OP_OUTCOME_KINDS,
  type BrokenFile,
  type CheckName,
  type CheckReason,
  type CheckReport,
  type CheckRun,
  type CheckStatus,
  type EntryRef,
  type Finding,
  type FindingSubject,
  type FindingWhy,
  type FileProblem,
  type FormatReportOptions,
  type IfProblem,
  type RunProblem,
  type TestResult,
  type Verdict,
} from "./report.ts";
export {
  checkPatches,
  judgeOutcomes,
  type CheckPatchesOptions,
  type JudgeOutcomesOptions,
  type PatchRun,
} from "./check-patches.ts";
export type { CheckStackOptions, StackResolver } from "./check-runs.ts";
export { checkLayerFiles, type CheckLayerFilesOptions } from "./check-layer-files.ts";
export {
  checkReferences,
  judgeReferences,
  type CheckReferencesOptions,
  type JudgeReferencesOptions,
  type ReferenceRun,
  type ResolvedReference,
} from "./check-references.ts";
export {
  fileReadTrace,
  logStack,
  readLog,
  scopeLog,
  type FileRead,
  type KnownLogMessage,
  type KnownLogMessageKind,
  type Log,
  type LogHeader,
  type LogLevel,
  type LogLine,
  type LogScope,
  type LogStack,
} from "./log.ts";
export {
  checkLog,
  judgeLog,
  type CheckLogOptions,
  type JudgeLogOptions,
  type LogCheckReport,
  type LogSummary,
} from "./check-log.ts";
export {
  checkGameTests,
  inGameRunPassed,
  judgeGameTests,
  type CheckGameTestsOptions,
  type InGameRunReports,
  type JudgeGameTestsOptions,
} from "./check-game-tests.ts";
