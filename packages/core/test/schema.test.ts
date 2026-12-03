import { describe, expect, test } from "vitest";
import { isModkitError, resolveStack, schema } from "x4-modkit";
import { fakeInstall, layer, type Files } from "x4-modkit/testing";

const XS = 'xmlns:xs="http://www.w3.org/2001/XMLSchema"';

/** A schema file with the XSD namespace declared on its root. */
const xsd = (body: string) => `<?xml version="1.0" encoding="utf-8"?>\n<xs:schema ${XS}>${body}</xs:schema>`;

async function vanillaWith(files: Files) {
  const install = await fakeInstall({ vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }, files] }) });
  const stack = await resolveStack(install.path);
  return { install, stack };
}

describe("schema", () => {
  test.each([
    [{ file: "md" }, []],
    [{ file: "md", path: "/mdscript", sel: "/mdscript" }, ["path", "sel"]],
  ])("a query needs exactly one of path and sel: %j is schema-invalid-query", async (query, given) => {
    const { install, stack } = await vanillaWith({ "libraries/md.xsd": xsd('<xs:element name="mdscript"/>') });
    await using _ = install;

    const error = await schema(stack, query as Parameters<typeof schema>[1]).catch((e: unknown) => e);

    expect(isModkitError(error, "schema-invalid-query") && error.details).toEqual({ given });
  });

  test("lists a root element's attributes and children from md.xsd", async () => {
    const { install, stack } = await vanillaWith({
      "libraries/md.xsd": xsd(`
        <xs:element name="mdscript">
          <xs:annotation><xs:documentation>A mission director script</xs:documentation></xs:annotation>
          <xs:complexType>
            <xs:sequence>
              <xs:element name="cues" minOccurs="0">
                <xs:annotation><xs:documentation>The cues</xs:documentation></xs:annotation>
              </xs:element>
            </xs:sequence>
            <xs:attribute name="name" type="xs:string" use="required">
              <xs:annotation><xs:documentation>Script name</xs:documentation></xs:annotation>
            </xs:attribute>
            <xs:attribute name="version" type="xs:integer"/>
          </xs:complexType>
        </xs:element>`),
    });
    await using _ = install;

    const result = await schema(stack, { file: "md", path: "/mdscript" });

    expect(result).toEqual({
      file: "md",
      xsd: "libraries/md.xsd",
      gameVersion: stack.gameVersion,
      path: ["mdscript"],
      documentation: "A mission director script",
      attributes: [
        { name: "name", type: "xs:string", required: true, documentation: "Script name" },
        { name: "version", type: "xs:integer", required: false },
      ],
      children: [{ name: "cues", minOccurs: 0, maxOccurs: 1, documentation: "The cues" }],
      anyChildren: false,
      text: false,
    });
  });

  // A miniature of md.xsd's shape: actions come from nested named groups, one
  // of them in an included file, and an action's own type refers back to them.
  const scriptFiles: Files = {
    "md/md.xsd": xsd(`<xs:include schemaLocation="../libraries/md.xsd"/>`),
    "libraries/md.xsd": xsd(`
      <xs:include schemaLocation="common.xsd"/>
      <xs:element name="mdscript">
        <xs:complexType>
          <xs:sequence>
            <xs:element name="cues" minOccurs="0">
              <xs:complexType>
                <xs:sequence>
                  <xs:element name="cue" type="cue" maxOccurs="unbounded"/>
                </xs:sequence>
              </xs:complexType>
            </xs:element>
          </xs:sequence>
        </xs:complexType>
      </xs:element>
      <xs:complexType name="cue">
        <xs:sequence>
          <xs:element name="actions" type="actions" minOccurs="0"/>
        </xs:sequence>
      </xs:complexType>
      <xs:complexType name="actions">
        <xs:group ref="actions" minOccurs="0" maxOccurs="unbounded"/>
      </xs:complexType>
      <xs:group name="actions">
        <xs:choice>
          <xs:element name="do_if" type="doif"/>
          <xs:group ref="commonactions"/>
          <xs:group ref="specificactions"/>
        </xs:choice>
      </xs:group>
      <xs:group name="specificactions">
        <xs:choice>
          <xs:element name="signal_cue"/>
          <xs:group ref="specificactions"/>
        </xs:choice>
      </xs:group>
      <xs:complexType name="doif">
        <xs:group ref="actions" minOccurs="0" maxOccurs="unbounded"/>
        <xs:attributeGroup ref="action"/>
        <xs:attribute name="value" type="expression" use="required"/>
      </xs:complexType>`),
    "libraries/common.xsd": xsd(`
      <xs:group name="commonactions">
        <xs:choice>
          <xs:element name="set_value">
            <xs:annotation><xs:documentation>Sets a value</xs:documentation></xs:annotation>
            <xs:complexType>
              <xs:attributeGroup ref="action"/>
              <xs:attribute name="name" type="lvalueexpression" use="required"/>
              <xs:attribute name="operation" type="setoperation" default="set"/>
            </xs:complexType>
          </xs:element>
        </xs:choice>
      </xs:group>
      <xs:attributeGroup name="action">
        <xs:attributeGroup ref="comment"/>
        <xs:attribute name="chance" type="expression"/>
      </xs:attributeGroup>
      <xs:attributeGroup name="comment">
        <xs:attribute name="comment" type="xs:string"/>
      </xs:attributeGroup>
      <xs:simpleType name="expression"><xs:restriction base="xs:string"/></xs:simpleType>
      <xs:simpleType name="lvalueexpression"><xs:restriction base="expression"/></xs:simpleType>
      <xs:simpleType name="setoperation">
        <xs:annotation><xs:documentation>How to set</xs:documentation></xs:annotation>
        <xs:restriction base="xs:string">
          <xs:enumeration value="set"/>
          <xs:enumeration value="add"><xs:annotation><xs:documentation>Adds</xs:documentation></xs:annotation></xs:enumeration>
        </xs:restriction>
      </xs:simpleType>`),
  };

  test("walks a parent path through types and nested, recursive groups from included files", async () => {
    const { install, stack } = await vanillaWith(scriptFiles);
    await using _ = install;

    const result = await schema(stack, { file: "md/my_script.xml", path: "/mdscript/cues/cue/actions/do_if" });

    expect(result.xsd).toBe("libraries/md.xsd");
    expect(result.path).toEqual(["mdscript", "cues", "cue", "actions", "do_if"]);
    expect(result.children).toEqual([
      { name: "do_if", minOccurs: 0, maxOccurs: "unbounded" },
      { name: "set_value", minOccurs: 0, maxOccurs: "unbounded", documentation: "Sets a value" },
      { name: "signal_cue", minOccurs: 0, maxOccurs: "unbounded" },
    ]);
    expect(result.attributes).toEqual([
      { name: "comment", type: "xs:string", required: false },
      { name: "chance", type: "expression", required: false },
      { name: "value", type: "expression", required: true },
    ]);
  });

  test("attributes carry defaults and enum values with their documentation", async () => {
    const { install, stack } = await vanillaWith(scriptFiles);
    await using _ = install;

    const result = await schema(stack, { file: "md", path: "mdscript/cues/cue/actions/set_value" });

    expect(result.documentation).toBe("Sets a value");
    expect(result.attributes).toContainEqual({
      name: "operation",
      type: "setoperation",
      required: false,
      default: "set",
      values: [{ value: "set" }, { value: "add", documentation: "Adds" }],
      documentation: "How to set",
    });
  });

  test("a complexContent extension adds its particles and attributes after its base's", async () => {
    const { install, stack } = await vanillaWith({
      "libraries/aiscripts.xsd": xsd(`
        <xs:element name="aiscript">
          <xs:complexType>
            <xs:sequence><xs:element name="handler" type="handler"/></xs:sequence>
          </xs:complexType>
        </xs:element>
        <xs:complexType name="base">
          <xs:annotation><xs:documentation>A base handler</xs:documentation></xs:annotation>
          <xs:sequence><xs:element name="conditions"/></xs:sequence>
          <xs:attribute name="ref" type="xs:string"/>
        </xs:complexType>
        <xs:complexType name="handler">
          <xs:complexContent>
            <xs:extension base="base">
              <xs:sequence><xs:element name="actions" minOccurs="0" maxOccurs="2"/></xs:sequence>
              <xs:attribute name="name" type="xs:string" use="required"/>
            </xs:extension>
          </xs:complexContent>
        </xs:complexType>`),
    });
    await using _ = install;

    const result = await schema(stack, { file: "aiscripts/order.x.xml", path: "/aiscript/handler" });

    expect(result.children.map((c) => [c.name, c.minOccurs, c.maxOccurs])).toEqual([
      ["conditions", 1, 1],
      ["actions", 0, 2],
    ]);
    expect(result.attributes.map((a) => a.name)).toEqual(["ref", "name"]);
  });

  test("a union's enum values come from its member types; simple content allows text", async () => {
    const { install, stack } = await vanillaWith({
      "libraries/parameters.xsd": xsd(`
        <xs:element name="params">
          <xs:complexType>
            <xs:simpleContent>
              <xs:extension base="xs:string">
                <xs:attribute name="flag" type="booleanexpression"/>
                <xs:attribute name="mode">
                  <xs:simpleType>
                    <xs:restriction base="xs:string"><xs:enumeration value="fast"/></xs:restriction>
                  </xs:simpleType>
                </xs:attribute>
              </xs:extension>
            </xs:simpleContent>
          </xs:complexType>
        </xs:element>
        <xs:simpleType name="boolean">
          <xs:restriction base="xs:string"><xs:enumeration value="true"/><xs:enumeration value="false"/></xs:restriction>
        </xs:simpleType>
        <xs:simpleType name="expression"><xs:restriction base="xs:string"/></xs:simpleType>
        <xs:simpleType name="booleanexpression"><xs:union memberTypes="boolean expression"/></xs:simpleType>`),
    });
    await using _ = install;

    const result = await schema(stack, { file: "libraries/parameters.xml", path: "/params" });

    expect(result.text).toBe(true);
    expect(result.children).toEqual([]);
    expect(result.attributes).toEqual([
      { name: "flag", type: "booleanexpression", required: false, values: [{ value: "true" }, { value: "false" }] },
      { name: "mode", type: "xs:string", required: false, values: [{ value: "fast" }] },
    ]);
  });

  test("reads diff.xsd, expanding the entities of its internal DTD subset", async () => {
    const { install, stack } = await vanillaWith({
      "libraries/diff.xsd": `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE schema [
  <!ENTITY name "[a-z]+">
  <!ENTITY path "/&name;(/&name;)*">
]>
<xs:schema ${XS}>
  <xs:element name="diff">
    <xs:complexType>
      <xs:choice maxOccurs="unbounded"><xs:element name="add" type="add"/></xs:choice>
    </xs:complexType>
  </xs:element>
  <xs:complexType name="add">
    <xs:sequence><xs:any processContents="lax" minOccurs="0" maxOccurs="unbounded"/></xs:sequence>
    <xs:attribute name="sel" use="required">
      <xs:simpleType><xs:restriction base="xs:string"><xs:pattern value="&path;"/></xs:restriction></xs:simpleType>
    </xs:attribute>
  </xs:complexType>
</xs:schema>`,
    });
    await using _ = install;

    const result = await schema(stack, { file: "diff", path: "/diff/add" });

    expect(result.anyChildren).toBe(true);
    expect(result.children).toEqual([]);
    expect(result.attributes).toEqual([{ name: "sel", type: "xs:string", required: true }]);
  });

  test("reads an ISO-8859-1 XSD", async () => {
    const latin1 = new Uint8Array(
      Buffer.from(
        `<?xml version="1.0" encoding="ISO-8859-1"?><xs:schema ${XS}><xs:element name="x">` +
          `<xs:annotation><xs:documentation>café</xs:documentation></xs:annotation></xs:element></xs:schema>`,
        "latin1",
      ),
    );
    const { install, stack } = await vanillaWith({ "libraries/x.xsd": latin1 });
    await using _ = install;

    expect((await schema(stack, { file: "x", path: "/x" })).documentation).toBe("café");
  });

  describe("a diff sel", () => {
    test("is answered through the target file's schema at the element it selects", async () => {
      const { install, stack } = await vanillaWith(scriptFiles);
      await using _ = install;

      const sel = "/mdscript/cues/cue[@name='a/b' and @x=\"]\"]/actions";
      const result = await schema(stack, { file: "extensions/my_mod/md/script.xml", sel });

      expect(result).toMatchObject({ xsd: "libraries/md.xsd", sel, path: ["mdscript", "cues", "cue", "actions"] });
      expect(result.children.map((c) => c.name)).toEqual(["do_if", "set_value", "signal_cue"]);
    });

    test("ending in an attribute or text() is answered at its element", async () => {
      const { install, stack } = await vanillaWith(scriptFiles);
      await using _ = install;

      for (const sel of ["/mdscript/cues/@x", "/mdscript/cues/text()"]) {
        expect((await schema(stack, { file: "md/s.xml", sel })).path).toEqual(["mdscript", "cues"]);
      }
    });

    describe("against a game path the stack has, through the merged file", () => {
      const merged =
        `<mdscript name="S"><cues><!-- c --><cue name="a"><actions><do_if value="1"/></actions></cue>` +
        `<cue name="b"><actions/></cue></cues></mdscript>`;
      const withMerged = () => vanillaWith({ ...scriptFiles, "md/s.xml": merged });

      test.each([
        ["//cue[@name='a']/actions", ["mdscript", "cues", "cue", "actions"]],
        ["//do_if/..", ["mdscript", "cues", "cue", "actions"]],
        ["/mdscript/*", ["mdscript", "cues"]],
        ["//actions/do_if/ancestor::cue", ["mdscript", "cues", "cue"]],
        ["(//cue)[2]/@name", ["mdscript", "cues", "cue"]],
        ["//cues/comment()", ["mdscript", "cues"]],
      ])("%s resolves to the selected element's path", async (sel, path) => {
        const { install, stack } = await withMerged();
        await using _ = install;

        const result = await schema(stack, { file: "md/s.xml", sel });

        expect(result).toMatchObject({ xsd: "libraries/md.xsd", sel, path });
      });

      test("several matches on one path answer that path", async () => {
        const { install, stack } = await withMerged();
        await using _ = install;

        const result = await schema(stack, { file: "md/s.xml", sel: "//actions" });

        expect(result.path).toEqual(["mdscript", "cues", "cue", "actions"]);
        expect(result.children.map((c) => c.name)).toEqual(["do_if", "set_value", "signal_cue"]);
      });

      test("matches on different paths are schema-ambiguous-sel", async () => {
        const { install, stack } = await withMerged();
        await using _ = install;

        const error = await schema(stack, { file: "md/s.xml", sel: "//cues | //actions" }).catch((e: unknown) => e);

        expect(isModkitError(error, "schema-ambiguous-sel")).toBe(true);
        expect((error as { details: unknown }).details).toEqual({
          file: "md/s.xml",
          sel: "//cues | //actions",
          paths: [
            ["mdscript", "cues"],
            ["mdscript", "cues", "cue", "actions"],
          ],
        });
      });

      test.each([["//nope"], ["cues/cue"]])("%s matching nothing is schema-sel-no-match", async (sel) => {
        const { install, stack } = await withMerged();
        await using _ = install;

        const error = await schema(stack, { file: "md/s.xml", sel }).catch((e: unknown) => e);

        expect(isModkitError(error, "schema-sel-no-match")).toBe(true);
        expect((error as { details: unknown }).details).toEqual({ file: "md/s.xml", sel });
      });

      test.each([
        ["//cue[", "parse"],
        ["count(//cue)", "node-set"],
        ["/", "document"],
      ])("%s is schema-unsupported-sel", async (sel, reason) => {
        const { install, stack } = await withMerged();
        await using _ = install;

        const error = await schema(stack, { file: "md/s.xml", sel }).catch((e: unknown) => e);

        expect(isModkitError(error, "schema-unsupported-sel")).toBe(true);
        expect((error as { details: { reason: string } }).details.reason).toContain(reason);
      });
    });

    test.each([
      ["//cue/actions", "descendant"],
      ["cue/actions", "relative"],
      ["/mdscript/*", "step"],
    ])("%s against a file kind (no file to select in) is schema-unsupported-sel", async (sel, reason) => {
      const { install, stack } = await vanillaWith(scriptFiles);
      await using _ = install;

      const error = await schema(stack, { file: "md", sel }).catch((e: unknown) => e);

      expect(isModkitError(error, "schema-unsupported-sel")).toBe(true);
      expect((error as { details: { sel: string; reason: string } }).details).toMatchObject({ sel });
      expect((error as { details: { reason: string } }).details.reason).toContain(reason);
    });
  });

  describe("errors", () => {
    test("an element not allowed under its parent is schema-unknown-path, naming where", async () => {
      const { install, stack } = await vanillaWith(scriptFiles);
      await using _ = install;

      const error = await schema(stack, { file: "md", path: "/mdscript/cues/nope/x" }).catch((e: unknown) => e);

      expect(isModkitError(error, "schema-unknown-path")).toBe(true);
      expect((error as { details: unknown }).details).toEqual({
        xsd: "libraries/md.xsd",
        path: ["mdscript", "cues", "nope", "x"],
        at: 2,
      });
    });

    test("a wrong root is schema-unknown-path at 0", async () => {
      const { install, stack } = await vanillaWith(scriptFiles);
      await using _ = install;

      const error = await schema(stack, { file: "md", path: "/aiscript" }).catch((e: unknown) => e);

      expect(isModkitError(error, "schema-unknown-path")).toBe(true);
      expect((error as { details: { at: number } }).details.at).toBe(0);
    });

    test("a file with no XSD kind is schema-unknown-file", async () => {
      const { install, stack } = await vanillaWith(scriptFiles);
      await using _ = install;

      const error = await schema(stack, { file: "t/0001-l044.xml", path: "/language" }).catch((e: unknown) => e);

      expect(isModkitError(error, "schema-unknown-file")).toBe(true);
      expect((error as { details: unknown }).details).toEqual({ file: "t/0001-l044.xml" });
    });

    test("a missing XSD or include is schema-missing-xsd", async () => {
      const { install, stack } = await vanillaWith({ "libraries/md.xsd": xsd(`<xs:include schemaLocation="common.xsd"/>`) });
      await using _ = install;

      const missing = await schema(stack, { file: "libraries/wares.xml", path: "/wares" }).catch((e: unknown) => e);
      const include = await schema(stack, { file: "md", path: "/mdscript" }).catch((e: unknown) => e);

      expect((missing as { details: unknown }).details).toEqual({ xsd: "libraries/wares.xsd" });
      expect(isModkitError(include, "schema-missing-xsd")).toBe(true);
      expect((include as { details: unknown }).details).toEqual({
        xsd: "libraries/common.xsd",
        includedFrom: "libraries/md.xsd",
      });
    });

    test("a malformed XSD is install-xml-parse", async () => {
      const { install, stack } = await vanillaWith({ "libraries/md.xsd": "<xs:schema>" });
      await using _ = install;

      const error = await schema(stack, { file: "md", path: "/mdscript" }).catch((e: unknown) => e);

      expect(isModkitError(error, "install-xml-parse")).toBe(true);
      expect((error as { details: unknown }).details).toMatchObject({ gamePath: "libraries/md.xsd" });
    });
  });
});
