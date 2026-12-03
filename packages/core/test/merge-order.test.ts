import { describe, expect, test } from "vitest";
import { mergedFile, mergedXml, resolveStack } from "x4-modkit";
import { contentXml, diff, fakeInstall, layer, type DiffOp } from "x4-modkit/testing";

const PATH = "md/x4mk_order.xml";

async function patch(base: string, ...ops: DiffOp[]) {
  await using install = await fakeInstall({
    vanilla: layer({ catalogs: [{ [PATH]: base }] }),
    extensions: { patch: layer({ content: contentXml({ id: "patch" }), loose: { [PATH]: diff(...ops) } }) },
  });
  return await mergedFile(await resolveStack(install.path, "patch"), PATH);
}

describe("document order while the merge changes the tree", () => {
  test("a positional selector counts inserted nodes where they sit, not in insertion order", async () => {
    const file = await patch(
      `<r><a n="1"/><b><a n="2"/></b></r>`,
      { op: "add", sel: "/r", pos: "prepend", content: `<a n="0"/>` },
      { op: "add", sel: "/r/b", content: `<a n="3"/>` },
      { op: "add", sel: "/r/b/a[@n='2']", pos: "before", content: `<a n="1.5"/>` },
      { op: "replace", sel: "(//a)[3]/@n", content: "third" },
      { op: "remove", sel: "(//a)[last()]" },
    );

    expect(file.outcomes.map((o) => o.kind)).toEqual(["applied", "applied", "applied", "applied", "applied"]);
    expect(mergedXml(file)).toBe(`<r><a n="0"/><a n="1"/><b><a n="third"/><a n="2"/></b></r>`);
  });

  test("many inserts in one place keep their order for later selectors", async () => {
    const ops: DiffOp[] = Array.from({ length: 60 }, (_, i) => ({
      op: "add",
      sel: "/r/y",
      pos: "before",
      content: `<z i="${i}"/>`,
    }));
    const file = await patch(`<r><x/><y/></r>`, ...ops, { op: "replace", sel: "(//z)[60]/@i", content: "last" }, {
      op: "replace",
      sel: "(/r/*)[2]/@i",
      content: "first",
    });

    expect(file.outcomes.slice(-2).map((o) => o.kind)).toEqual(["applied", "applied"]);
    const xml = mergedXml(file);
    expect(xml.startsWith(`<r><x/><z i="first"/><z i="1"/>`)).toBe(true);
    expect(xml.endsWith(`<z i="58"/><z i="last"/><y/></r>`)).toBe(true);
  });
});
