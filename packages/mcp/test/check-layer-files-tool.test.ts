import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { contentXml, fakeInstall, layer } from "x4-modkit/testing";
import { connect, farSide } from "./helpers.ts";

/** `mod` lives in folder `my_mod` (a content-id problem) and ships a file that isn't well-formed; `peer` ships one too. */
async function install() {
  return await fakeInstall({
    vanilla: layer({ catalogs: [{ "libraries/wares.xml": "<wares/>" }] }),
    extensions: {
      my_mod: layer({ content: contentXml({ id: "mod" }), loose: { "md/broken.xml": "<mdscript>" } }),
      peer: layer({ content: contentXml({ id: "peer" }), loose: { "md/peer.xml": "<mdscript>" } }),
    },
  });
}

type Page = { findings: { subject: { problem: string; at: { layer: string } } }[]; counts: { unallowed: number }; nextCursor?: string };

describe("check_layer_files tool", () => {
  test("is listed as read-only with the check report as output schema", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const { tools } = await mcp.client.listTools();
    const tool = tools.find((t) => t.name === "check_layer_files");

    expect(tool?.annotations?.readOnlyHint).toBe(true);
    expect(JSON.stringify(tool?.outputSchema)).toContain('"x-open-enum":["not-utf8","not-well-formed","content-id"]');
  });

  test("structuredContent is the report and the text is formatReport", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("check_layer_files", { stack: { top: "mod" } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      check: "layer-files",
      status: "fail",
      findings: [
        { verdict: "unallowed", subject: { kind: "file", problem: "content-id", at: { layer: "mod", gamePath: "content.xml" } } },
        { verdict: "unallowed", subject: { kind: "file", problem: "not-well-formed", at: { layer: "mod", gamePath: "md/broken.xml" } } },
      ],
    });
    expect(result.content).toContainEqual({ type: "text", text: expect.stringMatching(/^layer-files check: FAIL/) });
  });

  test("judge, labels and a native allowlist path are passed through", async () => {
    await using fixture = await install();
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const side = farSide(dir.path);
    await mkdir(join(dir.path, "c"));
    const path = join(dir.path, "c", "al.json");
    const entry = { file: { layer: "mod", file: "content.xml", problem: "content-id" }, reason: "r", when: { labels: ["ci"] } };
    await writeFile(path, JSON.stringify({ entries: [entry] }));
    await using mcp = await connect({ cwd: dir.path, env: { X4_PATH: fixture.path }, pathHost: side.pathHost });
    const args = { stack: { top: "mod", extraLayers: ["peer"] }, judge: ["mod", "peer"], allowlist: side.foreign(path), labels: ["ci"] };

    const result = (await mcp.call("check_layer_files", args)).structuredContent as Page;

    expect(result.findings.map((f) => [f.subject.problem, f.subject.at.layer])).toEqual([
      ["content-id", "mod"],
      ["not-well-formed", "mod"],
      ["not-well-formed", "peer"],
    ]);
    expect(result).toMatchObject({ counts: { unallowed: 2, allowed: 1 } });
  });

  test("findings page with limit and cursor", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const page1 = (await mcp.call("check_layer_files", { stack: { top: "mod" }, limit: 1 })).structuredContent as Page;
    const page2 = (await mcp.call("check_layer_files", { stack: { top: "mod" }, limit: 1, cursor: page1.nextCursor })).structuredContent as Page;

    expect(page1.findings.map((f) => f.subject.problem)).toEqual(["content-id"]);
    expect(page2.findings.map((f) => f.subject.problem)).toEqual(["not-well-formed"]);
    expect(page2.nextCursor).toBeUndefined();
  });

  test("a missing config key is not-checked, not a tool error", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const result = await mcp.call("check_layer_files", {});

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ status: "not-checked", reason: { code: "config-missing-key" } });
  });
});
