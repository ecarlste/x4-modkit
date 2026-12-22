import { mkdir, rm, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { resolveStack, stackFingerprint } from "x4-modkit";
import { contentXml, fakeInstall, FIXTURE_MTIME, layer } from "x4-modkit/testing";

async function install() {
  return await fakeInstall({
    version: "800",
    vanilla: layer({ loose: { "t/0001.xml": "<language/>" }, catalogs: [{ "a.xml": "<a/>" }, { "b.xml": "<b/>" }] }),
    extensions: {
      moda: layer({ content: contentXml({ id: "moda" }), catalogs: [{ "c.xml": "<c/>" }] }),
      modb: layer({ content: contentXml({ id: "modb" }), loose: { "d.xml": "<d/>" } }),
    },
  });
}

/** Moves a file's mtime on, as an editor's save or a rebuild would. */
async function touch(path: string) {
  await utimes(path, FIXTURE_MTIME + 60, FIXTURE_MTIME + 60);
}

describe("stackFingerprint", () => {
  test("is the same on every call while nothing changes", async () => {
    await using fixture = await install();
    const stack = await resolveStack(fixture.path, "moda");

    const first = await stackFingerprint(stack);

    for (let i = 0; i < 5; i++) expect(await stackFingerprint(stack)).toBe(first);
  });

  test.each([
    ["version.dat", "version.dat"],
    ["an installed extension's content.xml, even outside the stack", "extensions/modb/content.xml"],
    ["a vanilla catalog's .cat", "01.cat"],
    ["a vanilla catalog's .dat", "02.dat"],
    ["an extension catalog's .dat", "extensions/moda/ext_01.dat"],
    ["a vanilla loose file", "t/0001.xml"],
  ])("moves when %s changes", async (_, file) => {
    await using fixture = await install();
    const stack = await resolveStack(fixture.path, "moda");
    const before = await stackFingerprint(stack);

    await touch(join(fixture.path, file));

    expect(await stackFingerprint(stack)).not.toBe(before);
  });

  test("moves when a file is added to a loose folder", async () => {
    await using fixture = await install();
    const stack = await resolveStack(fixture.path, "modb");
    const before = await stackFingerprint(stack);

    await writeFile(join(fixture.extension("modb"), "e.xml"), "<e/>");

    expect(await stackFingerprint(stack)).not.toBe(before);
  });

  test("moves when a file or folder it covers is removed", async () => {
    await using fixture = await install();
    const stack = await resolveStack(fixture.path, "moda");
    const before = await stackFingerprint(stack);

    await rm(join(fixture.path, "version.dat"));
    const withoutFile = await stackFingerprint(stack);
    await rm(join(fixture.path, "extensions"), { recursive: true });

    expect(withoutFile).not.toBe(before);
    expect(await stackFingerprint(stack)).not.toBe(withoutFile);
  });

  test("moves when an extensions folder without a content.xml gets one", async () => {
    await using fixture = await install();
    await mkdir(join(fixture.path, "extensions", "empty"));
    const stack = await resolveStack(fixture.path, "moda");

    const before = await stackFingerprint(stack);

    await writeFile(join(fixture.path, "extensions", "empty", "content.xml"), contentXml({ id: "empty" }));

    expect(await stackFingerprint(stack)).not.toBe(before);
  });
});
