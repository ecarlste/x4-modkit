import { describe, expect, it } from "vitest";
import { renderTranscript } from "../demo/render.ts";

const meta = {
  type: "demo-meta",
  recorded: "2026-12-10",
  repo: "ecarlste/x4-headhunter-swi-patch",
  commit: "3afdf25b2ff8704f00000000000000000000000",
  x4modkit: "1.2.0",
  plugin: "1.2.0",
  model: "claude-opus-5-5",
  plant: { file: "patch/md/x.xml", from: "a", to: "b" },
  prompt: "Check this mod's patches against SWI, fix anything that's broken, then check again.",
};

const use = (id: string, name: string, input: object) => ({
  type: "assistant",
  message: { content: [{ type: "tool_use", id, name, input }] },
});
const result = (id: string, content: unknown) => ({
  type: "user",
  message: { content: [{ type: "tool_result", tool_use_id: id, content }] },
});
const say = (text: string) => ({ type: "assistant", message: { content: [{ type: "text", text }] } });

const CHECK = "mcp__plugin_x4-modkit_x4-modkit__check_patches";
const runs = (n: number) => Array.from({ length: n }, (_, i) => (i === 0 ? "default" : `order-${i + 1}`));
const report = (status: string, findings: object[], counts: { unallowed: number; info: number }) =>
  JSON.stringify({
    check: "patches",
    status,
    runs: runs(28).map((id) => ({ id, order: [] })),
    findings,
    counts: { ...counts, allowed: 0, stale: 0, unused: 0, inactive: 0 },
  });
const noMatch = {
  verdict: "unallowed",
  subject: {
    kind: "op",
    outcome: {
      kind: "no-match",
      op: "replace",
      sel: "//cue[@name='Speeky']/@instantiate",
      at: { layer: "hh_swi_patch", gamePath: "extensions/chillheadhunter/md/headhuntermd.xml", line: 12 },
      matched: 0,
    },
  },
  runs: runs(28),
};
const lint = { verdict: "info", subject: { kind: "lint", lint: { kind: "xsd-invalid-value" } }, runs: runs(28), why: "lint" };

describe("renderTranscript", () => {
  it("opens with the prompt and what was recorded", () => {
    const md = renderTranscript([meta]);
    expect(md).toContain("> Check this mod's patches against SWI, fix anything that's broken, then check again.");
    expect(md).toContain("x4-modkit 1.2.0");
    expect(md).toContain("[ecarlste/x4-headhunter-swi-patch@3afdf25](https://github.com/ecarlste/x4-headhunter-swi-patch/tree/3afdf25b2ff8704f00000000000000000000000)");
    expect(md).toContain("claude-opus-5-5");
  });

  it("shows a failing check_patches as its verdict and each unallowed finding, not the JSON", () => {
    const md = renderTranscript([meta, use("t1", CHECK, { orders: "all" }), result("t1", report("fail", [noMatch, lint], { unallowed: 1, info: 1 }))]);
    expect(md).toContain("check_patches");
    expect(md).toContain("patches check: FAIL (1 unallowed, 1 info) in 28 load orders");
    expect(md).toContain(
      "unallowed no-match: hh_swi_patch extensions/chillheadhunter/md/headhuntermd.xml:12 <replace sel=\"//cue[@name='Speeky']/@instantiate\"> matched 0, in all 28 load orders",
    );
    expect(md).not.toContain("xsd-invalid-value");
    expect(md).not.toContain('"findings"');
  });

  it("shows a passing re-check as its verdict line", () => {
    const md = renderTranscript([meta, use("t2", CHECK, { orders: "all", limit: 10 }), result("t2", report("pass", [lint], { unallowed: 0, info: 1 }))]);
    expect(md).toContain("patches check: PASS (0 unallowed, 1 info) in 28 load orders");
  });

  it("shows an Edit as a diff of the file it changed", () => {
    const md = renderTranscript([
      meta,
      use("t3", "Edit", { file_path: "x4-headhunter-swi-patch/patch/md/x.xml", old_string: "@name='Speeky']", new_string: "@name='Speaky']" }),
      result("t3", "The file was updated."),
    ]);
    expect(md).toContain("Edit `patch/md/x.xml`");
    expect(md).toContain("```diff\n- @name='Speeky']\n+ @name='Speaky']\n```");
  });

  it("keeps what Claude says, but not the skill text a Skill call loads", () => {
    const md = renderTranscript([
      meta,
      use("t4", "Skill", { skill: "x4-modkit:x4-diff-patch" }),
      result("t4", "Launching skill: x4-modkit:x4-diff-patch"),
      { type: "user", message: { content: [{ type: "text", text: "Base directory for this skill: x4-modkit/plugin/skills/x4-diff-patch\n\n# X4 diff patches" }] } },
      say("The only failing op is a typo."),
    ]);
    expect(md).toContain("The only failing op is a typo.");
    expect(md).not.toContain("Base directory for this skill");
  });

  it("shows only the lead of Claude's closing message, since the steps above already show what it reports", () => {
    const md = renderTranscript([
      meta,
      say("The only failing op is a typo.\n\nIt names the wrong cue."),
      use("t2", CHECK, { orders: "all" }),
      result("t2", report("pass", [], { unallowed: 0, info: 0 })),
      say("The patches now pass. One thing was broken and I fixed it.\n\n**What was broken:** a typo.\n\n**Fix:** renamed it."),
    ]);
    expect(md).toContain("The only failing op is a typo.\n\nIt names the wrong cue.");
    expect(md).toMatch(/The patches now pass\. One thing was broken and I fixed it\.\n\n_\(The rest of Claude's summary is trimmed\.\)_\n$/);
    expect(md).not.toContain("**What was broken:**");
  });

  it("qualifies the recorded repo's issue numbers, so GitHub doesn't link them to this repo's issues", () => {
    const md = renderTranscript([meta, say("That left the fix for #29 switched off (see #3).")]);
    expect(md).toContain("the fix for ecarlste/x4-headhunter-swi-patch#29 switched off (see ecarlste/x4-headhunter-swi-patch#3).");
  });

  it("folds reads, searches and skill loads into one line between the steps that matter", () => {
    const md = renderTranscript([
      meta,
      use("r1", "Read", { file_path: "x4-headhunter-swi-patch/docs/agents/building.md" }),
      result("r1", "1\t# Building"),
      use("s1", "ToolSearch", { query: "x4-modkit" }),
      result("s1", []),
      use("k1", "Skill", { skill: "x4-modkit:x4-diff-patch" }),
      result("k1", "Launching skill"),
      use("t1", CHECK, { orders: "all" }),
      result("t1", report("fail", [noMatch], { unallowed: 1, info: 0 })),
    ]);
    expect(md).toContain("_Read `docs/agents/building.md` · loaded the `x4-modkit:x4-diff-patch` skill_");
    expect(md).not.toContain("ToolSearch");
    expect(md).not.toContain("# Building");
    expect(md.indexOf("building.md")).toBeLessThan(md.indexOf("check_patches"));
  });

  it("shows get_merged_file as the path and selector it read, and how many nodes matched", () => {
    const md = renderTranscript([
      meta,
      use("g1", "mcp__plugin_x4-modkit_x4-modkit__get_merged_file", { gamePath: "md/x.xml", sel: "//cue[@name='Speaky']" }),
      result("g1", JSON.stringify({ gamePath: "md/x.xml", xml: '<cue name="Speaky" instantiate="true">\n  <conditions/>\n</cue>', matched: 1 })),
    ]);
    expect(md).toContain("get_merged_file");
    expect(md).toContain("`md/x.xml` `//cue[@name='Speaky']`");
    expect(md).toContain('1 match: `<cue name="Speaky" instantiate="true">`');
  });
});
