import { mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { ALLOWLIST_FILE, ALLOWLIST_SCHEMA, isModkitError, loadAllowlist } from "x4-modkit";

async function allowlistFile(content: unknown) {
  const dir = await mkdtempDisposable(join(tmpdir(), "x4-allowlist-"));
  const path = join(dir.path, ALLOWLIST_FILE);
  await writeFile(path, typeof content === "string" ? content : JSON.stringify(content));
  return Object.assign(dir, { file: path });
}

async function lintProblems(content: unknown) {
  await using dir = await allowlistFile(content);
  try {
    loadAllowlist(dir.file);
  } catch (error) {
    if (isModkitError(error, "allowlist-invalid")) return error.details;
    throw error;
  }
  throw new Error("expected allowlist-invalid");
}

describe("loadAllowlist", () => {
  test("the default file name is x4-allowlist.json", () => {
    expect(ALLOWLIST_FILE).toBe("x4-allowlist.json");
  });

  test("a missing file is an empty allowlist", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-allowlist-"));

    expect(loadAllowlist(join(dir.path, ALLOWLIST_FILE))).toEqual({ entries: [] });
  });

  test("reads op entries with their reason and optional issue", async () => {
    const entries = [
      {
        op: { layer: "mod", file: "md/a.xml", sel: "/r/x", outcome: "no-match" },
        reason: "x only exists in 9.00",
        issue: "https://github.com/o/r/issues/1",
      },
      { op: { layer: "mod", file: "md/b.xml", outcome: "orphan" }, reason: "b ships in a later DLC" },
    ];
    await using dir = await allowlistFile({ $schema: "https://example.invalid/allowlist.schema.json", entries });

    expect(loadAllowlist(dir.file)).toEqual({ entries });
  });

  test("reads a top-level strictIf and if entries; an if entry needs a layer, file, sel and problem", async () => {
    const entries = [
      { if: { layer: "mod", file: "md/a.xml", sel: "/r/x", problem: "never-runs" }, reason: "guard for 9.00" },
      { if: { layer: "mod", file: "md/a.xml", sel: "/r", problem: "ambiguous-if" }, reason: "both match" },
      { if: { layer: "mod", file: "md/a.xml", sel: "/r", problem: "guarded-add" }, reason: "two by design" },
    ];
    await using dir = await allowlistFile({ strictIf: true, entries });

    expect(loadAllowlist(dir.file)).toEqual({ strictIf: true, entries });
    expect((await lintProblems({ strictIf: "yes" })).problems).toContainEqual({ at: ["strictIf"], message: "expected a boolean" });
    expect((await lintProblems({ entries: [{ if: { layer: "mod", file: "md/a.xml", problem: "never-runs" }, reason: "r" }] })).problems).toContainEqual({
      at: ["entries", 0, "if", "sel"],
      message: expect.any(String),
    });
  });

  test("an op entry's outcome is a merge outcome: a strict if problem there is an error", async () => {
    const problems = (await lintProblems({ entries: [{ op: { layer: "mod", file: "md/a.xml", sel: "/r", outcome: "never-runs" }, reason: "r" }] })).problems;

    expect(problems).toContainEqual({ at: ["entries", 0, "op", "outcome"], message: expect.any(String) });
  });

  test("reads def entries; a def needs a layer, kind and id, and an entry holds one matcher", async () => {
    const entries = [{ def: { layer: "mod", kind: "macro", id: "ship_s_macro" }, reason: "deliberate copy" }];
    await using dir = await allowlistFile({ entries });

    expect(loadAllowlist(dir.file)).toEqual({ entries });
    expect((await lintProblems({ entries: [{ def: { layer: "mod", kind: "macro" }, reason: "r" }] })).problems).toContainEqual({
      at: ["entries", 0, "def", "id"],
      message: expect.any(String),
    });
    expect(
      (
        await lintProblems({
          entries: [{ def: { layer: "m", kind: "ware", id: "w" }, op: { layer: "m", file: "f.xml", outcome: "orphan" }, reason: "r" }],
        })
      ).problems,
    ).toHaveLength(1);
  });

  test("reads ref entries; a ref needs a layer, kind and id", async () => {
    const entries = [{ ref: { layer: "mod", kind: "text", id: "{1001, 2}" }, reason: "page added by a later patch" }];
    await using dir = await allowlistFile({ entries });

    expect(loadAllowlist(dir.file)).toEqual({ entries });
    expect((await lintProblems({ entries: [{ ref: { layer: "mod", id: "x" }, reason: "r" }] })).problems).toContainEqual({
      at: ["entries", 0, "ref", "kind"],
      message: expect.any(String),
    });
  });

  test("an entry without a reason is invalid, naming where", async () => {
    const details = await lintProblems({ entries: [{ op: { layer: "m", file: "f.xml", sel: "/a", outcome: "no-match" } }] });

    expect(details.path).toMatch(/x4-allowlist\.json$/);
    expect(details.problems).toContainEqual({ at: ["entries", 0, "reason"], message: expect.any(String) });
  });

  test("an empty reason is invalid", async () => {
    const details = await lintProblems({
      entries: [{ op: { layer: "m", file: "f.xml", sel: "/a", outcome: "no-match" }, reason: "  " }],
    });

    expect(details.problems).toContainEqual({ at: ["entries", 0, "reason"], message: expect.any(String) });
  });

  test.each([
    ["an outcome that can never be allowed", { layer: "m", file: "f.xml", sel: "/a", outcome: "text-replace" }],
    ["a miss without a sel", { layer: "m", file: "f.xml", outcome: "no-match" }],
    ["an orphan with a sel", { layer: "m", file: "f.xml", sel: "/a", outcome: "orphan" }],
    ["an unknown matcher field", { layer: "m", file: "f.xml", sel: "/a", outcome: "no-match", extra: 1 }],
  ])("%s is invalid", async (_, op) => {
    const details = await lintProblems({ entries: [{ op, reason: "r" }] });

    expect(details.problems.length).toBeGreaterThan(0);
    expect(details.problems[0]!.at.slice(0, 2)).toEqual(["entries", 0]);
  });

  test("an issue that isn't a URL is invalid", async () => {
    const details = await lintProblems({
      entries: [{ op: { layer: "m", file: "f.xml", sel: "/a", outcome: "no-match" }, reason: "r", issue: "#12" }],
    });

    expect(details.problems).toContainEqual({ at: ["entries", 0, "issue"], message: expect.any(String) });
  });

  test("an entry with no matcher is invalid", async () => {
    const details = await lintProblems({ entries: [{ reason: "r" }] });

    expect(details.problems.length).toBeGreaterThan(0);
  });

  test("reads log entries", async () => {
    const entries = [
      {
        log: { match: "^Property lookup failed: readtext", example: "[=ERROR=] 0.00 Property lookup failed: readtext.{11513L}.{4L}" },
        reason: "baseline noise",
      },
    ];
    await using dir = await allowlistFile({ entries });

    expect(loadAllowlist(dir.file)).toEqual({ entries });
  });

  test("a log entry's match is tested against its example with the timestamp prefix stripped", async () => {
    const details = await lintProblems({
      entries: [{ log: { match: "^\\[=ERROR=\\]", example: "[=ERROR=] 0.00 Property lookup failed" }, reason: "r" }],
    });

    expect(details.problems).toContainEqual({ at: ["entries", 0, "log", "example"], message: expect.stringMatching(/does not match/) });
  });

  test("a log entry's match must be a valid regex, and its example is required", async () => {
    const details = await lintProblems({
      entries: [
        { log: { match: "(", example: "x" }, reason: "r" },
        { log: { match: "x" }, reason: "r" },
      ],
    });

    expect(details.problems).toContainEqual({ at: ["entries", 0, "log", "match"], message: expect.stringMatching(/regex/) });
    expect(details.problems.some((p) => p.at[1] === 1)).toBe(true);
  });

  test("an entry with two matchers is invalid", async () => {
    const details = await lintProblems({
      entries: [{ op: { layer: "m", file: "f.xml", outcome: "orphan" }, log: { match: "x", example: "x" }, reason: "r" }],
    });

    expect(details.problems.length).toBeGreaterThan(0);
  });

  test("a file that isn't JSON is invalid", async () => {
    const details = await lintProblems("{ entries: [");

    expect(details.problems).toEqual([{ at: [], message: expect.stringMatching(/JSON/) }]);
  });

  test("every problem is reported at once", async () => {
    const details = await lintProblems({
      entries: [
        { op: { layer: "m", file: "f.xml", sel: "/a", outcome: "no-match" } },
        { op: { layer: "m", file: "f.xml", sel: "/a", outcome: "no-match" }, reason: "r", issue: "x" },
      ],
    });

    expect(details.problems.map((p) => p.at[1])).toEqual([0, 1]);
  });

  test("reads an entry's when: version range, layers and labels", async () => {
    const entries = [
      {
        op: { layer: "mod", file: "md/a.xml", sel: "/r/x", outcome: "no-match" },
        reason: "r",
        when: { version: ">=7.60 <9.00 || 9.50", layers: ["swi"], labels: ["release-session-3"] },
      },
    ];
    await using dir = await allowlistFile({ entries });

    expect(loadAllowlist(dir.file)).toEqual({ entries });
  });

  test.each([
    ["a version that isn't a range", { version: "nine" }, "version"],
    ["an empty alternative", { version: "<9.00 ||" }, "version"],
    ["an unknown when field", { stack: "x" }, undefined],
    ["an empty layer id", { layers: [""] }, "layers"],
  ])("%s in when is invalid", async (_, when, field) => {
    const details = await lintProblems({ entries: [{ op: { layer: "m", file: "f.xml", sel: "/a", outcome: "no-match" }, reason: "r", when }] });

    expect(details.problems.length).toBeGreaterThan(0);
    expect(details.problems[0]!.at.slice(0, 4)).toEqual(field ? ["entries", 0, "when", field] : ["entries", 0, "when"]);
  });
});

describe("ALLOWLIST_SCHEMA", () => {
  test("is a JSON Schema for the file, with the allowable outcomes", () => {
    expect(ALLOWLIST_SCHEMA).toMatchObject({ $schema: "https://json-schema.org/draft/2020-12/schema", type: "object" });
    const text = JSON.stringify(ALLOWLIST_SCHEMA);
    expect(text).toContain('"no-match"');
    expect(text).toContain('"orphan"');
    expect(text).toContain('"never-runs"');
    expect(text).toContain('"ambiguous-if"');
    expect(text).toContain('"guarded-add"');
    expect(text).toContain('"strictIf"');
    expect(ALLOWLIST_SCHEMA).toMatchObject({ properties: { entries: { items: { properties: { if: expect.anything() } } } } });
    expect(text).not.toContain('"text-replace"');
  });
});
