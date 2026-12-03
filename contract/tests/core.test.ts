// Core used the way a mod repo uses it. Replayed against later releases; assert only contract.
import { mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  checkPatches,
  formatReport,
  isModkitError,
  loadAllowlist,
  mergedFile,
  mergedXml,
  requireConfigKey,
  resolveConfig,
  resolveStack,
  summarizeStack,
  type CheckReport,
} from "x4-modkit";
import { contentXml, diff, fakeInstall, layer } from "x4-modkit/testing";
import { openEnum } from "x4-modkit/zod";
import { z } from "zod";
import { publishedSchema } from "./helpers.ts";

async function install() {
  return await fakeInstall({
    vanilla: layer({ catalogs: [{ "libraries/wares.xml": '<wares><ware id="a"/></wares>' }] }),
    extensions: {
      mod: layer({
        content: contentXml({ id: "mod" }),
        loose: {
          "libraries/wares.xml": diff(
            { op: "replace", sel: "/wares/ware[@id='a']/@id", content: "b" },
            { op: "remove", sel: "/wares/missing" },
          ),
        },
      }),
    },
  });
}

describe("contract: core", () => {
  test("x4.env precedence: arguments, then environment, then the repo's x4.env", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-contract-"));
    await writeFile(join(dir.path, "x4.env"), "X4_PATH=/file\nX4_LOG=/file-log\nX4_MOD_PATH=/file-mod\n");

    const config = resolveConfig(dir.path, { args: { X4_PATH: "/arg" }, env: { X4_LOG: "/env-log" } });

    expect(config.keys.X4_PATH).toEqual({ value: "/arg", source: { kind: "argument" } });
    expect(config.keys.X4_LOG).toEqual({ value: "/env-log", source: { kind: "environment" } });
    expect(config.keys.X4_MOD_PATH?.source.kind).toBe("repo-file");
  });

  test("a missing key throws ModkitError config-missing-key with the key", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-contract-"));
    const config = resolveConfig(dir.path, { env: {} });

    let error: unknown;
    try {
      requireConfigKey(config, "X4_PATH");
    } catch (e) {
      error = e;
    }

    expect(isModkitError(error, "config-missing-key")).toBe(true);
    expect((error as { details: unknown }).details).toMatchObject({ key: "X4_PATH" });
  });

  test("a mod's diff merges over vanilla, with an outcome per op and provenance", async () => {
    await using fixture = await install();
    const stack = await resolveStack(fixture.path, "mod");

    const file = await mergedFile(stack, "libraries/wares.xml");

    expect(summarizeStack(stack).order).toEqual(["vanilla", "mod"]);
    expect(file.outcomes.map((o) => o.kind)).toEqual(["applied", "no-match"]);
    expect(mergedXml(file)).toContain('<ware id="b"/>');
    expect(file.nodes[0]).toMatchObject({ type: "element", name: "wares" });
  });

  test("checkPatches judges the mod's ops; an allowlist entry accepts a no-match", async () => {
    await using fixture = await install();
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-contract-"));
    const entry = { op: { layer: "mod", file: "libraries/wares.xml", sel: "/wares/missing", outcome: "no-match" as const }, reason: "gone" };

    const failing: CheckReport = await checkPatches({ cwd: dir.path, env: {}, args: { X4_PATH: fixture.path }, stack: { top: "mod" } });
    const passing = await checkPatches({
      cwd: dir.path,
      env: {},
      args: { X4_PATH: fixture.path },
      stack: { top: "mod" },
      allowlist: { entries: [entry] },
    });

    expect(failing).toMatchObject({ check: "patches", status: "fail", counts: { unallowed: 1 } });
    expect(passing).toMatchObject({ status: "pass", counts: { allowed: 1 }, findings: [{ verdict: "allowed", entry: { index: 0 } }] });
    expect(typeof formatReport(failing)).toBe("string");
  });

  test("an invalid allowlist file throws allowlist-invalid with where each problem is", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-contract-"));
    const path = join(dir.path, "x4-allowlist.json");
    await writeFile(path, JSON.stringify({ entries: [{ op: { layer: "mod" } }] }));

    let error: unknown;
    try {
      await loadAllowlist(path);
    } catch (e) {
      error = e;
    }

    expect(isModkitError(error, "allowlist-invalid")).toBe(true);
    expect((error as { details: { problems: unknown[] } }).details.problems.length).toBeGreaterThan(0);
  });

  test("the published schemas exist and mark open enums", () => {
    for (const file of [
      "allowlist.schema.json",
      "check-report.schema.json",
      "log-check-report.schema.json",
      "modkit-error.schema.json",
      "x4-env.schema.json",
    ]) {
      expect(publishedSchema(file), file).toMatchObject({ $schema: expect.any(String) });
    }
    expect(JSON.stringify(publishedSchema("check-report.schema.json"))).toContain('"x-open-enum"');
    expect(publishedSchema("x4-env.schema.json")).toMatchObject({
      properties: { X4_PATH: {}, X4_MOD_PATH: {}, X4_LOG: {} },
      "x-precedence": ["argument", "environment", "repo-file", "main-checkout-file", "user-file", "content-xml"],
    });
  });

  test("x4-modkit/zod openEnum marks a string x-open-enum and accepts unknown values", () => {
    const kind = openEnum(["a", "b"]);
    expect(z.toJSONSchema(kind)).toMatchObject({ type: "string", "x-open-enum": ["a", "b"] });
    expect(kind.parse("c")).toBe("c");
  });
});
