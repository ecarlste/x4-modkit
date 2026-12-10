// Records the README demo (#102): one headless Claude session that runs check_patches on Head Hunter's SWI patch,
// finds a diff selector that matches nothing, fixes it and checks again.
// Usage: npm run demo:record [-- --repo <path to x4-headhunter-swi-patch>] [--yes] [--dry-run]
//   --dry-run stops after the free preflight: worktree, install, planted selector, check_patches. No session.
//
// The session is a real model call on your credentials: it says so and asks before starting (--yes answers for you).
// It works in a throwaway worktree of the headhunter repo's origin/main, which depends on the published x4-modkit,
// plants the one broken selector there, and removes the worktree at the end. It never commits to that repo.
// The plugin is this repo's plugin/, which runs the published x4-mod-mcp it pins. The stream-json record, with local
// paths scrubbed, lands in docs/demo/check-patches.jsonl; npm run demo:render turns it into the README's transcript.

import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, createWriteStream, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { finished } from "node:stream/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import type { CheckReport } from "x4-modkit";
import { PINNED } from "../evals/pass-bar.ts";
import { askOnTerminal } from "../evals/run.ts";

const ROOT = resolve(import.meta.dirname, "../..");
export const RECORD = join(ROOT, "docs/demo/check-patches.jsonl");

/** The one selector the demo breaks: a cue name with a typo, in a diff of Head Hunter's MD. */
export const PLANT = {
  file: "patch/hh_swi_patch/extensions/chillheadhunter/md/headhuntermd.xml",
  from: `<replace sel="//cue[@name='Speaky']/@instantiate">`,
  to: `<replace sel="//cue[@name='Speeky']/@instantiate">`,
} as const;

export const PROMPT = "Check this mod's patches against SWI, fix anything that's broken, then check again.";

/** The first line of the record: what was recorded, for the renderer and for anyone reading the file. */
export type DemoMeta = {
  type: "demo-meta";
  recorded: string;
  repo: string;
  commit: string;
  x4modkit: string;
  plugin: string;
  model: string;
  plant: typeof PLANT;
  prompt: string;
};

const run = (cmd: string, args: string[], cwd: string) => {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed in ${cwd}:\n${r.stderr || r.stdout}`);
  return r.stdout.trim();
};

/** The headhunter checkout beside the main x4-modkit checkout (this script may run from a worktree of it). */
function defaultRepo(): string {
  const common = resolve(ROOT, run("git", ["rev-parse", "--git-common-dir"], ROOT));
  return resolve(dirname(common), "../x4-headhunter-swi-patch");
}

/**
 * Fails unless the planted selector is the only thing check_patches finds wrong, so no paid session is wasted.
 * Returns the install path, for scrubbing.
 */
async function preflight(worktree: string): Promise<string | undefined> {
  const entry = join(worktree, "node_modules/x4-modkit/dist/index.js");
  const { checkPatches, resolveConfig } = (await import(pathToFileURL(entry).href)) as Pick<
    typeof import("x4-modkit"),
    "checkPatches" | "resolveConfig"
  >;
  // x4-modkit 1.2.0 resolves a relative X4_MOD_PATH against process.cwd(), not `cwd`, so run from the worktree.
  const back = process.cwd();
  process.chdir(worktree);
  const report = await checkPatches({ cwd: worktree }).finally(() => process.chdir(back));
  const unallowed = report.findings.filter((f) => f.verdict === "unallowed");
  const planted = (f: CheckReport["findings"][number]) =>
    f.subject.kind === "op" && f.subject.outcome.kind === "no-match" && f.subject.outcome.sel.includes("Speeky");
  if (report.status !== "fail" || unallowed.length === 0 || !unallowed.every(planted)) {
    throw new Error(`Preflight: expected only the planted no-match, got status ${report.status}:\n${JSON.stringify(report.reason ?? unallowed, null, 2)}`);
  }
  return resolveConfig(worktree).keys.X4_PATH?.value.replace(/\/+$/, "");
}

type RecordLine = { type: string; subtype?: string; [key: string]: unknown };

/** The plugin's own entries in an init list: everything else is the recording account's setup. */
const isModkit = (entry: unknown) => /x4-modkit/.test(typeof entry === "string" ? entry : JSON.stringify(entry));

/**
 * The stream-json lines worth keeping: the conversation, an init line cut down to the model, CLI version and the
 * x4-modkit plugin, and the result's outcome. Everything else (the account's connectors and plugins, rate limits,
 * progress heartbeats, usage) is noise in a public file, or private.
 */
export function trimRecord(lines: RecordLine[]): RecordLine[] {
  const kept: RecordLine[] = [];
  for (const l of lines) {
    if (l.type === "assistant" || l.type === "user") kept.push(l);
    else if (l.type === "system" && l.subtype === "init") {
      const list = (key: string) => ((l[key] as unknown[] | undefined) ?? []).filter(isModkit);
      kept.push({
        type: "system",
        subtype: "init",
        model: l.model,
        claude_code_version: l.claude_code_version,
        plugins: list("plugins"),
        mcp_servers: list("mcp_servers"),
        tools: list("tools"),
      });
    } else if (l.type === "result") {
      kept.push({ type: "result", subtype: l.subtype, is_error: l.is_error, num_turns: l.num_turns, duration_ms: l.duration_ms, result: l.result });
    }
  }
  return kept;
}

/**
 * Replaces the machine's paths in the record with stable names, also in the dashed form Claude Code names its
 * project folders by (`-home-me-repo`).
 */
export function scrub(text: string, paths: { worktree: string; home: string; install?: string }): string {
  const dashed = (p: string) => p.replaceAll("/", "-");
  let out = text
    .replaceAll(paths.worktree, "x4-headhunter-swi-patch")
    .replaceAll(dashed(paths.worktree), "-x4-headhunter-swi-patch")
    .replaceAll(ROOT, "x4-modkit");
  if (paths.install) {
    out = out.replaceAll(paths.install, "<X4_PATH>");
    const drive = /^\/mnt\/([a-z])\/(.*)$/.exec(paths.install);
    if (drive) {
      const win = `${drive[1]!.toUpperCase()}:\\${drive[2]!.replaceAll("/", "\\")}`;
      out = out.replaceAll(win, "<X4_PATH>").replaceAll(win.replaceAll("\\", "\\\\"), "<X4_PATH>");
    }
  }
  return out.replaceAll(paths.home, "~").replaceAll(dashed(paths.home), "-~");
}

async function main() {
  const { values } = parseArgs({ options: { repo: { type: "string" }, yes: { type: "boolean", default: false }, "dry-run": { type: "boolean", default: false } } });
  const repo = resolve(values.repo ?? defaultRepo());
  const plugin = join(ROOT, "plugin");
  const pluginVersion = (JSON.parse(readFileSync(join(plugin, ".claude-plugin/plugin.json"), "utf8")) as { version: string }).version;

  process.stdout.write(
    values["dry-run"]
      ? `Dry run: the preflight only, in a throwaway worktree of ${repo}. No session.\n`
      : `This records one Claude session (claude -p, ${PINNED.model}) in a throwaway worktree of ${repo}: a real model call on your credentials.\n`,
  );
  if (!values.yes && !values["dry-run"] && !(await askOnTerminal("Start it?"))) return;

  run("git", ["fetch", "--quiet", "origin"], repo);
  const worktree = mkdtempSync(join(tmpdir(), "x4-headhunter-demo-"));
  run("git", ["worktree", "add", "--quiet", "--detach", worktree, "origin/main"], repo);
  try {
    const commit = run("git", ["rev-parse", "HEAD"], worktree);
    if (existsSync(join(repo, "x4.env"))) copyFileSync(join(repo, "x4.env"), join(worktree, "x4.env"));
    process.stdout.write("Installing the headhunter repo's dependencies (the published x4-modkit)...\n");
    run("npm", ["ci", "--silent", "--no-audit", "--no-fund"], worktree);
    const x4modkit = (JSON.parse(readFileSync(join(worktree, "node_modules/x4-modkit/package.json"), "utf8")) as { version: string })
      .version;

    const file = join(worktree, PLANT.file);
    const source = readFileSync(file, "utf8");
    if (source.split(PLANT.from).length !== 2) throw new Error(`Expected exactly one ${PLANT.from} in ${PLANT.file}`);
    writeFileSync(file, source.replace(PLANT.from, PLANT.to));
    process.stdout.write("Planted the selector; checking it is the only finding...\n");
    const install = await preflight(worktree);
    if (values["dry-run"]) {
      process.stdout.write("Preflight passed; --dry-run stops before the session.\n");
      return;
    }

    const meta: DemoMeta = {
      type: "demo-meta",
      recorded: new Date().toISOString().slice(0, 10),
      repo: "ecarlste/x4-headhunter-swi-patch",
      commit,
      x4modkit,
      plugin: pluginVersion,
      model: PINNED.model,
      plant: PLANT,
      prompt: PROMPT,
    };
    const raw = join(worktree, ".demo-record.jsonl");
    process.stdout.write("Running the session...\n");
    const code = await new Promise<number | null>((done, fail) => {
      const child = spawn(
        "claude",
        [
          "-p",
          PROMPT,
          "--output-format",
          "stream-json",
          "--verbose",
          "--model",
          PINNED.model,
          "--plugin-dir",
          plugin,
          // Project settings only, so the user's own plugins stay out of the session; trimRecord drops what still shows.
          "--setting-sources",
          "project",
          "--no-session-persistence",
          "--allowedTools",
          "mcp__plugin_x4-modkit_x4-modkit__*",
          "Read",
          "Edit",
          "Grep",
          "Glob",
          "--disallowedTools",
          "Bash",
          "WebFetch",
          "WebSearch",
          "Task",
        ],
        { cwd: worktree, stdio: ["ignore", "pipe", "inherit"] },
      );
      const sink = createWriteStream(raw);
      child.stdout.pipe(sink);
      child.on("error", fail);
      // Read the record only once the file has it all: the child's close can come before the stream's finish.
      child.on("close", (exit) => {
        finished(sink).then(() => done(exit), fail);
      });
    });
    if (code !== 0) throw new Error(`claude exited ${code}; the raw record is lost with the worktree`);

    const body = scrub(readFileSync(raw, "utf8"), { worktree, home: homedir(), install });
    const lines = [meta, ...trimRecord(body.trim().split("\n").map((l) => JSON.parse(l) as RecordLine))];
    writeFileSync(RECORD, `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`);
    process.stdout.write(`Saved ${RECORD}. Next: npm run demo:render\n`);
  } finally {
    spawnSync("git", ["worktree", "remove", "--force", worktree], { cwd: repo });
    rmSync(worktree, { recursive: true, force: true });
    spawnSync("git", ["worktree", "prune"], { cwd: repo });
  }
}

if (import.meta.main) await main();
