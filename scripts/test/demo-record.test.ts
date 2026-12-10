import { describe, expect, it } from "vitest";
import { scrub, trimRecord } from "../demo/record.ts";

describe("scrub", () => {
  const paths = { worktree: "/tmp/x4-headhunter-demo-AbC123", home: "/home/someone", install: "/mnt/e/Games/X4 Foundations" };

  it("names the worktree after the repo, in plain and dashed form", () => {
    const text = '{"cwd":"/tmp/x4-headhunter-demo-AbC123/patch","scratch":"/tmp/claude-1000/-tmp-x4-headhunter-demo-AbC123/s"}';
    expect(scrub(text, paths)).toBe('{"cwd":"x4-headhunter-swi-patch/patch","scratch":"/tmp/claude-1000/-x4-headhunter-swi-patch/s"}');
  });

  it("hides the install path, also as the Windows path WSL maps it to, escaped in JSON", () => {
    const text = String.raw`a /mnt/e/Games/X4 Foundations/x b E:\\Games\\X4 Foundations\\x`;
    expect(scrub(text, paths)).toBe(String.raw`a <X4_PATH>/x b <X4_PATH>\\x`);
  });

  it("shortens the home folder, also in a dashed project-folder name", () => {
    expect(scrub("/home/someone/.claude/projects/-home-someone-repo", paths)).toBe("~/.claude/projects/-~-repo");
  });
});

describe("trimRecord", () => {
  it("keeps the conversation and drops progress, rate limits and other system events", () => {
    const kept = trimRecord([
      { type: "assistant", message: { content: [] } },
      { type: "tool_progress", elapsed_time_seconds: 30 },
      { type: "rate_limit_event", rate_limit_info: { utilization: 0.02 } },
      { type: "system", subtype: "task_summary", detail: "x" },
      { type: "user", message: { content: [] } },
    ]);
    expect(kept.map((l) => l.type)).toEqual(["assistant", "user"]);
  });

  it("cuts the init line down to the model, the CLI version and the x4-modkit plugin, leaving the account's connectors out", () => {
    const [init] = trimRecord([
      {
        type: "system",
        subtype: "init",
        model: "claude-opus-5-5",
        claude_code_version: "2.1.322",
        cwd: "x4-headhunter-swi-patch",
        tools: ["Read", "mcp__plugin_x4-modkit_x4-modkit__check_patches", "mcp__claude_ai_Trello__trelloSearch"],
        mcp_servers: [
          { name: "plugin:x4-modkit:x4-modkit", status: "pending" },
          { name: "claude.ai Trello", status: "connected" },
        ],
        plugins: [{ name: "x4-modkit", version: "1.2.0" }, { name: "cc-plugin-telemetry" }],
        memory_paths: { auto: "~/.claude/projects/x/memory/" },
      },
    ]);
    expect(init).toEqual({
      type: "system",
      subtype: "init",
      model: "claude-opus-5-5",
      claude_code_version: "2.1.322",
      tools: ["mcp__plugin_x4-modkit_x4-modkit__check_patches"],
      mcp_servers: [{ name: "plugin:x4-modkit:x4-modkit", status: "pending" }],
      plugins: [{ name: "x4-modkit", version: "1.2.0" }],
    });
  });

  it("keeps the result's outcome, not its usage", () => {
    const [result] = trimRecord([
      { type: "result", subtype: "success", is_error: false, num_turns: 10, duration_ms: 402301, result: "Done.", usage: { input_tokens: 12 }, total_cost_usd: 0.6 },
    ]);
    expect(result).toEqual({ type: "result", subtype: "success", is_error: false, num_turns: 10, duration_ms: 402301, result: "Done." });
  });
});
