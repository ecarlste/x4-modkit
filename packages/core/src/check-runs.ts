import { join } from "node:path";
import { ALLOWLIST_FILE, loadAllowlist, type Allowlist } from "./allowlist.ts";
import { findRepoRoot, requireConfigKey, resolveConfig, type ResolveConfigOptions } from "./config.ts";
import { allowedOrders, resolveStack, VANILLA_ID, type ResolveStackOptions, type Stack } from "./stack.ts";

/** One stack a stack-based check (patches, references) checks. */
export type CheckStackOptions = ResolveStackOptions & { top?: string };

/** What the stack-based checks share: config, the stacks, their orders and the allowlist. Internal. */
export type CheckRunsOptions = ResolveConfigOptions & {
  cwd: string;
  stack?: CheckStackOptions | CheckStackOptions[];
  orders?: "default" | "all";
  allowlist?: string | Allowlist;
};

/** A resolved stack of a check, with what it was resolved from. Internal. */
export type CheckStack = { top: string; options: CheckStackOptions; stack: Stack };

/**
 * Resolves config and every stack a check asks for: `top` defaults to
 * `X4_MOD_PATH`, else vanilla. Throws the config and stack errors. Internal.
 */
export async function resolveCheckStacks(options: CheckRunsOptions): Promise<{ install: string; stacks: CheckStack[] }> {
  const config = resolveConfig(options.cwd, options);
  const install = requireConfigKey(config, "X4_PATH");
  const defaultTop = () =>
    config.keys.X4_MOD_PATH || config.modCandidates.length > 1 ? requireConfigKey(config, "X4_MOD_PATH") : VANILLA_ID;
  const stacks: CheckStack[] = [];
  for (const opts of Array.isArray(options.stack) ? options.stack : [options.stack ?? {}]) {
    const top = opts.top ?? defaultTop();
    stacks.push({ top, options: opts, stack: await resolveStack(install, top, opts) });
  }
  if (stacks.length === 0) throw new Error("a check needs at least one stack");
  return { install, stacks };
}

/** The check's allowlist: the one given, or the file (default `x4-allowlist.json` at the repo root). Internal. */
export function checkAllowlist(options: CheckRunsOptions): Allowlist {
  return typeof options.allowlist === "object"
    ? options.allowlist
    : loadAllowlist(options.allowlist ?? join(findRepoRoot(options.cwd) ?? options.cwd, ALLOWLIST_FILE));
}

/**
 * The runs of one of a check's stacks (the `s`th of `count`): the stack in
 * its own order, then with `orders: "all"` every other allowed order. Ids:
 * `default`, `order-2`… for one stack; `stack-1`, `stack-1.order-2`… for
 * several. Internal.
 */
export async function stackRuns(
  install: string,
  { top, options, stack }: CheckStack,
  s: number,
  count: number,
  orders: "default" | "all" = "default",
): Promise<{ id: string; stack: Stack }[]> {
  const prefix = count > 1 ? `stack-${s + 1}` : "";
  const ordered = [stack];
  if (orders === "all") {
    const own = stack.layers.map((l) => l.id).join("\u0000");
    for (const order of allowedOrders(stack).orders) {
      if (order.join("\u0000") !== own) ordered.push(await resolveStack(install, top, { ...options, order }));
    }
  }
  return ordered.map((run, o) => ({
    id: o === 0 ? prefix || "default" : prefix ? `${prefix}.order-${o + 1}` : `order-${o + 1}`,
    stack: run,
  }));
}
