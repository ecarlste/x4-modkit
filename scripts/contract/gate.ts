// The contract gate, lockfile layer (ADR 0002).
//
//   npm run contract                 check: lockfiles fresh, and a break since the last
//                                    release tag is declared under ### Breaking
//   npm run contract -- --update     regenerate contract/{tools.json,plugin.json,api,schemas,runner}
//   npm run contract -- --base <ref> compare against <ref> instead of the last release tag
//   npm run contract -- --release vX.Y.Z
//                                    release.yml: refuse a bump smaller than the changes
//                                    since the previous release tag need
//
// Without --release or --base, a version in the package files above the last release tag is a release
// not tagged yet (a release PR, or main between merging it and tagging), judged as with --release.
//
// The npm script builds first: api-extractor reads the emitted .d.ts.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { bumpAtLeast, bumpBetween, hasHeading, unreleased, type Bump } from "../changelog.ts";
import { classifyContract, worst, type Change, type Lockfiles } from "./classify.ts";
import { filesAt, lastReleaseTag } from "./git.ts";

/** Lockfile paths under `contract/`. Tests and the replay folder are not lockfiles. */
export function isLockfile(path: string): boolean {
  return path === "tools.json" || path === "plugin.json" || /^(api|schemas|runner)\/[^/]+$/.test(path);
}

/** The lockfiles that differ between what's committed and what the code generates. */
export function staleLockfiles(committed: Lockfiles, generated: Lockfiles): string[] {
  const paths = new Set([...committed.keys(), ...generated.keys()]);
  return [...paths].filter((p) => committed.get(p) !== generated.get(p)).sort();
}

/** `vX.Y.Z` when the package files are at a version `base` (the last release tag) is not: a release PR, or its merge not tagged yet. */
export function pendingRelease(root: string, base: string): string | undefined {
  const { version } = JSON.parse(readFileSync(join(root, "packages/core/package.json"), "utf8")) as { version: string };
  return `v${version}` === base ? undefined : `v${version}`;
}

/** A PR passes unless something is breaking and `## Unreleased` has no `### Breaking`. */
export function judgePullRequest(changes: readonly Change[], changelog: string): { ok: boolean; message: string } {
  const kind = worst(changes);
  if (kind !== "breaking") return { ok: true, message: `contract: ${kind ?? "no"} changes` };
  const section = unreleased(changelog);
  if (section !== undefined && hasHeading(section, "Breaking")) {
    return { ok: true, message: "contract: breaking changes, declared under ### Breaking" };
  }
  return {
    ok: false,
    message:
      "contract: breaking changes, but CHANGELOG.md's ## Unreleased has no ### Breaking section. " +
      "Declare the break there (the release becomes a major), or make the change compatible.",
  };
}

/** The smallest bump the changes allow. */
export function requiredBump(changes: readonly Change[]): Bump {
  const kind = worst(changes);
  return kind === "breaking" ? "major" : kind === "additive" ? "minor" : "patch";
}

/** A release passes when its version is one step above the previous release and that step is big enough. */
export function judgeRelease(changes: readonly Change[], from: string, to: string): { ok: boolean; message: string } {
  const actual = bumpBetween(from, to);
  const required = requiredBump(changes);
  if (!actual) return { ok: false, message: `release: ${to} is not one major, minor or patch step above ${from}` };
  if (!bumpAtLeast(actual, required)) {
    return { ok: false, message: `release: ${from} -> ${to} is a ${actual} bump, but the contract changes need a ${required}` };
  }
  return { ok: true, message: `release: ${from} -> ${to} (${actual}; the contract needs at least ${required})` };
}

export function readCommitted(root: string): Lockfiles {
  const files: Lockfiles = new Map();
  const dir = join(root, "contract");
  if (!existsSync(dir)) return files;
  const walk = (rel: string) => {
    for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const path = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(path);
      else if (isLockfile(path)) files.set(path, readFileSync(join(dir, path), "utf8").replaceAll("\r\n", "\n"));
    }
  };
  walk("");
  return files;
}

function writeLockfiles(root: string, files: Lockfiles): void {
  for (const path of readCommitted(root).keys()) if (!files.has(path)) rmSync(join(root, "contract", path));
  for (const [path, text] of files) {
    const target = join(root, "contract", path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
}

function report(changes: readonly Change[]): void {
  for (const kind of ["breaking", "additive", "cosmetic"] as const) {
    const list = changes.filter((c) => c.kind === kind);
    if (list.length === 0) continue;
    console.log(`${kind} (${list.length}):`);
    for (const c of list) console.log(`  ${c.where}: ${c.message}`);
  }
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: { update: { type: "boolean" }, base: { type: "string" }, release: { type: "string" } },
  });
  const root = process.cwd();
  const { currentSurface } = await import("./surface.ts");
  const generated = await currentSurface(root);

  if (values.update) {
    writeLockfiles(root, generated);
    console.log(`contract: wrote ${generated.size} lockfiles under contract/`);
    return 0;
  }

  const stale = staleLockfiles(readCommitted(root), generated);
  if (stale.length) {
    console.error(`contract: lockfiles out of date: ${stale.join(", ")}\nRun npm run contract:update and commit the result.`);
    return 1;
  }

  const base = values.base ?? lastReleaseTag(root, values.release ? `${values.release}^` : "HEAD");
  if (!base) {
    console.log("contract: no release tag yet, so nothing to compare against (lockfiles are fresh).");
    return 0;
  }
  const before = new Map([...filesAt(root, base, "contract")].filter(([p]) => isLockfile(p)));
  if (before.size === 0) {
    console.log(`contract: ${base} has no lockfiles, so nothing to compare against.`);
    return 0;
  }
  const changes = classifyContract(before, generated);
  console.log(`contract: compared with ${base}`);
  report(changes);

  const release = values.release ?? (values.base ? undefined : pendingRelease(root, base));
  const verdict = release
    ? judgeRelease(changes, base, release)
    : judgePullRequest(changes, readFileSync(join(root, "CHANGELOG.md"), "utf8"));
  (verdict.ok ? console.log : console.error)(verdict.message);
  return verdict.ok ? 0 : 1;
}

if (import.meta.main) process.exitCode = await main();
