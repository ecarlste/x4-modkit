import { describe, expect, test } from "vitest";
import { cutRelease, misplacedEntries, missingEntry, releaseCut } from "../changelog.ts";

const changelog = [
  "# Changelog", //                1
  "", //                           2
  "## Unreleased", //              3
  "", //                           4
  "### Added", //                  5
  "", //                           6
  "- new thing", //                7
  "", //                           8
  "## [1.0.0] - 2026-01-01", //    9
  "", //                          10
  "### Added", //                 11
  "", //                          12
  "- old thing", //               13
  "",
].join("\n");

describe("misplacedEntries", () => {
  test("a line added inside ## Unreleased is in place", () => {
    const diff = ["diff --git a/CHANGELOG.md b/CHANGELOG.md", "@@ -6,0 +7 @@", "+- new thing"].join("\n");
    expect(misplacedEntries(changelog, diff)).toEqual([]);
  });

  test("a line added under a released version is misplaced", () => {
    const diff = ["diff --git a/CHANGELOG.md b/CHANGELOG.md", "@@ -12,0 +13 @@", "+- old thing"].join("\n");
    expect(misplacedEntries(changelog, diff)).toEqual([{ line: 13, text: "- old thing" }]);
  });

  test("context lines and several hunks are numbered in the new file", () => {
    const diff = [
      "diff --git a/CHANGELOG.md b/CHANGELOG.md",
      "index 1111111..2222222 100644",
      "--- a/CHANGELOG.md",
      "+++ b/CHANGELOG.md",
      "@@ -4,4 +4,4 @@",
      " ",
      " ### Added",
      " ",
      "-- new thnig",
      "+- new thing",
      "@@ -10,3 +10,4 @@",
      " ",
      " ### Added",
      " ",
      "+- old thing",
    ].join("\n");
    expect(misplacedEntries(changelog, diff)).toEqual([{ line: 13, text: "- old thing" }]);
  });

  test("a line added to the preamble above the first ## heading is in place: it belongs to no release", () => {
    const diff = ["diff --git a/CHANGELOG.md b/CHANGELOG.md", "@@ -2,0 +2 @@", "+All notable changes to these packages."].join("\n");
    const withIntro = changelog.replace("# Changelog\n", "# Changelog\nAll notable changes to these packages.\n");
    expect(misplacedEntries(withIntro, diff)).toEqual([]);
  });

  test("with no ## Unreleased heading, every added line below the preamble is misplaced", () => {
    const released = changelog.replace("## Unreleased", "## [1.1.0] - 2026-02-01");
    const diff = ["@@ -6,0 +7 @@", "+- new thing"].join("\n");
    expect(misplacedEntries(released, diff)).toEqual([{ line: 7, text: "- new thing" }]);
  });
});

describe("releaseCut", () => {
  test("a changelog that is exactly the release cut of the one before releases its version", () => {
    expect(releaseCut(changelog, cutRelease(changelog, "1.1.0", "2026-02-01"))).toBe("1.1.0");
  });

  test("a cut with anything else changed, or no cut at all, is not a release cut", () => {
    const cut = cutRelease(changelog, "1.1.0", "2026-02-01");
    expect(releaseCut(changelog, cut.replace("- new thing", "- new thing, reworded"))).toBeUndefined();
    expect(releaseCut(changelog, cut.replace("- old thing", "- old thing, rewritten"))).toBeUndefined();
    expect(releaseCut(changelog, changelog.replace("- new thing", "- newer thing"))).toBeUndefined();
  });
});

describe("missingEntry", () => {
  test("a change under packages/ or plugin/ with no CHANGELOG.md change is missing its entry", () => {
    expect(missingEntry(["packages/core/src/report.ts", "docs/agents/codebase.md"])).toBe(true);
    expect(missingEntry(["plugin/skills/x/SKILL.md"])).toBe(true);
  });

  test("an entry in CHANGELOG.md, or no change under packages/ or plugin/, needs nothing more", () => {
    expect(missingEntry(["packages/core/src/report.ts", "CHANGELOG.md"])).toBe(false);
    expect(missingEntry(["docs/agents/codebase.md", "scripts/changelog.ts", "packages.md"])).toBe(false);
    expect(missingEntry([])).toBe(false);
  });
});
