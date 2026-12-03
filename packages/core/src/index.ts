export {
  CONFIG_FILE,
  CONFIG_KEYS,
  requireConfigKey,
  resolveConfig,
  type ConfigKey,
  type ConfigSource,
  type ResolveConfigOptions,
  type ResolvedConfig,
  type ResolvedKey,
} from "./config.ts";
export { currentPathHost, detectPathHost, toNativePath, type PathHost, type PathHostInputs } from "./paths.ts";
export { toGamePath } from "./game-path.ts";
export { listSourceFiles, readSourceFile, type Source } from "./sources.ts";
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
export { isModkitError, ModkitError, type ModkitErrorCode, type ModkitErrorDetailsMap } from "./errors.ts";
export { mergedFile } from "./merge/merged-file.ts";
export { listFiles, type ListFilesOptions } from "./merge/list-files.ts";
export { mergedXml } from "./merge/serialize.ts";
export { MERGE_RULES, type MergeRule, type RuleStatus } from "./merge/rules.ts";
export type {
  FileContribution,
  FileList,
  ListedFile,
  ShadowedDefinition,
  Location,
  MergedElement,
  MergedFile,
  MergedNode,
  OpKind,
  OpOutcome,
  OpOutcomeKind,
} from "./merge/types.ts";
