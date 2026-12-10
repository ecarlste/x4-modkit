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
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import type { CheckReport } from "x4-modkit";
import { PINNED } from "../evals/pass-bar.ts";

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

async function confirm(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) {
    process.stdout.write("No terminal to confirm on: pass --yes to start without asking.\n");
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await rl.question(`${question} [y/N] `)).trim());
  } finally {
    rl.close();
  }
}

/** Fails unless the planted selector is the only thing check_patches finds wrong, so no paid session is wasted. */
async function preflight(worktree: string) {
  const entry = join(worktree, "node_modules/x4-modkit/dist/index.js");
  const { checkPatches } = (await import(pathToFileURL(entry).href)) as { checkPatches: (o: { cwd: string }) => Promise<CheckReport> };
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

function installPath(worktree: string): string | undefined {
  for (const file of [join(worktree, "x4.env"), join(homedir(), ".config/x4-modkit/x4.env")]) {
    if (!existsSync(file)) continue;
    const m = /^X4_PATH=(.+)$/m.exec(readFileSync(file, "utf8"));
    if (m) return m[1]!.trim().replace(/\/+$/, "");
  }
  return process.env.X4_PATH;
}

async function main() {
  const { values } = parseArgs({ options: { repo: { type: "string" }, yes: { type: "boolean", default: false }, "dry-run": { type: "boolean", default: false } } });
  const repo = resolve(values.repo ?? defaultRepo());
  const plugin = join(ROOT, "plugin");
  const pluginVersion = (JSON.parse(readFileSync(join(plugin, ".claude-plugin/plugin.json"), "utf8")) as { version: string }).version;

  process.stdout.write(
    `This records one Claude session (claude -p, ${PINNED.model}) in a throwaway worktree of ${repo}: a real model call on your credentials.\n`,
  );
  if (!values.yes && !values["dry-run"] && !(await confirm("Start it?"))) return;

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
    await preflight(worktree);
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
          // Project settings only: the user's own plugins and settings stay out of the recording.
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
      child.stdout.pipe(createWriteStream(raw));
      child.on("error", fail);
      child.on("close", done);
    });
    if (code !== 0) throw new Error(`claude exited ${code}; the raw record is lost with the worktree`);

    const body = scrub(readFileSync(raw, "utf8"), { worktree, home: homedir(), install: installPath(worktree) });
    writeFileSync(RECORD, `${JSON.stringify(meta)}\n${body}`);
    process.stdout.write(`Saved ${RECORD}. Next: npm run demo:render\n`);
  } finally {
    spawnSync("git", ["worktree", "remove", "--force", worktree], { cwd: repo });
    rmSync(worktree, { recursive: true, force: true });
    spawnSync("git", ["worktree", "prune"], { cwd: repo });
  }
}

if (import.meta.main) await main();
