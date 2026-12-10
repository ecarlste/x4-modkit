import { existsSync } from "node:fs";
import { isAbsolute, join, resolve as resolvePath } from "node:path";
import { ALLOWLIST_FILE, loadAllowlist, type Allowlist } from "./allowlist.ts";
import { findRepoRoot, requireConfigKey, resolveConfig, type ResolveConfigOptions, type ResolvedConfig } from "./config.ts";
import { ModkitError } from "./errors.ts";
import { CONTENT_XML } from "./content-xml.ts";
import { allowedOrders, resolveStack, type ResolveStackOptions, type Stack } from "./stack.ts";

/**
 * One stack a check resolves: `top` and how to build it. With no `top`: the
 * repo's one test extension on top of `X4_MOD_PATH` (the mod as an extra
 * layer), else `X4_MOD_PATH`; with neither, `mod-not-found`.
 */
export type CheckStackOptions = ResolveStackOptions & { top?: string };

/**
 * How a check resolves a stack: {@link resolveStack} by default. A
 * long-lived caller (the MCP server) passes one that reuses cached stacks.
 */
export type StackResolver = (install: string, top: string, options: ResolveStackOptions) => Promise<Stack>;

/** What the stack-based checks share: config, the stacks, their orders and the allowlist. Internal. */
export type CheckRunsOptions = ResolveConfigOptions & {
  cwd: string;
  stack?: CheckStackOptions | CheckStackOptions[];
  orders?: "default" | "all";
  allowlist?: string | Allowlist;
  resolveStack?: StackResolver;
};

/** A resolved stack of a check, with what it was resolved from. Internal. */
export type CheckStack = { top: string; options: CheckStackOptions; stack: Stack };

/**
 * Resolves config and every stack a check asks for. A stack naming no `top`
 * gets the default stack ({@link CheckStackOptions}). Also returns the judged
 * layers a check defaults to, by content id: the first stack's top, or for a
 * default stack with a test extension, the mod and the test extension.
 * Throws the config and stack errors, and `mod-not-found`. Internal.
 */
export async function resolveCheckStacks(
  options: CheckRunsOptions,
  config: ResolvedConfig = resolveConfig(options.cwd, options),
): Promise<{ install: string; stacks: CheckStack[]; judge: string[] }> {
  const resolve = options.resolveStack ?? resolveStack;
  const install = requireConfigKey(config, "X4_PATH");
  const stacks: CheckStack[] = [];
  let judge: string[] | undefined;
  for (const given of Array.isArray(options.stack) ? options.stack : [options.stack ?? {}]) {
    const opts = layerFoldersFrom(options.cwd, given);
    const mod = opts.top ?? defaultMod(config);
    const [testExtension, ...more] = config.testExtensions ?? [];
    // With no top given, the repo's one test extension is the top, with the mod as an extra layer.
    const withTestExtension = opts.top === undefined && testExtension !== undefined && more.length === 0 && !samePath(testExtension, mod);
    const top = withTestExtension ? testExtension : mod;
    const stackOptions = withTestExtension ? { ...opts, extraLayers: [mod, ...(opts.extraLayers ?? [])] } : opts;
    const stack = await resolve(install, top, stackOptions);
    stacks.push({ top, options: stackOptions, stack });
    const modId = withTestExtension ? stack.layers.find((l) => samePath(l.folder, mod))?.id : undefined;
    judge ??= modId === undefined ? [stack.top] : [modId, stack.top];
  }
  if (stacks.length === 0) throw new Error("a check needs at least one stack");
  return { install, stacks, judge: judge! };
}

/**
 * The stack options with each relative `top` and `extraLayers` path made
 * absolute against `cwd`, so that it is never looked for under
 * `process.cwd()`: an argument that looks like a path (it has a separator or
 * starts with `.`), or that names a layer folder under `cwd`. Any other
 * argument is a content id, kept as given.
 */
function layerFoldersFrom(cwd: string, opts: CheckStackOptions): CheckStackOptions {
  const asLayerFolder = (arg: string) => {
    if (isAbsolute(arg)) return arg;
    const path = resolvePath(cwd, arg);
    return /[\\/]/.test(arg) || arg.startsWith(".") || existsSync(join(path, CONTENT_XML)) ? path : arg;
  };
  return {
    ...opts,
    ...(opts.top !== undefined && { top: asLayerFolder(opts.top) }),
    ...(opts.extraLayers !== undefined && { extraLayers: opts.extraLayers.map(asLayerFolder) }),
  };
}

/** `X4_MOD_PATH`, or `mod-not-found` when nothing sets it and no candidate was found. */
function defaultMod(config: ResolvedConfig): string {
  if (config.keys.X4_MOD_PATH || config.modCandidates.length > 1) return requireConfigKey(config, "X4_MOD_PATH");
  const folders = config.modSearched ?? [];
  throw new ModkitError(
    "mod-not-found",
    { searched: [...config.searched], folders: [...folders] },
    `No mod to check: no top layer was given, X4_MOD_PATH is not set (searched: ${config.searched.join(", ")}) ` +
      `and no content.xml was found${folders.length ? ` (looked in ${folders.length} folders under ${folders[0]})` : " (no repo)"}. ` +
      `Set X4_MOD_PATH to the mod folder, or pass the stack's top.`,
  );
}

function samePath(a: string, b: string): boolean {
  return resolvePath(a) === resolvePath(b);
}

/** The check's allowlist: the one given, or the file (relative to `cwd`; default `x4-allowlist.json` at the repo root). Internal. */
export function checkAllowlist(options: CheckRunsOptions): Allowlist {
  return typeof options.allowlist === "object"
    ? options.allowlist
    : loadAllowlist(
        options.allowlist === undefined
          ? join(findRepoRoot(options.cwd) ?? options.cwd, ALLOWLIST_FILE)
          : resolvePath(options.cwd, options.allowlist),
      );
}

/**
 * The runs of one of a check's stacks (the `s`th of `count`): the stack in
 * its own order, then with `orders: "all"` every other allowed order. Ids:
 * `default`, `order-2`… for one stack; `stack-1`, `stack-1.order-2`… for
 * several. `truncated` when there were more allowed orders than `allowedOrders`
 * gives. Internal.
 */
export async function stackRuns(
  install: string,
  { top, options, stack }: CheckStack,
  s: number,
  count: number,
  orders: "default" | "all" = "default",
  resolve: StackResolver = resolveStack,
): Promise<{ runs: { id: string; stack: Stack }[]; truncated: boolean }> {
  const prefix = count > 1 ? `stack-${s + 1}` : "";
  const ordered = [stack];
  let truncated = false;
  if (orders === "all") {
    const own = stack.layers.map((l) => l.id).join("\u0000");
    const allowed = allowedOrders(stack);
    truncated = allowed.truncated;
    for (const order of allowed.orders) {
      if (order.join("\u0000") !== own) ordered.push(await resolve(install, top, { ...options, order }));
    }
  }
  const runs = ordered.map((run, o) => ({
    id: o === 0 ? prefix || "default" : prefix ? `${prefix}.order-${o + 1}` : `order-${o + 1}`,
    stack: run,
  }));
  return { runs, truncated };
}
