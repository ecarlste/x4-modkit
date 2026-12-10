import { describe, expect, test } from "vitest";
import { buildIdIndex, findId, ID_KINDS, resolveStack } from "x4-modkit";
import { contentXml, diff, fakeInstall, layer } from "x4-modkit/testing";

describe("findId: library kinds", () => {
  test("a ware's winning definition, a shadowed copy and references, each with layer from provenance", async () => {
    await using install = await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "libraries/wares.xml":
              '<wares>\n<ware id="energycells"/>\n<ware id="food"><production><primary><ware ware="energycells"/></primary></production></ware></wares>',
          },
        ],
      }),
      extensions: {
        mod: layer({
          content: contentXml({ id: "mod" }),
          loose: {
            "libraries/wares.xml":
              '<wares>\n<ware id="energycells" name="mine"/></wares>',
            "libraries/jobs.xml":
              '<jobs><job id="j1"><basket wares="[energycells, food]"/></job></jobs>',
          },
        }),
      },
    });
    const stack = await resolveStack(install.path, "mod");

    const result = await findId(stack, "energycells");

    expect(result).toEqual({
      id: "energycells",
      kinds: [
        {
          kind: "ware",
          definition: {
            kind: "ware",
            id: "energycells",
            at: {
              layer: "vanilla",
              source: "01.cat",
              gamePath: "libraries/wares.xml",
              line: 2,
            },
            path: "/wares/ware[1]",
          },
          shadowed: [
            {
              kind: "ware",
              id: "energycells",
              at: {
                layer: "mod",
                source: "loose",
                gamePath: "libraries/wares.xml",
                line: 2,
              },
              path: "/wares/ware[3]",
            },
          ],
          references: [
            {
              kind: "ware",
              id: "energycells",
              at: {
                layer: "mod",
                source: "loose",
                gamePath: "libraries/jobs.xml",
                line: 1,
              },
              path: "/jobs/job/basket",
              attribute: "wares",
              value: "[energycells, food]",
              via: "attribute",
            },
            {
              kind: "ware",
              id: "energycells",
              at: {
                layer: "vanilla",
                source: "01.cat",
                gamePath: "libraries/wares.xml",
                line: 3,
              },
              path: "/wares/ware[2]/production/primary/ware",
              attribute: "ware",
              value: "energycells",
              via: "attribute",
            },
          ],
        },
      ],
    });
  });

  test("a diff that removes a definition removes it; one that adds a reference makes it the diff's layer's", async () => {
    await using install = await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "libraries/factions.xml":
              '<factions><faction id="argon"/><faction id="xenon"/></factions>',
            "libraries/jobs.xml": '<jobs><job id="j1"/></jobs>',
          },
        ],
      }),
      extensions: {
        mod: layer({
          content: contentXml({ id: "mod" }),
          loose: {
            "libraries/factions.xml": diff({
              op: "remove",
              sel: "//faction[@id='xenon']",
            }),
            "libraries/jobs.xml": diff({
              op: "add",
              sel: "/jobs/job[@id='j1']",
              content: '<owner exact="argon"/>',
            }),
          },
        }),
      },
    });
    const stack = await resolveStack(install.path, "mod");

    expect(
      (await findId(stack, "xenon", { kind: "faction" })).kinds[0],
    ).toMatchObject({ kind: "faction", references: [] });
    expect(
      (await findId(stack, "xenon", { kind: "faction" })).kinds[0]?.definition,
    ).toBeUndefined();
    expect((await findId(stack, "argon")).kinds).toMatchObject([
      {
        kind: "faction",
        definition: { at: { layer: "vanilla" } },
        references: [
          {
            at: { layer: "mod", gamePath: "libraries/jobs.xml" },
            attribute: "exact",
            value: "argon",
          },
        ],
      },
    ]);
  });

  test("component, loadout and job ids: each defined in its file and referenced by its attributes", async () => {
    await using install = await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "index/components.xml": '<index><entry name="ship_a" value="assets\\units\\ship_a"/></index>',
            "assets/units/ship_a.xml": '<components><component name="ship_a"/></components>',
            "assets/units/ship_a_macro.xml":
              '<macros><macro name="ship_a_macro"><component ref="ship_a"/></macro></macros>',
            "libraries/loadouts.xml": '<loadouts><loadout id="l1"/></loadouts>',
            "libraries/jobs.xml":
              '<jobs><job id="j1"><ship loadout="l1"><loadout ref="l1"/></ship></job><job id="j2"><order job="j1"/></job></jobs>',
          },
        ],
      }),
    });
    const stack = await resolveStack(install.path);
    const summary = async (id: string, kind: string) => {
      const [match] = (await findId(stack, id, { kind, scope: ["libraries", "assets"] })).kinds;
      return { at: match?.definition?.at.gamePath, refs: match?.references.map((r) => r.attribute) };
    };

    expect(await summary("ship_a", "component")).toEqual({ at: "assets/units/ship_a.xml", refs: ["ref"] });
    expect(await summary("l1", "loadout")).toEqual({ at: "libraries/loadouts.xml", refs: ["loadout", "ref"] });
    expect(await summary("j1", "job")).toEqual({ at: "libraries/jobs.xml", refs: ["job"] });
  });

  test("faction keywords player and ownerless are not references", async () => {
    await using install = await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "libraries/factions.xml":
              '<factions><faction id="argon"/></factions>',
            "libraries/jobs.xml":
              '<jobs><job id="j"><select faction="[argon, player, ownerless]"/></job></jobs>',
          },
        ],
      }),
    });
    const index = await buildIdIndex(await resolveStack(install.path));

    expect(index.references.map((r) => `${r.kind}:${r.id}`)).toEqual([
      "faction:argon",
    ]);
  });
});

describe("findId: macros resolve through the merged index (inferred)", () => {
  async function macroInstall() {
    return await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "index/macros.xml": [
              "<index>",
              '<entry name="ship_a_macro" value="assets\\units\\ship_a_macro"/>',
              '<entry name="ship_gone_macro" value="assets\\units\\gone"/>',
              '<entry name="ship_wrong_macro" value="assets\\units\\ship_a_macro"/>',
              '<entry name="character_*" value="libraries\\character_macros"/>',
              '<entry name="*" value="assets\\entry"/>',
              "</index>",
            ].join("\n"),
            "assets/units/ship_a_macro.xml":
              '<macros><macro name="ship_a_macro"/></macros>',
            "assets/units/unopened.xml": '<macros><macro name="unindexed_macro"/></macros>',
            "libraries/character_macros.xml":
              '<macros><macro name="character_bob_macro"/></macros>',
            "assets/entry.xml":
              '<macros><macro name="entry_x_macro"/></macros>',
            "libraries/wares.xml":
              '<wares><ware id="w"><component ref="ship_a_macro"/></ware></wares>',
          },
        ],
      }),
    });
  }

  test("an exact entry defines the macro in its file; the entry rides along", async () => {
    await using install = await macroInstall();
    const result = await findId(
      await resolveStack(install.path),
      "ship_a_macro",
    );

    expect(result.kinds).toEqual([
      {
        kind: "macro",
        definition: {
          kind: "macro",
          id: "ship_a_macro",
          at: {
            layer: "vanilla",
            source: "01.cat",
            gamePath: "assets/units/ship_a_macro.xml",
            line: 1,
          },
          path: "/macros/macro",
          entry: {
            at: {
              layer: "vanilla",
              source: "01.cat",
              gamePath: "index/macros.xml",
              line: 2,
            },
            path: "/index/entry[1]",
            name: "ship_a_macro",
            value: "assets\\units\\ship_a_macro",
          },
        },
        shadowed: [],
        references: [
          expect.objectContaining({
            attribute: "ref",
            value: "ship_a_macro",
            path: "/wares/ware/component",
            via: "attribute",
          }),
        ],
      },
    ]);
  });

  test("a glob entry defines macros its file has; the catch-all only those its file has", async () => {
    await using install = await macroInstall();
    const stack = await resolveStack(install.path);

    expect(
      (await findId(stack, "character_bob_macro")).kinds[0]?.definition,
    ).toMatchObject({
      at: { gamePath: "libraries/character_macros.xml" },
      entry: { name: "character_*" },
    });
    expect(
      (await findId(stack, "entry_x_macro")).kinds[0]?.definition,
    ).toMatchObject({ entry: { name: "*" } });
    expect(
      (await findId(stack, "nowhere_macro", { kind: "macro" })).kinds[0]
        ?.definition,
    ).toBeUndefined();
  });

  test("a macro defined in a file nothing opens is not a definition", async () => {
    await using install = await macroInstall();
    const match = (
      await findId(await resolveStack(install.path), "unindexed_macro", {
        kind: "macro",
      })
    ).kinds[0];

    expect(match?.definition).toBeUndefined();
  });

  test("an entry whose file is missing, or lacks the name, is a broken definition", async () => {
    await using install = await macroInstall();
    const stack = await resolveStack(install.path);

    expect(
      (await findId(stack, "ship_gone_macro")).kinds[0]?.definition,
    ).toMatchObject({
      broken: "missing-file",
      at: { gamePath: "index/macros.xml", line: 3 },
    });
    expect(
      (await findId(stack, "ship_wrong_macro")).kinds[0]?.definition,
    ).toMatchObject({ broken: "not-in-file" });
    expect(
      (await findId(stack, "character_nobody_macro")).kinds[0]?.definition,
    ).toMatchObject({
      broken: "not-in-file",
      entry: { name: "character_*" },
    });
  });

  test("macro ids resolve without case: in the index entry, its file and references", async () => {
    await using install = await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "index/macros.xml": [
              "<index>",
              '<entry name="cluster_23_macro" value="maps\\xu_ep2_universe\\clusters"/>',
              '<entry name="Sector_*" value="maps\\xu_ep2_universe\\sectors"/>',
              "</index>",
            ].join("\n"),
            "maps/xu_ep2_universe/clusters.xml": '<macros><macro name="Cluster_23_macro"/></macros>',
            "maps/xu_ep2_universe/sectors.xml": '<macros><macro name="Sector_A_macro"/></macros>',
            "md/base.xml":
              '<mdscript name="Base"><cues><cue name="Start"><actions><set_value name="$x" exact="macro.cluster_23_macro"/></actions></cue></cues></mdscript>',
            "libraries/jobs.xml": '<jobs><job id="j"><ship macro="CLUSTER_23_MACRO"/><ship macro="sector_a_macro"/></job></jobs>',
          },
        ],
      }),
    });
    const stack = await resolveStack(install.path);

    const cluster = (await findId(stack, "cluster_23_macro", { kind: "macro" })).kinds[0];
    expect(cluster?.definition).toMatchObject({
      id: "Cluster_23_macro",
      at: { gamePath: "maps/xu_ep2_universe/clusters.xml" },
      entry: { name: "cluster_23_macro" },
    });
    expect(cluster?.definition?.broken).toBeUndefined();
    expect(cluster?.references.map((r) => r.id)).toEqual(["CLUSTER_23_MACRO", "cluster_23_macro"]);
    expect((await findId(stack, "SECTOR_A_MACRO", { kind: "macro" })).kinds[0]?.definition).toMatchObject({
      id: "Sector_A_macro",
      entry: { name: "Sector_*" },
    });
  });

  // The run-2 probes of #106: sectors.xml is opened by its own glob entry, so every macro in it is defined.
  async function openedInstall() {
    return await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "index/macros.xml": [
              "<index>",
              '<entry name="probe_c01_sector*" value="maps\\probe\\sectors"/>',
              '<entry name="probe_z01_sector*" value="maps\\probe\\extra"/>',
              '<entry name="probe_*" value="maps\\probe\\clusters"/>',
              "</index>",
            ].join("\n"),
            "maps/probe/sectors.xml":
              '<macros><macro name="probe_c01_sector001_macro"/><macro name="probe_c34_sector001_macro"/><macro name="unindexed_u1_macro"/></macros>',
            "maps/probe/clusters.xml": '<macros><macro name="probe_c01_macro"/></macros>',
            "maps/probe/extra.xml": '<macros><macro name="unindexed_u2_macro"/></macros>',
            "maps/probe/unopened.xml": '<macros><macro name="unindexed_o_macro"/></macros>',
            "libraries/jobs.xml": [
              '<jobs><job id="j">',
              '<ship macro="probe_c34_sector001_macro"/><ship macro="unindexed_u1_macro"/><ship macro="unindexed_u2_macro"/>',
              '<ship macro="unindexed_o_macro"/><ship macro="unindexed_x_macro"/><ship macro="probe_c01_macro"/>',
              "</job></jobs>",
            ].join(""),
          },
        ],
      }),
    });
  }

  test("a macro no entry names is defined when its file is opened by another macro's entry", async () => {
    await using install = await openedInstall();
    const stack = await resolveStack(install.path);

    expect((await findId(stack, "unindexed_u1_macro", { kind: "macro" })).kinds[0]?.definition).toMatchObject({
      id: "unindexed_u1_macro",
      at: { gamePath: "maps/probe/sectors.xml" },
      path: "/macros/macro[3]",
      entry: { name: "probe_c01_sector*" },
    });
  });

  test("a macro whose catch-all names a file that lacks it is defined in the file another entry opens", async () => {
    await using install = await openedInstall();
    const definition = (await findId(await resolveStack(install.path), "probe_c34_sector001_macro", { kind: "macro" }))
      .kinds[0]?.definition;

    expect(definition).toMatchObject({ at: { gamePath: "maps/probe/sectors.xml" }, entry: { name: "probe_c01_sector*" } });
    expect(definition?.broken).toBeUndefined();
  });

  test("a file an entry names stays closed when no reference or definition picks that entry", async () => {
    await using install = await openedInstall();
    const stack = await resolveStack(install.path);

    expect((await findId(stack, "unindexed_u2_macro", { kind: "macro" })).kinds[0]?.definition).toBeUndefined();
    expect((await findId(stack, "unindexed_o_macro", { kind: "macro" })).kinds[0]?.definition).toBeUndefined();
    expect((await findId(stack, "unindexed_x_macro", { kind: "macro" })).kinds[0]?.definition).toBeUndefined();
  });

  test("the index lists the macros of opened files, and only those", async () => {
    await using install = await openedInstall();
    const index = await buildIdIndex(await resolveStack(install.path), { kinds: ["macro"] });

    expect(index.definitions.map((d) => [d.id, d.entry?.name])).toEqual([
      ["probe_c01_macro", "probe_*"],
      ["probe_c01_sector001_macro", "probe_c01_sector*"],
      ["probe_c34_sector001_macro", "probe_c01_sector*"],
      ["unindexed_u1_macro", "probe_c01_sector*"],
    ]);
  });

  test("a macro an exact entry and a glob both name, in different case, is listed once", async () => {
    await using install = await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "index/macros.xml":
              '<index><entry name="cluster_23_macro" value="maps\\clusters"/><entry name="cluster_*" value="maps\\clusters"/></index>',
            "maps/clusters.xml": '<macros><macro name="Cluster_23_macro"/></macros>',
          },
        ],
      }),
    });

    const index = await buildIdIndex(await resolveStack(install.path), { kinds: ["macro"] });

    expect(index.definitions.map((d) => [d.id, d.entry?.name])).toEqual([["Cluster_23_macro", "cluster_23_macro"]]);
  });
});

describe("findId: MD, aiscripts and expression references", () => {
  async function scriptInstall() {
    return await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "libraries/factions.xml":
              '<factions><faction id="argon"/></factions>',
            "libraries/wares.xml": '<wares><ware id="energycells"/></wares>',
            "md/lib.xml":
              '<mdscript name="Lib"><cues><library name="Spawn"><actions/></library></cues></mdscript>',
            "md/story.xml": [
              '<mdscript name="Story">',
              "<cues>",
              '<cue name="Start" comment="faction.teladi is not code">',
              "<conditions><check_value value=\"$ship.faction == faction.argon and 'faction.paranid' != ''\"/></conditions>",
              '<actions><set_value name="$w" exact="[ware.energycells, macro.ship_{$size}_macro, ware.energycells.name]"/>',
              '<signal_cue cue="md.Lib.Spawn"/></actions>',
              '<cues><cue name="Inner" ref="Start"/></cues>',
              "</cue>",
              "</cues>",
              "</mdscript>",
            ].join("\n"),
            "aiscripts/move.generic.xml": '<aiscript name="move.generic"/>',
            "aiscripts/order.patrol.xml":
              '<aiscript name="order.patrol"><actions><run_script name="\'move.generic\'"/><run_script name="$script"/></actions></aiscript>',
          },
        ],
      }),
    });
  }

  test("expression tokens are references; property access, string literals, comments and variables are not", async () => {
    await using install = await scriptInstall();
    const index = await buildIdIndex(await resolveStack(install.path));

    expect(
      index.references.map((r) => `${r.kind}:${r.id}:${r.via}:${r.attribute}`),
    ).toEqual([
      "aiscript:move.generic:attribute:name",
      "faction:argon:expression:value",
      "ware:energycells:expression:exact",
      "ware:energycells:expression:exact",
      "md-cue:Lib.Spawn:expression:cue",
      "md-cue:Story.Start:attribute:ref",
    ]);
  });

  test("MD scripts, cues (keyed Script.Cue) and aiscripts are defined by name", async () => {
    await using install = await scriptInstall();
    const stack = await resolveStack(install.path);

    expect((await findId(stack, "Story.Inner")).kinds).toMatchObject([
      {
        kind: "md-cue",
        definition: {
          path: "/mdscript/cues/cue/cues/cue",
          at: { gamePath: "md/story.xml", line: 7 },
        },
      },
    ]);
    expect((await findId(stack, "Lib.Spawn")).kinds).toMatchObject([
      {
        kind: "md-cue",
        definition: { path: "/mdscript/cues/library" },
        references: [{ value: "md.Lib.Spawn" }],
      },
    ]);
    expect((await findId(stack, "Story")).kinds).toMatchObject([
      { kind: "md-script", definition: { path: "/mdscript" } },
    ]);
    expect((await findId(stack, "move.generic")).kinds).toMatchObject([
      {
        kind: "aiscript",
        definition: { at: { gamePath: "aiscripts/move.generic.xml" } },
        references: [{ value: "'move.generic'" }],
      },
    ]);
  });
});

describe("findId: near matches, kinds and scope", () => {
  async function waresInstall() {
    return await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "libraries/wares.xml":
              '<wares><ware id="energycells"/><ware id="energycell"/><ware id="foodrations"/><ware id="water"/></wares>',
            "maps/clusters.xml":
              '<macros><macro name="c"><component ware="water"/></macro></macros>',
          },
        ],
      }),
    });
  }

  test("a typo gets up to 5 near matches within the kind, closest first", async () => {
    await using install = await waresInstall();
    const result = await findId(await resolveStack(install.path), "enrgycells");

    expect(result).toEqual({
      id: "enrgycells",
      kinds: [
        {
          kind: "ware",
          shadowed: [],
          references: [],
          nearMatches: ["energycells", "energycell"],
        },
      ],
    });
  });

  test("an unknown kind is an id-unknown-kind error", async () => {
    await using install = await waresInstall();
    await expect(
      findId(await resolveStack(install.path), "x", { kind: "race" }),
    ).rejects.toMatchObject({
      code: "id-unknown-kind",
      details: { kind: "race" },
    });
  });

  test("maps/ is read for references only when the scope adds it", async () => {
    await using install = await waresInstall();
    const stack = await resolveStack(install.path);

    expect((await findId(stack, "water")).kinds[0]?.references).toEqual([]);
    expect(
      (await findId(stack, "water", { scope: ["libraries", "maps"] })).kinds[0]
        ?.references,
    ).toMatchObject([
      { at: { gamePath: "maps/clusters.xml" }, attribute: "ware" },
    ]);
  });

  test("the index is built once per stack and options", async () => {
    await using install = await waresInstall();
    const stack = await resolveStack(install.path);

    expect(await buildIdIndex(stack)).toBe(
      await buildIdIndex(stack, {
        scope: ["index", "md", "t", "libraries", "aiscripts"],
      }),
    );
    expect(await buildIdIndex(stack, { kinds: ["ware"] })).not.toBe(
      await buildIdIndex(stack),
    );
  });
});

describe("the id-kind table", () => {
  test("has a row per kind, each flagged with its status and evidence", () => {
    expect(ID_KINDS.map((k) => k.kind)).toEqual([
      "macro",
      "component",
      "ware",
      "faction",
      "loadout",
      "job",
      "md-script",
      "md-cue",
      "aiscript",
      "text",
    ]);
    for (const row of ID_KINDS) {
      expect(["verified", "documented", "inferred"]).toContain(row.status);
      expect(row.evidence).not.toBe("");
    }
  });
});
