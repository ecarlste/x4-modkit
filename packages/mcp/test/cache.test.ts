import { utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { contentXml, diff, fakeInstall, FIXTURE_MTIME, layer } from "x4-modkit/testing";
import { connect } from "./helpers.ts";

const PATH = "libraries/wares.xml";

/** Vanilla wares plus two independent mods, each adding one ware. */
async function install() {
  return await fakeInstall({
    vanilla: layer({ catalogs: [{ [PATH]: '<wares><ware id="v"/></wares>' }] }),
    extensions: {
      moda: layer({
        content: contentXml({ id: "moda" }),
        loose: { [PATH]: diff({ op: "add", sel: "/wares", content: '<ware id="a"/>' }) },
      }),
      modb: layer({
        content: contentXml({ id: "modb" }),
        loose: { [PATH]: diff({ op: "add", sel: "/wares", content: '<ware id="b"/>' }) },
      }),
    },
  });
}

type Fixture = Awaited<ReturnType<typeof install>>;

/**
 * Rewrites a mod's diff to add ware `id` instead. With `keepStamp` the file
 * keeps its size and mtime, so only a cache can still answer with the old
 * content; without it the mtime moves on, as an editor's save would.
 */
async function editDiff(fixture: Fixture, folder: string, id: string, keepStamp: boolean) {
  const file = join(fixture.extension(folder), PATH);
  await writeFile(file, diff({ op: "add", sel: "/wares", content: `<ware id="${id}"/>` }));
  const time = keepStamp ? FIXTURE_MTIME : FIXTURE_MTIME + 60;
  await utimes(file, time, time);
}

async function stampLoose(fixture: Fixture) {
  for (const folder of ["moda", "modb"]) {
    const file = join(fixture.extension(folder), PATH);
    await utimes(file, FIXTURE_MTIME, FIXTURE_MTIME);
  }
}

type Mcp = Awaited<ReturnType<typeof connect>>;

async function mergedXml(mcp: Mcp, top: string): Promise<string> {
  const result = await mcp.call("get_merged_file", { gamePath: PATH, stack: { top } });
  expect(result.isError).toBeFalsy();
  return (result.structuredContent as { xml: string }).xml;
}

async function wareDefinedIn(mcp: Mcp, top: string, id: string): Promise<boolean> {
  const result = await mcp.call("find_id", { id, kind: "ware", stack: { top } });
  expect(result.isError).toBeFalsy();
  const kinds = (result.structuredContent as { kinds: { definition?: unknown }[] }).kinds;
  return kinds.some((k) => k.definition !== undefined);
}

describe("in-memory cache", () => {
  test("an edit to one layer's file invalidates that stack's merged files and leaves others cached", async () => {
    await using fixture = await install();
    await stampLoose(fixture);
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    expect(await mergedXml(mcp, "moda")).toBe('<wares><ware id="v"/><ware id="a"/></wares>');
    expect(await mergedXml(mcp, "modb")).toBe('<wares><ware id="v"/><ware id="b"/></wares>');

    await editDiff(fixture, "moda", "c", false);
    await editDiff(fixture, "modb", "d", true);

    expect(await mergedXml(mcp, "moda")).toBe('<wares><ware id="v"/><ware id="c"/></wares>');
    // modb's files kept their size and mtime: its stack is unchanged, so it is answered from memory.
    expect(await mergedXml(mcp, "modb")).toBe('<wares><ware id="v"/><ware id="b"/></wares>');

    // A new process reads the disk.
    await using fresh = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });
    expect(await mergedXml(fresh, "modb")).toBe('<wares><ware id="v"/><ware id="d"/></wares>');
  });

  test("id indexes are cached per stack and rebuilt when one of its files changes", async () => {
    await using fixture = await install();
    await stampLoose(fixture);
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });

    expect(await wareDefinedIn(mcp, "moda", "a")).toBe(true);
    expect(await wareDefinedIn(mcp, "modb", "b")).toBe(true);

    await editDiff(fixture, "moda", "c", false);
    await editDiff(fixture, "modb", "d", true);

    expect(await wareDefinedIn(mcp, "moda", "c")).toBe(true);
    expect(await wareDefinedIn(mcp, "modb", "d")).toBe(false);
  });

  test.each(["check_patches", "check_references"])("%s resolves its stack through the cache", async (tool) => {
    await using fixture = await install();
    await stampLoose(fixture);
    await using mcp = await connect({ cwd: fixture.path, env: { X4_PATH: fixture.path } });
    const version = async () => {
      const result = await mcp.call(tool, { stack: { top: "moda" } });
      expect(result.isError).toBeFalsy();
      return (result.structuredContent as { stack: { layers: { id: string; version: string }[] } }).stack.layers.find((l) => l.id === "moda")
        ?.version;
    };
    const contentFile = join(fixture.extension("moda"), "content.xml");
    await utimes(contentFile, FIXTURE_MTIME, FIXTURE_MTIME);

    expect(await version()).toBe("100");
    // Same size and mtime: only a cached stack still has the old version.
    await writeFile(contentFile, contentXml({ id: "moda", version: "200" }));
    await utimes(contentFile, FIXTURE_MTIME, FIXTURE_MTIME);

    expect(await version()).toBe("100");
  });

  test("is LRU-capped: an evicted merge is merged again", async () => {
    await using fixture = await install();
    await stampLoose(fixture);
    await using mcp = await connect({
      cwd: fixture.path,
      env: { X4_PATH: fixture.path },
      cache: { stacks: 1, results: 1 },
    });

    expect(await mergedXml(mcp, "modb")).toBe('<wares><ware id="v"/><ware id="b"/></wares>');
    await editDiff(fixture, "modb", "d", true);
    expect(await mergedXml(mcp, "modb")).toBe('<wares><ware id="v"/><ware id="b"/></wares>');

    await mergedXml(mcp, "moda");
    expect(await mergedXml(mcp, "modb")).toBe('<wares><ware id="v"/><ware id="d"/></wares>');
  });
});
