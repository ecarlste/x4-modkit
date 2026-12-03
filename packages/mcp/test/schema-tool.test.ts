import { mkdtempDisposable } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { contentXml, diff, fakeInstall, layer } from "x4-modkit/testing";
import { connect } from "./helpers.ts";

const XS = 'xmlns:xs="http://www.w3.org/2001/XMLSchema"';
const mdXsd = `<?xml version="1.0" encoding="utf-8"?>
<xs:schema ${XS}>
  <xs:element name="mdscript">
    <xs:complexType>
      <xs:sequence>
        <xs:element name="cues" minOccurs="0">
          <xs:complexType>
            <xs:sequence><xs:element name="cue" maxOccurs="unbounded"/></xs:sequence>
            <xs:attribute name="mode" type="mode"/>
          </xs:complexType>
        </xs:element>
      </xs:sequence>
      <xs:attribute name="name" type="xs:string" use="required"/>
    </xs:complexType>
  </xs:element>
  <xs:simpleType name="mode">
    <xs:restriction base="xs:string"><xs:enumeration value="on"/></xs:restriction>
  </xs:simpleType>
</xs:schema>`;

async function installWithMdXsd() {
  return await fakeInstall({ version: "800", vanilla: layer({ catalogs: [{ "libraries/md.xsd": mdXsd }] }) });
}

describe("schema tool", () => {
  test("is listed as read-only, with an output schema and no stack argument", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const { tools } = await mcp.client.listTools();
    const tool = tools.find((t) => t.name === "schema");

    expect(tool?.annotations?.readOnlyHint).toBe(true);
    expect(tool?.outputSchema).toBeDefined();
    expect(Object.keys(tool?.inputSchema.properties ?? {})).not.toContain("stack");
  });

  test("answers a parent path from the install's XSDs", async () => {
    await using install = await installWithMdXsd();
    await using mcp = await connect({ cwd: install.path, env: { X4_PATH: install.path } });

    const result = await mcp.call("schema", { file: "md", path: "/mdscript" });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      file: "md",
      xsd: "libraries/md.xsd",
      gameVersion: "800",
      path: ["mdscript"],
      attributes: [{ name: "name", type: "xs:string", required: true }],
      children: [{ name: "cues", minOccurs: 0, maxOccurs: 1 }],
      anyChildren: false,
      text: false,
    });
  });

  test("answers a diff sel at the element it selects", async () => {
    await using install = await installWithMdXsd();
    await using mcp = await connect({ cwd: install.path, env: { X4_PATH: install.path } });

    const result = await mcp.call("schema", { file: "md/my_script.xml", sel: "/mdscript/cues" });

    expect(result.structuredContent).toMatchObject({
      sel: "/mdscript/cues",
      path: ["mdscript", "cues"],
      attributes: [{ name: "mode", type: "mode", required: false, values: [{ value: "on" }] }],
      children: [{ name: "cue", minOccurs: 1, maxOccurs: "unbounded" }],
    });
  });

  test("answers any sel through the merged file when the install has it", async () => {
    await using install = await fakeInstall({
      vanilla: layer({
        catalogs: [{ "libraries/md.xsd": mdXsd, "md/s.xml": '<mdscript name="S"><cues><cue/></cues></mdscript>' }],
      }),
    });
    await using mcp = await connect({ cwd: install.path, env: { X4_PATH: install.path } });

    const result = await mcp.call("schema", { file: "md/s.xml", sel: "//cue/.." });

    expect(result.structuredContent).toMatchObject({ sel: "//cue/..", path: ["mdscript", "cues"] });
  });

  test("a sel sees the merged file of the default stack: X4_MOD_PATH's mod on top", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "libraries/md.xsd": mdXsd, "md/s.xml": '<mdscript name="S"><cues/></mdscript>' }] }),
      extensions: {
        x4mk_mod: layer({
          content: contentXml({ id: "x4mk" }),
          loose: { "md/s.xml": diff({ op: "add", sel: "/mdscript/cues", content: "<cue/>" }) },
        }),
      },
    });
    await using mcp = await connect({
      cwd: install.path,
      env: { X4_PATH: install.path, X4_MOD_PATH: install.extension("x4mk_mod") },
    });

    const result = await mcp.call("schema", { file: "md/s.xml", sel: "//cue/.." });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ sel: "//cue/..", path: ["mdscript", "cues"] });
  });

  test("needs exactly one of path and sel: a schema-invalid-query tool error", async () => {
    await using install = await installWithMdXsd();
    await using mcp = await connect({ cwd: install.path, env: { X4_PATH: install.path } });

    for (const [args, given] of [
      [{ file: "md" }, []],
      [{ file: "md", path: "/mdscript", sel: "/mdscript" }, ["path", "sel"]],
    ] as const) {
      const result = await mcp.client.callTool({ name: "schema", arguments: args });
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({ error: { code: "schema-invalid-query", details: { given } } });
    }
  });

  test("an unknown path is a schema-unknown-path tool error", async () => {
    await using install = await installWithMdXsd();
    await using mcp = await connect({ cwd: install.path, env: { X4_PATH: install.path } });

    const result = await mcp.call("schema", { file: "md", path: "/mdscript/nope" });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: { code: "schema-unknown-path", details: { xsd: "libraries/md.xsd", path: ["mdscript", "nope"], at: 1 } },
    });
  });

  test("without X4_PATH it is a config-missing-key tool error", async () => {
    await using tmp = await mkdtempDisposable(join(tmpdir(), "x4-mcp-"));
    await using mcp = await connect({ cwd: tmp.path, env: {} });

    const result = await mcp.call("schema", { file: "md", path: "/mdscript" });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ error: { code: "config-missing-key", details: { key: "X4_PATH" } } });
  });
});
