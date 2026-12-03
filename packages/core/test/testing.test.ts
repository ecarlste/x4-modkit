import { readdir, readFile } from "node:fs/promises";
import { describe, expect, test } from "vitest";
import { contentXml, diff, fakeInstall, layer } from "x4-modkit/testing";

describe("x4-modkit/testing", () => {
  test("contentXml writes the id, version, name and each dependency", () => {
    expect(
      contentXml({
        id: "my_mod",
        version: "120",
        dependencies: [{ version: "800" }, "ego_dlc_split", { id: "SW Interworlds", optional: true }],
      }),
    ).toBe(
      [
        '<?xml version="1.0" encoding="utf-8"?>',
        '<content id="my_mod" version="120" name="my_mod">',
        '  <dependency version="800"/>',
        '  <dependency id="ego_dlc_split"/>',
        '  <dependency id="SW Interworlds" optional="true"/>',
        "</content>",
        "",
      ].join("\n"),
    );
  });

  test("diff writes one element per op, in order, escaping attributes", () => {
    expect(
      diff(
        { op: "add", sel: "/wares", content: '<ware id="x"/>', pos: "prepend" },
        { op: "replace", sel: "//ware[@id='y']/@price", content: "5", silent: true },
        { op: "remove", sel: "//ware[@id=\"z\"]", if: "//ware" },
      ),
    ).toBe(
      [
        '<?xml version="1.0" encoding="utf-8"?>',
        "<diff>",
        '  <add sel="/wares" pos="prepend"><ware id="x"/></add>',
        '  <replace sel="//ware[@id=\'y\']/@price" silent="true">5</replace>',
        '  <remove sel="//ware[@id=&quot;z&quot;]" if="//ware"/>',
        "</diff>",
        "",
      ].join("\n"),
    );
  });

  test("an extension gets ext_NN and subst_NN catalogs, loose files and its content.xml", async () => {
    await using install = await fakeInstall({
      extensions: {
        my_mod: layer({
          content: contentXml({ id: "my_mod" }),
          loose: { "md/a.xml": "<mdscript/>" },
          catalogs: [{ "b.xml": "<b/>" }, { "c.xml": "<c/>" }],
          subst: [{ "d.xml": "<d/>" }],
        }),
      },
    });

    expect((await readdir(install.extension("my_mod"))).sort()).toEqual([
      "content.xml",
      "ext_01.cat",
      "ext_01.dat",
      "ext_02.cat",
      "ext_02.dat",
      "md",
      "subst_01.cat",
      "subst_01.dat",
    ]);
    expect(await readFile(`${install.path}/version.dat`, "utf8")).toBe("800\r\n");
  });
});
