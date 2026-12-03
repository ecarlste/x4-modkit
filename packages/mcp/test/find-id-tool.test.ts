import { describe, expect, test } from "vitest";
import { contentXml, fakeInstall, layer } from "x4-modkit/testing";
import { connect } from "./helpers.ts";

async function install(references: number) {
  const jobs = Array.from(
    { length: references },
    (_, i) => `<job id="j${i}"><owner exact="argon"/></job>`,
  ).join("");
  return fakeInstall({
    vanilla: layer({
      catalogs: [
        {
          "libraries/factions.xml":
            '<factions><faction id="argon"/></factions>',
          "libraries/jobs.xml": `<jobs>${jobs}</jobs>`,
        },
      ],
    }),
    extensions: {
      mod: layer({
        content: contentXml({ id: "mod" }),
        loose: {
          "libraries/factions.xml":
            '<factions><faction id="argon"/></factions>',
        },
      }),
    },
  });
}

type Page = {
  kinds: {
    kind: string;
    definition?: unknown;
    shadowed: unknown[];
    references: { path: string }[];
    referenceCount: number;
  }[];
  nextCursor?: string;
};

describe("find_id tool", () => {
  test("is read-only and returns definitions and references grouped by kind, with the stack it used", async () => {
    await using fixture = await install(1);
    await using mcp = await connect({
      cwd: fixture.path,
      env: { X4_PATH: fixture.path },
    });

    const { tools } = await mcp.client.listTools();
    expect(
      tools.find((t) => t.name === "find_id")?.annotations?.readOnlyHint,
    ).toBe(true);

    const result = await mcp.call("find_id", {
      id: "argon",
      stack: { top: "mod" },
    });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      stack: expect.objectContaining({ order: ["vanilla", "mod"] }),
      id: "argon",
      kinds: [
        {
          kind: "faction",
          definition: {
            kind: "faction",
            id: "argon",
            at: {
              layer: "vanilla",
              source: "01.cat",
              gamePath: "libraries/factions.xml",
              line: 1,
            },
            path: "/factions/faction[1]",
          },
          shadowed: [
            expect.objectContaining({
              at: expect.objectContaining({ layer: "mod" }),
              path: "/factions/faction[2]",
            }),
          ],
          references: [
            {
              kind: "faction",
              id: "argon",
              at: {
                layer: "vanilla",
                source: "01.cat",
                gamePath: "libraries/jobs.xml",
                line: 1,
              },
              path: "/jobs/job/owner",
              attribute: "exact",
              value: "argon",
              via: "attribute",
            },
          ],
          referenceCount: 1,
        },
      ],
    });
  });

  test("pages references 50 by default, with cursor and nextCursor", async () => {
    await using fixture = await install(60);
    await using mcp = await connect({
      cwd: fixture.path,
      env: { X4_PATH: fixture.path },
    });

    const first = (await mcp.call("find_id", { id: "argon" }))
      .structuredContent as Page;
    const second = (
      await mcp.call("find_id", {
        id: "argon",
        cursor: first.nextCursor,
        limit: 5,
      })
    ).structuredContent as Page;
    const third = (
      await mcp.call("find_id", { id: "argon", cursor: second.nextCursor })
    ).structuredContent as Page;

    expect(first.kinds[0]?.references).toHaveLength(50);
    expect(first.kinds[0]?.referenceCount).toBe(60);
    expect(second.kinds[0]?.references.map((r) => r.path)).toEqual([
      "/jobs/job[51]/owner",
      "/jobs/job[52]/owner",
      "/jobs/job[53]/owner",
      "/jobs/job[54]/owner",
      "/jobs/job[55]/owner",
    ]);
    expect(third.kinds[0]?.references).toHaveLength(5);
    expect(third).not.toHaveProperty("nextCursor");
  });

  test("a cursor from another query is invalid-cursor", async () => {
    await using fixture = await install(60);
    await using mcp = await connect({
      cwd: fixture.path,
      env: { X4_PATH: fixture.path },
    });

    const result = await mcp.call("find_id", {
      id: "argon",
      cursor: "bm90LWEtY3Vyc29y",
    });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: { code: "invalid-cursor" },
    });
  });

  test("a miss returns near matches", async () => {
    await using fixture = await install(1);
    await using mcp = await connect({
      cwd: fixture.path,
      env: { X4_PATH: fixture.path },
    });

    const result = await mcp.call("find_id", { id: "argn", kind: "faction" });

    expect(result.structuredContent).toMatchObject({
      kinds: [
        {
          kind: "faction",
          nearMatches: ["argon"],
          references: [],
          referenceCount: 0,
        },
      ],
    });
  });
});
