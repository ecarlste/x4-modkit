import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { contentXml, fakeInstall, layer } from "x4-modkit/testing";
import { connect, farSide } from "./helpers.ts";

async function install(missing = ["ware.nosuch0"]) {
  const exacts = missing.map((e) => `<set_value name="$x" exact="${e}"/>`).join("");
  return await fakeInstall({
    vanilla: layer({ catalogs: [{ "libraries/wares.xml": '<wares><ware id="food"/></wares>' }] }),
    extensions: {
      mod: layer({
        content: contentXml({ id: "mod" }),
        loose: { "md/mod.xml": `<mdscript name="Mod"><cues><cue name="C"><actions>${exacts}</actions></cue></cues></mdscript>` },
      }),
      peer: layer({ content: contentXml({ id: "peer" }) }),
    },
  });
}

type Page = { findings: { subject: { reference: { id: string } } }[]; counts: { unallowed: number }; nextCursor?: string };

describe("check_references tool", () => {
  test("is listed as read-only with the check report as output schema", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const { tools } = await mcp.client.listTools();
    const tool = tools.find((t) => t.name === "check_references");

    expect(tool?.annotations?.readOnlyHint).toBe(true);
    expect(JSON.stringify(tool?.outputSchema)).toContain('"x-open-enum":["op","lint","log","reference","test","run","file","if"]');
  });

  test("structuredContent is the report and the text is formatReport", async () => {
    await using fixture = await install();
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("check_references", { stack: { top: "mod" } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      check: "references",
      status: "fail",
      findings: [{ verdict: "unallowed", subject: { kind: "reference", idKind: "ware", reference: { id: "nosuch0", at: { layer: "mod" } } } }],
    });
    expect(result.content).toContainEqual({ type: "text", text: expect.stringMatching(/^references check: FAIL/) });
  });

  test("a judged file that isn't UTF-8 is a file finding, and the rest is judged", async () => {
    await using fixture = await install();
    await writeFile(join(fixture.extension("mod"), "md", "latin.xml"), Buffer.from([0x3c, 0x72, 0x3e, 0xe9, 0x3c, 0x2f, 0x72, 0x3e]));
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const result = await mcp.call("check_references", { stack: { top: "mod" } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      status: "fail",
      findings: [
        { verdict: "unallowed", subject: { kind: "file", problem: "not-utf8", at: { layer: "mod", gamePath: "md/latin.xml" }, offset: 3 } },
        { verdict: "unallowed", subject: { kind: "reference", reference: { id: "nosuch0" } } },
      ],
    });
    expect(result.content).toContainEqual({ type: "text", text: expect.stringContaining("not-utf8: mod md/latin.xml (loose) at byte 3") });
  });

  test("a missing config key is not-checked, not a tool error", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const result = await mcp.call("check_references", {});

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ status: "not-checked", reason: { code: "config-missing-key" } });
  });

  test("orders, labels, judge and a native allowlist path are passed through", async () => {
    await using fixture = await install();
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const path = join(dir.path, "al.json");
    const entry = { ref: { layer: "mod", kind: "ware", id: "nosuch0" }, reason: "r", when: { labels: ["ci"] } };
    await writeFile(path, JSON.stringify({ entries: [entry] }));
    await using mcp = await connect({ cwd: dir.path, env: { X4_PATH: fixture.path } });
    const args = { stack: { top: "mod", extraLayers: ["peer"] }, judge: ["mod"], allowlist: path, orders: "all", languages: ["044"] };

    const unlabelled = await mcp.call("check_references", args);
    const labelled = await mcp.call("check_references", { ...args, labels: ["ci"] });

    expect(unlabelled.structuredContent).toMatchObject({
      status: "fail",
      runs: [{ id: "default" }, { id: "order-2" }],
      findings: [{ verdict: "unallowed", runs: ["default", "order-2"] }],
      entries: { inactive: [{ index: 0 }] },
    });
    expect(labelled.structuredContent).toMatchObject({ status: "pass", counts: { allowed: 1 } });
  });

  test("with several stacks, an entry is stale only if it matched nothing in any of them", async () => {
    /** mod optionally depends on swi, which defines the ware mod names: it dangles only with swi disabled. */
    await using fixture = await fakeInstall({
      vanilla: layer({ catalogs: [{ "libraries/wares.xml": '<wares><ware id="food"/></wares>' }] }),
      extensions: {
        swi: layer({ content: contentXml({ id: "swi" }), loose: { "libraries/wares.xml": '<wares><ware id="swi_ware"/></wares>' } }),
        mod: layer({
          content: contentXml({ id: "mod", dependencies: [{ id: "swi", optional: true }] }),
          loose: { "md/mod.xml": '<mdscript name="Mod"><cues><cue name="C"><actions><set_value name="$x" exact="ware.swi_ware"/></actions></cue></cues></mdscript>' },
        }),
      },
    });
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const path = join(dir.path, "al.json");
    await writeFile(path, JSON.stringify({ entries: [{ ref: { layer: "mod", kind: "ware", id: "swi_ware" }, reason: "from swi" }] }));
    await using mcp = await connect({ cwd: dir.path, env: { X4_PATH: fixture.path } });

    const full = await mcp.call("check_references", { stack: { top: "mod" }, allowlist: path });
    const both = await mcp.call("check_references", { stack: [{ top: "mod" }, { top: "mod", disabled: ["swi"] }], allowlist: path });

    expect(full.structuredContent).toMatchObject({ status: "fail", entries: { stale: [{ index: 0 }] } });
    expect(both.isError).toBeFalsy();
    expect(both.structuredContent).toMatchObject({
      status: "pass",
      runs: [{ id: "stack-1" }, { id: "stack-2" }],
      findings: [{ verdict: "allowed", runs: ["stack-2"] }],
      entries: { stale: [] },
    });
  });

  test("the allowlist path goes through toNativePath", async () => {
    await using fixture = await install();
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    const side = farSide(dir.path);
    const path = join(dir.path, "c", "al.json");
    await mkdir(join(dir.path, "c"));
    await writeFile(path, JSON.stringify({ entries: [{ ref: { layer: "mod", kind: "ware", id: "nosuch0" }, reason: "r" }] }));
    await using mcp = await connect({ cwd: dir.path, env: { X4_PATH: fixture.path }, pathHost: side.pathHost });

    const result = await mcp.call("check_references", { stack: { top: "mod" }, allowlist: side.foreign(path) });

    expect(result.structuredContent).toMatchObject({ status: "pass", counts: { allowed: 1 } });
  });

  test("findings page with limit, cursor and nextCursor; a bad cursor is invalid-cursor", async () => {
    await using fixture = await install(["ware.nosuch0", "ware.nosuch1", "ware.nosuch2"]);
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    const page1 = (await mcp.call("check_references", { stack: { top: "mod" }, limit: 2 })).structuredContent as Page;
    const page2 = (await mcp.call("check_references", { stack: { top: "mod" }, limit: 2, cursor: page1.nextCursor })).structuredContent as Page;
    const bad = await mcp.call("check_references", { stack: { top: "mod" }, cursor: "nope" });

    expect(page1.findings.map((f) => f.subject.reference.id)).toEqual(["nosuch0", "nosuch1"]);
    expect(page1.counts.unallowed).toBe(3);
    expect(page2.findings.map((f) => f.subject.reference.id)).toEqual(["nosuch2"]);
    expect(page2.nextCursor).toBeUndefined();
    expect(bad.isError).toBe(true);
    expect(bad.structuredContent).toMatchObject({ error: { code: "invalid-cursor" } });
  });
});
