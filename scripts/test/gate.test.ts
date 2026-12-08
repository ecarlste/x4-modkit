import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { bumpBetween, bumpFor, bumpVersion, cutRelease, hasRelease, unreleased } from "../changelog.ts";
import type { Change } from "../contract/classify.ts";
import { judgePullRequest, judgeRelease, pendingRelease, requiredBump, staleLockfiles } from "../contract/gate.ts";

const breaking: Change = { kind: "breaking", where: "tools.json stack", message: "tool removed" };
const additive: Change = { kind: "additive", where: "tools.json x", message: "tool added" };
const cosmetic: Change = { kind: "cosmetic", where: "tools.json x", message: "description changed" };

const changelog = (unreleasedBody: string) =>
  `# Changelog\n\nIntro.\n\n## Unreleased\n\n${unreleasedBody}\n## [1.0.0] - 2026-12-01\n\n### Added\n\n- First.\n`;

describe("the PR gate", () => {
  test("a breaking change fails unless ## Unreleased has ### Breaking", () => {
    expect(judgePullRequest([breaking], changelog("### Added\n\n- x\n")).ok).toBe(false);
    expect(judgePullRequest([breaking], changelog("### Breaking\n\n- stack removed\n")).ok).toBe(true);
  });

  test("### Breaking under an older release doesn't count", () => {
    const text = "## Unreleased\n\n### Fixed\n\n- y\n\n## [2.0.0] - 2026-12-02\n\n### Breaking\n\n- z\n";
    expect(judgePullRequest([breaking], text).ok).toBe(false);
  });

  test("additive and cosmetic changes pass without a declaration", () => {
    expect(judgePullRequest([additive, cosmetic], changelog("")).ok).toBe(true);
    expect(judgePullRequest([], changelog("")).ok).toBe(true);
  });

  test("stale lockfiles are listed, whichever side lacks them", () => {
    const committed = new Map([["tools.json", "a"], ["api/x.api.md", "same"]]);
    const generated = new Map([["tools.json", "b"], ["api/x.api.md", "same"], ["schemas/new.schema.json", "{}"]]);
    expect(staleLockfiles(committed, generated)).toEqual(["schemas/new.schema.json", "tools.json"]);
  });
});

describe("the release gate", () => {
  test("the bump the contract needs follows the worst change", () => {
    expect(requiredBump([breaking, additive])).toBe("major");
    expect(requiredBump([additive, cosmetic])).toBe("minor");
    expect(requiredBump([cosmetic])).toBe("patch");
    expect(requiredBump([])).toBe("patch");
  });

  test("a bump smaller than the changes need is refused", () => {
    expect(judgeRelease([breaking], "v1.2.3", "v1.3.0")).toMatchObject({ ok: false });
    expect(judgeRelease([additive], "v1.2.3", "v1.2.4")).toMatchObject({ ok: false });
    expect(judgeRelease([breaking], "v1.2.3", "v2.0.0")).toMatchObject({ ok: true });
    expect(judgeRelease([cosmetic], "v1.2.3", "v1.3.0")).toMatchObject({ ok: true });
  });

  test("a version that skips or goes backwards is refused", () => {
    expect(judgeRelease([], "v1.2.3", "v1.2.5")).toMatchObject({ ok: false });
    expect(judgeRelease([], "v1.2.3", "v1.2.2")).toMatchObject({ ok: false });
  });
});

describe("a release not tagged yet", () => {
  test("is judged as a release when the package version is above the last release tag", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-gate-"));
    await mkdir(join(dir.path, "packages/core"), { recursive: true });
    await writeFile(join(dir.path, "packages/core/package.json"), JSON.stringify({ version: "1.2.0" }));
    expect(pendingRelease(dir.path, "v1.1.0")).toBe("v1.2.0");
    expect(pendingRelease(dir.path, "v1.2.0")).toBeUndefined();
  });
});

describe("changelog", () => {
  test("Breaking -> major, Added -> minor, otherwise patch", () => {
    expect(bumpFor("### Breaking\n- a\n### Added\n- b\n")).toBe("major");
    expect(bumpFor("### Added\n- b\n### Fixed\n- c\n")).toBe("minor");
    expect(bumpFor("### Fixed\n- c\n")).toBe("patch");
    expect(bumpFor("Mentions ### Added inline only\n")).toBe("patch");
  });

  test("unreleased reads up to the next release heading", () => {
    expect(unreleased(changelog("### Added\n\n- x\n"))).toBe("\n\n### Added\n\n- x\n\n");
    expect(unreleased("# Changelog\n")).toBeUndefined();
  });

  test("cutting a release renames ## Unreleased and opens a fresh one", () => {
    const cut = cutRelease(changelog("### Added\n\n- x\n"), "1.1.0", "2026-12-03");
    expect(cut).toContain("## Unreleased\n\n## [1.1.0] - 2026-12-03\n\n### Added\n\n- x\n");
    expect(unreleased(cut)?.trim()).toBe("");
    expect(hasRelease(cut, "1.1.0")).toBe(true);
    expect(hasRelease(cut, "1.1.1")).toBe(false);
  });

  test("versions bump and compare", () => {
    expect(bumpVersion("1.2.3", "major")).toBe("2.0.0");
    expect(bumpVersion("v1.2.3", "minor")).toBe("1.3.0");
    expect(bumpVersion("1.2.3", "patch")).toBe("1.2.4");
    expect(bumpBetween("1.2.3", "v2.0.0")).toBe("major");
    expect(bumpBetween("1.2.3", "1.2.3")).toBeUndefined();
  });
});
