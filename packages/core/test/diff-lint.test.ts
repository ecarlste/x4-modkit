import { describe, expect, test } from "vitest";
import { mergedFile, resolveStack } from "x4-modkit";
import { contentXml, diff, fakeInstall, layer, type DiffOp, type Files } from "x4-modkit/testing";

const PATH = "md/lint.xml";
const BASE = '<mdscript name="L"><cues><cue name="a"/><cue name="b"/></cues></mdscript>';

/**
 * A hand-written miniature of `diff.xsd`'s shape: an internal DTD subset of
 * nested entities (one using `&quot;`) builds the `xs:pattern`s, `\i`/`\c`
 * name classes, `add` takes any content, `replace` at most one element,
 * `remove` none, and `silent` is `xs:boolean`.
 */
const DIFF_XSD = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE schema [
  <!ENTITY name  "\\i\\c*">
  <!ENTITY lit   "'[^']*'|&quot;[^&quot;]*&quot;">
  <!ENTITY pred  "\\[@&name;=(&lit;)\\]">
  <!ENTITY step  "(&name;|\\*)(&pred;)*">
  <!ENTITY path  "(/|//)?(&step;(/|//))*&step;">
  <!ENTITY patha "&path;(/@&name;)?">
  <!ENTITY cond  "&path;|not\\(&path;\\)">
]>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:simpleType name="xpath"><xs:restriction base="xs:string"><xs:pattern value="&patha;"/></xs:restriction></xs:simpleType>
  <xs:simpleType name="xpath-add"><xs:restriction base="xs:string"><xs:pattern value="&path;"/></xs:restriction></xs:simpleType>
  <xs:simpleType name="xpath-cond"><xs:restriction base="xs:string"><xs:pattern value="&cond;"/></xs:restriction></xs:simpleType>
  <xs:simpleType name="pos">
    <xs:restriction base="xs:string">
      <xs:enumeration value="before"/><xs:enumeration value="after"/><xs:enumeration value="prepend"/>
    </xs:restriction>
  </xs:simpleType>
  <xs:complexType name="add">
    <xs:complexContent mixed="true">
      <xs:restriction base="xs:anyType">
        <xs:sequence><xs:any processContents="lax" minOccurs="0" maxOccurs="unbounded"/></xs:sequence>
        <xs:attribute name="sel" type="xpath-add" use="required"/>
        <xs:attribute name="pos" type="pos"/>
        <xs:attribute name="if" type="xpath-cond"/>
        <xs:attribute name="silent" type="xs:boolean"/>
      </xs:restriction>
    </xs:complexContent>
  </xs:complexType>
  <xs:complexType name="replace">
    <xs:complexContent mixed="true">
      <xs:restriction base="xs:anyType">
        <xs:sequence><xs:any processContents="lax" minOccurs="0" maxOccurs="1"/></xs:sequence>
        <xs:attribute name="sel" type="xpath" use="required"/>
        <xs:attribute name="if" type="xpath-cond"/>
        <xs:attribute name="silent" type="xs:boolean"/>
      </xs:restriction>
    </xs:complexContent>
  </xs:complexType>
  <xs:complexType name="remove">
    <xs:attribute name="sel" type="xpath" use="required"/>
    <xs:attribute name="if" type="xpath-cond"/>
    <xs:attribute name="silent" type="xs:boolean"/>
  </xs:complexType>
  <xs:element name="diff">
    <xs:complexType>
      <xs:sequence minOccurs="0" maxOccurs="unbounded">
        <xs:choice>
          <xs:element name="add" type="add"/>
          <xs:element name="replace" type="replace"/>
          <xs:element name="remove" type="remove"/>
        </xs:choice>
      </xs:sequence>
    </xs:complexType>
  </xs:element>
</xs:schema>
`;

/** Vanilla ships {@link BASE} (and `diff.xsd` unless told not to); extension `patch` ships `patchFile` at {@link PATH}. */
async function merge(patchFile: string, options: { xsd?: boolean } = {}) {
  const vanilla: Files = { [PATH]: BASE };
  if (options.xsd !== false) vanilla["libraries/diff.xsd"] = DIFF_XSD;
  await using install = await fakeInstall({
    vanilla: layer({ catalogs: [vanilla] }),
    extensions: {
      patch: layer({
        content: contentXml({ id: "patch" }),
        loose: { [PATH]: patchFile },
      }),
    },
  });
  return await mergedFile(await resolveStack(install.path, "patch"), PATH);
}

const lintKinds = (file: Awaited<ReturnType<typeof merge>>) => file.lints.map((l) => l.kind);

describe("diff lint", () => {
  describe("a relative if", () => {
    test("is linted and still evaluates false", async () => {
      const file = await merge(diff({ op: "remove", sel: "//cue[@name='a']", if: "cues" }));

      expect(file.outcomes.map((o) => o.kind)).toEqual(["if-false"]);
      expect(file.lints).toEqual([
        {
          kind: "relative-if",
          element: "remove",
          attribute: "if",
          value: "cues",
          op: "remove",
          sel: "//cue[@name='a']",
          opIndex: 0,
          at: { layer: "patch", source: "loose", gamePath: PATH, line: 3 },
          target: PATH,
          message: expect.any(String),
        },
      ]);
    });

    test("is linted even with no file below to patch", async () => {
      await using install = await fakeInstall({
        vanilla: layer({ catalogs: [{ "libraries/diff.xsd": DIFF_XSD }] }),
        extensions: {
          patch: layer({
            content: contentXml({ id: "patch" }),
            loose: { [PATH]: diff({ op: "remove", sel: "/a", if: "a" }) },
          }),
        },
      });
      const file = await mergedFile(await resolveStack(install.path, "patch"), PATH);

      expect(file.outcomes.map((o) => o.kind)).toEqual(["orphan"]);
      expect(lintKinds(file)).toEqual(["relative-if"]);
    });

    test("inside not() is linted too, though not() of it holds", async () => {
      const file = await merge(diff({ op: "remove", sel: "//cue[@name='a']", if: "not(cues)" }));

      expect(file.outcomes.map((o) => o.kind)).toEqual(["applied"]);
      expect(lintKinds(file)).toEqual(["relative-if"]);
    });

    test.each([["//cue"], ["/mdscript/cues"], ["not(//cue[@name='z'])"], ["//cue[cue]"]])(
      "%s is absolute and not linted",
      async (condition) => {
        expect(lintKinds(await merge(diff({ op: "remove", sel: "//cue[@name='a']", if: condition })))).not.toContain(
          "relative-if",
        );
      },
    );
  });

  describe("diff.xsd conformance", () => {
    test("a diff on the grammar has no lints", async () => {
      const file = await merge(
        diff(
          {
            op: "add",
            sel: "/mdscript/cues",
            pos: "prepend",
            silent: "1",
            content: '<cue name="new"/>',
          },
          {
            op: "replace",
            sel: '//cue[@name="a"]/@name',
            if: "//cue",
            content: "renamed",
          },
          {
            op: "remove",
            sel: "//cue[@name='b']",
            if: "not(//cue[@name='z'])",
            silent: "true",
          },
        ),
      );

      expect(file.outcomes.map((o) => o.kind)).toEqual(["applied", "applied", "applied"]);
      expect(file.lints).toEqual([]);
    });

    test("an off-grammar sel is linted and still runs", async () => {
      const sel = "//cue[contains(@name, 'a')]";
      const file = await merge(diff({ op: "remove", sel }));

      expect(file.outcomes.map((o) => o.kind)).toEqual(["applied"]);
      expect(file.lints).toEqual([
        {
          kind: "xsd-invalid-value",
          element: "remove",
          attribute: "sel",
          value: sel,
          op: "remove",
          sel,
          opIndex: 0,
          at: { layer: "patch", source: "loose", gamePath: PATH, line: 3 },
          target: PATH,
          message: expect.any(String),
        },
      ]);
    });

    test("an add sel ending in an attribute is off the add grammar", async () => {
      const file = await merge(diff({ op: "add", sel: "//cue[@name='a']/@name", content: "<x/>" }));

      expect(file.lints.map((l) => [l.kind, l.attribute])).toEqual([["xsd-invalid-value", "sel"]]);
    });

    test("bad values: an off-grammar if, a pos outside the enumeration, a non-boolean silent", async () => {
      const file = await merge(
        diff(
          { op: "remove", sel: "//cue[@name='a']", if: "count(//cue) > 1" },
          {
            op: "add",
            sel: "/mdscript/cues",
            pos: "append",
            content: "<cue/>",
          },
          { op: "remove", sel: "//cue[@name='b']", silent: "yes" },
        ),
      );

      expect(file.outcomes.map((o) => o.kind)).toEqual(["applied", "bad-pos", "applied"]);
      expect(file.lints.map((l) => [l.kind, l.attribute, l.value, l.opIndex])).toEqual([
        ["xsd-invalid-value", "if", "count(//cue) > 1", 0],
        ["xsd-invalid-value", "pos", "append", 1],
        ["xsd-invalid-value", "silent", "yes", 2],
      ]);
    });

    test("unknown and missing attributes, unknown elements, stray text and a replace with several children", async () => {
      const file = await merge(`<?xml version="1.0" encoding="utf-8"?>
<diff xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="diff.xsd">
  <add sel="/mdscript/cues" append="true"><cue name="c"/></add>
  <remove/>
  <patch sel="/mdscript"/>
  stray
  <replace sel="//cue[@name='a']"><cue name="x"/><cue name="y"/></replace>
  <remove sel="//cue[@name='b']">text</remove>
</diff>
`);

      expect(file.lints.map((l) => [l.kind, l.element, l.attribute, l.opIndex, l.at.line])).toEqual([
        ["xsd-text", "diff", undefined, undefined, 2],
        ["xsd-unknown-attribute", "add", "append", 0, 3],
        ["xsd-missing-attribute", "remove", "sel", 1, 4],
        ["xsd-unknown-element", "patch", undefined, 2, 5],
        ["xsd-too-many-children", "replace", undefined, 3, 7],
        ["xsd-text", "remove", undefined, 4, 8],
      ]);
      // Lint never changes the merge: the add ran, the replace ran with both children.
      expect(file.outcomes.map((o) => o.kind)).toEqual(["applied", "bad-sel", "applied", "applied"]);
    });

    test("without diff.xsd in the base game only relative ifs are linted", async () => {
      const file = await merge(diff({ op: "remove", sel: "//cue[contains(@name, 'a')]", if: "cues" }), { xsd: false });

      expect(lintKinds(file)).toEqual(["relative-if"]);
    });

    test("relative if and conformance lints on one op both appear", async () => {
      const file = await merge(diff({ op: "remove", sel: "//cue[@name='a']", if: "cues[1]" }));

      expect(lintKinds(file).sort()).toEqual(["relative-if", "xsd-invalid-value"]);
    });
  });
});
