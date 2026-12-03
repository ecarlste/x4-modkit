import { createHash } from "node:crypto";
import { mkdtempDisposable, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  closeCatalogs,
  isModkitError,
  listSourceFiles,
  ModkitError,
  readSourceFile,
  resolveStack,
  type Source,
} from "x4-modkit";
import { fakeInstall, layer } from "x4-modkit/testing";

const text = (bytes: Uint8Array | undefined) => (bytes === undefined ? undefined : Buffer.from(bytes).toString("utf8"));

async function vanillaSources(install: { path: string }): Promise<Record<string, Source>> {
  const stack = await resolveStack(install.path);
  return Object.fromEntries(stack.layers[0]!.sources.map((s) => [s.name, s]));
}

describe("reading a catalog", () => {
  test("each file is read at its cumulative offset, including paths with spaces and empty files", async () => {
    await using install = await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "libraries/wares.xml": "<wares/>",
            "assets/empty.xml": "",
            "assets/my ship/ship macro.xml": "<macros/>",
            "index/macros.xml": "<index/>",
          },
        ],
      }),
    });
    const sources = await vanillaSources(install);

    expect(text(await readSourceFile(sources["01.cat"]!, "libraries/wares.xml"))).toBe("<wares/>");
    expect(text(await readSourceFile(sources["01.cat"]!, "assets/empty.xml"))).toBe("");
    expect(text(await readSourceFile(sources["01.cat"]!, "assets/my ship/ship macro.xml"))).toBe("<macros/>");
    expect(text(await readSourceFile(sources["01.cat"]!, "index/macros.xml"))).toBe("<index/>");
    expect(await readSourceFile(sources["01.cat"]!, "index/components.xml")).toBeUndefined();
  });

  test("lists its game paths lowercase with forward slashes", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "Libraries\\Wares.XML": "<wares/>", "md/Story.xml": "<mdscript/>" }] }),
    });
    const sources = await vanillaSources(install);

    expect((await listSourceFiles(sources["01.cat"]!)).sort()).toEqual(["libraries/wares.xml", "md/story.xml"]);
  });

  test("lookups ignore case and accept backslashes", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "Libraries/Wares.XML": "<wares/>" }] }),
    });
    const sources = await vanillaSources(install);

    expect(text(await readSourceFile(sources["01.cat"]!, "libraries/wares.xml"))).toBe("<wares/>");
    expect(text(await readSourceFile(sources["01.cat"]!, "LIBRARIES\\wares.xml"))).toBe("<wares/>");
  });

  test("an empty file with an all-zero MD5 (as the base game ships them) reads as empty", async () => {
    await using install = await fakeInstall({
      vanilla: layer({
        raw: { "01.cat": `a.xml 4 0 ${MD5_A}\nempty.xml 0 0 ${"0".repeat(32)}\n`, "01.dat": "<a/>" },
      }),
    });
    const sources = await vanillaSources(install);

    expect(text(await readSourceFile(sources["01.cat"]!, "empty.xml"))).toBe("");
  });

  test("reads go on after closeCatalogs, from the .dat as it is now", async () => {
    await using install = await fakeInstall({ vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }] }) });
    const sources = await vanillaSources(install);
    expect(text(await readSourceFile(sources["01.cat"]!, "a.xml"))).toBe("<a/>");

    await closeCatalogs(install.path);
    const replacement = join(install.path, "new.dat");
    await writeFile(replacement, "<a/>");
    await rename(replacement, join(install.path, "01.dat"));

    expect(text(await readSourceFile(sources["01.cat"]!, "a.xml"))).toBe("<a/>");
  });
});

const MD5_A = createHash("md5").update("<a/>").digest("hex");

describe("reading loose files", () => {
  test("lookups ignore case on every platform, and listing gives game paths", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ loose: { "T/0001-L044.xml": "<language/>" }, catalogs: [{ "a.xml": "<a/>" }] }),
    });
    const sources = await vanillaSources(install);

    expect(text(await readSourceFile(sources.loose!, "t/0001-l044.xml"))).toBe("<language/>");
    expect(await readSourceFile(sources.loose!, "t/missing.xml")).toBeUndefined();
    expect(await listSourceFiles(sources.loose!)).toEqual(["t/0001-l044.xml"]);
  });

  test("the install's catalogs, version.dat and extensions are not loose game files", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ loose: { "t/0001.xml": "<language/>" }, catalogs: [{ "a.xml": "<a/>" }] }),
      extensions: { my_mod: layer({ loose: { "md/x.xml": "<mdscript/>" } }) },
    });
    const sources = await vanillaSources(install);

    expect(await listSourceFiles(sources.loose!)).toEqual(["t/0001.xml"]);
    expect(await readSourceFile(sources.loose!, "version.dat")).toBeUndefined();
    expect(await readSourceFile(sources.loose!, "extensions/my_mod/md/x.xml")).toBeUndefined();
  });
});

describe("a broken install", () => {
  test("a file whose bytes don't match the catalog's MD5 throws install-md5-mismatch", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "a.xml": "<a/>", "b.xml": "<b/>" }], raw: { "01.dat": "<a/><c/>" } }),
    });
    const sources = await vanillaSources(install);

    expect(text(await readSourceFile(sources["01.cat"]!, "a.xml"))).toBe("<a/>");
    const error = await readSourceFile(sources["01.cat"]!, "b.xml").catch((e: unknown) => e);
    expect(isModkitError(error, "install-md5-mismatch")).toBe(true);
    expect((error as ModkitError<"install-md5-mismatch">).details).toEqual({
      catalog: join(install.path, "01.cat"),
      gamePath: "b.xml",
      expected: createHash("md5").update("<b/>").digest("hex"),
      actual: createHash("md5").update("<c/>").digest("hex"),
    });
  });

  test("a catalog without its .dat throws install-missing-catalog", async () => {
    await using install = await fakeInstall({
      vanilla: layer({
        catalogs: [{ "a.xml": "<a/>" }],
        raw: { "02.cat": "b.xml 4 1796169600 0123456789abcdef0123456789abcdef\n" },
      }),
    });

    const error = await resolveStack(install.path).catch((e: unknown) => e);

    expect(isModkitError(error, "install-missing-catalog")).toBe(true);
    expect((error as ModkitError<"install-missing-catalog">).details).toEqual({ path: join(install.path, "02.dat") });
  });

  test("a folder that doesn't exist throws install-missing-catalog", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-not-install-"));
    const missing = join(dir.path, "nope");

    const error = await resolveStack(missing).catch((e: unknown) => e);

    expect(isModkitError(error, "install-missing-catalog")).toBe(true);
    expect((error as ModkitError<"install-missing-catalog">).details).toEqual({ path: join(missing, "01.cat") });
  });

  test("a folder with no catalogs is not an install: install-missing-catalog", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-not-install-"));

    const error = await resolveStack(dir.path).catch((e: unknown) => e);

    expect(isModkitError(error, "install-missing-catalog")).toBe(true);
    expect((error as ModkitError<"install-missing-catalog">).details).toEqual({ path: join(dir.path, "01.cat") });
  });
});

describe("catalog kinds", () => {
  test("_sig catalogs are ignored", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }], raw: { "01_sig.cat": "garbage", "01_sig.dat": "" } }),
    });

    const stack = await resolveStack(install.path);

    expect(stack.layers[0]?.sources.map((s) => s.name)).toEqual(["loose", "01.cat"]);
  });

  test.each(["subst_v001.cat", "ext_v001.cat"])("%s throws install-unsupported-catalog", async (name) => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "a.xml": "<a/>" }], raw: { [name]: "", [name.replace(".cat", ".dat")]: "" } }),
    });

    const error = await resolveStack(install.path).catch((e: unknown) => e);

    expect(isModkitError(error, "install-unsupported-catalog")).toBe(true);
    expect((error as ModkitError<"install-unsupported-catalog">).details).toEqual({ path: join(install.path, name) });
  });
});

describe("loose files between stacks", () => {
  test("a new stack sees loose files added after an earlier stack read the folder", async () => {
    await using install = await fakeInstall({ vanilla: layer({ catalogs: [{}], loose: { "md/a.xml": "<a/>" } }) });
    const before = (await vanillaSources(install))["loose"]!;
    expect(await readSourceFile(before, "md/b.xml")).toBeUndefined();

    await writeFile(join(install.path, "md", "b.xml"), "<b/>");

    expect(text(await readSourceFile((await vanillaSources(install))["loose"]!, "md/b.xml"))).toBe("<b/>");
  });
});
