import {
  closeCatalogs,
  currentPathHost,
  resolveStack,
  stackFingerprint,
  type PathHost,
  type ResolveStackOptions,
  type Stack,
} from "x4-modkit";

/** How many entries the cache keeps before dropping the least recently used. */
export type CacheLimits = {
  /** Resolved stacks, one per distinct stack argument. Default 8. */
  stacks?: number;
  /** Results computed on a stack: merged files, schema answers. Default 32 (a merged file can be large). */
  results?: number;
};

/**
 * How long a stack's fingerprint is trusted on WSL for an install on a Windows
 * drive (`<automount root><drive letter>/…`), where every stat crosses drvfs
 * and a fingerprint costs about 100 ms. Elsewhere it is re-checked on every call.
 */
export const FRESHNESS_WINDOW_MS = 1000;

/** What the cache runs against. */
export type CacheEnvironment = {
  /** Decides whether the freshness window applies. Default: the running system's. */
  pathHost?: PathHost;
  /** Milliseconds on a monotonic clock. Default `performance.now`. */
  now?: () => number;
};

/** A resolved stack, its fingerprint, and when that fingerprint was last confirmed (stats started). */
type StackEntry = { stack: Stack; fingerprint: string; checkedAt: number };

/**
 * The server's in-memory cache, for the life of the process: resolved stacks
 * and what tools compute on them, keyed by the stack's fingerprint (each
 * source's path, size and mtime). Every lookup re-checks the fingerprint, so
 * an edit to one layer's file re-resolves that stack and drops its results
 * while other stacks stay cached. On WSL, for an install under the automount
 * root (on a Windows drive), a fingerprint confirmed less than {@link FRESHNESS_WINDOW_MS} ago is
 * trusted without re-checking, so an edit there is seen once that window has
 * passed rather than on the very next call. A reused stack also keeps everything core
 * caches per stack object: catalog indexes, folder listings, id indexes and
 * XSDs. Nothing is written to disk.
 */
export class StackCache {
  readonly #stacks: Lru<Promise<StackEntry>>;
  readonly #results: Lru<Promise<unknown>>;
  readonly #fingerprints = new WeakMap<Stack, string>();
  readonly #pathHost: PathHost;
  readonly #now: () => number;

  constructor(limits: CacheLimits = {}, environment: CacheEnvironment = {}) {
    this.#stacks = new Lru(limits.stacks ?? 8);
    this.#results = new Lru(limits.results ?? 32);
    this.#pathHost = environment.pathHost ?? currentPathHost();
    this.#now = environment.now ?? (() => performance.now());
  }

  /** The stack {@link resolveStack} would give, reused while its fingerprint holds. */
  async stack(install: string, top: string, options: ResolveStackOptions = {}): Promise<Stack> {
    const key = JSON.stringify([
      install,
      top,
      options.extraLayers ?? [],
      options.disabled ?? [],
      options.order ?? null,
      options.preferLooseFiles ?? false,
    ]);
    const cached = this.#stacks.get(key);
    if (cached) {
      const entry = await cached.catch(() => undefined);
      if (entry) {
        if (this.#withinWindow(entry)) return entry.stack;
        const { fingerprint, checkedAt } = await this.#fingerprint(entry.stack);
        if (fingerprint === entry.fingerprint) {
          entry.checkedAt = Math.max(entry.checkedAt, checkedAt);
          return entry.stack;
        }
        this.#dropResults(entry.fingerprint);
      }
    }
    const fresh = (async (): Promise<StackEntry> => {
      const stack = await resolveStack(install, top, options);
      const { fingerprint, checkedAt } = await this.#fingerprint(stack);
      this.#fingerprints.set(stack, fingerprint);
      return { stack, fingerprint, checkedAt };
    })();
    this.#stacks.set(key, fresh);
    fresh.catch(() => this.#stacks.delete(key, fresh));
    return (await fresh).stack;
  }

  /**
   * `compute()`'s result for `stack` and `args`, computed once per stack
   * fingerprint. A stack the cache didn't resolve is never memoized.
   */
  memo<T>(stack: Stack, kind: string, args: unknown, compute: () => Promise<T>): Promise<T> {
    const fingerprint = this.#fingerprints.get(stack);
    if (fingerprint === undefined) return compute();
    const key = `${fingerprint}\0${kind}\0${JSON.stringify(args)}`;
    let result = this.#results.get(key) as Promise<T> | undefined;
    if (!result) {
      result = compute();
      this.#results.set(key, result);
      const stored = result;
      stored.catch(() => this.#results.delete(key, stored));
    }
    return result;
  }

  /** Forgets everything and closes the catalog files the cached stacks kept open. */
  async close(): Promise<void> {
    const entries = await Promise.all(this.#stacks.values().map((e) => e.catch(() => undefined)));
    this.#stacks.clear();
    this.#results.clear();
    const folders = new Set(entries.flatMap((e) => e?.stack.layers.map((l) => l.folder) ?? []));
    await Promise.all([...folders].map((folder) => closeCatalogs(folder)));
  }

  /** `stack`'s fingerprint, and the time its stats started: an edit after that time is seen by the next check. */
  async #fingerprint(stack: Stack): Promise<{ fingerprint: string; checkedAt: number }> {
    const checkedAt = this.#now();
    return { fingerprint: await stackFingerprint(stack), checkedAt };
  }

  /** Whether `entry`'s fingerprint is still trusted without a re-check: only on WSL, for an install on a Windows drive. */
  #withinWindow(entry: StackEntry): boolean {
    return onWindowsDrive(entry.stack.install, this.#pathHost) && this.#now() - entry.checkedAt < FRESHNESS_WINDOW_MS;
  }

  #dropResults(fingerprint: string): void {
    for (const key of this.#results.keys()) if (key.startsWith(`${fingerprint}\0`)) this.#results.delete(key);
  }
}

/** Whether `path` is on WSL under `<automount root><drive letter>`, i.e. on drvfs. */
function onWindowsDrive(path: string, host: PathHost): boolean {
  if (host.kind !== "wsl" || !path.startsWith(host.automountRoot)) return false;
  return /^[a-z](?:\/|$)/i.test(path.slice(host.automountRoot.length));
}

/** A `Map` in least-recently-used order: reads move an entry to the end, writes past the cap drop the first. */
class Lru<V> {
  readonly #map = new Map<string, V>();
  readonly #max: number;

  constructor(max: number) {
    this.#max = Math.max(1, max);
  }

  get(key: string): V | undefined {
    const value = this.#map.get(key);
    if (value !== undefined) {
      this.#map.delete(key);
      this.#map.set(key, value);
    }
    return value;
  }

  set(key: string, value: V): void {
    this.#map.delete(key);
    this.#map.set(key, value);
    while (this.#map.size > this.#max) this.#map.delete(this.#map.keys().next().value!);
  }

  /** Deletes `key`, only while it still holds `value` when one is given. */
  delete(key: string, value?: V): void {
    if (value === undefined || this.#map.get(key) === value) this.#map.delete(key);
  }

  keys(): string[] {
    return [...this.#map.keys()];
  }

  values(): V[] {
    return [...this.#map.values()];
  }

  clear(): void {
    this.#map.clear();
  }
}
