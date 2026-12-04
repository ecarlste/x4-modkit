/**
 * The spec's real-stack facts (Further Notes, "Real-stack facts the checks
 * should reproduce"), asserted on 8.00 + DLC + SWI 0.91. SWI ships a file
 * that isn't well-formed (`ui/addons/ego_targetmonitor/non-working-ui.xml`),
 * so `checkPatches` judging SWI is `not-checked`; dead content is judged here
 * with `judgeOutcomes` over the merge of every shipped file instead.
 */
import { describe, expect, test } from "vitest";
import { checkReferences, judgeOutcomes, mergedText, summarizeStack, type CheckReport, type Finding } from "x4-modkit";
import { allOutcomes, realStack, realStackOptions, SWI_ID, swiLayer } from "./real-stack.ts";

const TIMELINES = "ego_dlc_timelines";

async function judged(judge: string[]): Promise<CheckReport> {
  const stack = await realStack();
  const outcomes = await allOutcomes();
  return judgeOutcomes([{ id: "default", stack: summarizeStack(stack), outcomes }], { entries: [] }, { judge });
}

/** The ids of the `shadowed` definitions in `layer`, with their verdict and `why`. */
function shadowed(report: CheckReport, layer: string): string[] {
  return report.findings
    .flatMap((f) =>
      f.subject.kind === "op" && f.subject.outcome.kind === "shadowed" && f.subject.outcome.at.layer === layer
        ? [`${f.verdict}${f.why ? ` (${f.why})` : ""} ${f.subject.outcome.definition!.kind} ${f.subject.outcome.definition!.id}`]
        : [],
    )
    .sort();
}

describe("dead content", () => {
  test("SWI's 11 struct_arg_* connection-module macros, room_gen_bar_01 and ego_targetmonitor's ui.xml are dead content when SWI is judged", async () => {
    const report = await judged([SWI_ID]);
    const unread = report.findings.flatMap((f) =>
      f.subject.kind === "op" && f.subject.outcome.kind === "unread" ? [`${f.verdict} ${f.subject.outcome.at.gamePath}`] : [],
    );

    expect(shadowed(report, SWI_ID).filter((s) => s.startsWith("unallowed"))).toEqual([
      "unallowed component room_gen_bar_01",
      ...["arc_01", "base_01", "base_02", "base_03", "cross_01", "cross_02", "cross_03", "cross_04", "cross_05", "vertical_01", "vertical_02"].map(
        (s) => `unallowed macro struct_arg_${s}_macro`,
      ),
    ]);
    expect(unread).toContain("unallowed ui/addons/ego_targetmonitor/ui.xml");
  });

  test("Timelines' two racer-engine video macros are identical copies: info", async () => {
    const report = await judged([TIMELINES]);

    expect(shadowed(report, TIMELINES).filter((s) => s.includes("racer"))).toEqual([
      "info (identical) macro engine_gen_s_racer_01_mk1_video_macro",
      "info (identical) macro engine_gen_s_racer_01_mk2_video_macro",
    ]);
  });
});

describe("text", () => {
  test("SWI overrides 161 lower-layer texts in each language, and the last write wins", async () => {
    const stack = await realStack();
    for (const language of ["044", "049"]) {
      const text = await mergedText(stack, language);
      const winners = new Map(text.entries.map((e) => [`${e.page},${e.t}`, e]));
      const overridden = new Set(
        text.overwritten.filter((l) => l.at.layer !== SWI_ID && winners.get(`${l.page},${l.t}`)?.at.layer === SWI_ID).map((l) => `${l.page},${l.t}`),
      );

      expect(overridden.size, language).toBe(161);
    }
  });

  test("SWI's in-file repeats in 0001-l007.xml shadow its own earlier copies there", async () => {
    const stack = await realStack();
    const text = await mergedText(stack, "007");
    const winners = new Map(text.entries.map((e) => [`${e.page},${e.t}`, e]));
    const repeats = text.overwritten.filter((l) => l.at.layer === SWI_ID);

    expect(repeats.length).toBeGreaterThan(0);
    for (const loser of repeats) {
      const winner = winners.get(`${loser.page},${loser.t}`)!;
      expect({ layer: winner.at.layer, gamePath: winner.at.gamePath }).toEqual({ layer: SWI_ID, gamePath: "t/0001-l007.xml" });
      expect(loser.at.gamePath).toBe("t/0001-l007.xml");
    }
  });
});

describe("references", () => {
  let report: Promise<CheckReport> | undefined;
  const referenceReport = () =>
    (report ??= realStackOptions().then((stack) => {
      // The allowlist is given, so `cwd` only resolves config: X4_PATH, as for the rest of the project.
      return checkReferences({ cwd: process.cwd(), stack, judge: [SWI_ID], allowlist: { entries: [] } });
    }));
  const ids = (findings: Finding[]) => [...new Set(findings.flatMap((f) => (f.subject.kind === "reference" ? [f.subject.reference.id] : [])))].sort();
  const references = (r: CheckReport, layer: string, idKind: string, folder: string) =>
    r.findings.filter(
      (f) =>
        f.subject.kind === "reference" &&
        f.subject.idKind === idKind &&
        f.subject.reference.at.layer === layer &&
        f.subject.reference.at.gamePath.startsWith(folder),
    );

  test("SWI's md/temp/, md/test/, libraries/backup/ and t/tmp/ are unread", async () => {
    const swi = await swiLayer();
    const folders = new Set(swi.unread.map((u) => u.gamePath.split("/").slice(0, -1).join("/")));

    expect([...folders].sort()).toEqual(["libraries/backup", "md/temp", "md/test", "t/tmp", "ui/addons/ego_targetmonitor"]);
  });

  test("with its unread folders left out, SWI has 6 dangling text ids (26 less the 20 those folders held)", async () => {
    const r = await referenceReport();

    expect(r.status).not.toBe("not-checked");
    expect(ids(references(r, SWI_ID, "text", ""))).toHaveLength(6);
  });

  test("base md/'s dangling macro references are info under the judged-layer rule", async () => {
    const r = await referenceReport();
    const found = references(r, "vanilla", "macro", "md/");

    expect(r.status).not.toBe("not-checked");
    expect(found.length).toBeGreaterThan(0);
    expect(found.filter((f) => f.verdict !== "info" || f.why !== "not-judged-layer")).toEqual([]);
  });

  // The base game defines `Cluster_23_macro` (maps/xu_ep2_universe/clusters.xml) and its md/ references
  // `cluster_23_macro`: macro ids resolve without case (#105), or dozens of cluster and sector macros would dangle.
  // The 23 left on 8.00 are sector macros of clusters 34+ that sectors.xml defines but no index entry names (#106):
  // when those resolve, tighten the bound back to about 10. The test above checks that the same report ran, so a
  // failure here is on the count, not a broken check.
  test("base md/ has at most 25 dangling macro references", async () => {
    const found = references(await referenceReport(), "vanilla", "macro", "md/");

    expect(ids(found).length).toBeGreaterThanOrEqual(5);
    expect(ids(found).length).toBeLessThanOrEqual(25);
  });
});
