// Turns the demo record (docs/demo/check-patches.jsonl, from npm run demo:record) into the README's short transcript.
// Usage: npm run demo:render

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CheckReport } from "x4-modkit";
import { RECORD, type DemoMeta } from "./record.ts";

type Line = { type: string; [key: string]: unknown };

/** The record's lines, parsed, as Markdown: the prompt, then each step that matters, with the noise folded away. */
export function renderTranscript(lines: unknown[]): string {
  const records = lines as Line[];
  const meta = records.find((l) => l.type === "demo-meta") as DemoMeta | undefined;
  if (!meta) throw new Error("The record has no demo-meta line: record it with npm run demo:record");
  const short = meta.commit.slice(0, 7);
  const out = [
    `> ${meta.prompt}`,
    "",
    `<sub>Claude Code (${meta.model}) with the x4-modkit plugin ${meta.plugin}, in ` +
      `[${meta.repo}@${short}](https://github.com/${meta.repo}/tree/${meta.commit}), which depends on the published ` +
      `x4-modkit ${meta.x4modkit}. One selector was broken on purpose before the session. Recorded ${meta.recorded}.</sub>`,
  ];

  const closing = closingText(records);
  const uses = new Map<string, { name: string; input: Record<string, unknown> }>();
  let folded: string[] = [];
  const emit = (lines: string[]) => {
    if (folded.length > 0) out.push("", `_${folded.join(" · ")}_`);
    folded = [];
    out.push("", ...lines);
  };
  for (const l of records) {
    // Only Claude's own text: a user-side text block is what a Skill call loaded, not part of the conversation.
    if (l.type !== "assistant" && l.type !== "user") continue;
    for (const block of (l.message as { content: Block[] }).content) {
      if (block.type === "text" && l.type === "assistant") {
        // The session's #n are the recorded repo's issues; bare, GitHub would link them to this repo's.
        const text = (block as { text: string }).text.trim().replace(/(^|[^\w/#])#(\d+)\b/g, `$1${meta.repo}#$2`);
        // The closing summary repeats the steps above it: its lead says how it ended.
        if (block === closing && text.includes("\n\n")) emit([text.split("\n\n")[0]!, "", "_(The rest of Claude's summary is trimmed.)_"]);
        else emit([text]);
      } else if (block.type === "tool_use") {
        const { id, name, input } = block as Extract<Block, { type: "tool_use" }>;
        uses.set(id, { name, input });
      } else if (block.type === "tool_result") {
        const { tool_use_id, content } = block as Extract<Block, { type: "tool_result" }>;
        const used = uses.get(tool_use_id);
        if (!used) continue;
        const shown = step(used.name, used.input, resultText(content));
        if (shown) emit(shown);
        else {
          const label = fold(used.name, used.input);
          if (label) folded.push(folded.length === 0 ? label[0]!.toUpperCase() + label.slice(1) : label);
        }
      }
    }
  }
  if (folded.length > 0) emit([]);
  return `${out.join("\n").trimEnd()}\n`;
}

/** Claude's last text block, when no tool call follows it: its closing summary. */
function closingText(records: Line[]): Block | undefined {
  let last: Block | undefined;
  for (const l of records) {
    if (l.type !== "assistant") continue;
    for (const block of (l.message as { content: Block[] }).content) {
      if (block.type === "text") last = block;
      else if (block.type === "tool_use") last = undefined;
    }
  }
  return last;
}

/** A path in the headhunter worktree, relative to it. */
const rel = (path: unknown) => String(path).replace(/^x4-headhunter-swi-patch\//, "");

/** A lookup folded into one italic line, or undefined to drop it (tool discovery). */
function fold(name: string, input: Record<string, unknown>): string | undefined {
  if (name === "ToolSearch") return undefined;
  if (name === "Read") return `read \`${rel(input.file_path)}\``;
  if (name === "Grep" || name === "Glob") return `searched for \`${String(input.pattern)}\``;
  if (name === "Skill") return `loaded the \`${String(input.skill)}\` skill`;
  return `called \`${modkitTool(name) ?? name}\``;
}

type Block =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool_use_id: string; content: unknown }
  | { type: string };

const resultText = (content: unknown): string =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.map((c: { text?: string }) => c.text ?? "").join("")
      : "";

/** The x4-modkit MCP tool a tool name calls, or undefined for any other tool. */
const modkitTool = (name: string) => /^mcp__.*x4-modkit__(.+)$/.exec(name)?.[1];

/** A step the transcript shows, as Markdown lines, or undefined for one it folds. */
function step(name: string, input: Record<string, unknown>, result: string): string[] | undefined {
  const tool = modkitTool(name);
  if (tool === "check_patches") return [`**● ${tool}** \`${JSON.stringify(input)}\``, "", "```text", ...checkSummary(result), "```"];
  if (tool === "get_merged_file") {
    const read = JSON.parse(result) as { xml: string; matched?: number };
    const first = read.xml.split("\n")[0]!.trim();
    const n = read.matched ?? 1;
    return [`**● ${tool}** \`${String(input.gamePath)}\` \`${String(input.sel ?? "")}\``, "", `→ ${n} match${n === 1 ? "" : "es"}: \`${first}\``];
  }
  if (name === "Edit") {
    const diff = (prefix: string, text: unknown) => String(text).split("\n").map((line) => `${prefix} ${line}`);
    return [`**● Edit \`${rel(input.file_path)}\`**`, "", "```diff", ...diff("-", input.old_string), ...diff("+", input.new_string), "```"];
  }
  return undefined;
}

/** A check report as its verdict line and one line per unallowed finding, with its load orders counted, not listed. */
function checkSummary(result: string): string[] {
  const report = JSON.parse(result) as CheckReport;
  const total = report.runs.length;
  const lines = [
    `${report.check} check: ${report.status.toUpperCase()} (${report.counts.unallowed} unallowed, ${report.counts.info} info) in ${total} load orders`,
  ];
  for (const f of report.findings) {
    if (f.verdict !== "unallowed") continue;
    const o = f.subject.kind === "op" ? f.subject.outcome : undefined;
    const where = f.runs.length === total ? `in all ${total} load orders` : `in ${f.runs.length} of ${total} load orders`;
    lines.push(
      o
        ? `unallowed ${o.kind}: ${o.at.layer} ${o.at.gamePath}${o.at.line ? `:${o.at.line}` : ""} <${o.op} sel="${o.sel}">` +
            `${o.matched === undefined ? "" : ` matched ${o.matched}`}, ${where}`
        : `unallowed ${f.subject.kind}, ${where}`,
    );
  }
  return lines;
}

const README_START = "<!-- demo:start (npm run demo:render writes this block) -->";
const README_END = "<!-- demo:end -->";

/** Replaces the README's demo block with the transcript. */
export function withTranscript(readme: string, transcript: string): string {
  const start = readme.indexOf(README_START);
  const end = readme.indexOf(README_END);
  if (start < 0 || end < start) throw new Error(`README.md has no ${README_START} ... ${README_END} block`);
  return `${readme.slice(0, start + README_START.length)}\n\n${transcript}\n${readme.slice(end)}`;
}

function main() {
  const lines = readFileSync(RECORD, "utf8").trim().split("\n").map((line) => JSON.parse(line) as unknown);
  const readmePath = join(import.meta.dirname, "../../README.md");
  writeFileSync(readmePath, withTranscript(readFileSync(readmePath, "utf8"), renderTranscript(lines)));
  process.stdout.write(`Wrote the transcript into ${readmePath}\n`);
}

if (import.meta.main) main();
