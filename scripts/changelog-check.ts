// Fails when a change since <base-rev> needs a CHANGELOG.md entry it lacks: it changes packages/ or plugin/ but not
// CHANGELOG.md, or adds CHANGELOG.md lines outside `## Unreleased`, unless its whole changelog change is a release cut
// (`npm run release`: `## Unreleased` renamed `## [X.Y.Z] - date` under a fresh `## Unreleased`).
// Usage: node scripts/changelog-check.ts <base-rev>
// Locally `npm run changelog:check` passes origin/main; CI passes HEAD^1, the PR merge commit's base side, and skips
// the check for a PR labelled `no-changelog`, a label a local run can't see.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { misplacedEntries, needsEntry, releaseCut } from "./changelog.ts";
import { git } from "./contract/git.ts";

const root = join(import.meta.dirname, "..");

const MISSING_ENTRY =
  "Changes under packages/ or plugin/ need an entry under '## Unreleased' in CHANGELOG.md. " +
  "If nothing user-facing changed (tests, comments, docs), label the PR no-changelog instead.";

function check(base: string): number {
  const changed = git(root, "diff", "--name-only", `${base}...HEAD`).split("\n").filter(Boolean);
  if (needsEntry(changed)) {
    console.log(`::error file=CHANGELOG.md::${MISSING_ENTRY}`);
    return 1;
  }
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
