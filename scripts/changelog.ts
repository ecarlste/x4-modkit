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
