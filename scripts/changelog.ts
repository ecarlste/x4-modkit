// Reads and cuts the root CHANGELOG.md (Keep a Changelog). Pure.

export type Bump = "major" | "minor" | "patch";

const UNRELEASED = /^## Unreleased[ \t]*$/m;

/** The body of `## Unreleased` (up to the next `## `), or undefined when there is no such heading. */
export function unreleased(changelog: string): string | undefined {
  const m = UNRELEASED.exec(changelog);
  if (!m) return undefined;
  const rest = changelog.slice(m.index + m[0].length);
  const next = /^## /m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

/** Whether a section has a `### <name>` heading. */
export function hasHeading(section: string, name: string): boolean {
  return new RegExp(`^### ${name}[ \\t]*$`, "m").test(section);
}

/** Breaking → major, Added → minor, anything else → patch. */
export function bumpFor(section: string): Bump {
  if (hasHeading(section, "Breaking")) return "major";
  if (hasHeading(section, "Added")) return "minor";
  return "patch";
}

/** Renames `## Unreleased` to `## [version] - date` and opens a fresh, empty `## Unreleased` above it. */
export function cutRelease(changelog: string, version: string, date: string): string {
  if (!UNRELEASED.test(changelog)) throw new Error("CHANGELOG.md has no ## Unreleased heading");
  return changelog.replace(UNRELEASED, `## Unreleased\n\n## [${version}] - ${date}`);
}

/**
 * The version `after` releases when it is exactly `before` with `## Unreleased` cut (what `npm run release` writes),
 * else undefined. A release PR's changelog diff is that cut and nothing else.
 */
export function releaseCut(before: string, after: string): string | undefined {
  const m = /^## Unreleased[ \t]*\n\n## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})$/m.exec(after);
  if (!m || !UNRELEASED.test(before)) return undefined;
  return cutRelease(before, m[1]!, m[2]!) === after ? m[1] : undefined;
}

/** Whether the changelog has a released `## [version]` heading. */
export function hasRelease(changelog: string, version: string): boolean {
  return new RegExp(`^## \\[${version.replaceAll(".", "\\.")}\\]`, "m").test(changelog);
}

const ORDER: Record<Bump, number> = { patch: 0, minor: 1, major: 2 };

/** `a >= b` for bump sizes. */
export function bumpAtLeast(a: Bump, b: Bump): boolean {
  return ORDER[a] >= ORDER[b];
}

export function parseVersion(version: string): [number, number, number] {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!m) throw new Error(`not a release version: ${version}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function bumpVersion(version: string, bump: Bump): string {
  const [major, minor, patch] = parseVersion(version);
  if (bump === "major") return `${major + 1}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

/** The bump from one version to the next, or undefined when `to` is not a single step above `from`. */
export function bumpBetween(from: string, to: string): Bump | undefined {
  for (const bump of ["major", "minor", "patch"] as const) if (bumpVersion(from, bump) === parseVersion(to).join(".")) return bump;
  return undefined;
}

/** Whether a change to these paths (repo-relative, `/`-separated) needs a CHANGELOG.md entry it lacks: it touches
 * `packages/` or `plugin/` and leaves CHANGELOG.md alone. */
export function missingEntry(changed: string[]): boolean {
  return changed.some((path) => /^(packages|plugin)\//.test(path)) && !changed.includes("CHANGELOG.md");
}

export type AddedLine = {
  /** 1-based line number in the new CHANGELOG.md. */
  line: number;
  text: string;
};

/**
 * The lines a unified diff of CHANGELOG.md adds outside `## Unreleased`, given the changelog after the diff.
 * The preamble above the first `## ` heading belongs to no release, so lines added there are in place too.
 */
export function misplacedEntries(changelog: string, diff: string): AddedLine[] {
  const [start, end] = unreleasedLines(changelog);
  const preambleEnd = changelog.split("\n").findIndex((l) => l.startsWith("## "));
  return addedLines(diff).filter(({ line }) => line > preambleEnd && (line < start || line > end));
}

/** The first and last 1-based line of `## Unreleased`, heading included; [0, -1] when there is none. */
function unreleasedLines(changelog: string): [number, number] {
  const lines = changelog.split("\n");
  const start = lines.findIndex((l) => UNRELEASED.test(l));
  if (start < 0) return [0, -1];
  const next = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  return [start + 1, next < 0 ? lines.length : next];
}

/** The lines a unified diff adds, numbered in the new file. */
function addedLines(diff: string): AddedLine[] {
  const added: AddedLine[] = [];
  let line = 0;
  let inHunk = false;
  for (const l of diff.split("\n")) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l);
    if (hunk) {
      line = Number(hunk[1]);
      inHunk = true;
    } else if (!inHunk) {
      continue;
    } else if (l.startsWith("+")) {
      added.push({ line: line++, text: l.slice(1) });
    } else if (l.startsWith(" ")) {
      line++;
    } else if (!l.startsWith("-") && !l.startsWith("\\")) {
      inHunk = false;
    }
  }
  return added;
}
