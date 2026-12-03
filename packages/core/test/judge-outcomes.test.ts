import { describe, expect, test } from "vitest";
import { judgeOutcomes, type Allowlist, type OpOutcome, type PatchRun, type StackSummary } from "x4-modkit";

const stack: StackSummary = {
  install: "/x4",
  top: "mod",
  gameVersion: "800",
  order: ["vanilla", "swi", "mod"],
  orderVerified: true,
  preferLooseFiles: false,
  layers: [],
};

function outcome(kind: string, extra: Partial<OpOutcome> & { layer?: string } = {}): OpOutcome {
  const { layer = "mod", ...rest } = extra;
  return {
    kind,
    op: "remove",
    sel: "/r/x",
    silent: false,
    at: { layer, source: "loose", gamePath: "md/a.xml", line: 2 },
    target: "md/a.xml",
    opIndex: 0,
    ...rest,
  };
}

const run = (...outcomes: OpOutcome[]): PatchRun[] => [{ id: "default", stack, outcomes }];
const none: Allowlist = { entries: [] };

const verdicts = (report: ReturnType<typeof judgeOutcomes>) =>
  report.findings.map((f) => [f.subject.kind === "op" ? f.subject.outcome.kind : f.subject.kind, f.verdict, f.why]);

describe("judgeOutcomes", () => {
  test("a report with no misses passes; applied ops are not findings", () => {
    const report = judgeOutcomes(run(outcome("applied")), none);

    expect(report).toMatchObject({
      check: "patches",
      status: "pass",
      stack,
      runs: [{ id: "default", order: ["vanilla", "swi", "mod"] }],
      findings: [],
      entries: { stale: [], unused: [], inactive: [] },
      counts: { unallowed: 0, allowed: 0, info: 0, stale: 0, unused: 0, inactive: 0 },
    });
    expect(report.modkit.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(report.reason).toBeUndefined();
  });

  test("an unflagged miss in the top layer fails the check", () => {
    const report = judgeOutcomes(run(outcome("no-match"), outcome("multi-match", { opIndex: 1 }), outcome("orphan")), none);

    expect(report.status).toBe("fail");
    expect(verdicts(report)).toEqual([
      ["no-match", "unallowed", undefined],
      ["multi-match", "unallowed", undefined],
      ["orphan", "unallowed", undefined],
    ]);
    expect(report.findings[0]).toEqual({
      verdict: "unallowed",
      subject: { kind: "op", outcome: outcome("no-match") },
      runs: ["default"],
    });
    expect(report.counts.unallowed).toBe(3);
  });

  test("misses in other layers are info, not-judged-layer", () => {
    const report = judgeOutcomes(run(outcome("no-match", { layer: "swi" }), outcome("text-replace", { layer: "swi" })), none);

    expect(report.status).toBe("pass");
    expect(verdicts(report)).toEqual([
      ["no-match", "info", "not-judged-layer"],
      ["text-replace", "info", "not-judged-layer"],
    ]);
  });

  test("if-false and silent skips are info", () => {
    const report = judgeOutcomes(
      run(
        outcome("if-false"),
        outcome("no-match", { silent: true }),
        outcome("multi-match", { silent: true, opIndex: 1 }),
        outcome("orphan", { silent: true, opIndex: 2 }),
      ),
      none,
    );

    expect(report.status).toBe("pass");
    expect(verdicts(report)).toEqual([
      ["if-false", "info", "if-false"],
      ["no-match", "info", "silent"],
      ["multi-match", "info", "silent"],
      ["orphan", "info", "silent"],
    ]);
  });

  test("text-replace and bad-pos always fail in a judged layer, even when silent", () => {
    const report = judgeOutcomes(
      run(outcome("text-replace", { op: "replace", silent: true }), outcome("bad-pos", { op: "add", opIndex: 1 })),
      none,
    );

    expect(verdicts(report)).toEqual([
      ["text-replace", "unallowed", undefined],
      ["bad-pos", "unallowed", undefined],
    ]);
  });

  test("an op entry allows every op in that file with the same trimmed sel and outcome", () => {
    const allowlist: Allowlist = {
      entries: [
        { op: { layer: "mod", file: "MD\\A.xml", sel: "  /r/x ", outcome: "no-match" }, reason: "x is 9.00 only", issue: "https://x/1" },
      ],
    };

    const report = judgeOutcomes(
      run(outcome("no-match"), outcome("no-match", { opIndex: 3 }), outcome("multi-match", { opIndex: 4 }), outcome("no-match", { sel: "/r/y", opIndex: 5 })),
      allowlist,
    );

    expect(verdicts(report)).toEqual([
      ["no-match", "allowed", undefined],
      ["no-match", "allowed", undefined],
      ["multi-match", "unallowed", undefined],
      ["no-match", "unallowed", undefined],
    ]);
    expect(report.findings[0]!.entry).toEqual({ index: 0, reason: "x is 9.00 only", issue: "https://x/1" });
  });

  test("an orphan entry covers the file whatever the sel", () => {
    const allowlist: Allowlist = { entries: [{ op: { layer: "mod", file: "md/a.xml", outcome: "orphan" }, reason: "r" }] };

    const report = judgeOutcomes(run(outcome("orphan"), outcome("orphan", { sel: "/q", opIndex: 1 })), allowlist);

    expect(report.status).toBe("pass");
    expect(verdicts(report)).toEqual([
      ["orphan", "allowed", undefined],
      ["orphan", "allowed", undefined],
    ]);
  });

  test("an entry for another layer allows nothing", () => {
    const allowlist: Allowlist = { entries: [{ op: { layer: "swi", file: "md/a.xml", sel: "/r/x", outcome: "no-match" }, reason: "r" }] };

    expect(judgeOutcomes(run(outcome("no-match")), allowlist).findings[0]!.verdict).toBe("unallowed");
  });

  test("an op entry that matched nothing is stale and fails the check", () => {
    const allowlist: Allowlist = {
      entries: [
        { op: { layer: "mod", file: "md/a.xml", sel: "/r/x", outcome: "no-match" }, reason: "used" },
        { op: { layer: "mod", file: "md/a.xml", sel: "/r/gone", outcome: "no-match" }, reason: "fixed long ago" },
      ],
    };

    const report = judgeOutcomes(run(outcome("no-match")), allowlist);

    expect(report.status).toBe("fail");
    expect(report.entries.stale).toEqual([{ index: 1, reason: "fixed long ago" }]);
    expect(report.counts).toMatchObject({ allowed: 1, unallowed: 0, stale: 1 });
  });

  test("judge names the judged layers", () => {
    const report = judgeOutcomes(run(outcome("no-match", { layer: "swi" }), outcome("no-match")), none, { judge: ["swi"] });

    expect(verdicts(report)).toEqual([
      ["no-match", "unallowed", undefined],
      ["no-match", "info", "not-judged-layer"],
    ]);
  });

  test("findings are deduplicated across runs, naming each run that hit them", () => {
    const report = judgeOutcomes(
      [
        { id: "default", stack, outcomes: [outcome("no-match"), outcome("orphan", { opIndex: 1 })] },
        { id: "order-2", stack: { ...stack, order: ["vanilla", "mod", "swi"] }, outcomes: [outcome("no-match")] },
      ],
      none,
    );

    expect(report.runs).toEqual([
      { id: "default", order: ["vanilla", "swi", "mod"] },
      { id: "order-2", order: ["vanilla", "mod", "swi"] },
    ]);
    expect(report.findings.map((f) => [f.subject.kind === "op" && f.subject.outcome.kind, f.runs])).toEqual([
      ["no-match", ["default", "order-2"]],
      ["orphan", ["default"]],
    ]);
  });
});
