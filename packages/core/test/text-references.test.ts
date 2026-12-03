import { describe, expect, test } from "vitest";
import {
  buildIdIndex,
  DEFAULT_ID_SCOPE,
  findId,
  ID_KINDS,
  resolveStack,
} from "x4-modkit";
import { contentXml, diff, fakeInstall, layer } from "x4-modkit/testing";

/** A plain `<language>` file of `{ page: [[t, text], …] }` pages. */
const language = (
  ...pages: [page: number, entries: [t: number, text: string][]][]
) =>
  `<language id="44">${pages
    .map(
      ([id, entries]) =>
        `<page id="${id}">${entries.map(([t, text]) => `<t id="${t}">${text}</t>`).join("")}</page>`,
    )
    .join("")}</language>`;

describe("text id kind: definitions per language (rule 4)", () => {
  async function textInstall() {
    return fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "t/0001-l044.xml": language([1001, [[1, "Cash"], [2, "two"]]]),
            "t/0001-l049.xml": language([1001, [[1, "Bargeld"]]]),
          },
        ],
      }),
      extensions: {
        mod: layer({
          content: contentXml({ id: "mod" }),
          loose: {
            "t/0001-L044.xml": diff({
              op: "add",
              sel: "/language",
              content: '<page id="1001"><t id="1">Credits</t></page>',
            }),
          },
        }),
      },
    });
  }

  test("findId groups text definitions by language: the last write wins, earlier writes are shadowed", async () => {
    await using install = await textInstall();
    const stack = await resolveStack(install.path, "mod");

    const result = await findId(stack, "{1001,1}");

    expect(result.kinds).toMatchObject([
      {
        kind: "text",
        language: "044",
        definition: {
          kind: "text",
          id: "{1001,1}",
          language: "044",
          at: { layer: "mod", gamePath: "t/0001-l044.xml" },
          path: "/language/page[@id='1001']/t[@id='1']",
        },
        shadowed: [
          {
            id: "{1001,1}",
            language: "044",
            at: { layer: "vanilla", gamePath: "t/0001-l044.xml" },
          },
        ],
        references: [],
      },
      {
        kind: "text",
        language: "049",
        definition: { language: "049", at: { layer: "vanilla" } },
        shadowed: [],
      },
    ]);
  });

  test("a text id may be written with spaces; a missing one gets near matches per language", async () => {
    await using install = await textInstall();
    const stack = await resolveStack(install.path, "mod");

    expect(
      (await findId(stack, "{1001, 2}")).kinds.map((k) => [
        k.language,
        k.definition?.id,
      ]),
    ).toEqual([["044", "{1001,2}"]]);
    expect(
      (await findId(stack, "{1001,3}", { kind: "text" })).kinds,
    ).toMatchObject([
      { language: "044", nearMatches: ["{1001,1}", "{1001,2}"] },
      { language: "049", nearMatches: ["{1001,1}"] },
    ]);
  });

  test("the index lists the languages any layer ships, and answers per language", async () => {
    await using install = await textInstall();
    const index = await buildIdIndex(await resolveStack(install.path, "mod"));

    expect(index.languages).toEqual(["044", "049"]);
    expect(await index.ids("text", "044")).toEqual(["{1001,1}", "{1001,2}"]);
    expect(await index.ids("text", "049")).toEqual(["{1001,1}"]);
    expect(
      (await index.definitions("text", "{1001,1}", "049")).map(
        (d) => d.at.layer,
      ),
    ).toEqual(["vanilla"]);
    expect(
      (await index.definitions("text", "{1001,1}")).map((d) => [
        d.language,
        d.at.layer,
      ]),
    ).toEqual([
      ["044", "mod"],
      ["044", "vanilla"],
      ["049", "vanilla"],
    ]);
  });

  test("languages can be chosen; an invalid one is text-invalid-language", async () => {
    await using install = await textInstall();
    const stack = await resolveStack(install.path, "mod");

    expect(
      (await buildIdIndex(stack, { languages: ["49"] })).languages,
    ).toEqual(["049"]);
    expect(
      (await findId(stack, "{1001,1}", { languages: ["049"] })).kinds.map(
        (k) => k.language,
      ),
    ).toEqual(["049"]);
    await expect(
      buildIdIndex(stack, { languages: ["english"] }),
    ).rejects.toMatchObject({ code: "text-invalid-language" });
  });
});

describe("text references", () => {
  async function referenceInstall() {
    return fakeInstall({
      vanilla: layer({
        catalogs: [
          {
            "md/story.xml": [
              '<mdscript name="Story"><cues><cue name="Start"><actions>',
              '<show_help text="{1001,1}"/>',
              "<show_help text=\"'Hi ' + {1001, 2} + {$page,3} + {1001,$t} + {20201.55201}\"/>",
              '<set_value name="$a" exact="readtext.{1001}.{3}"/>',
              '<set_value name="$b" exact="readtext.{$p}.{4} + readtext.{1001}.{$t}"/>',
              '<speak actor="$a" page="1001" line="5"/>',
              '<speak actor="$a" line="6"/>',
              '<speak actor="$a" page="$page" line="7"/>',
              '<debug_text text="x" comment="{1001,8}"/>',
              "<!-- {1001,9} -->",
              "</actions></cue></cues></mdscript>",
            ].join("\n"),
            "libraries/things.xml":
              "<things><thing><description>{1001,10}</description></thing></things>",
            "t/0001-l044.xml": language([
              1001,
              [
                [20, "See {1001,21} and {,22} and {1002, 23}"],
                [24, "(note {1001,25}) \\({1001,26}\\) {,x} {$a,1}"],
              ],
            ]),
          },
        ],
      }),
      extensions: {
        mod: layer({
          content: contentXml({ id: "mod" }),
          loose: {
            "t/0001.xml": diff({
              op: "replace",
              sel: "/language/page[@id='1001']/t[@id='20']",
              content: '<t id="20">Mine: {1001,27}</t>',
            }),
          },
        }),
      },
    });
  }

  test("every literal form is counted; variable, malformed and commented forms are skipped silently", async () => {
    await using install = await referenceInstall();
    const index = await buildIdIndex(await resolveStack(install.path), {
      kinds: ["text"],
    });

    expect(
      index.references.map((r) =>
        [
          r.id,
          r.via,
          r.attribute ?? "-",
          r.language ?? "-",
          r.at.gamePath,
        ].join(" "),
      ),
    ).toEqual([
      "{1001,10} text - - libraries/things.xml",
      "{1001,1} attribute text - md/story.xml",
      "{1001,2} expression text - md/story.xml",
      "{1001,3} expression exact - md/story.xml",
      "{1001,5} attribute line - md/story.xml",
      "{1001,21} text - 044 t/0001-l044.xml",
      "{1001,22} text - 044 t/0001-l044.xml",
      "{1002,23} text - 044 t/0001-l044.xml",
      "{1001,26} text - 044 t/0001-l044.xml",
    ]);
  });

  test("a nested ref belongs to the layer that provided the text entry", async () => {
    await using install = await referenceInstall();
    const stack = await resolveStack(install.path, "mod");
    const index = await buildIdIndex(stack, { kinds: ["text"] });

    const nested = index.references.filter((r) => r.language === "044");
    expect(nested.map((r) => [r.id, r.at.layer])).toEqual([
      ["{1001,27}", "mod"],
      ["{1001,26}", "vanilla"],
    ]);
    expect(nested[0]).toMatchObject({
      kind: "text",
      path: "/language/page[@id='1001']/t[@id='20']",
      value: "Mine: {1001,27}",
      via: "text",
    });
    expect(
      (await findId(stack, "{1001,27}")).kinds.map((k) => [
        k.language,
        k.references.length,
      ]),
    ).toEqual([["044", 1]]);
  });

  test("t is in the default scope; without it, text entries are not read for references", async () => {
    await using install = await referenceInstall();
    const stack = await resolveStack(install.path);

    expect(DEFAULT_ID_SCOPE).toContain("t");
    const index = await buildIdIndex(stack, { kinds: ["text"], scope: ["md"] });
    expect(index.references.every((r) => r.at.gamePath === "md/story.xml")).toBe(
      true,
    );
  });

  test("the text row is in the id-kind table, defined per language and never rule-3 shadowed", () => {
    expect(ID_KINDS.find((k) => k.kind === "text")).toMatchObject({
      definition: { perLanguage: true },
      shadowing: false,
    });
  });
});
