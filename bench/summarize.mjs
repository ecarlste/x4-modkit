#!/usr/bin/env node
// Turns a bench run's folder into a Markdown summary to paste into a ticket, and saves it as summary.md.
//
//   node summarize.mjs <results-folder>                     one run: mean, SD, min, max, failures, per-file test times
//   node summarize.mjs <results-folder> --against <before>  a rung: before and after side by side, with the change
//
// Reads results.csv (workflow,run,ms,exit), context.json and vitest/<run>.json, as bench.ps1 and bench.sh write them.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function load(dir) {
  const rows = readFileSync(join(dir, "results.csv"), "utf8")
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .slice(1)
    .filter(Boolean)
    .map((line) => {
      const [exit, ms, run, ...name] = line.split(",").reverse();
      return { workflow: name.reverse().join(","), run: Number(run), ms: Number(ms), exit: Number(exit) };
    });
  const byWorkflow = new Map();
  for (const row of rows) {
    if (!byWorkflow.has(row.workflow)) byWorkflow.set(row.workflow, []);
    byWorkflow.get(row.workflow).push(row);
  }
  const contextPath = join(dir, "context.json");
  const context = existsSync(contextPath) ? JSON.parse(readFileSync(contextPath, "utf8").replace(/^﻿/, "")) : {};
  return { dir, byWorkflow, context, files: perFile(dir, context.repo) };
}

function stats(rows) {
  const xs = rows.map((r) => r.ms / 1000);
  const n = xs.length;
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1)) : NaN;
  return { n, mean, sd, min: Math.min(...xs), max: Math.max(...xs), failed: rows.filter((r) => r.exit !== 0).length };
}

/** Mean seconds per test file over every Vitest JSON report in the folder. */
function perFile(dir, repo) {
  const vitest = join(dir, "vitest");
  if (!existsSync(vitest)) return [];
  const times = new Map();
  const reports = readdirSync(vitest).filter((f) => f.endsWith(".json"));
  for (const f of reports) {
    let report;
    try {
      report = JSON.parse(readFileSync(join(vitest, f), "utf8"));
    } catch {
      continue;
    }
    for (const t of report.testResults ?? []) {
      let name = t.name.replace(/\\/g, "/");
      const root = repo?.replace(/\\/g, "/");
      if (root && name.toLowerCase().startsWith(root.toLowerCase() + "/")) name = name.slice(root.length + 1);
      if (!times.has(name)) times.set(name, { xs: [], failed: 0 });
      times.get(name).xs.push((t.endTime - t.startTime) / 1000);
      if (t.status !== "passed") times.get(name).failed++;
    }
  }
  return [...times]
    .map(([name, { xs, failed }]) => ({ name, mean: xs.reduce((a, b) => a + b, 0) / xs.length, n: xs.length, failed }))
    .sort((a, b) => b.mean - a.mean);
}

const s = (x) => (Number.isNaN(x) ? "–" : x >= 10 ? x.toFixed(1) : x >= 1 ? x.toFixed(2) : x.toFixed(3));

function contextLines(c) {
  if (!c.platform) return [];
  const d = c.drives ?? {};
  const drive = (x) => (x ? `${x.drive ?? ""}${x.fs ? ` (${x.fs})` : ""}${x.devDrive && /trusted|is a dev drive/i.test(x.devDrive) ? ", Dev Drive" : ""}` : "–");
  const t = c.tools ?? {};
  return [
    `- **Run:** ${c.label || "(no label)"}, ${c.date}, ${c.platform}${c.windows ? ` ${c.windows}` : ""}${c.kernel ? ` ${c.kernel}` : ""}`,
    `- **Clone:** \`${c.repo}\` at \`${String(c.commit).slice(0, 7)}\` on \`${c.branch}\`, ${c.worktrees} worktree(s)`,
    c.cpu ? `- **Machine:** ${c.cpu}; memory ${String(c.memory).split(/\r?\n/).join(", ")}` : null,
    c.powerPlan ? `- **Power plan:** ${String(c.powerPlan).replace(/^.*?:\s*/, "")}` : null,
    c.defender ? `- **Defender:** ${String(c.defender).split(/\r?\n/).filter(Boolean).join("; ").replace(/\s+:\s+/g, ": ")}` : null,
    `- **Drives:** clone ${drive(d.repo)}, TEMP ${drive(d.temp)}, npm cache ${drive(d.npmCache)}${d.compileCache ? `, compile cache ${drive(d.compileCache)}` : ""}`,
    `- **Tools:** Node ${t.node}, npm ${t.npm}, ${t.git}${t.gh ? `, ${String(t.gh).split(/\r?\n/)[0]}` : ""}`,
    `- **Runs:** ${c.runs?.runs} each, ${c.runs?.slowRuns} for the suite and npm ci, ${c.runs?.warmup} untimed warm-up`,
  ].filter(Boolean);
}

function single(run) {
  const out = ["| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |", "|---|---:|---:|---:|---:|---:|---:|"];
  for (const [workflow, rows] of run.byWorkflow) {
    const st = stats(rows);
    out.push(`| ${workflow} | ${st.n} | ${s(st.mean)} | ${s(st.sd)} | ${s(st.min)} | ${s(st.max)} | ${st.failed || ""} |`);
  }
  return out;
}

function compare(before, after) {
  const out = [
    "| Workflow | Before (s) | After (s) | Change |",
    "|---|---:|---:|---:|",
  ];
  const names = [...new Set([...before.byWorkflow.keys(), ...after.byWorkflow.keys()])];
  for (const name of names) {
    const b = before.byWorkflow.has(name) ? stats(before.byWorkflow.get(name)) : null;
    const a = after.byWorkflow.has(name) ? stats(after.byWorkflow.get(name)) : null;
    const cell = (x) => (x ? `${s(x.mean)} ± ${s(x.sd)}${x.failed ? ` (${x.failed} failed)` : ""}` : "–");
    let change = "–";
    if (a && b) {
      const pct = ((a.mean - b.mean) / b.mean) * 100;
      const noise = Math.abs(a.mean - b.mean) < (b.sd || 0) + (a.sd || 0);
      change = `${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%${noise ? " (within noise)" : ""}`;
    }
    out.push(`| ${name} | ${cell(b)} | ${cell(a)} | ${change} |`);
  }
  return out;
}

function fileTable(files, top) {
  if (!files.length) return [];
  const rows = (list) => list.map((f) => `| \`${f.name}\` | ${s(f.mean)} |${f.failed ? ` ${f.failed} |` : " |"}`);
  const head = ["| Test file | Mean (s) | Not passed |", "|---|---:|---:|"];
  return [
    "",
    `### The ${Math.min(top, files.length)} slowest test files`,
    "",
    ...head,
    ...rows(files.slice(0, top)),
    "",
    `<details><summary>All ${files.length} test files</summary>`,
    "",
    ...head,
    ...rows(files),
    "",
    "</details>",
  ];
}

const args = process.argv.slice(2);
const againstAt = args.indexOf("--against");
const dir = args[0];
if (!dir || againstAt === 0) {
  console.error("usage: node summarize.mjs <results-folder> [--against <before-folder>]");
  process.exit(2);
}
const after = load(dir);
const lines = [];
if (againstAt > 0) {
  const before = load(args[againstAt + 1]);
  lines.push(`## Bench: ${before.context.label || before.dir} → ${after.context.label || after.dir}`, "");
  lines.push("Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.", "");
  lines.push(...compare(before, after), "", "**Before**", "", ...contextLines(before.context), "", "**After**", "", ...contextLines(after.context));
  lines.push(...fileTable(after.files, 10));
} else {
  lines.push(`## Bench: ${after.context.label || after.dir}`, "", ...contextLines(after.context), "", ...single(after), ...fileTable(after.files, 10));
}
const md = lines.join("\n") + "\n";
writeFileSync(join(dir, againstAt > 0 ? "compare.md" : "summary.md"), md);
process.stdout.write(md);
