// CI: fails when a PR adds CHANGELOG.md lines outside `## Unreleased`, unless its whole change is a release cut
// (`npm run release`: `## Unreleased` renamed `## [X.Y.Z] - date` under a fresh `## Unreleased`).
// Usage: node scripts/changelog-check.ts <base-rev>  (CI passes HEAD^1: the PR merge commit's base side)

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { misplacedEntries, releaseCut } from "./changelog.ts";
import { git } from "./contract/git.ts";

const root = join(import.meta.dirname, "..");

function check(base: string): number {
  const diff = git(root, "diff", `${base}...HEAD`, "--", "CHANGELOG.md");
  const changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8").replaceAll("\r\n", "\n");
  const before = git(root, "show", `${git(root, "merge-base", base, "HEAD")}:CHANGELOG.md`).replaceAll("\r\n", "\n");
  const cut = releaseCut(before.trimEnd(), changelog.trimEnd());
  if (cut) {
    console.log(`CHANGELOG.md: the release cut for ${cut}.`);
    return 0;
  }
  const misplaced = misplacedEntries(changelog, diff);
  for (const { line, text } of misplaced) {
    console.log(`::error file=CHANGELOG.md,line=${line}::Added outside '## Unreleased': ${text}`);
  }
  return misplaced.length ? 1 : 0;
}

if (import.meta.main) {
  const base = process.argv[2];
  if (!base) throw new Error("usage: node scripts/changelog-check.ts <base-rev>");
  process.exitCode = check(base);
}
