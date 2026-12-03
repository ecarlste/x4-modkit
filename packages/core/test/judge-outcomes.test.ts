import { describe, expect, test } from "vitest";
import { judgeOutcomes, type Allowlist, type AllowlistEntry, type DiffLint, type OpOutcome, type PatchRun, type StackSummary } from "x4-modkit";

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

  test("a shadowed copy in a judged layer fails when it differs from the winner, and is info when identical", () => {
    const winner = { layer: "vanilla", source: "01.cat", gamePath: "libraries/wares.xml", line: 1 };
    const shadowed = (id: string, identical: boolean, layer = "mod") =>
      outcome("shadowed", { op: "append", sel: "/wares", layer, definition: { kind: "ware", id, winner, identical } });

    const report = judgeOutcomes(run(shadowed("a", false), shadowed("b", true), shadowed("c", false, "swi")), none);

    expect(report.status).toBe("fail");
    expect(verdicts(report)).toEqual([
      ["shadowed", "unallowed", undefined],
      ["shadowed", "info", "identical"],
      ["shadowed", "info", "not-judged-layer"],
    ]);
  });

  test("a def entry allows a differing shadowed definition by layer, kind and id; one that matches nothing is stale", () => {
    const winner = { layer: "vanilla", source: "01.cat", gamePath: "t/0001-l044.xml", line: 1 };
    const shadowed = (kind: string, id: string) =>
      outcome("shadowed", { op: "append", sel: "/x", definition: { kind, id, winner, identical: false } });
    const allowlist: Allowlist = {
      entries: [
        { def: { layer: "mod", kind: "macro", id: "m" }, reason: "kept for 7.x" },
        { def: { layer: "mod", kind: "text", id: "{1021, 3}" }, reason: "repeat" },
        { def: { layer: "swi", kind: "macro", id: "m" }, reason: "wrong layer" },
        { def: { layer: "mod", kind: "ware", id: "m" }, reason: "wrong kind" },
      ],
    };

    const report = judgeOutcomes(run(shadowed("macro", "m"), shadowed("text", "{1021,3}"), shadowed("macro", "n")), allowlist);

    expect(verdicts(report)).toEqual([
      ["shadowed", "allowed", undefined],
      ["shadowed", "allowed", undefined],
      ["shadowed", "unallowed", undefined],
    ]);
    expect(report.findings[0]!.entry).toEqual({ index: 0, reason: "kept for 7.x" });
    expect(report.entries.stale.map((e) => e.index)).toEqual([2, 3]);
  });

  test("unread in a judged layer always fails; no entry allows it", () => {
    const allowlist: Allowlist = { entries: [{ def: { layer: "mod", kind: "macro", id: "m" }, reason: "r" }] };

    const report = judgeOutcomes(run(outcome("unread", { op: "file", sel: "" })), allowlist);

    expect(verdicts(report)).toEqual([["unread", "unallowed", undefined]]);
  });

  test("shadowed copies at different lines of one file are distinct findings", () => {
    const winner = { layer: "mod", source: "loose", gamePath: "t/0001-l044.xml", line: 9 };
    const at = (line: number) => ({ layer: "mod", source: "loose", gamePath: "t/0001-l044.xml", line });
    const report = judgeOutcomes(
      run(
        outcome("shadowed", { op: "append", at: at(2), definition: { kind: "text", id: "{1,1}", winner, identical: false } }),
        outcome("shadowed", { op: "append", at: at(3), definition: { kind: "text", id: "{1,2}", winner, identical: false } }),
      ),
      none,
    );

    expect(report.findings).toHaveLength(2);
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

  describe("lints", () => {
    const lint = (kind: string, layer = "mod", line = 3): DiffLint => ({
      kind,
      element: "remove",
      attribute: "if",
      value: "cues",
      op: "remove",
      sel: "/r/x",
      opIndex: 0,
      at: { layer, source: "loose", gamePath: "md/a.xml", line },
      target: "md/a.xml",
      message: "m",
    });

    test("a relative if in a judged layer is unallowed; diff.xsd lints are info; other layers' lints are not-judged-layer", () => {
      const report = judgeOutcomes(
        [{ id: "default", stack, outcomes: [], lints: [lint("relative-if"), lint("xsd-unknown-attribute", "mod", 4), lint("relative-if", "swi")] }],
        none,
      );

      expect(report.status).toBe("fail");
      expect(report.findings.map((f) => [f.subject.kind === "lint" && f.subject.lint.kind, f.verdict, f.why])).toEqual([
        ["relative-if", "unallowed", undefined],
        ["xsd-unknown-attribute", "info", "lint"],
        ["relative-if", "info", "not-judged-layer"],
      ]);
      expect(report.findings[0]!.subject).toEqual({ kind: "lint", lint: lint("relative-if") });
    });

    test("no allowlist entry allows a lint", () => {
      const allowlist: Allowlist = { entries: [{ op: { layer: "mod", file: "md/a.xml", sel: "/r/x", outcome: "no-match" }, reason: "r" }] };

      const report = judgeOutcomes([{ id: "default", stack, outcomes: [], lints: [lint("relative-if")] }], allowlist);

      expect(report.findings.map((f) => f.verdict)).toEqual(["unallowed"]);
      expect(report.entries.stale.map((e) => e.index)).toEqual([0]);
    });

    test("lints are deduplicated across runs", () => {
      const report = judgeOutcomes(
        [
          { id: "default", stack, outcomes: [], lints: [lint("relative-if")] },
          { id: "order-2", stack, outcomes: [], lints: [lint("relative-if")] },
        ],
        none,
      );

      expect(report.findings.map((f) => f.runs)).toEqual([["default", "order-2"]]);
    });
  });

  describe("when", () => {
    const entry = (when: AllowlistEntry["when"], sel = "/r/x"): AllowlistEntry => ({
      op: { layer: "mod", file: "md/a.xml", sel, outcome: "no-match" },
      reason: `when ${JSON.stringify(when)}`,
      when,
    });

    test("an entry whose version range excludes version.dat is inactive: it allows nothing and is never stale", () => {
      const allowlist: Allowlist = { entries: [entry({ version: ">=9.00" }), entry({ version: "<9.00" }, "/r/gone")] };

      const report = judgeOutcomes(run(outcome("no-match")), allowlist);

      expect(verdicts(report)).toEqual([["no-match", "unallowed", undefined]]);
      expect(report.entries).toEqual({
        stale: [{ index: 1, reason: 'when {"version":"<9.00"}' }],
        unused: [],
        inactive: [{ index: 0, reason: 'when {"version":">=9.00"}' }],
      });
      expect(report.counts).toMatchObject({ stale: 1, inactive: 1 });
    });

    test("version ranges compare against version.dat: dotted or plain, comparators joined by spaces, || alternatives", () => {
      const active = (version: string) =>
        judgeOutcomes(run(outcome("no-match")), { entries: [entry({ version })] }).findings[0]!.verdict === "allowed";

      expect(active("8.00")).toBe(true);
      expect(active("800")).toBe(true);
      expect(active("=8.0")).toBe(true);
      expect(active(">=7.60 <9.00")).toBe(true);
      expect(active(">8.00")).toBe(false);
      expect(active("<=7.60 || >=8.00")).toBe(true);
      expect(active("7.60 || 9.00")).toBe(false);
    });

    test("layers must all be in the run's stack", () => {
      const allowlist: Allowlist = { entries: [entry({ layers: ["swi"] }), entry({ layers: ["swi", "other"] }, "/r/y")] };

      const report = judgeOutcomes(run(outcome("no-match"), outcome("no-match", { sel: "/r/y", opIndex: 1 })), allowlist);

      expect(verdicts(report)).toEqual([
        ["no-match", "allowed", undefined],
        ["no-match", "unallowed", undefined],
      ]);
      expect(report.entries.inactive.map((e) => e.index)).toEqual([1]);
    });

    test("labels must all be among the caller's labels", () => {
      const allowlist: Allowlist = { entries: [entry({ labels: ["ci"] }), entry({ labels: ["ci", "nightly"] }, "/r/y")] };
      const outcomes = run(outcome("no-match"), outcome("no-match", { sel: "/r/y", opIndex: 1 }));

      expect(verdicts(judgeOutcomes(outcomes, allowlist))).toEqual([
        ["no-match", "unallowed", undefined],
        ["no-match", "unallowed", undefined],
      ]);
      expect(judgeOutcomes(outcomes, allowlist).entries.inactive.map((e) => e.index)).toEqual([0, 1]);
      expect(verdicts(judgeOutcomes(outcomes, allowlist, { labels: ["ci", "nightly"] }))).toEqual([
        ["no-match", "allowed", undefined],
        ["no-match", "allowed", undefined],
      ]);
    });

    test("an entry is judged for staleness only over the runs where it was active", () => {
      const full = { id: "full", stack, outcomes: [outcome("no-match")] };
      const noSwi = {
        id: "no-swi",
        stack: { ...stack, order: ["vanilla", "mod"] },
        outcomes: [outcome("no-match"), outcome("no-match", { sel: "/r/swi-only", opIndex: 1 })],
      };
      const allowlist: Allowlist = { entries: [entry({}), entry({ layers: ["swi"] }, "/r/swi-only")] };

      const report = judgeOutcomes([full, noSwi], allowlist);

      // entry 1 is active only in "full", where its op didn't miss: stale, though "no-swi" would have used it.
      expect(report.entries.stale.map((e) => e.index)).toEqual([1]);
      expect(report.entries.inactive).toEqual([]);
      expect(report.findings.map((f) => [f.subject.kind === "op" && f.subject.outcome.sel, f.verdict, f.runs])).toEqual([
        ["/r/x", "allowed", ["full", "no-swi"]],
        ["/r/swi-only", "unallowed", ["no-swi"]],
      ]);
    });
  });
});
