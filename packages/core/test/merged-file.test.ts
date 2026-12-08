import { describe, expect, test } from "vitest";
import { isModkitError, MERGE_RULES, mergedFile, mergedXml, resolveStack, type MergedElement } from "x4-modkit";
import { contentXml, diff, fakeInstall, layer, type DiffOp } from "x4-modkit/testing";

const PATH = "md/x4mk_e.xml";

/** An MD script whose `Run` cue holds one `<debug_text comment="…"/>` marker per name, like #14's targets. */
const script = (...markers: string[]) =>
  `<mdscript name="T"><cues><cue name="Run"><actions>${markers
    .map((m) => `<debug_text comment="${m}"/>`)
    .join("")}</actions></cue></cues></mdscript>`;

const actions = (...markers: string[]) => script(...markers).replace(/^.*<actions>|<\/actions>.*$/g, "");

const marker = (name: string) => `//debug_text[@comment='${name}']`;

/** Vanilla ships `base` at {@link PATH}; extension `patch` ships `ops` as a loose diff there. Merges the path. */
async function patch(base: string | undefined, ...ops: DiffOp[]) {
  await using install = await fakeInstall({
    vanilla: layer({ catalogs: [base === undefined ? {} : { [PATH]: base }] }),
    extensions: { patch: layer({ content: contentXml({ id: "patch" }), loose: { [PATH]: diff(...ops) } }) },
  });
  const stack = await resolveStack(install.path, "patch");
  return await mergedFile(stack, PATH);
}

/** The `<actions>` children of a merged {@link script}, as XML. */
const actionsOf = (file: Awaited<ReturnType<typeof patch>>) => /<actions>(.*)<\/actions>/s.exec(mergedXml(file))?.[1];

const kinds = (file: Awaited<ReturnType<typeof patch>>) => file.outcomes.map((o) => o.kind);

describe("mergedFile", () => {
  test("a vanilla-only file is the merged file, each element with its provenance", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{}, { "md/a.xml": '<mdscript name="A">\n  <cues/>\n</mdscript>' }] }),
    });
    const stack = await resolveStack(install.path);

    const file = await mergedFile(stack, "md/a.xml");

    expect(mergedXml(file)).toBe('<mdscript name="A">\n  <cues/>\n</mdscript>');
    expect(file.gamePath).toBe("md/a.xml");
    expect(file.outcomes).toEqual([]);
    expect(file.rules).toEqual([]);
    expect(file.nodes[0]).toMatchObject({
      type: "element",
      name: "mdscript",
      at: { layer: "vanilla", source: "02.cat", gamePath: "md/a.xml", line: 1 },
      children: [{ type: "text" }, { type: "element", name: "cues", at: { line: 2 } }, { type: "text" }],
    });
  });

  test("the game path is looked up ignoring case and backslashes", async () => {
    await using install = await fakeInstall({ vanilla: layer({ catalogs: [{ "md/a.xml": "<a/>" }] }) });

    const file = await mergedFile(await resolveStack(install.path), "MD\\A.xml");

    expect(file.gamePath).toBe("md/a.xml");
    expect(mergedXml(file)).toBe("<a/>");
  });

  test("an applied op reports its layer, source, diff path, line, target, index and match count", async () => {
    const file = await patch(script("a"), { op: "remove", sel: marker("a") });

    expect(file.outcomes).toEqual([
      {
        kind: "applied",
        op: "remove",
        sel: marker("a"),
        silent: false,
        matched: 1,
        at: { layer: "patch", source: "loose", gamePath: PATH, line: 3 },
        target: PATH,
        opIndex: 0,
      },
    ]);
  });

  test("the result is plain JSON", async () => {
    const file = await patch(script("a"), { op: "add", sel: "//actions", content: "<x/>" });

    expect(JSON.parse(JSON.stringify(file))).toEqual(file);
  });

  describe("in-game diff-op cases (#14)", () => {
    test("Control: a skipped op never stops the file; later ops still run", async () => {
      const file = await patch(
        script("a", "ctl"),
        { op: "remove", sel: marker("missing") },
        { op: "add", sel: marker("a"), pos: "bogus", content: "<x/>" },
        { op: "remove", sel: marker("ctl") },
      );

      expect(kinds(file)).toEqual(["no-match", "bad-pos", "applied"]);
      expect(actionsOf(file)).toBe(actions("a"));
    });

    test("E1: a replace with two children inserts both, in order", async () => {
      const file = await patch(script("x", "r1", "y"), {
        op: "replace",
        sel: marker("r1"),
        content: '<debug_text comment="E1 a"/><debug_text comment="E1 b"/>',
      });

      expect(kinds(file)).toEqual(["applied"]);
      expect(actionsOf(file)).toBe(actions("x", "E1 a", "E1 b", "y"));
    });

    test("E2: replacing an element with text only is skipped as text-replace, node unchanged", async () => {
      const file = await patch(script("r2"), { op: "replace", sel: marker("r2"), content: "x4mk E2 text" });

      expect(file.outcomes).toMatchObject([{ kind: "text-replace", matched: 1 }]);
      expect(actionsOf(file)).toBe(actions("r2"));
      expect(file.rules).toEqual([]);
    });

    test("E3a/E3b: a pos other than before, after or prepend, append included, is bad-pos", async () => {
      const file = await patch(
        script("p1", "p2"),
        { op: "add", sel: marker("p1"), pos: "bogus", content: "<x/>" },
        { op: "add", sel: "//actions", pos: "append", content: "<x/>" },
      );

      expect(kinds(file)).toEqual(["bad-pos", "bad-pos"]);
      expect(actionsOf(file)).toBe(actions("p1", "p2"));
    });

    test("E4: a sel matching several nodes is multi-match and never applied to the first", async () => {
      const file = await patch(script("m4", "m4"), { op: "remove", sel: marker("m4") });

      expect(file.outcomes).toMatchObject([{ kind: "multi-match", matched: 2, silent: false }]);
      expect(actionsOf(file)).toBe(actions("m4", "m4"));
    });

    test("E5: silent (true or 1) is recorded on multi-match and no-match", async () => {
      const file = await patch(
        script("m5", "m5"),
        { op: "remove", sel: marker("m5"), silent: true },
        { op: "remove", sel: marker("gone"), silent: "1" },
        { op: "remove", sel: marker("gone"), silent: "false" },
      );

      expect(file.outcomes).toMatchObject([
        { kind: "multi-match", silent: true },
        { kind: "no-match", silent: true, matched: 0 },
        { kind: "no-match", silent: false },
      ]);
    });

    test("E7: an if matching several nodes is true", async () => {
      const file = await patch(script("m4", "m4", "i7"), { op: "remove", sel: marker("i7"), if: marker("m4") });

      expect(kinds(file)).toEqual(["applied"]);
      expect(actionsOf(file)).toBe(actions("m4", "m4"));
    });

    test("E8: a false if skips the op without evaluating sel", async () => {
      // The sel would be bad-sel (not a node-set) if it were evaluated.
      const file = await patch(script("a"), { op: "remove", sel: "count(//a)", if: marker("e8-also-missing") });

      expect(file.outcomes).toMatchObject([{ kind: "if-false" }]);
      expect(file.outcomes[0]).not.toHaveProperty("matched");
      expect(file.rules).toEqual([]);
    });

    test("E9: if is full XPath with XPath truthiness", async () => {
      const file = await patch(
        script("m4", "m4"),
        { op: "remove", sel: marker("e9-missing"), if: `count(${marker("m4")}) = 2` },
        { op: "remove", sel: marker("m4"), if: `count(${marker("m4")}) - 2` },
        { op: "remove", sel: marker("m4"), if: "string(//nothing)" },
        { op: "remove", sel: marker("e9-missing"), if: "'text'" },
      );

      expect(kinds(file)).toEqual(["no-match", "if-false", "if-false", "no-match"]);
    });

    test("E10: if sees the file as patched so far in the same diff", async () => {
      const file = await patch(
        script("end", "i10"),
        { op: "add", sel: marker("end"), pos: "after", content: '<debug_text comment="s10"/>' },
        { op: "remove", sel: marker("i10"), if: marker("s10") },
      );

      expect(kinds(file)).toEqual(["applied", "applied"]);
      expect(actionsOf(file)).toBe(actions("end", "s10"));
    });

    test("RIF: a relative if is false, whatever its form", async () => {
      const file = await patch(
        script("rif1", "rif2", "rif3", "rif4", "rif4sib"),
        { op: "remove", sel: marker("rif1"), if: "mdscript" },
        { op: "remove", sel: marker("rif2"), if: "cues" },
        { op: "remove", sel: marker("rif3"), if: "self::debug_text[@comment='rif3']" },
        { op: "remove", sel: marker("rif4"), if: "debug_text[@comment='rif4sib']" },
        { op: "remove", sel: marker("rif4"), if: "." },
      );

      expect(kinds(file)).toEqual(["if-false", "if-false", "if-false", "if-false", "if-false"]);
      expect(actionsOf(file)).toBe(actions("rif1", "rif2", "rif3", "rif4", "rif4sib"));
    });

    test("R (#65): a relative sel matches nothing, whatever its form; a later absolute op still applies", async () => {
      const file = await patch(
        script("rs1", "rs2", "rs3", "rs4", "ctl"),
        { op: "remove", sel: "mdscript/cues/cue[@name='Run']/actions/debug_text[@comment='rs1']" },
        { op: "remove", sel: "cues/cue[@name='Run']/actions/debug_text[@comment='rs2']" },
        { op: "remove", sel: ".//debug_text[@comment='rs3']" },
        { op: "remove", sel: "descendant::debug_text[@comment='rs4']" },
        { op: "remove", sel: marker("ctl") },
      );

      expect(kinds(file)).toEqual(["no-match", "no-match", "no-match", "no-match", "applied"]);
      expect(actionsOf(file)).toBe(actions("rs1", "rs2", "rs3", "rs4"));
      expect(file.rules).toEqual([]);
    });
  });

  describe("if counts", () => {
    test("ifMatched counts the nodes an if path matched, or the path inside not(path); an if that is no path has none", async () => {
      const file = await patch(
        script("m", "m", "x"),
        { op: "remove", sel: marker("x"), if: marker("m") },
        { op: "remove", sel: marker("x"), if: `not(${marker("m")})` },
        { op: "remove", sel: marker("x"), if: " not( //nothing ) " },
        { op: "remove", sel: marker("x"), if: `count(${marker("m")}) = 2` },
        { op: "remove", sel: marker("x"), if: `not(${marker("m")}) and not(//nothing)` },
      );

      expect(file.outcomes.map((o) => [o.kind, o.ifMatched])).toEqual([
        ["applied", 2],
        ["if-false", 2],
        ["no-match", 0],
        ["no-match", undefined],
        ["if-false", undefined],
      ]);
      expect(file.outcomes[3]).not.toHaveProperty("ifMatched");
    });

    test("guardAfter counts the nodes at a guarded add's path after the op, whether it ran or was skipped; other ops have none", async () => {
      const file = await patch(
        script("end"),
        { op: "add", sel: marker("end"), pos: "after", if: `not(${marker("g")})`, content: '<debug_text comment="g"/>' },
        { op: "add", sel: marker("end"), pos: "after", if: `not(${marker("g")})`, content: '<debug_text comment="g"/>' },
        { op: "add", sel: "//nowhere", if: `not(${marker("h")})`, content: '<debug_text comment="h"/>' },
        { op: "add", sel: marker("end"), pos: "after", if: `not(//cue)`, content: '<debug_text comment="g"/>' },
        { op: "remove", sel: marker("g"), if: `not(${marker("i")})` },
        { op: "add", sel: marker("end"), pos: "after", if: marker("g"), content: '<debug_text comment="j"/>' },
      );

      expect(file.outcomes.map((o) => [o.kind, o.ifMatched, o.guardAfter])).toEqual([
        ["applied", 0, 1],
        ["if-false", 1, 1],
        ["no-match", 0, 0],
        ["if-false", 1, 1],
        ["applied", 0, undefined],
        ["if-false", 0, undefined],
      ]);
    });
  });

  describe("ops", () => {
    test("add appends by default; before, after and prepend place the content", async () => {
      const file = await patch(
        script("a", "b"),
        { op: "add", sel: "//actions", content: '<debug_text comment="last"/>' },
        { op: "add", sel: "//actions", pos: "prepend", content: '<debug_text comment="first"/>' },
        { op: "add", sel: marker("a"), pos: "after", content: '<debug_text comment="after-a"/>' },
        { op: "add", sel: marker("b"), pos: "before", content: '<debug_text comment="before-b"/>' },
      );

      expect(kinds(file)).toEqual(["applied", "applied", "applied", "applied"]);
      expect(actionsOf(file)).toBe(actions("first", "a", "after-a", "before-b", "b", "last"));
    });

    test('add type="@x" adds or sets an attribute from the op text', async () => {
      const file = await patch(
        '<r a="1"/>',
        { op: "add", sel: "/r", type: "@b", content: "two" },
        { op: "add", sel: "/r", type: "@a", content: "one" },
      );

      expect(mergedXml(file)).toBe('<r a="one" b="two"/>');
    });

    test("replace sets an attribute value; remove removes an element or an attribute", async () => {
      const file = await patch(
        '<r a="1" b="2"><x/><y/></r>',
        { op: "replace", sel: "/r/@a", content: "9" },
        { op: "remove", sel: "/r/@b" },
        { op: "remove", sel: "/r/x" },
      );

      expect(kinds(file)).toEqual(["applied", "applied", "applied"]);
      expect(mergedXml(file)).toBe('<r a="9"><y/></r>');
    });

    test("replace of the root element works", async () => {
      const file = await patch("<god><a/></god>", { op: "replace", sel: "/god", content: '<god v="2"><b/></god>' });

      expect(kinds(file)).toEqual(["applied"]);
      expect(mergedXml(file)).toBe('<god v="2"><b/></god>');
      expect(file.rules).toEqual([]);
    });

    test("op content keeps comments, and whitespace between content elements is dropped", async () => {
      const file = await patch("<r/>", { op: "add", sel: "/r", content: "\n  <a/>\n  <!-- c -->\n  <b>\n </b>\n" });

      expect(mergedXml(file)).toBe("<r><a/><!-- c --><b>\n </b></r>");
      expect(file.rules.map((r) => r.id)).toEqual(["text-content"]);
    });

    test("sel and if are full XPath 1.0: functions, axes, (…)[n], comment() and double quotes", async () => {
      const base =
        '<r><!-- marker --><a v="x1"/><a v="y2"/><b n="it\'s"/><c><d/></c><c><d/></c></r>';
      const file = await patch(
        base,
        { op: "add", sel: "//comment()[. = ' marker ']", pos: "after", content: "<m/>" },
        { op: "add", sel: "//a[contains(@v,'1') and starts-with(@v,'x')]", type: "@hit", content: "1" },
        { op: "add", sel: "//a[@v='x1']/following-sibling::a", type: "@sib", content: "1" },
        { op: "add", sel: '//b[@n="it\'s"]', type: "@q", content: "1" },
        { op: "add", sel: "(//c/d)[2]", type: "@second", content: "1" },
        { op: "remove", sel: "//c[1]/d", if: "count(//a) = 2" },
      );

      expect(kinds(file)).toEqual(["applied", "applied", "applied", "applied", "applied", "applied"]);
      expect(mergedXml(file)).toBe(
        '<r><!-- marker --><m/><a v="x1" hit="1"/><a v="y2" sib="1"/><b n="it\'s" q="1"/><c/><c><d second="1"/></c></r>',
      );
    });

    test("names match case-sensitively (the DOM is never treated as HTML)", async () => {
      const file = await patch("<r><Ware/></r>", { op: "remove", sel: "//ware" });

      expect(kinds(file)).toEqual(["no-match"]);
    });

    test("the missing space in or.='…' is inserted, as the game accepts it", async () => {
      const file = await patch(
        '<r><a id="p"/><a id="q"/><a id="z"/></r>',
        { op: "remove", sel: "//a/@id[.='q' or.='nothing']/.." },
      );

      expect(kinds(file)).toEqual(["applied"]);
      expect(mergedXml(file)).toBe('<r><a id="p"/><a id="z"/></r>');
    });

    test("unknown op elements and attributes are ignored but keep their index", async () => {
      await using install = await fakeInstall({
        vanilla: layer({ catalogs: [{ [PATH]: "<r/>" }] }),
        extensions: {
          patch: layer({
            content: contentXml({ id: "patch" }),
            loose: { [PATH]: '<diff><frob sel="/r"/><add sel="/r" append="1"><a/></add></diff>' },
          }),
        },
      });
      const merged = await mergedFile(await resolveStack(install.path, "patch"), PATH);

      expect(merged.outcomes).toMatchObject([{ kind: "applied", opIndex: 1 }]);
      expect(mergedXml(merged)).toBe("<r><a/></r>");
    });
  });

  describe("rules 1 and 2", () => {
    test("rule 1: a diff over nothing makes each op an orphan", async () => {
      const file = await patch(undefined, { op: "add", sel: "/r", content: "<a/>" }, { op: "remove", sel: "/r/b" });

      expect(file.nodes).toEqual([]);
      expect(file.outcomes).toMatchObject([
        { kind: "orphan", op: "add", opIndex: 0 },
        { kind: "orphan", op: "remove", opIndex: 1 },
      ]);
      expect(file.outcomes[0]).not.toHaveProperty("matched");
    });

    test("rule 2: a non-diff file at a path nothing below has is a new file, and later diffs patch it", async () => {
      await using install = await fakeInstall({
        vanilla: layer({ catalogs: [{ "md/other.xml": "<x/>" }] }),
        extensions: {
          a: layer({ content: contentXml({ id: "a" }), catalogs: [{ "libraries/new.xml": "<new><x/></new>" }] }),
          b: layer({
            content: contentXml({ id: "b", dependencies: ["a"] }),
            loose: { "libraries/new.xml": diff({ op: "add", sel: "/new", content: "<y/>" }) },
          }),
        },
      });

      // Not md/: there each extension's copy is a script of its own (md-own-diff).
      const file = await mergedFile(await resolveStack(install.path, "b"), "libraries/new.xml");

      expect(mergedXml(file)).toBe("<new><x/><y/></new>");
      expect(file.nodes[0]).toMatchObject({ at: { layer: "a", source: "ext_01.cat", line: 1 } });
    });

    test("a game path no layer has merges to nothing", async () => {
      await using install = await fakeInstall({ vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }] }) });

      const file = await mergedFile(await resolveStack(install.path), "md/none.xml");

      expect(file).toEqual({ gamePath: "md/none.xml", nodes: [], outcomes: [], rules: [], lints: [] });
    });

    test("the rule table flags every row and points at its evidence", () => {
      expect(MERGE_RULES.map((r) => r.id)).toEqual(expect.arrayContaining(["1", "2"]));
      for (const r of MERGE_RULES) {
        expect(["verified", "documented", "inferred"]).toContain(r.status);
        expect(r.evidence).not.toBe("");
      }
      expect(MERGE_RULES.find((r) => r.id === "1")?.status).toBe("verified");
      expect(MERGE_RULES.find((r) => r.id === "2")?.status).toBe("verified");
    });
  });

  describe("provenance", () => {
    test("added elements carry the op's layer, source and their line in the diff", async () => {
      const file = await patch("<r/>", { op: "add", sel: "/r", content: "<a/>" });

      const root = file.nodes[0] as MergedElement;
      expect(root.at).toMatchObject({ layer: "vanilla", source: "01.cat" });
      expect(root.children[0]).toMatchObject({ name: "a", at: { layer: "patch", source: "loose", gamePath: PATH, line: 3 } });
    });

    test("changing an element's attributes makes its provenance the op's", async () => {
      const file = await patch('<r><a v="1"/><b/></r>', { op: "replace", sel: "/r/a/@v", content: "2" });

      const [a, b] = (file.nodes[0] as MergedElement).children as MergedElement[];
      expect(a?.at).toMatchObject({ layer: "patch", line: 3 });
      expect(b?.at).toMatchObject({ layer: "vanilla" });
    });

    test("an attribute replace sees an element a lower layer added (the $shipfaction multi-match regression)", async () => {
      // ego_dlc_mini_01 adds a second set_value $shipfaction; ego_dlc_terran's replace of its @exact must be multi-match.
      const sel = "//cue[@name='Test']/actions/set_value[@name='$shipfaction']/@exact";
      await using install = await fakeInstall({
        vanilla: layer({
          catalogs: [{ [PATH]: `<mdscript><cue name="Test"><actions><set_value name="$shipfaction" exact="a"/></actions></cue></mdscript>` }],
        }),
        extensions: {
          mini: layer({
            content: contentXml({ id: "mini" }),
            loose: { [PATH]: diff({ op: "add", sel: "//cue[@name='Test']/actions", content: '<set_value name="$shipfaction" exact="b"/>' }) },
          }),
          terran: layer({
            content: contentXml({ id: "terran", dependencies: ["mini"] }),
            loose: { [PATH]: diff({ op: "replace", sel, content: "c" }) },
          }),
        },
      });

      const file = await mergedFile(await resolveStack(install.path, "terran"), PATH);

      expect(file.outcomes).toMatchObject([
        { kind: "applied", at: { layer: "mini" } },
        { kind: "multi-match", matched: 2, at: { layer: "terran" } },
      ]);
    });
  });

  describe("input handling", () => {
    test("a leading BOM is stripped and comments are kept", async () => {
      const bom = "﻿";
      const file = await patch(`${bom}<?xml version="1.0" encoding="utf-8"?>\n<!-- top --><r><!-- in --></r>`, {
        op: "add",
        sel: "//comment()[.=' in ']",
        pos: "after",
        content: "<a/>",
      });

      expect(kinds(file)).toEqual(["applied"]);
      expect(mergedXml(file)).toBe("<!-- top --><r><!-- in --><a/></r>");
    });

    test("a file that isn't well-formed throws install-xml-parse with its game path and line", async () => {
      await using install = await fakeInstall({
        vanilla: layer({ catalogs: [{ [PATH]: "<r>\n<a>\n</r>" }] }),
      });
      const stack = await resolveStack(install.path);

      const error = await mergedFile(stack, PATH).catch((e: unknown) => e);

      expect(isModkitError(error, "install-xml-parse")).toBe(true);
      expect((error as { details: unknown }).details).toMatchObject({ source: "01.cat", gamePath: PATH, line: 3 });
    });

    test("a malformed diff throws too", async () => {
      await using install = await fakeInstall({
        vanilla: layer({ catalogs: [{ [PATH]: "<r/>" }] }),
        extensions: { patch: layer({ content: contentXml({ id: "patch" }), loose: { [PATH]: "<diff><add sel='/r'></diff>" } }) },
      });

      const error = await mergedFile(await resolveStack(install.path, "patch"), PATH).catch((e: unknown) => e);

      expect(error).toMatchObject({ code: "install-xml-parse", details: { source: "loose", gamePath: PATH, line: 1 } });
    });
  });

  describe("behaviours the spec leaves open (settled here, flagged inferred)", () => {
    test("a sel that doesn't parse or isn't a node-set is bad-sel, even when silent", async () => {
      const file = await patch(
        "<r/>",
        { op: "remove", sel: "//r[@name='x'", silent: true },
        { op: "remove", sel: "count(//r)" },
        { op: "remove", sel: "nosuchfunction(//r)" },
      );

      expect(file.outcomes).toMatchObject([
        { kind: "bad-sel", silent: true },
        { kind: "bad-sel" },
        { kind: "bad-sel" },
      ]);
      expect(file.outcomes[0]).not.toHaveProperty("matched");
      expect(file.rules.map((r) => r.id)).toEqual(["bad-sel"]);
    });

    test("an if that doesn't parse is bad-if", async () => {
      const file = await patch("<r><a/></r>", { op: "remove", sel: "/r/a", if: "//r[" });

      expect(kinds(file)).toEqual(["bad-if"]);
      expect(mergedXml(file)).toBe("<r><a/></r>");
      expect(file.rules.map((r) => r.id)).toEqual(["bad-if"]);
    });

    test("an op on a node it can't act on is bad-sel", async () => {
      const file = await patch(
        '<r a="1"/>',
        { op: "add", sel: "/r/@a", content: "<x/>" },
        { op: "add", sel: "/r", pos: "after", content: "<x/>" },
      );

      expect(kinds(file)).toEqual(["bad-sel", "bad-sel"]);
      expect(mergedXml(file)).toBe('<r a="1"/>');
    });

    test("a root replace with several elements inserts them all, in order", async () => {
      const file = await patch("<r/>", { op: "replace", sel: "/r", content: "<a/><b/>" });

      expect(kinds(file)).toEqual(["applied"]);
      expect(mergedXml(file)).toBe("<a/><b/>");
      expect(file.rules.map((r) => r.id)).toEqual(["root-replace-multi"]);
    });

    test("an add of text-only content adds the text", async () => {
      const file = await patch("<r><a>x</a></r>", { op: "add", sel: "/r/a", content: "y" });

      expect(kinds(file)).toEqual(["applied"]);
      expect(mergedXml(file)).toBe("<r><a>xy</a></r>");
      expect((file.nodes[0] as MergedElement).children[0]).toMatchObject({ at: { layer: "patch" } });
      expect(file.rules.map((r) => r.id)).toEqual(["text-content"]);
    });

    test("a replace whose sel ends in text() replaces the text node", async () => {
      const file = await patch("<r><a>old</a></r>", { op: "replace", sel: "/r/a/text()", content: "new" });

      expect(kinds(file)).toEqual(["applied"]);
      expect(mergedXml(file)).toBe("<r><a>new</a></r>");
      expect(file.rules.map((r) => r.id).sort()).toEqual(["non-element-replace", "text-content"]);
    });

    test("an empty (0-byte) file contributes nothing, so a diff over it is orphan", async () => {
      const file = await patch("", { op: "add", sel: "/r", content: "<a/>" });

      expect(file.nodes).toEqual([]);
      expect(kinds(file)).toEqual(["orphan"]);
      expect(file.rules.map((r) => r.id)).toEqual(["empty-file"]);
    });
  });

  describe("sel slice", () => {
    async function sliced(base: string, sel: string) {
      await using install = await fakeInstall({ vanilla: layer({ catalogs: [{ [PATH]: base }] }) });
      return await mergedFile(await resolveStack(install.path), PATH, { sel });
    }

    test("nodes are only the matching subtrees, in document order, and the outcomes stay whole", async () => {
      await using install = await fakeInstall({
        vanilla: layer({ catalogs: [{ [PATH]: '<r><g><a id="1"><x/></a></g><a id="2"/></r>' }] }),
        extensions: {
          patch: layer({ content: contentXml({ id: "patch" }), loose: { [PATH]: diff({ op: "add", sel: "/r/g", content: '<a id="3"/>' }) } }),
        },
      });
      const stack = await resolveStack(install.path, "patch");

      const slice = await mergedFile(stack, PATH, { sel: "//a" });

      expect(mergedXml(slice)).toBe('<a id="1"><x/></a><a id="3"/><a id="2"/>');
      expect(slice.matched).toBe(3);
      expect(slice.outcomes).toEqual((await mergedFile(stack, PATH)).outcomes);
      expect(slice.outcomes).toHaveLength(1);
    });

    test("a selected attribute gives its element, and selected text is kept", async () => {
      expect(mergedXml(await sliced('<r><a v="1"><b>t</b></a></r>', "/r/a/@v"))).toBe('<a v="1"><b>t</b></a>');
      expect(mergedXml(await sliced("<r><b>t</b></r>", "/r/b/text()"))).toBe("t");
    });

    test("no match is empty", async () => {
      const file = await sliced("<r/>", "/r/z");

      expect(file.nodes).toEqual([]);
      expect(file.matched).toBe(0);
    });

    test("a sel that doesn't parse or isn't a node-set throws merge-bad-sel", async () => {
      for (const sel of ["/r[", "count(/r)"]) {
        const error = await sliced("<r/>", sel).catch((e: unknown) => e);
        expect(isModkitError(error, "merge-bad-sel") && error.details).toEqual({ sel });
      }
    });
  });

  describe("mergedXml with provenance", () => {
    const src = (source: string, line: number) => `${source}/${PATH}:${line}`;

    test("annotates the root and only the elements whose layer differs from their parent's", async () => {
      const file = await patch("<r><a/><b/></r>", { op: "add", sel: "/r/b", content: "<c><d/></c>" });

      expect(mergedXml(file, { provenance: true })).toBe(
        `<r xmlns:mk="urn:x4-modkit:provenance" mk:layer="vanilla" mk:src="${src("01.cat", 1)}"><a/>` +
          `<b><c mk:layer="patch" mk:src="${src("loose", 3)}"><d/></c></b></r>`,
      );
    });

    test("annotates each slice root", async () => {
      await using install = await fakeInstall({ vanilla: layer({ catalogs: [{ [PATH]: "<r>\n<a/>\n<a/></r>" }] }) });

      const slice = await mergedFile(await resolveStack(install.path), PATH, { sel: "//a" });

      const ns = 'xmlns:mk="urn:x4-modkit:provenance" mk:layer="vanilla"';
      expect(mergedXml(slice, { provenance: true })).toBe(
        `<a ${ns} mk:src="${src("01.cat", 2)}"/><a ${ns} mk:src="${src("01.cat", 3)}"/>`,
      );
    });
  });
});
