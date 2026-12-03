import { mkdtempDisposable, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, test } from "vitest";
import { contentXml, diff, fakeInstall, FIXTURE_MTIME, layer, writeInstall } from "x4-modkit/testing";
import type { PathHost } from "x4-modkit";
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

describe("freshness window", () => {
  /** How long the cache trusts a fingerprint on WSL for an install on a Windows drive. */
  const FRESHNESS_WINDOW_MS = 1000;
  const onWsl = test.skipIf(process.platform === "win32");

  /** A server on `pathHost` whose clock reads `clock.now`, which only moves when the test says. */
  function connectAt(fixture: Fixture, pathHost: PathHost, clock = { now: 0 }) {
    return connect({ cwd: fixture.path, env: { X4_PATH: fixture.path }, pathHost, now: () => clock.now });
  }

  /** The same install as {@link install}, at `<root>/e/x4`: on drive E: when `root` is the automount root. */
  async function installOnDrive(root: string): Promise<Fixture> {
    const path = join(root, "e", "x4");
    await writeInstall(path, {
      vanilla: layer({ catalogs: [{ [PATH]: '<wares><ware id="v"/></wares>' }] }),
      extensions: {
        moda: layer({
          content: contentXml({ id: "moda" }),
          loose: { [PATH]: diff({ op: "add", sel: "/wares", content: '<ware id="a"/>' }) },
        }),
      },
    });
    return { path, extension: (folder) => join(path, "extensions", folder), [Symbol.asyncDispose]: async () => {} };
  }

  test.each<[string, PathHost]>([
    ["on a posix host", { kind: "posix" }],
    ["on Windows", { kind: "windows" }],
  ])("%s, an edit is seen by the next call", async (_, pathHost) => {
    await using fixture = await install();
    await stampLoose(fixture);
    await using mcp = await connectAt(fixture, pathHost);

    expect(await mergedXml(mcp, "moda")).toBe('<wares><ware id="v"/><ware id="a"/></wares>');
    await editDiff(fixture, "moda", "c", false);

    expect(await mergedXml(mcp, "moda")).toBe('<wares><ware id="v"/><ware id="c"/></wares>');
  });

  onWsl.each<[string, (fixture: Fixture) => string]>([
    ["outside the automount root", () => "/nowhere/"],
    ["under the automount root but not on a drive letter", (fixture) => `${dirname(fixture.path)}/`],
  ])("on WSL, for an install %s, an edit is seen by the next call", async (_, root) => {
    await using fixture = await install();
    await stampLoose(fixture);
    await using mcp = await connectAt(fixture, { kind: "wsl", automountRoot: root(fixture) });

    expect(await mergedXml(mcp, "moda")).toBe('<wares><ware id="v"/><ware id="a"/></wares>');
    await editDiff(fixture, "moda", "c", false);

    expect(await mergedXml(mcp, "moda")).toBe('<wares><ware id="v"/><ware id="c"/></wares>');
  });

  onWsl("on WSL, for an install on a Windows drive, an edit is seen once the window has passed", async () => {
    await using root = await mkdtempDisposable(join(tmpdir(), "x4-mnt-"));
    const fixture = await installOnDrive(root.path);
    const clock = { now: 0 };
    await using mcp = await connectAt(fixture, { kind: "wsl", automountRoot: `${root.path}/` }, clock);

    expect(await mergedXml(mcp, "moda")).toBe('<wares><ware id="v"/><ware id="a"/></wares>');
    await editDiff(fixture, "moda", "c", false);

    clock.now = FRESHNESS_WINDOW_MS - 1;
    expect(await mergedXml(mcp, "moda")).toBe('<wares><ware id="v"/><ware id="a"/></wares>');

    clock.now = FRESHNESS_WINDOW_MS;
    expect(await mergedXml(mcp, "moda")).toBe('<wares><ware id="v"/><ware id="c"/></wares>');

    // The window restarts from that check: a second edit waits for it too.
    await editDiff(fixture, "moda", "d", false);
    const file = join(fixture.extension("moda"), PATH);
    await utimes(file, FIXTURE_MTIME + 120, FIXTURE_MTIME + 120);
    clock.now = 2 * FRESHNESS_WINDOW_MS - 1;
    expect(await mergedXml(mcp, "moda")).toBe('<wares><ware id="v"/><ware id="c"/></wares>');
    clock.now = 2 * FRESHNESS_WINDOW_MS;
    expect(await mergedXml(mcp, "moda")).toBe('<wares><ware id="v"/><ware id="d"/></wares>');
  });
});
