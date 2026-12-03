// Cuts a release (ADR 0002). Run on a clean, up-to-date main:
//
//   npm run release                    work out the version from ## Unreleased, set every
//                                      version, pin and ref, cut the changelog, commit, tag
//   npm run release -- --dry-run       print what it would do
//   npm run release -- verify vX.Y.Z   (release.yml) every place agrees with the tag
//
// Breaking -> major, Added -> minor, otherwise patch. The first release (no vX.Y.Z
// tag yet) ships the version already in the package files, 1.0.0, without a bump.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { bumpFor, bumpVersion, cutRelease, hasRelease, parseVersion, unreleased } from "./changelog.ts";
import { git, lastReleaseTag } from "./contract/git.ts";
import { setVersions, versionMismatches } from "./versions.ts";

export type ReleaseOptions = { date?: string; dryRun?: boolean; log?: (line: string) => void };

/** Cuts the release in `root` and returns its version. */
export function release(root: string, options: ReleaseOptions = {}): string {
  const log = options.log ?? console.log;
  if (git(root, "status", "--porcelain")) throw new Error("the working tree has uncommitted changes");
  const branch = git(root, "branch", "--show-current");
  if (branch !== "main") throw new Error(`releases are cut on main, not ${branch || "a detached HEAD"}`);

  const changelogPath = join(root, "CHANGELOG.md");
  const changelog = readFileSync(changelogPath, "utf8");
  const section = unreleased(changelog);
  if (section === undefined || !/^### /m.test(section)) throw new Error("CHANGELOG.md's ## Unreleased has nothing to release");

  const previous = lastReleaseTag(root);
  const current = (JSON.parse(readFileSync(join(root, "packages/core/package.json"), "utf8")) as { version: string }).version;
  const version = previous ? bumpVersion(previous, bumpFor(section)) : parseVersion(current).join(".");
  const tag = `v${version}`;
  if (git(root, "tag", "--list", tag)) throw new Error(`tag ${tag} already exists`);
  log(previous ? `release: ${previous} -> ${tag} (${bumpFor(section)})` : `release: first release ${tag}`);
  if (options.dryRun) return version;

  const date = options.date ?? new Date().toISOString().slice(0, 10);
  const files = setVersions(root, version);
  writeFileSync(changelogPath, cutRelease(changelog, version, date));
  git(root, "add", "CHANGELOG.md", ...files);
  git(root, "commit", "-m", `Release ${tag}`);
  git(root, "tag", "-a", tag, "-m", tag);
  log(`release: committed and tagged ${tag}. Push both at once: git push --atomic origin main ${tag}`);
  return version;
}

/** Problems that stop `tag` from being published: every version place and the changelog must agree with it. */
export function verify(root: string, tag: string): string[] {
  const version = parseVersion(tag).join(".");
  const problems = versionMismatches(root, version);
  const changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  if (!hasRelease(changelog, version)) problems.push(`CHANGELOG.md has no ## [${version}] section`);
  if (tag !== `v${version}`) problems.push(`tag ${tag} is not v${version}`);
  return problems;
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { "dry-run": { type: "boolean" }, date: { type: "string" } },
  });
  const root = process.cwd();
  try {
    if (positionals[0] === "verify") {
      const tag = positionals[1];
      if (!tag) throw new Error("usage: npm run release -- verify vX.Y.Z");
      const problems = verify(root, tag);
      for (const p of problems) console.error(`verify: ${p}`);
      if (problems.length) process.exitCode = 1;
      else console.log(`verify: every version, pin and ref agrees with ${tag}`);
    } else {
      release(root, { dryRun: values["dry-run"] ?? false, ...(values.date ? { date: values.date } : {}) });
    }
  } catch (error) {
    console.error(`release: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
