import { describe, expect, test } from "vitest";
import { judgeReferences, type Allowlist, type Reference, type ReferenceRun, type ResolvedReference, type StackSummary } from "x4-modkit";

const stack: StackSummary = {
  install: "/x4",
  top: "mod",
  gameVersion: "800",
  order: ["vanilla", "mod"],
  orderVerified: true,
  preferLooseFiles: false,
  layers: [],
};

function ref(kind: string, id: string, layer = "mod", extra: Partial<Reference> = {}): Reference {
  return {
    kind,
    id,
    at: { layer, source: "loose", gamePath: "md/a.xml", line: 3 },
    path: "/mdscript/cues/cue",
    attribute: "macro",
    value: id,
    via: "attribute",
    ...extra,
  };
}

const run = (...references: ResolvedReference[]): ReferenceRun[] => [{ id: "default", stack, references }];
const none: Allowlist = { entries: [] };

describe("judgeReferences", () => {
  test("a defined reference is no finding; a dangling one in the top layer fails", () => {
    const report = judgeReferences(
      run({ reference: ref("macro", "ship_a"), defined: true }, { reference: ref("macro", "ship_typo"), defined: false }),
      none,
    );

    expect(report).toMatchObject({
      check: "references",
      status: "fail",
      stack,
      runs: [{ id: "default", order: ["vanilla", "mod"] }],
      counts: { unallowed: 1, allowed: 0, info: 0 },
    });
    expect(report.findings).toEqual([
      {
        verdict: "unallowed",
        subject: { kind: "reference", reference: ref("macro", "ship_typo"), idKind: "macro" },
        runs: ["default"],
      },
    ]);
  });

  test("a dangling reference in a layer that isn't judged is info", () => {
    const report = judgeReferences(run({ reference: ref("ware", "gone", "vanilla"), defined: false }), none);

    expect(report.status).toBe("pass");
    expect(report.findings).toMatchObject([{ verdict: "info", why: "not-judged-layer" }]);
  });

  test("judge names the judged layers", () => {
    const report = judgeReferences(run({ reference: ref("ware", "gone", "vanilla"), defined: false }), none, { judge: ["vanilla"] });

    expect(report.findings).toMatchObject([{ verdict: "unallowed" }]);
  });

  test("a ref entry allows every reference to that id from that layer; one that allows nothing is stale", () => {
    const allowlist: Allowlist = {
      entries: [
        { ref: { layer: "mod", kind: "macro", id: "ship_typo" }, reason: "ships in a later DLC" },
        { ref: { layer: "mod", kind: "macro", id: "other" }, reason: "old" },
        { ref: { layer: "vanilla", kind: "macro", id: "ship_typo" }, reason: "wrong layer" },
      ],
    };
    const report = judgeReferences(
      run(
        { reference: ref("macro", "ship_typo"), defined: false },
        { reference: ref("macro", "ship_typo", "mod", { at:{ layer: "mod", source: "loose", gamePath: "md/b.xml" } }), defined: false },
        { reference: ref("ware", "ship_typo"), defined: false },
      ),
      allowlist,
    );

    expect(report.findings.map((f) => [f.subject.kind === "reference" && f.subject.reference.at.gamePath, f.subject.kind === "reference" && f.subject.idKind, f.verdict, f.entry?.index])).toEqual([
      ["md/a.xml", "macro", "allowed", 0],
      ["md/b.xml", "macro", "allowed", 0],
      ["md/a.xml", "ware", "unallowed", undefined],
    ]);
    expect(report.entries.stale.map((e) => e.index)).toEqual([1, 2]);
    expect(report.status).toBe("fail");
  });

  test("a per-language reference is one finding naming the judged languages it dangles in", () => {
    const text = ref("text", "{1001,2}", "mod", { attribute: "text", value: "{1001,2}" });
    const allLanguages = { "044": false, "049": false, "007": true };

    const english = judgeReferences(run({ reference: text, defined: allLanguages }), none);
    const several = judgeReferences(run({ reference: text, defined: allLanguages }), none, { languages: ["049", "007", "044"] });
    const definedInJudged = judgeReferences(run({ reference: text, defined: allLanguages }), none, { languages: ["007"] });

    expect(english.findings).toEqual([
      { verdict: "unallowed", subject: { kind: "reference", reference: text, idKind: "text", languages: ["044"] }, runs: ["default"] },
    ]);
    expect(several.findings).toMatchObject([{ subject: { languages: ["044", "049"] } }]);
    expect(several.findings).toHaveLength(1);
    expect(definedInJudged.findings).toEqual([]);
  });

  test("a text ref entry covers every language; spaces in a text id are ignored", () => {
    const text = ref("text", "{1001,2}");
    const report = judgeReferences(
      run({ reference: text, defined: { "044": false, "049": false } }),
      { entries: [{ ref: { layer: "mod", kind: "text", id: "{1001, 2}" }, reason: "added later" }] },
      { languages: ["044", "049"] },
    );

    expect(report.findings).toMatchObject([{ verdict: "allowed", entry: { index: 0 }, subject: { languages: ["044", "049"] } }]);
    expect(report.status).toBe("pass");
  });

  test("findings are deduplicated across runs; an entry inactive in every run is inactive", () => {
    const runs: ReferenceRun[] = [
      { id: "default", stack, references: [{ reference: ref("macro", "x"), defined: false }] },
      { id: "order-2", stack: { ...stack, order: ["mod", "vanilla"] }, references: [{ reference: ref("macro", "x"), defined: false }] },
    ];
    const report = judgeReferences(runs, { entries: [{ ref: { layer: "mod", kind: "macro", id: "x" }, reason: "r", when: { labels: ["ci"] } }] });

    expect(report.findings).toMatchObject([{ verdict: "unallowed", runs: ["default", "order-2"] }]);
    expect(report.entries.inactive.map((e) => e.index)).toEqual([0]);
  });

  test("labels activate scoped entries", () => {
    const report = judgeReferences(
      run({ reference: ref("macro", "x"), defined: false }),
      { entries: [{ ref: { layer: "mod", kind: "macro", id: "x" }, reason: "r", when: { labels: ["ci"] } }] },
      { labels: ["ci"] },
    );

    expect(report.status).toBe("pass");
  });
});
