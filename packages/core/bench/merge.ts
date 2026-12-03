/**
 * Merge speed against the spec's target, on the real install. Reports, never
 * fails: run it by hand with `npm run bench [-- <top> [--extra <folder|id>]...]`.
 *
 * Target (8.00 + DLC + SWI, cold, including catalog reading): full merge of
 * every file the extensions touch ≤ 15 s; any single `mergedFile` ≤ 2 s;
 * 90th-percentile file ≤ 50 ms.
 *
 * `X4_PATH` comes from `resolveConfig` (arguments, environment, `x4.env`).
 * `<top>` (a folder or content id, e.g. "SW Interworlds") defaults to
 * `X4_MOD_PATH`, else every installed `ego_dlc_*` is stacked on vanilla.
 * Without `X4_PATH` it says so and exits 0.
 */
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { listSourceFiles, resolveConfig, resolveStack, type Stack } from "../src/index.ts";
import { mergeDocument, toMergedNodes } from "../src/merge/merged-file.ts";
import { xpathEvaluator } from "../src/xml/evaluate.ts";
import { createFastEvaluator } from "../src/xml/fast-path.ts";
import { orderStats } from "../src/xml/order.ts";

const TARGET = { totalMs: 15_000, fileMs: 2_000, p90Ms: 50 };

const start = performance.now();
const args = process.argv.slice(2);
const extra: string[] = [];
let top: string | undefined;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--extra") extra.push(args[++i]!);
  else top = args[i];
}

const config = await resolveConfig(process.cwd());
const install = config.keys.X4_PATH?.value;
if (!install) {
  console.log("bench: X4_PATH is not set (argument, environment or x4.env); nothing to measure.");
  process.exit(0);
}
top ??= config.keys.X4_MOD_PATH?.value;
if (!top) {
  // Every installed Egosoft DLC: the last one on top, the rest as extra layers.
  const folders = (await readdir(join(install, "extensions"), { withFileTypes: true }).catch(() => []))
    .filter((d) => d.isDirectory() && d.name.startsWith("ego_dlc_"))
    .map((d) => join(install, "extensions", d.name));
  top = folders.pop() ?? "vanilla";
  extra.push(...folders);
}

let stack: Stack;
try {
  stack = await resolveStack(install, top, { extraLayers: extra });
} catch (error) {
  console.log(`bench: cannot resolve the stack: ${(error as Error).message}`);
  process.exit(0);
}

// Every XML game path an extension layer ships.
const paths = new Set<string>();
for (const layer of stack.layers.slice(1)) {
  for (const source of layer.sources) {
    for (const p of await listSourceFiles(source)) if (p.endsWith(".xml") && p !== "content.xml") paths.add(p);
  }
}
const setupMs = performance.now() - start;

const shapes = new Map<string, number>();
const fallback = {
  evaluate: (expression: string, doc: Parameters<typeof xpathEvaluator.evaluate>[1]) => {
    const s = shape(expression);
    shapes.set(s, (shapes.get(s) ?? 0) + 1);
    return xpathEvaluator.evaluate(expression, doc);
  },
};
const totals = { fast: 0, fallback: 0, fastMs: 0, fallbackMs: 0, ops: 0, failed: 0 };
const times: { path: string; ms: number }[] = [];
for (const path of [...paths].sort()) {
  const evaluator = createFastEvaluator(fallback);
  const t0 = performance.now();
  try {
    const merged = await mergeDocument(stack, path, { evaluator });
    if (merged.doc) toMergedNodes(merged.doc);
    totals.ops += merged.outcomes.length;
  } catch (error) {
    totals.failed++;
    console.log(`  ${path}: ${(error as Error).message}`);
  }
  times.push({ path, ms: performance.now() - t0 });
  for (const k of ["fast", "fallback", "fastMs", "fallbackMs"] as const) totals[k] += evaluator.stats[k];
}
const totalMs = performance.now() - start;

const sorted = times.map((t) => t.ms).sort((a, b) => a - b);
const pct = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
const slowest = [...times].sort((a, b) => b.ms - a.ms).slice(0, 5);
const verdict = (ms: number, target: number) => `${ms.toFixed(ms < 100 ? 1 : 0)} ms (target ≤ ${target} ms: ${ms <= target ? "met" : "MISSED"})`;
const selects = totals.fast + totals.fallback;

console.log(`stack: ${stack.layers.map((l) => l.id).join(" → ")} (game ${stack.gameVersion})`);
console.log(`files: ${times.length} (${totals.failed} failed), ops: ${totals.ops}`);
console.log(`setup (config, stack, catalog indexes, listing): ${setupMs.toFixed(0)} ms`);
console.log(`full merge, cold: ${verdict(totalMs, TARGET.totalMs)}`);
console.log(`slowest file: ${verdict(slowest[0]?.ms ?? 0, TARGET.fileMs)}`);
console.log(`p90 file: ${verdict(pct(0.9), TARGET.p90Ms)}   p50 ${pct(0.5).toFixed(1)} ms, p99 ${pct(0.99).toFixed(0)} ms`);
for (const s of slowest) console.log(`  ${s.ms.toFixed(0).padStart(6)} ms  ${s.path}`);
console.log(
  `selects: ${selects}, fast path ${totals.fast} (${((100 * totals.fast) / Math.max(1, selects)).toFixed(1)}%, ` +
    `${totals.fastMs.toFixed(0)} ms), fallback ${totals.fallback} (${totals.fallbackMs.toFixed(0)} ms), full relabels ${orderStats.relabels}`,
);
console.log("most common fallback shapes:");
for (const [s, n] of [...shapes].sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`  ${String(n).padStart(5)}  ${s}`);
console.log(`peak RSS: ${(process.resourceUsage().maxRSS / 1024).toFixed(0)} MB`);

/** An expression with its literals and numbers blanked, to count shapes. */
function shape(expression: string): string {
  return expression.replace(/'[^']*'|"[^"]*"/g, "'…'").replace(/\b\d+(\.\d+)?\b/g, "N");
}
