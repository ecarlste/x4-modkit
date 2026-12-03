import { describe, expect, test } from "vitest";
import { allowedOrders, resolveStack } from "x4-modkit";
import { contentXml, fakeInstall, layer } from "x4-modkit/testing";

const vanilla = layer({ catalogs: [{ "a.xml": "<a/>" }] });
const ext = (id: string, dependencies: Parameters<typeof contentXml>[0]["dependencies"] = [], version = "100") =>
  layer({ content: contentXml({ id, version, dependencies }) });

describe("resolveStack", () => {
  test("vanilla is one layer: loose files first, then NN.cat in numeric order, with the game version", async () => {
    await using install = await fakeInstall({
      version: "800",
      vanilla: layer({
        loose: { "t/0001-l044.xml": "<language/>" },
        catalogs: [{ "libraries/wares.xml": "<wares/>" }, {}, {}, {}, {}, {}, {}, {}, {}, { "index/macros.xml": "<index/>" }],
      }),
    });

    const stack = await resolveStack(install.path, "vanilla");

    expect(stack.gameVersion).toBe("800");
    expect(stack.layers).toHaveLength(1);
    const [vanilla] = stack.layers;
    expect(vanilla).toMatchObject({ id: "vanilla", version: "800", dependencies: [], folder: install.path });
    expect(vanilla?.sources.map((s) => s.name)).toEqual([
      "loose",
      "01.cat",
      "02.cat",
      "03.cat",
      "04.cat",
      "05.cat",
      "06.cat",
      "07.cat",
      "08.cat",
      "09.cat",
      "10.cat",
    ]);
  });

  test("with preferLooseFiles, loose files go on top of the catalogs", async () => {
    await using install = await fakeInstall({ vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }, { "b.xml": "<b/>" }] }) });

    const stack = await resolveStack(install.path, "vanilla", { preferLooseFiles: true });

    expect(stack.preferLooseFiles).toBe(true);
    expect(stack.layers[0]?.sources.map((s) => s.name)).toEqual(["01.cat", "02.cat", "loose"]);
  });

  test("top may name vanilla by its folder, the install root", async () => {
    await using install = await fakeInstall({ vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }] }) });

    const stack = await resolveStack(install.path, `${install.path}/`);

    expect(stack.top).toBe("vanilla");
    expect(stack.layers.map((l) => l.id)).toEqual(["vanilla"]);
  });

  test("the result is plain JSON", async () => {
    await using install = await fakeInstall({ vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }] }) });

    const stack = await resolveStack(install.path);

    expect(JSON.parse(JSON.stringify(stack))).toEqual(stack);
    expect(stack).toMatchObject({ install: install.path, top: "vanilla", orderVerified: true });
  });

  test("top by content id: vanilla plus every transitive dependency, dependencies first", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: {
        mod: ext("My Mod", [{ version: "800" }, "SW Interworlds"], "120"),
        starwarsmod_m1: ext("SW Interworlds", ["ego_dlc_split"]),
        ego_dlc_split: ext("ego_dlc_split"),
        ego_dlc_terran: ext("ego_dlc_terran"),
      },
    });

    const stack = await resolveStack(install.path, "My Mod");

    expect(stack.top).toBe("My Mod");
    expect(stack.layers.map((l) => l.id)).toEqual(["vanilla", "ego_dlc_split", "SW Interworlds", "My Mod"]);
    expect(stack.layers[3]).toMatchObject({
      id: "My Mod",
      version: "120",
      folder: install.extension("mod"),
      dependencies: [{ id: "SW Interworlds", optional: false }],
    });
    expect(stack.orderVerified).toBe(true);
  });

  test("L1: peers with no dependency between them load by folder name, not content id", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: {
        x4mk_l1_b: ext("x4mk_l1_y", ["target"]),
        x4mk_l1_a: ext("x4mk_l1_z", ["target"]),
        target: ext("target"),
        top: ext("top", ["x4mk_l1_y", "x4mk_l1_z"]),
      },
    });

    const stack = await resolveStack(install.path, "top");

    expect(stack.layers.map((l) => l.id)).toEqual(["vanilla", "target", "x4mk_l1_z", "x4mk_l1_y", "top"]);
    expect(stack.orderVerified).toBe(true);
  });

  test("an order that rests on ignoring case in folder names is marked unverified", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: { Beta: ext("beta"), alpha: ext("alpha"), top: ext("top", ["beta", "alpha"]) },
    });

    const stack = await resolveStack(install.path, "top");

    expect(stack.layers.map((l) => l.id)).toEqual(["vanilla", "alpha", "beta", "top"]);
    expect(stack.orderVerified).toBe(false);
  });

  test("optional dependencies come in when installed and are skipped when not", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: {
        dlc: ext("dlc"),
        top: ext("top", [{ id: "dlc", optional: true }, { id: "not installed", optional: true }]),
      },
    });

    const stack = await resolveStack(install.path, "top");

    expect(stack.layers.map((l) => l.id)).toEqual(["vanilla", "dlc", "top"]);
    expect(stack.layers[2]?.dependencies).toEqual([
      { id: "dlc", optional: true },
      { id: "not installed", optional: true },
    ]);
  });

  test("an optional dependency still orders the layers it relates", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: { a_first: ext("a", [{ id: "b", optional: true }]), b_second: ext("b"), top: ext("top", ["a", "b"]) },
    });

    const stack = await resolveStack(install.path, "top");

    expect(stack.layers.map((l) => l.id)).toEqual(["vanilla", "b", "a", "top"]);
  });

  test("top may be a layer folder outside the install, e.g. the mod repo", async () => {
    await using install = await fakeInstall({ vanilla, extensions: { dlc: ext("dlc") } });
    await using repo = await fakeInstall({ vanilla: layer({ content: contentXml({ id: "mod", dependencies: ["dlc"] }) }) });

    const stack = await resolveStack(install.path, repo.path);

    expect(stack.top).toBe("mod");
    expect(stack.layers.map((l) => [l.id, l.folder])).toEqual([
      ["vanilla", install.path],
      ["dlc", install.extension("dlc")],
      ["mod", repo.path],
    ]);
  });

  test("a top folder replaces an installed copy with the same content id", async () => {
    await using install = await fakeInstall({ vanilla, extensions: { mod: ext("mod"), other: ext("other", ["mod"]) } });
    await using repo = await fakeInstall({ vanilla: layer({ content: contentXml({ id: "mod" }) }) });

    const stack = await resolveStack(install.path, repo.path, { extraLayers: ["other"] });

    expect(stack.layers.map((l) => [l.id, l.folder])).toEqual([
      ["vanilla", install.path],
      ["mod", repo.path],
      ["other", install.extension("other")],
    ]);
  });

  test("extraLayers adds peers, with their own dependencies, in folder order", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: { swi: ext("SWI"), hh: ext("headhunter", ["SWI"]), pirates: ext("pirates", ["SWI"]) },
    });

    const stack = await resolveStack(install.path, "pirates", { extraLayers: ["headhunter"] });

    expect(stack.layers.map((l) => l.id)).toEqual(["vanilla", "SWI", "headhunter", "pirates"]);
    expect(stack.top).toBe("pirates");
  });

  test("disabled leaves layers out, along with dependencies only they brought in", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: { swi: ext("SWI", ["swi_dep"]), swi_dep: ext("swi_dep"), dlc: ext("dlc"), mod: ext("mod", ["SWI", "dlc"]) },
    });

    const stack = await resolveStack(install.path, "mod", { disabled: ["SWI"] });

    expect(stack.layers.map((l) => l.id)).toEqual(["vanilla", "dlc", "mod"]);
  });

  test("order forces an explicit order that respects dependencies, marked unverified", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: { a: ext("a"), b: ext("b"), top: ext("top", ["a", "b"]) },
    });

    const stack = await resolveStack(install.path, "top", { order: ["b", "a", "top"] });

    expect(stack.layers.map((l) => l.id)).toEqual(["vanilla", "b", "a", "top"]);
    expect(stack.orderVerified).toBe(false);
    const same = await resolveStack(install.path, "top", { order: ["vanilla", "a", "b", "top"] });
    expect(same.orderVerified).toBe(true);
  });

  test("an order that misses a layer or breaks a dependency throws stack-invalid-order", async () => {
    await using install = await fakeInstall({ vanilla, extensions: { a: ext("a"), top: ext("top", ["a"]) } });

    await expect(resolveStack(install.path, "top", { order: ["top"] })).rejects.toMatchObject({
      code: "stack-invalid-order",
      details: { order: ["top"], layers: ["vanilla", "a", "top"] },
    });
    await expect(resolveStack(install.path, "top", { order: ["top", "a"] })).rejects.toMatchObject({
      code: "stack-invalid-order",
    });
  });

  test("a missing required dependency throws stack-missing-dependency", async () => {
    await using install = await fakeInstall({ vanilla, extensions: { mod: ext("mod", ["dlc"]), dlc: ext("dlc", ["gone"]) } });

    await expect(resolveStack(install.path, "mod")).rejects.toMatchObject({
      code: "stack-missing-dependency",
      details: { dependency: "gone", requiredBy: "dlc" },
    });
    await expect(resolveStack(install.path, "nobody")).rejects.toMatchObject({
      code: "stack-missing-dependency",
      details: { dependency: "nobody", requiredBy: null },
    });
  });

  test("a dependency cycle throws stack-dependency-cycle", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: { mod: ext("mod", ["a"]), a: ext("a", ["b"]), b: ext("b", ["a"]) },
    });

    await expect(resolveStack(install.path, "mod")).rejects.toMatchObject({
      code: "stack-dependency-cycle",
      details: { cycle: ["a", "b", "a"] },
    });
  });

  test("an extension's sources: loose, subst_NN, ext_NN; with preferLooseFiles loose goes on top", async () => {
    const files = { "a.xml": "<a/>" };
    await using install = await fakeInstall({
      vanilla,
      extensions: { mod: layer({ content: contentXml({ id: "mod" }), catalogs: [files, files], subst: [files, files] }) },
    });

    const plain = await resolveStack(install.path, "mod");
    const flagged = await resolveStack(install.path, "mod", { preferLooseFiles: true });

    expect(plain.layers[1]?.sources.map((s) => s.name)).toEqual([
      "loose",
      "subst_01.cat",
      "subst_02.cat",
      "ext_01.cat",
      "ext_02.cat",
    ]);
    expect(flagged.layers[1]?.sources.map((s) => s.name)).toEqual([
      "subst_01.cat",
      "subst_02.cat",
      "ext_01.cat",
      "ext_02.cat",
      "loose",
    ]);
  });

  test("unread files are marked at stack time: addon ui.xml and subfolders of md/, libraries/, t/", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: {
        mod: layer({
          content: contentXml({ id: "mod" }),
          loose: {
            "ui.xml": "<addon/>",
            "ui/addons/my_addon/ui.xml": "<addon/>",
            "ui/addons/my_addon/main.lua": "",
            "md/top.xml": "<mdscript/>",
            "md/temp/old.xml": "<mdscript/>",
            "t/0001.xml": "<language/>",
          },
          catalogs: [{ "libraries/backup/wares.xml": "<wares/>", "libraries/wares.xml": "<wares/>" }],
          subst: [{ "extensions/other/t/tmp/0001.xml": "<language/>", "extensions/other/md/a.xml": "<mdscript/>" }],
        }),
      },
    });

    const stack = await resolveStack(install.path, "mod");

    expect(stack.layers[0]?.unread).toEqual([]);
    expect(stack.layers[1]?.unread).toEqual([
      { source: "loose", gamePath: "md/temp/old.xml" },
      { source: "loose", gamePath: "ui/addons/my_addon/ui.xml" },
      { source: "subst_01.cat", gamePath: "extensions/other/t/tmp/0001.xml" },
      { source: "ext_01.cat", gamePath: "libraries/backup/wares.xml" },
    ]);
  });

  test("content ids with spaces and entities, BOMs and comments in content.xml", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: {
        swi: layer({ content: '﻿<?xml version="1.0"?><content id="SW &amp; Co" version="3"><!-- <dependency id="x"/> --></content>' }),
        mod: ext("mod", [{ id: "SW & Co", name: "Star Wars" }]),
      },
    });

    const stack = await resolveStack(install.path, "mod");

    expect(stack.layers.map((l) => [l.id, l.version])).toEqual([
      ["vanilla", "800"],
      ["SW & Co", "3"],
      ["mod", "100"],
    ]);
  });

  test("content.xml is parsed as XML: a > in an attribute value is no tag end", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: { mod: layer({ content: '<content id="mod" name="A > B" version="200"><dependency id="dep" optional="true"/></content>' }) },
    });

    const stack = await resolveStack(install.path, "mod");

    expect(stack.layers.map((l) => [l.id, l.version, l.dependencies])).toEqual([
      ["vanilla", "800", []],
      ["mod", "200", [{ id: "dep", optional: true }]],
    ]);
  });

  test("a malformed content.xml fails only a stack that needs that layer, with install-xml-parse", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: { broken: layer({ content: '<content id="broken" version="1"' }), mod: ext("mod", []) },
    });

    expect((await resolveStack(install.path, "mod")).layers.map((l) => l.id)).toEqual(["vanilla", "mod"]);
    await expect(resolveStack(install.path, install.extension("broken"))).rejects.toMatchObject({
      code: "install-xml-parse",
      details: { gamePath: "content.xml" },
    });
  });

  test("extensions without a content.xml are not layers", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: { stray: layer({ loose: { "md/a.xml": "<mdscript/>" } }), mod: ext("mod", ["stray"]) },
    });

    await expect(resolveStack(install.path, "mod")).rejects.toMatchObject({ code: "stack-missing-dependency" });
  });
});

describe("allowedOrders", () => {
  test("lists every order the dependencies allow, the game's own first", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: { b: ext("b", ["base"]), a: ext("a", ["base"]), base: ext("base"), top: ext("top", ["a", "b"]) },
    });
    const stack = await resolveStack(install.path, "top");

    expect(allowedOrders(stack)).toEqual({
      orders: [
        ["vanilla", "base", "a", "b", "top"],
        ["vanilla", "base", "b", "a", "top"],
      ],
      truncated: false,
    });
  });

  test("stops at cap and says so", async () => {
    await using install = await fakeInstall({
      vanilla,
      extensions: { a: ext("a"), b: ext("b"), c: ext("c"), top: ext("top", ["a", "b", "c"]) },
    });
    const stack = await resolveStack(install.path, "top");

    const all = allowedOrders(stack);
    const capped = allowedOrders(stack, 2);

    expect(all.orders).toHaveLength(6);
    expect(capped).toEqual({ orders: all.orders.slice(0, 2), truncated: true });
  });

  test("a vanilla-only stack has one order", async () => {
    await using install = await fakeInstall({ vanilla });

    expect(allowedOrders(await resolveStack(install.path))).toEqual({ orders: [["vanilla"]], truncated: false });
  });
});
