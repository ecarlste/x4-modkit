import { describe, expect, test } from "vitest";
import { isModkitError, MERGE_RULES, mergedFile, mergedText, resolveStack, type MergedText } from "x4-modkit";
import { contentXml, diff, fakeInstall, layer, type Files, type InstallSpec } from "x4-modkit/testing";

/** A plain `<language>` file holding `pages`: `{ page: [[t, text], …] }`, pages and entries in the order given. */
const language = (...pages: [page: number, entries: [t: number, text: string][]][]) =>
  `<language id="44">${pages.map(page).join("")}</language>`;

const page = ([id, entries]: [number, [number, string][]]) =>
  `<page id="${id}">${entries.map(([t, text]) => `<t id="${t}">${text}</t>`).join("")}</page>`;

/** A diff of the form every text probe used: whole pages appended under `/language`. */
const addPages = (...pages: [number, [number, string][]][]) => diff({ op: "add", sel: "/language", content: pages.map(page).join("") });

/** A vanilla English file with nothing in it, for diffs to patch. */
const BASE = { "t/0001-l044.xml": language() };

/** `{page,t}` → text, for compact assertions. */
const texts = (text: MergedText) => Object.fromEntries(text.entries.map((e) => [`${e.page},${e.t}`, e.text]));

/** Vanilla ships `base` in its first catalog; each named extension ships its files loose, loading in the order given. */
async function textOf(base: Files, extensions: Record<string, Files>, lang = "044") {
  const ids = Object.keys(extensions);
  const spec: InstallSpec = {
    vanilla: layer({ catalogs: [base] }),
    extensions: Object.fromEntries(
      ids.map((id, i) => [id, layer({ content: contentXml({ id, dependencies: ids.slice(0, i) }), loose: extensions[id] })]),
    ),
  };
  await using install = await fakeInstall(spec);
  const stack = await resolveStack(install.path, ids.at(-1) ?? "vanilla");
  return await mergedText(stack, lang);
}

describe("mergedText (rule 4)", () => {
  test("L6: a layer's language file takes the place of its own neutral file, with no per-id merge", async () => {
    const text = await textOf(
      {},
      {
        mod: {
          "t/0001.xml": language([1790001, [[1, "neutral 1"], [2, "neutral 2"]]]),
          "t/0001-l044.xml": language([1790001, [[1, "english 1"]]]),
        },
      },
    );

    expect(texts(text)).toEqual({ "1790001,1": "english 1" });
  });

  test("T1: a later layer's diff re-adding a base page overrides per t, adds new ids and leaves the rest", async () => {
    const text = await textOf(
      { "t/0001-l044.xml": language([1002, [[1000, "(Main Menu)"], [2, "base 2"]]]) },
      { mod: { "t/0001-l044.xml": addPages([1002, [[2, "T1 2"], [9901, "T1 9901"]]]) } },
    );

    expect(texts(text)).toEqual({ "1002,2": "T1 2", "1002,1000": "(Main Menu)", "1002,9901": "T1 9901" });
    expect(text.outcomes.map((o) => [o.kind, o.target])).toEqual([["applied", "t/0001-l044.xml"]]);
  });

  test("T2a: within one page, the later of two writes of a t wins", async () => {
    const text = await textOf(BASE, { mod: { "t/0001-l044.xml": addPages([1790101, [[1, "first"], [1, "second"]]]) } });

    expect(texts(text)).toEqual({ "1790101,1": "second" });
  });

  test("T2b: a page repeated in one file merges per t, the later write winning", async () => {
    const text = await textOf(
      BASE,
      {
        mod: {
          "t/0001-l044.xml": addPages(
            [1790102, [[1, "A1"], [3, "A3"]]],
            [1790102, [[1, "B1"], [2, "B2"]]],
          ),
        },
      },
    );

    expect(texts(text)).toEqual({ "1790102,1": "B1", "1790102,2": "B2", "1790102,3": "A3" });
  });

  test("T3: a layer with only a neutral diff feeds the language, its duplicate page overriding the base", async () => {
    const text = await textOf(
      { "t/0001-l044.xml": language([1002, [[20, "base 20"], [21, "base 21"]]]) },
      { mod: { "t/0001.xml": addPages([1790201, [[1, "T3 1"]]], [1002, [[20, "T3 20"]]]) } },
    );

    expect(texts(text)).toEqual({ "1002,20": "T3 20", "1002,21": "base 21", "1790201,1": "T3 1" });
    expect(text.outcomes).toMatchObject([
      { kind: "applied", at: { layer: "mod", gamePath: "t/0001.xml" }, target: "t/0001-l044.xml" },
    ]);
  });

  test("T3n: a layer with only a plain neutral file feeds the language", async () => {
    const text = await textOf(
      { "t/0001-l044.xml": language([1002, [[20, "base 20"]]]) },
      { mod: { "t/0001.xml": language([1790202, [[1, "T3n 1"]]], [1002, [[20, "T3n 20"]]]) } },
    );

    expect(texts(text)).toEqual({ "1002,20": "T3n 20", "1790202,1": "T3n 1" });
  });

  test("the neutral file feeds every language the layer has no file for, and only those", async () => {
    const extensions = {
      mod: {
        "t/0001.xml": addPages([5, [[1, "neutral"]]]),
        "t/0001-L007.xml": addPages([5, [[1, "german"]]]),
      },
    };
    const base = {
      "t/0001-l044.xml": language([1, [[1, "en"]]]),
      "t/0001-l007.xml": language([1, [[1, "de"]]]),
      "t/0001-l049.xml": language([1, [[1, "fr"]]]),
    };

    expect(texts(await textOf(base, extensions, "044"))).toEqual({ "1,1": "en", "5,1": "neutral" });
    expect(texts(await textOf(base, extensions, "7"))).toEqual({ "1,1": "de", "5,1": "german" });
    expect(texts(await textOf(base, extensions, "049"))).toEqual({ "1,1": "fr", "5,1": "neutral" });
  });

  test("S1 (#35): a language file in a subfolder of t/ is unread and contributes nothing", async () => {
    const text = await textOf(
      { "t/0001-l044.xml": language([1, [[1, "base"]]]) },
      {
        mod: {
          "t/x4mksub/0001-l044.xml": addPages([1790301, [[1, "sub"]]]),
          "t/0001-l044.xml": addPages([1790302, [[1, "control"]]]),
        },
      },
    );

    expect(texts(text)).toEqual({ "1,1": "base", "1790302,1": "control" });
  });

  test("the last write wins across three layers; each entry carries the <t>'s provenance and earlier writes are listed", async () => {
    const text = await textOf(
      { "t/0001-l044.xml": language([1, [[1, "base"], [2, "base 2"]]]) },
      {
        a: { "t/0001-l044.xml": addPages([1, [[1, "a"]]]) },
        b: { "t/0001.xml": language([1, [[1, "b"]]]) },
      },
    );

    expect(text.language).toBe("044");
    expect(text.entries).toEqual([
      { page: 1, t: 1, text: "b", at: { layer: "b", source: "loose", gamePath: "t/0001.xml", line: 1 } },
      { page: 1, t: 2, text: "base 2", at: { layer: "vanilla", source: "01.cat", gamePath: "t/0001-l044.xml", line: 1 } },
    ]);
    expect(text.overwritten.map((e) => [e.text, e.at.layer])).toEqual([
      ["base", "vanilla"],
      ["a", "a"],
    ]);
    expect(JSON.parse(JSON.stringify(text))).toEqual(text);
  });

  test("entries whose page or t id isn't an integer are left out", async () => {
    const text = await textOf(
      { "t/0001-l044.xml": '<language><page id="x"><t id="1">no</t></page><page id="2"><t id="y">no</t><t id="3">yes</t></page></language>' },
      {},
    );

    expect(texts(text)).toEqual({ "2,3": "yes" });
  });

  test("mergedFile of a language file follows the same rule", async () => {
    await using install = await fakeInstall({
      vanilla: layer({ catalogs: [{ "t/0001-l044.xml": language([1, [[1, "base"]]]) }] }),
      extensions: { mod: layer({ content: contentXml({ id: "mod" }), loose: { "t/0001.xml": addPages([2, [[1, "mod"]]]) } }) },
    });
    const file = await mergedFile(await resolveStack(install.path, "mod"), "t/0001-l044.xml");

    expect(file.outcomes).toMatchObject([{ kind: "applied", at: { gamePath: "t/0001.xml" }, target: "t/0001-l044.xml" }]);
  });

  test("a language that isn't a number of up to 3 digits throws text-invalid-language", async () => {
    await using install = await fakeInstall({ vanilla: layer({ catalogs: [{}] }) });
    const error = await mergedText(await resolveStack(install.path), "l044").catch((e: unknown) => e);

    expect(isModkitError(error, "text-invalid-language")).toBe(true);
    expect(error).toMatchObject({ details: { language: "l044" } });
  });

  test("rule 4 is a verified row of the rule table", () => {
    expect(MERGE_RULES).toContainEqual(expect.objectContaining({ id: "4", status: "verified" }));
  });
});
