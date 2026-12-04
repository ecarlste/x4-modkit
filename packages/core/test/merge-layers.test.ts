import { describe, expect, test } from "vitest";
import { listFiles, mergedFile, mergedXml, resolveStack } from "x4-modkit";
import { contentXml, diff, fakeInstall, layer } from "x4-modkit/testing";

const ruleIds = (file: { rules: { id: string }[] }) => file.rules.map((r) => r.id).sort();

describe("rule 3: a non-diff file at an existing path appends", () => {
  test("L2: a ware defined twice keeps the first; the later copy is shadowed", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "libraries/wares.xml": '<wares a="base"><ware id="w0"/></wares>' }] }),
      extensions: {
        t: layer({
          content: contentXml({ id: "t" }),
          loose: { "libraries/wares.xml": '<wares a="t"><ware id="x4mk_l2" name="T"/></wares>' },
        }),
        p: layer({
          content: contentXml({ id: "p", dependencies: ["t"] }),
          loose: { "libraries/wares.xml": '<wares>\n<ware id="x4mk_l2" name="P"/><ware id="new"/></wares>' },
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "p"), "libraries/wares.xml");

    expect(mergedXml(file)).toBe(
      '<wares a="base"><ware id="w0"/><ware id="x4mk_l2" name="T"/>\n<ware id="x4mk_l2" name="P"/><ware id="new"/></wares>',
    );
    expect(file.outcomes).toEqual([
      {
        kind: "shadowed",
        op: "append",
        sel: "/wares",
        silent: false,
        at: { layer: "p", source: "loose", gamePath: "libraries/wares.xml", line: 2 },
        target: "libraries/wares.xml",
        opIndex: 0,
        definition: {
          kind: "ware",
          id: "x4mk_l2",
          winner: { layer: "t", source: "loose", gamePath: "libraries/wares.xml", line: 1 },
          identical: false,
        },
      },
    ]);
    expect(file.rules).toEqual([]);
  });

  test("S1/S2/S2p (#29): an assets/ macro file appends new macros; a copy of an existing macro is shadowed (verified)", async () => {
    const PATH = "assets/units/size_s/macros/ship_s_macro.xml";
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: '<macros><macro name="ship_s_macro" hull="3800"/></macros>' }] }),
      extensions: {
        s1: layer({ content: contentXml({ id: "s1" }), loose: { [PATH]: '<macros><macro name="x4mk_s1_macro"/></macros>' } }),
        s2: layer({
          content: contentXml({ id: "s2" }),
          catalogs: [{ [PATH]: '<macros><macro name="ship_s_macro" hull="2222"/></macros>' }],
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "s2", { extraLayers: ["s1"] }), PATH);

    expect(mergedXml(file)).toContain('<macro name="x4mk_s1_macro"/>');
    expect(file.outcomes).toMatchObject([
      {
        kind: "shadowed",
        at: { layer: "s2", source: "ext_01.cat" },
        definition: { kind: "macro", id: "ship_s_macro", winner: { layer: "vanilla" } },
      },
    ]);
    expect(file.rules).toEqual([]);
  });

  test("a shadowed copy is identical when it matches the winner canonically: attribute order, whitespace between elements and comments ignored", async () => {
    await using install = await fakeInstall({
      vanilla: layer({
        catalogs: [
          { "libraries/wares.xml": '<wares><ware id="a" b="1" c="2"><price min="1"/><!-- x --></ware><ware id="d"><x>t</x></ware></wares>' },
        ],
      }),
      extensions: {
        m: layer({
          content: contentXml({ id: "m" }),
          loose: {
            "libraries/wares.xml":
              '<wares>\n  <ware c="2" id="a"   b="1">\n    <price min="1" />\n  </ware>\n  <ware id="d"><x>t </x></ware>\n</wares>',
          },
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "m"), "libraries/wares.xml");

    expect(file.outcomes.map((o) => [o.definition?.id, o.definition?.identical])).toEqual([
      ["a", true],
      ["d", false],
    ]);
  });

  test("a shadowed copy differs when a descendant's attribute or child differs", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "libraries/wares.xml": '<wares><ware id="a"><p v="1"/></ware><ware id="b"><p/></ware></wares>' }] }),
      extensions: {
        m: layer({
          content: contentXml({ id: "m" }),
          loose: { "libraries/wares.xml": '<wares><ware id="a"><p v="2"/></ware><ware id="b"><p/><q/></ware></wares>' },
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "m"), "libraries/wares.xml");

    expect(file.outcomes.map((o) => o.definition?.identical)).toEqual([false, false]);
  });

  test("A1: an aiscript's root children append under the base root, keeping its attributes (verified)", async () => {
    const PATH = "aiscripts/move.race.xml";
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: '<aiscript name="move.race" v="1"><attention min="unknown"/></aiscript>' }] }),
      extensions: {
        a1: layer({
          content: contentXml({ id: "a1" }),
          loose: { [PATH]: '<aiscript name="move.race" v="2"><attention min="unknown" a1=""/></aiscript>' },
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "a1"), PATH);

    expect(mergedXml(file)).toBe(
      '<aiscript name="move.race" v="1"><attention min="unknown"/><attention min="unknown" a1=""/></aiscript>',
    );
    expect(file.outcomes).toEqual([
      {
        kind: "shadowed",
        op: "append",
        sel: "/aiscript",
        silent: false,
        at: { layer: "a1", source: "loose", gamePath: PATH, line: 1 },
        target: PATH,
        opIndex: 0,
        definition: {
          kind: "aiscript",
          id: "move.race",
          winner: { layer: "vanilla", source: "01.cat", gamePath: PATH, line: 1 },
          identical: false,
        },
      },
    ]);
    expect(file.rules).toEqual([]);
  });

  test("an aiscript copy under another name is not shadowed; an identical copy is", async () => {
    const PATH = "aiscripts/a.xml";
    const base = '<aiscript name="a"><attention min="unknown"/></aiscript>';
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: base, "aiscripts/b.xml": base }] }),
      extensions: {
        m: layer({
          content: contentXml({ id: "m" }),
          loose: { [PATH]: base.replace("><", ">\n  <"), "aiscripts/b.xml": '<aiscript name="other"/>' },
        }),
      },
    });
    const stack = await resolveStack(install.path, "m");

    expect((await mergedFile(stack, PATH)).outcomes).toMatchObject([
      { kind: "shadowed", definition: { kind: "aiscript", id: "a", identical: true } },
    ]);
    expect((await mergedFile(stack, "aiscripts/b.xml")).outcomes).toEqual([]);
  });

  test("M1/M1p/M3: an md file appends (a second <cues> the loader never reads); rule 3 is inferred there", async () => {
    const PATH = "md/plot.xml";
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: '<mdscript name="Plot"><cues><cue name="Actors"/></cues></mdscript>' }] }),
      extensions: {
        m1: layer({
          content: contentXml({ id: "m1" }),
          catalogs: [{ [PATH]: '<mdscript name="X4MK_M3"><cues><cue name="X4MK_M1"/></cues></mdscript>' }],
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "m1"), PATH);

    expect(mergedXml(file)).toBe(
      '<mdscript name="Plot"><cues><cue name="Actors"/></cues><cues><cue name="X4MK_M1"/></cues></mdscript>',
    );
    expect(file.outcomes).toEqual([]);
    expect(ruleIds(file)).toEqual(["3-inferred-path"]);
  });

  test("M2: an md file at a new path reusing a base script name is a new file, not shadowed (the game logs it)", async () => {
    // In game: `Skipping MD file …x4mk_m2.xml: Script name 'GS_Fight' already found in file md\gs_fight.xml`,
    // a log line (readLog's duplicate-md-script), so checkLog judges it; the merge has no outcome for it.
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/gs_fight.xml": '<mdscript name="GS_Fight"><cues><cue name="Base"/></cues></mdscript>' }] }),
      extensions: {
        x4mk_r_m2: layer({
          content: contentXml({ id: "x4mk_r_m2" }),
          loose: { "md/x4mk_m2.xml": '<mdscript name="GS_Fight"><cues><cue name="X4MK_M2"/></cues></mdscript>' },
        }),
      },
    });
    const stack = await resolveStack(install.path, "x4mk_r_m2");

    const added = await mergedFile(stack, "md/x4mk_m2.xml");
    const base = await mergedFile(stack, "md/gs_fight.xml");

    expect(mergedXml(added)).toBe('<mdscript name="GS_Fight"><cues><cue name="X4MK_M2"/></cues></mdscript>');
    expect(mergedXml(base)).toBe('<mdscript name="GS_Fight"><cues><cue name="Base"/></cues></mdscript>');
    expect([...added.outcomes, ...base.outcomes]).toEqual([]);
  });

  test("A0: an aiscript with a new name at a new path is a new file", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "aiscripts/move.race.xml": '<aiscript name="move.race"/>' }] }),
      extensions: {
        a0: layer({ content: contentXml({ id: "a0" }), loose: { "aiscripts/x4mk.a0.xml": '<aiscript name="x4mk.a0"><attention/></aiscript>' } }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "a0"), "aiscripts/x4mk.a0.xml");

    expect(mergedXml(file)).toBe('<aiscript name="x4mk.a0"><attention/></aiscript>');
    expect(file.outcomes).toEqual([]);
    expect(file.rules).toEqual([]);
  });

  test("C (#29): a base macro file no layer touches merges as the base file", async () => {
    const PATH = "assets/units/size_s/macros/ship_arg_s_heavyfighter_01_b_macro.xml";
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: '<macros><macro name="ship_arg_s_heavyfighter_01_b_macro" hull="5300"/></macros>' }] }),
      extensions: {
        s1: layer({
          content: contentXml({ id: "s1" }),
          loose: { "assets/units/size_s/macros/other_macro.xml": '<macros><macro name="other_macro"/></macros>' },
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "s1"), PATH);

    expect(mergedXml(file)).toBe('<macros><macro name="ship_arg_s_heavyfighter_01_b_macro" hull="5300"/></macros>');
    expect(file.outcomes).toEqual([]);
  });

  test("index/ files and name-keyed libraries rely on the inferred rule 3", async () => {
    await using install = await fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "index/macros.xml": '<index><entry name="a" value="x"/></index>',
            "libraries/sounds.xml": '<sounds><sound name="a"/></sounds>',
          },
        ],
      }),
      extensions: {
        m: layer({
          content: contentXml({ id: "m" }),
          loose: {
            "index/macros.xml": '<index><entry name="b" value="y"/></index>',
            "libraries/sounds.xml": '<sounds><sound name="b"/></sounds>',
          },
        }),
      },
    });
    const stack = await resolveStack(install.path, "m");

    expect(ruleIds(await mergedFile(stack, "index/macros.xml"))).toEqual(["3-inferred-path"]);
    expect(ruleIds(await mergedFile(stack, "libraries/sounds.xml"))).toEqual(["3-inferred-path"]);
  });
});

describe("source order within a layer", () => {
  test("L5: the packed copy is read first and wins; with preferLooseFiles the loose one does", async () => {
    const PATH = "md/x4mk_l5.xml";
    const copy = (cue: string) => `<mdscript name="X4MK_L5"><cues><cue name="${cue}"/></cues></mdscript>`;
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/other.xml": "<x/>" }] }),
      extensions: {
        x4mk_l5: layer({ content: contentXml({ id: "x4mk_l5" }), loose: { [PATH]: copy("loose") }, catalogs: [{ [PATH]: copy("packed") }] }),
      },
    });

    for (const [preferLooseFiles, first, second] of [
      [false, "packed", "loose"],
      [true, "loose", "packed"],
    ] as const) {
      const file = await mergedFile(await resolveStack(install.path, "x4mk_l5", { preferLooseFiles }), PATH);

      // The loader reads only the first <cues>; the game logs the second copy as a skipped duplicate script.
      expect(mergedXml(file)).toBe(
        `<mdscript name="X4MK_L5"><cues><cue name="${first}"/></cues><cues><cue name="${second}"/></cues></mdscript>`,
      );
    }
  });

  test("C2 (#65): an extension's ext_02 copy replaces its ext_01 copy whole; ext_01's is never read", async () => {
    const wares = (n: string) =>
      diff({ op: "add", sel: "/wares", content: `<ware id="x4mk_c${n}"/><ware id="x4mk_cboth" name="ext_${n}"/>` });
    const script = (cue: string) => `<mdscript name="X4MK_CAT"><cues><cue name="${cue}"/></cues></mdscript>`;
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "libraries/wares.xml": "<wares/>" }] }),
      extensions: {
        x4mk_m_cat: layer({
          content: contentXml({ id: "x4mk_m_cat" }),
          catalogs: [
            { "libraries/wares.xml": wares("01"), "md/x4mk_cat.xml": script("From01"), "md/x4mk_cat01.xml": script("Only01") },
            { "libraries/wares.xml": wares("02"), "md/x4mk_cat.xml": script("From02") },
          ],
        }),
      },
    });
    const stack = await resolveStack(install.path, "x4mk_m_cat");

    const lib = await mergedFile(stack, "libraries/wares.xml");
    expect(mergedXml(lib)).toBe('<wares><ware id="x4mk_c02"/><ware id="x4mk_cboth" name="ext_02"/></wares>');
    expect(lib.outcomes.map((o) => o.kind)).toEqual(["applied"]);
    expect(lib.rules).toEqual([]);

    const md = await mergedFile(stack, "md/x4mk_cat.xml");
    expect(mergedXml(md)).toBe(script("From02"));
    expect(md.rules).toEqual([]);
    expect(mergedXml(await mergedFile(stack, "md/x4mk_cat01.xml"))).toBe(script("Only01"));
  });

  test("C1 (#65): vanilla's top catalog copy wins, as on 8.00's entity_betty_macro; the lower ones are dropped (inferred)", async () => {
    const PATH = "assets/characters/unique/macros/entity_betty_macro.xml";
    const betty = (female: string) =>
      `<macros><macro name="entity_betty_macro" class="computer"><properties><identification${female}/></properties></macro></macros>`;
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: betty("") }, {}, {}, {}, { [PATH]: betty(' female="1"') }] }),
    });

    const file = await mergedFile(await resolveStack(install.path, "vanilla"), PATH);

    expect(mergedXml(file)).toBe(betty(' female="1"'));
    expect(ruleIds(file)).toEqual(["vanilla-catalog-overlay"]);
  });

  test("vanilla's loose copy still contributes beside its top catalog copy (inferred), on top with preferLooseFiles", async () => {
    const PATH = "libraries/x4mk_l5.xml";
    const copy = (name: string) => `<r><${name}/></r>`;
    await using install = await fakeInstall({
      vanilla: layer({ loose: { [PATH]: copy("loose") }, catalogs: [{ [PATH]: copy("one") }, { [PATH]: copy("two") }] }),
    });

    for (const [preferLooseFiles, order] of [
      [false, "<two/><loose/>"],
      [true, "<loose/><two/>"],
    ] as const) {
      const file = await mergedFile(await resolveStack(install.path, "vanilla", { preferLooseFiles }), PATH);

      expect(mergedXml(file)).toBe(`<r>${order}</r>`);
      expect(ruleIds(file)).toContain("vanilla-top-first");
    }
  });
});

describe("extension patching: extensions/<folder>/<rel>", () => {
  /** #14's setup: T (folder x4mk_difftarget) ships an md script; P patches it at extensions/x4mk_difftarget/…. */
  async function targetAndPatch(patchFiles: Record<string, string>) {
    return await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/other.xml": "<x/>" }] }),
      extensions: {
        x4mk_difftarget: layer({
          content: contentXml({ id: "x4mk_t" }),
          loose: { "md/x4mk_e.xml": '<mdscript name="E"><cues><cue name="Run"><a/><ctl/></cue></cues></mdscript>' },
        }),
        x4mk_diffpatch: layer({ content: contentXml({ id: "x4mk_p", dependencies: ["x4mk_t"] }), loose: patchFiles }),
      },
    });
  }

  test("a diff at extensions/<folder>/<rel> patches that extension's own file, keyed by folder name", async () => {
    await using install = await targetAndPatch({
      "extensions/x4mk_difftarget/md/x4mk_e.xml": diff(
        { op: "add", sel: "//cue[@name='Run']", content: "<b/>" },
        { op: "remove", sel: "//ctl" },
      ),
    });
    const stack = await resolveStack(install.path, "x4mk_p");

    const file = await mergedFile(stack, "md/x4mk_e.xml");

    expect(mergedXml(file)).toBe('<mdscript name="E"><cues><cue name="Run"><a/><b/></cue></cues></mdscript>');
    expect(file.outcomes).toMatchObject([
      { kind: "applied", at: { layer: "x4mk_p", gamePath: "extensions/x4mk_difftarget/md/x4mk_e.xml" }, target: "extensions/x4mk_difftarget/md/x4mk_e.xml" },
      { kind: "applied" },
    ]);
    expect(file.rules).toEqual([]);
    expect(mergedXml(await mergedFile(stack, "extensions/X4MK_DIFFTARGET/md/x4mk_e.xml"))).toBe(mergedXml(file));
  });

  test("a diff for a folder not in the stack has nothing to patch: its ops are orphans", async () => {
    await using install = await targetAndPatch({
      "extensions/elsewhere/md/x4mk_e.xml": diff({ op: "remove", sel: "//ctl" }),
    });
    const stack = await resolveStack(install.path, "x4mk_p");

    expect((await mergedFile(stack, "md/x4mk_e.xml")).outcomes).toEqual([]);
    const file = await mergedFile(stack, "extensions/elsewhere/md/x4mk_e.xml");
    expect(file.outcomes).toMatchObject([{ kind: "orphan", target: "extensions/elsewhere/md/x4mk_e.xml" }]);
  });

  test("the patched extension file contributes at the extension's place: a diff of a diff (inferred)", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "libraries/wares.xml": "<wares/>" }] }),
      extensions: {
        dlc: layer({
          content: contentXml({ id: "dlc" }),
          catalogs: [{ "libraries/wares.xml": diff({ op: "add", sel: "/wares", content: '<ware id="a"/>' }) }],
        }),
        mod: layer({
          content: contentXml({ id: "mod", dependencies: ["dlc"] }),
          loose: { "extensions/dlc/libraries/wares.xml": diff({ op: "replace", sel: "/diff/add/ware/@id", content: "b" }) },
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "mod"), "libraries/wares.xml");

    expect(mergedXml(file)).toBe('<wares><ware id="b"/></wares>');
    expect(ruleIds(file)).toEqual(["ext-diff-file"]);
  });

  test("C2 (#65) applied to extensions/<folder>/<rel>: only the patching layer's ext_02 copy patches", async () => {
    const PATH = "md/x.xml";
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/other.xml": "<x/>" }] }),
      extensions: {
        target: layer({ content: contentXml({ id: "target" }), loose: { [PATH]: '<mdscript name="X"><cues/></mdscript>' } }),
        mod: layer({
          content: contentXml({ id: "mod", dependencies: ["target"] }),
          catalogs: [
            { [`extensions/target/${PATH}`]: diff({ op: "add", sel: "//cues", content: "<from01/>" }) },
            { [`extensions/target/${PATH}`]: diff({ op: "add", sel: "//cues", content: "<from02/>" }) },
          ],
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "mod"), `extensions/target/${PATH}`);

    expect(mergedXml(file)).toBe('<mdscript name="X"><cues><from02/></cues></mdscript>');
    expect(file.outcomes.map((o) => o.kind)).toEqual(["applied"]);
    expect(file.rules).toEqual([]);
  });

  test("an extension shipping the path both loose and packed is patched in its top copy (inferred)", async () => {
    const PATH = "md/x.xml";
    const copy = (cue: string) => `<mdscript name="X"><cues><cue name="${cue}"/></cues></mdscript>`;
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/other.xml": "<x/>" }] }),
      extensions: {
        target: layer({ content: contentXml({ id: "target" }), loose: { [PATH]: copy("loose") }, catalogs: [{ [PATH]: copy("packed") }] }),
        mod: layer({
          content: contentXml({ id: "mod", dependencies: ["target"] }),
          loose: { [`extensions/target/${PATH}`]: diff({ op: "add", sel: "//cue", content: "<a/>" }) },
        }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "mod"), `extensions/target/${PATH}`);

    expect(file.outcomes).toMatchObject([{ kind: "applied", matched: 1 }]);
    expect(mergedXml(file)).toBe(
      '<mdscript name="X"><cues><cue name="packed"><a/></cue></cues><cues><cue name="loose"/></cues></mdscript>',
    );
    expect(ruleIds(file)).toEqual(["3-inferred-path", "ext-multi-copy"]);
  });
});

describe("rule 5: subst_ replaces whole, before every ext_ diff", () => {
  const L4 = "md/x4mk_l4.xml";
  const marker = (name: string) => diff({ op: "add", sel: "/mdscript", content: `<${name}/>` });

  /** #14 L4: T < d1 < s < d2. s substitutes T's file; d1, s and d2 each diff it. */
  async function l4() {
    const target = `extensions/x4mk_difftarget/${L4}`;
    return await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/other.xml": "<x/>" }] }),
      extensions: {
        x4mk_difftarget: layer({ content: contentXml({ id: "t" }), loose: { [L4]: "<mdscript><base/></mdscript>" } }),
        l4_d1: layer({ content: contentXml({ id: "d1", dependencies: ["t"] }), catalogs: [{ [target]: marker("d1") }] }),
        l4_s: layer({
          content: contentXml({ id: "s", dependencies: ["d1"] }),
          subst: [{ [target]: "<mdscript><subst/></mdscript>" }],
          catalogs: [{ [target]: marker("s") }],
        }),
        l4_d2: layer({ content: contentXml({ id: "d2", dependencies: ["s"] }), catalogs: [{ [target]: marker("d2") }] }),
      },
    });
  }

  test("L4 plain: the subst_ replaces the extension's file, then the d1, s and d2 diffs apply", async () => {
    await using install = await l4();

    const file = await mergedFile(await resolveStack(install.path, "d2"), L4);

    expect(mergedXml(file)).toBe("<mdscript><subst/><d1/><s/><d2/></mdscript>");
    expect(file.outcomes.map((o) => [o.at.layer, o.kind])).toEqual([
      ["d1", "applied"],
      ["s", "applied"],
      ["d2", "applied"],
    ]);
    expect(file.nodes[0]).toMatchObject({ at: { layer: "s", source: "subst_01.cat" } });
  });

  test("L4 with preferLooseFiles: the loose file beats the subst_; all three diffs still apply", async () => {
    await using install = await l4();

    const file = await mergedFile(await resolveStack(install.path, "d2", { preferLooseFiles: true }), L4);

    expect(mergedXml(file)).toBe("<mdscript><base/><d1/><s/><d2/></mdscript>");
  });

  test("a subst_ at a root path replaces vanilla's file, before an earlier extension's diff", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/a.xml": "<r><base/></r>" }] }),
      extensions: {
        a: layer({ content: contentXml({ id: "a" }), loose: { "md/a.xml": diff({ op: "add", sel: "/r", content: "<a/>" }) } }),
        b: layer({ content: contentXml({ id: "b", dependencies: ["a"] }), subst: [{ "md/a.xml": "<r><b/></r>" }] }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "b"), "md/a.xml");

    expect(mergedXml(file)).toBe("<r><b/><a/></r>");
    expect(file.rules).toEqual([]);
  });

  test("with several subst_ files on one path the last wins (inferred)", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/a.xml": "<r/>" }] }),
      extensions: {
        a: layer({ content: contentXml({ id: "a" }), subst: [{ "md/a.xml": "<a/>" }, { "md/a.xml": "<b/>" }] }),
      },
    });

    const file = await mergedFile(await resolveStack(install.path, "a"), "md/a.xml");

    expect(mergedXml(file)).toBe("<b/>");
    expect(ruleIds(file)).toEqual(["subst-last-wins"]);
  });
});

describe("rule 6: unread paths contribute nothing", () => {
  test("U1: an extension's ui/addons/<addon>/ui.xml is unread", async () => {
    const PATH = "ui/addons/ego_debug/ui.xml";
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ [PATH]: "<addon/>" }] }),
      extensions: { u1: layer({ content: contentXml({ id: "u1" }), loose: { [PATH]: "<addon><file name='x.lua'/></addon>" } }) },
    });

    const file = await mergedFile(await resolveStack(install.path, "u1"), PATH);

    expect(mergedXml(file)).toBe("<addon/>");
    expect(file.outcomes).toEqual([
      {
        kind: "unread",
        op: "file",
        sel: "",
        silent: false,
        at: { layer: "u1", source: "loose", gamePath: PATH },
        target: PATH,
        opIndex: 0,
      },
    ]);
  });

  test("S1 (#35): files in subfolders of md/, libraries/ and t/ are unread, also under extensions/<folder>/", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "md/other.xml": "<x/>" }] }),
      extensions: {
        t: layer({ content: contentXml({ id: "t" }), loose: { "md/a.xml": "<mdscript/>" } }),
        s1: layer({
          content: contentXml({ id: "s1", dependencies: ["t"] }),
          loose: {
            "md/x4mksub/x4mk_sub.xml": "<mdscript/>",
            "libraries/x4mksub/wares.xml": "<wares/>",
            "extensions/t/md/sub/a.xml": diff({ op: "remove", sel: "/mdscript" }),
          },
          catalogs: [{ "t/x4mksub/0001-l044.xml": "<language/>" }],
        }),
      },
    });
    const stack = await resolveStack(install.path, "s1");

    for (const [path, source] of [
      ["md/x4mksub/x4mk_sub.xml", "loose"],
      ["libraries/x4mksub/wares.xml", "loose"],
      ["t/x4mksub/0001-l044.xml", "ext_01.cat"],
    ] as const) {
      const file = await mergedFile(stack, path);
      expect(file.nodes).toEqual([]);
      expect(file.outcomes).toMatchObject([{ kind: "unread", at: { layer: "s1", source, gamePath: path } }]);
    }
    const nested = await mergedFile(stack, "md/sub/a.xml");
    expect(nested.outcomes).toMatchObject([{ kind: "unread", at: { gamePath: "extensions/t/md/sub/a.xml" } }]);
  });
});

describe("listFiles", () => {
  async function install() {
    return await fakeInstall({
      vanilla: layer({ catalogs: [{ "libraries/wares.xml": "<wares/>", "md/a.xml": "<mdscript/>", "ui/x.lua": "" }] }),
      extensions: {
        dlc: layer({
          content: contentXml({ id: "dlc" }),
          catalogs: [{ "libraries/wares.xml": diff({ op: "add", sel: "/wares", content: '<ware id="a"/>' }) }],
          loose: { "md/dlc.xml": "<mdscript/>" },
        }),
        mod: layer({
          content: contentXml({ id: "mod", dependencies: ["dlc"] }),
          loose: {
            "libraries/wares.xml": '<wares><ware id="m"/></wares>',
            "extensions/dlc/md/dlc.xml": diff({ op: "remove", sel: "/mdscript" }),
            "md/sub/b.xml": "<mdscript/>",
          },
          subst: [{ "md/a.xml": "<mdscript/>" }],
        }),
      },
    });
  }

  test("lists game paths matching a glob, each with its contributing files and the rule each used", async () => {
    await using fixture = await install();
    const stack = await resolveStack(fixture.path, "mod");

    const list = await listFiles(stack, "**/*.xml");

    expect(list).toEqual({
      files: [
        {
          gamePath: "libraries/wares.xml",
          contributions: [
            { at: { layer: "vanilla", source: "01.cat", gamePath: "libraries/wares.xml" }, rule: "2" },
            { at: { layer: "dlc", source: "ext_01.cat", gamePath: "libraries/wares.xml" }, rule: "1" },
            { at: { layer: "mod", source: "loose", gamePath: "libraries/wares.xml" }, rule: "3" },
          ],
        },
        {
          gamePath: "md/a.xml",
          contributions: [
            { at: { layer: "vanilla", source: "01.cat", gamePath: "md/a.xml" }, rule: "5" },
            { at: { layer: "mod", source: "subst_01.cat", gamePath: "md/a.xml" }, rule: "5" },
          ],
        },
        {
          gamePath: "md/dlc.xml",
          contributions: [
            { at: { layer: "dlc", source: "loose", gamePath: "md/dlc.xml" }, rule: "2" },
            { at: { layer: "mod", source: "loose", gamePath: "extensions/dlc/md/dlc.xml" }, rule: "1" },
          ],
        },
        {
          gamePath: "md/sub/b.xml",
          contributions: [{ at: { layer: "mod", source: "loose", gamePath: "md/sub/b.xml" }, rule: "6" }],
        },
      ],
    });
  });

  test("the glob ignores case; non-XML files are listed under the non-xml rule", async () => {
    await using fixture = await install();

    const list = await listFiles(await resolveStack(fixture.path, "mod"), "UI/*");

    expect(list.files).toEqual([
      { gamePath: "ui/x.lua", contributions: [{ at: { layer: "vanilla", source: "01.cat", gamePath: "ui/x.lua" }, rule: "non-xml" }] },
    ]);
  });

  test("pages with limit and cursor", async () => {
    await using fixture = await install();
    const stack = await resolveStack(fixture.path, "mod");

    const first = await listFiles(stack, "md/**", { limit: 2 });
    const second = await listFiles(stack, "md/**", { limit: 2, cursor: first.nextCursor });

    expect(first.files.map((f) => f.gamePath)).toEqual(["md/a.xml", "md/dlc.xml"]);
    expect(first.nextCursor).toEqual(expect.any(String));
    expect(second.files.map((f) => f.gamePath)).toEqual(["md/sub/b.xml"]);
    expect(second).not.toHaveProperty("nextCursor");
  });
});

describe("non-XML files", () => {
  test("are neither parsed nor merged (inferred)", async () => {
    await using install = await fakeInstall({ vanilla: layer({ catalogs: [{ "ui/a.lua": "local x = 1" }] }) });

    const file = await mergedFile(await resolveStack(install.path), "ui/a.lua");

    expect(file.nodes).toEqual([]);
    expect(ruleIds(file)).toEqual(["non-xml"]);
  });
});
