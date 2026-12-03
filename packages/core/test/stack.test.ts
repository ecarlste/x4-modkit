import { describe, expect, test } from "vitest";
import { resolveStack } from "x4-modkit";
import { fakeInstall, layer } from "x4-modkit/testing";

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
});
