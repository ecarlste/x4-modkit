/**
 * What a stack fingerprint costs, and what the MCP server's stack cache saves
 * on a hit, on the real install. Reports, never fails: run it by hand with
 * `npm run bench:fingerprint [-- <top>]`.
 *
 * For vanilla, then for `<top>`, it times `stackFingerprint` over 12 calls
 * (min, median, max), then a cache hit: 6 back-to-back `StackCache.stack`
 * calls (inside the freshness window on a WSL install on a Windows drive, so
 * about 0 ms there; a full fingerprint check elsewhere), then one call after
 * the window has passed.
 *
 * It lives in the MCP package because `StackCache` is internal to it.
 * `X4_PATH` comes from `resolveConfig` (arguments, environment, `x4.env`).
 * `<top>` (a folder or content id) defaults to `X4_MOD_PATH`, else every
 * installed `ego_dlc_*` stacked on vanilla, as `npm run bench` does. Without
 * `X4_PATH` it says so and exits 0. It prints the load average before and
 * after, and warns when the machine is too busy for the timings to hold.
 */
import { setTimeout as sleep } from "node:timers/promises";
import { currentPathHost, resolveConfig, resolveStack, stackFingerprint, type ResolveStackOptions } from "x4-modkit";
import { defaultTop, reportLoad } from "../../../scripts/bench.ts";
import { FRESHNESS_WINDOW_MS, StackCache } from "../src/cache.ts";

const FINGERPRINT_CALLS = 12;
const CACHE_HITS = 6;

const config = resolveConfig(process.cwd());
const install = config.keys.X4_PATH?.value;
if (!install) {
  console.log("bench: X4_PATH is not set (argument, environment or x4.env); nothing to measure.");
  process.exit(0);
}
let top = process.argv[2] ?? config.keys.X4_MOD_PATH?.value;
let options: ResolveStackOptions = {};
if (!top) {
  const fallback = await defaultTop(install);
  top = fallback.top;
  options = { extraLayers: fallback.extra };
}

const host = currentPathHost();
console.log(`install: ${install} (${host.kind} host)`);
reportLoad("before");
const runs: [string, ResolveStackOptions][] = [["vanilla", {}]];
if (top !== "vanilla") runs.push([top, options]);
for (const [runTop, runOptions] of runs) await bench(runTop, runOptions);
reportLoad("after");

async function bench(runTop: string, runOptions: ResolveStackOptions): Promise<void> {
  let stack;
  try {
    stack = await resolveStack(install!, runTop, runOptions);
  } catch (error) {
    console.log(`\n${runTop}: cannot resolve the stack: ${(error as Error).message}`);
    return;
  }
  const sources = stack.layers.reduce((n, l) => n + l.sources.length, 0);
  console.log(`\nstack: ${stack.layers.map((l) => l.id).join(" → ")} (${sources} sources)`);

  const times: number[] = [];
  for (let i = 0; i < FINGERPRINT_CALLS; i++) times.push(await time(() => stackFingerprint(stack)));
  times.sort((a, b) => a - b);
  const median = (times[(times.length - 1) >> 1]! + times[times.length >> 1]!) / 2;
  console.log(
    `stackFingerprint × ${FINGERPRINT_CALLS}: min ${ms(times[0]!)}, median ${ms(median)}, max ${ms(times.at(-1)!)}`,
  );

  const cache = new StackCache();
  try {
    await cache.stack(install!, runTop, runOptions);
    const hits: number[] = [];
    for (let i = 0; i < CACHE_HITS; i++) hits.push(await time(() => cache.stack(install!, runTop, runOptions)));
    console.log(`cache hit × ${CACHE_HITS}, back to back: ${hits.map(ms).join(", ")}`);
    await sleep(FRESHNESS_WINDOW_MS);
    console.log(
      `cache hit after the ${FRESHNESS_WINDOW_MS} ms freshness window: ${ms(await time(() => cache.stack(install!, runTop, runOptions)))}`,
    );
  } finally {
    await cache.close();
  }
}

async function time(run: () => Promise<unknown>): Promise<number> {
  const start = performance.now();
  await run();
  return performance.now() - start;
}

function ms(value: number): string {
  return `${value.toFixed(value < 10 ? 2 : 1)} ms`;
}
