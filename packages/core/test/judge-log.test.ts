import { describe, expect, test } from "vitest";
import { CHECK_REPORT_SCHEMA, formatReport, judgeLog, type Allowlist, type LogLine, type LogStack } from "x4-modkit";
import { fromJSONSchema } from "zod";

let n = 1;
function line(text: string, channel = "=ERROR=", level = channel === "=ERROR=" ? "error" : "info"): LogLine {
  return { line: ++n, channel, rawChannel: channel, level, time: 0, text };
}

const stack: LogStack = {
  summary: {
    install: "/x4",
    top: "mod",
    gameVersion: "800",
    order: ["vanilla", "swi", "mod"],
    orderVerified: true,
    preferLooseFiles: false,
    layers: [],
  },
  layers: [
    { id: "vanilla", names: ["move.seekenemies", "Notifications"] },
    { id: "SW Interworlds", folder: "starwarsmod_m1", names: ["starwarsmod_m1", "SW Interworlds", "SWI_Main"] },
    { id: "mod", folder: "x4mk_mod", names: ["x4mk_mod", "mod", "X4MK_L", "move.race"] },
  ],
};

const validate = (report: unknown) => fromJSONSchema(CHECK_REPORT_SCHEMA as Parameters<typeof fromJSONSchema>[0]).parse(report);

describe("judgeLog", () => {
  test("error lines are unallowed unless a log entry matches; other levels are not judged", () => {
    const allowlist: Allowlist = {
      entries: [{ log: { match: "^Property lookup failed", example: "Property lookup failed: x" }, reason: "noise" }],
    };
    const lines = [
      line("Property lookup failed: readtext.{11513L}.{4L}"),
      line("Error in MD cue md.X4MK_L.Run[0x1]: boom"),
      line("extensions\\x4mk_mod\\md\\x.xml(12): Warning while parsing expression", "=ERROR=", "warning"),
      line("*** Context:md.X4MK_L.Run: hello", "Scripts"),
    ];

    const report = judgeLog(lines, allowlist);

    expect(report.check).toBe("log");
    expect(report.status).toBe("fail");
    expect(report.findings).toEqual([
      { verdict: "allowed", subject: { kind: "log", line: lines[0] }, entry: { index: 0, reason: "noise" }, runs: ["default"] },
      { verdict: "unallowed", subject: { kind: "log", line: lines[1] }, runs: ["default"] },
    ]);
    expect(report.counts).toMatchObject({ unallowed: 1, allowed: 1, unused: 0, stale: 0 });
    validate(report);
  });

  test("levels widens what is judged, and a log entry matches any severity", () => {
    const allowlist: Allowlist = { entries: [{ log: { match: "Warning while parsing", example: "x: Warning while parsing" }, reason: "r" }] };
    const lines = [line("a.xml(1): Warning while parsing expression", "=ERROR=", "warning")];

    expect(judgeLog(lines, allowlist, { levels: ["error", "warning"] }).findings).toMatchObject([{ verdict: "allowed" }]);
    expect(judgeLog(lines, allowlist).findings).toEqual([]);
  });

  test("a log entry that matched nothing is unused, never stale, and never fails", () => {
    const allowlist: Allowlist = {
      entries: [
        { log: { match: "never", example: "never" }, reason: "old", issue: "https://example.invalid/1" },
        { op: { layer: "mod", file: "md/a.xml", outcome: "orphan" }, reason: "not a log entry" },
      ],
    };

    const report = judgeLog([line("fine", "General")], allowlist);

    expect(report.status).toBe("pass");
    expect(report.entries).toEqual({ stale: [], unused: [{ index: 0, reason: "old", issue: "https://example.invalid/1" }], inactive: [] });
  });

  test("a log entry outside its when is inactive and allows nothing", () => {
    const allowlist: Allowlist = {
      entries: [
        { log: { match: "boom", example: "boom" }, reason: "only in CI", when: { labels: ["ci"] } },
        { log: { match: "quiet", example: "quiet" }, reason: "with swi", when: { layers: ["swi"] } },
      ],
    };

    const report = judgeLog([line("boom")], allowlist, { stack });
    const withLabel = judgeLog([line("boom")], allowlist, { stack, labels: ["ci"] });

    expect(report.findings).toMatchObject([{ verdict: "unallowed" }]);
    expect(report.entries).toMatchObject({ unused: [{ index: 1 }], inactive: [{ index: 0 }], stale: [] });
    expect(withLabel.findings).toMatchObject([{ verdict: "allowed", entry: { index: 0 } }]);
  });

  test("with a stack, each judged line is tagged with the layer it names first", () => {
    const lines = [
      line("Error in MD cue md.X4MK_L.Run[0x1]: boom"),
      line("No matching node for path '/a' in patch file 'extensions\\x4mk_mod\\extensions\\starwarsmod_m1\\md\\x.xml'. Skipping node."),
      line("No matching node for path '/a' in patch file 'extensions\\starwarsmod_m1\\aiscripts\\move.seekenemies.xml'. Skipping node."),
      line("Error in AI script move.seekenemies on entity 0x1: x"),
      line("Error in AI script move.racer on entity 0x1: x"),
      line("CheckGzipHeader() failed"),
    ];

    const report = judgeLog(lines, { entries: [] }, { stack });

    expect(report.findings.map((f) => f.subject.kind === "log" && f.subject.line.layer)).toEqual([
      "mod",
      "mod",
      "SW Interworlds",
      "vanilla",
      undefined,
      undefined,
    ]);
    expect(report.stack).toEqual(stack.summary);
    expect(report.runs).toEqual([{ id: "default", order: ["vanilla", "swi", "mod"] }]);
    expect(lines[0]!.layer).toBeUndefined();
  });

  test("with judge, a line another layer owns is info not-judged-layer; an unowned line is still judged", () => {
    const allowlist: Allowlist = {
      entries: [
        { log: { match: "^CheckGzipHeader", example: "CheckGzipHeader() failed" }, reason: "engine noise" },
        { log: { match: "seekenemies", example: "move.seekenemies" }, reason: "never needed under judge" },
      ],
    };
    const lines = [
      line("Error in MD cue md.X4MK_L.Run[0x1]: boom"),
      line("Error in MD cue md.SWI_Main.Start[0x1]: swi's own"),
      line("Error in AI script move.seekenemies on entity 0x1: x"),
      line("CheckGzipHeader() failed"),
      line("Something nobody owns went wrong"),
    ];

    const report = judgeLog(lines, allowlist, { stack, judge: ["mod"] });

    expect(report.findings.map((f) => [f.verdict, f.why, f.subject.kind === "log" && f.subject.line.layer])).toEqual([
      ["unallowed", undefined, "mod"],
      ["info", "not-judged-layer", "SW Interworlds"],
      ["info", "not-judged-layer", "vanilla"],
      ["allowed", undefined, undefined],
      ["unallowed", undefined, undefined],
    ]);
    expect(report.entries.unused).toEqual([{ index: 1, reason: "never needed under judge" }]);
    expect(report.counts).toMatchObject({ unallowed: 2, allowed: 1, info: 2 });
    validate(report);
  });

  test("with unowned info, an unowned line is info unowned and no log entry is used for it", () => {
    const allowlist: Allowlist = {
      entries: [{ log: { match: "^CheckGzipHeader", example: "CheckGzipHeader() failed" }, reason: "engine noise" }],
    };
    const lines = [
      line("Error in MD cue md.X4MK_L.Run[0x1]: boom"),
      line("Error in MD cue md.SWI_Main.Start[0x1]: swi's own"),
      line("CheckGzipHeader() failed"),
      line("Something nobody owns went wrong"),
    ];

    const report = judgeLog(lines, allowlist, { stack, judge: ["mod"], unowned: "info" });

    expect(report.findings.map((f) => [f.verdict, f.why])).toEqual([
      ["unallowed", undefined],
      ["info", "not-judged-layer"],
      ["info", "unowned"],
      ["info", "unowned"],
    ]);
    expect(report.entries.unused).toEqual([{ index: 0, reason: "engine noise" }]);
    expect(report.counts).toMatchObject({ unallowed: 1, allowed: 0, info: 3 });
    validate(report);
  });

  test("with unowned info and no judge, every owned line is judged and an unowned one is info", () => {
    const lines = [line("Error in MD cue md.SWI_Main.Start[0x1]: swi's own"), line("Something nobody owns went wrong")];

    const report = judgeLog(lines, { entries: [] }, { stack, unowned: "info" });

    expect(report.findings.map((f) => [f.verdict, f.why])).toEqual([
      ["unallowed", undefined],
      ["info", "unowned"],
    ]);
  });

  test("unowned judge, the default, judges an unowned line", () => {
    const lines = [line("Something nobody owns went wrong")];

    expect(judgeLog(lines, { entries: [] }, { stack, judge: ["mod"], unowned: "judge" }).findings).toMatchObject([{ verdict: "unallowed" }]);
    expect(judgeLog(lines, { entries: [] }, { stack, judge: ["mod"] }).findings).toMatchObject([{ verdict: "unallowed" }]);
  });

  test("without judge, every layer's lines are judged", () => {
    const report = judgeLog([line("Error in MD cue md.SWI_Main.Start[0x1]: swi's own")], { entries: [] }, { stack });

    expect(report.findings).toMatchObject([{ verdict: "unallowed", subject: { line: { layer: "SW Interworlds" } } }]);
  });

  test("formatReport shows log findings with their line and layer", () => {
    const report = judgeLog([line("Error in MD cue md.X4MK_L.Run[0x1]: boom")], { entries: [] }, { stack });

    expect(formatReport(report)).toMatch(/unallowed .*line \d+.*mod.*Error in MD cue md\.X4MK_L\.Run/);
  });
});
