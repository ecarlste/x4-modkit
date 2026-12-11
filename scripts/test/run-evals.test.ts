import { existsSync } from "node:fs";
import { mkdir, mkdtempDisposable, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { describe, expect, test } from "vitest";
import type { EvalReport } from "../evals/pass-bar.ts";
import { evalArgs, parseRunArgs, runEvals, selectCases, TMPDIR_MAX_BYTES, UsageError, type CaseInfo, type RunPlan } from "../evals/run.ts";

const fixture = join(import.meta.dirname, "fixtures/aggregate-result.json");
const SUITES = ["game-test-runner", "x4-aiscripts"];

describe("the command line", () => {
  test("names what to run: a suite, --case, --tag or --all", () => {
    expect(() => parseRunArgs([], SUITES)).toThrow(
      new UsageError("Name what to run: a suite (game-test-runner, x4-aiscripts), --case <name>, --tag <tag>, or --all for every suite."),
    );
    expect(parseRunArgs(["x4-aiscripts"], SUITES).suites).toEqual(["x4-aiscripts"]);
    expect(parseRunArgs(["--case", "passing-run"], SUITES).caseGlob).toBe("passing-run");
    expect(parseRunArgs(["--tag", "rule:x4-aiscripts/narrow-first"], SUITES).tags).toEqual(["rule:x4-aiscripts/narrow-first"]);
    expect(parseRunArgs(["--all"], SUITES).all).toBe(true);
  });

  test("defaults to one run, one session at a time, the pinned models and a $10 ceiling", () => {
    expect(parseRunArgs(["x4-aiscripts"], SUITES)).toEqual({
      suites: ["x4-aiscripts"],
      all: false,
      tags: [],
      runs: 1,
      concurrency: 1,
      model: "claude-opus-5-5",
      judgeModel: "claude-haiku-5-5",
      maxCostUsd: "10",
      keepTemp: false,
      yes: false,
      freshBaseline: false,
    });
  });

  test("takes the PR summary's size, another model and --yes when asked", () => {
    expect(parseRunArgs(["x4-aiscripts", "--runs", "3", "-j", "2", "--model", "claude-sonnet-5-5", "-y"], SUITES)).toMatchObject({
      runs: 3,
      concurrency: 2,
      model: "claude-sonnet-5-5",
      yes: true,
    });
  });

  test("refuses an unknown suite, naming the real ones", () => {
    expect(() => parseRunArgs(["x4-aiscript"], SUITES)).toThrow("No suite x4-aiscript. The suites are: game-test-runner, x4-aiscripts.");
  });

  test("refuses --all beside another selection, and a suite beside --tag, which the CLI would OR", () => {
    expect(() => parseRunArgs(["--all", "x4-aiscripts"], SUITES)).toThrow(UsageError);
    expect(() => parseRunArgs(["--all", "--case", "x"], SUITES)).toThrow(UsageError);
    expect(() => parseRunArgs(["x4-aiscripts", "--tag", "source:x"], SUITES)).toThrow(/can't be combined/);
  });

  test("refuses an option it doesn't know and a run count that isn't a whole number", () => {
    expect(() => parseRunArgs(["x4-aiscripts", "--ablation", "none"], SUITES)).toThrow(UsageError);
    expect(() => parseRunArgs(["x4-aiscripts", "--runs", "0"], SUITES)).toThrow("--runs takes a whole number of 1 or more, not 0.");
  });
});

describe("selecting cases", () => {
  const cases: CaseInfo[] = [
    { name: "passing-run", suite: "game-test-runner", dir: "g/p", tags: ["source:a", "suite:game-test-runner"] },
    { name: "passing-explain", suite: "game-test-runner", dir: "g/e", tags: ["source:a", "suite:game-test-runner"] },
    { name: "narrow-first", suite: "x4-aiscripts", dir: "x/n", tags: ["rule:x4-aiscripts/narrow-first", "suite:x4-aiscripts"] },
  ];
  const names = (args: string[]) => selectCases(cases, parseRunArgs(args, SUITES)).map((c) => c.name);

  test("matches the CLI's filters: a suite's tag, a */? glob over the name, any one tag", () => {
    expect(names(["game-test-runner"])).toEqual(["passing-run", "passing-explain"]);
    expect(names(["game-test-runner", "--case", "*-run"])).toEqual(["passing-run"]);
    expect(names(["--case", "passing-???"])).toEqual(["passing-run"]);
    expect(names(["--tag", "rule:x4-aiscripts/narrow-first"])).toEqual(["narrow-first"]);
    expect(names(["--all"])).toHaveLength(3);
  });
});

describe("the CLI's arguments", () => {
  const plan = (args: string[]): RunPlan => parseRunArgs(args, SUITES);

  test("cap the cost, keep the report local, pin both models, set the run's size, and let cases build their workspace, read git, call the runner through npx and write files", () => {
    expect(evalArgs(plan(["x4-aiscripts", "game-test-runner"]), "with-without", "evals/results/x")).toEqual([
      "plugin",
      "eval",
      ".",
      "--eval-dir",
      "evals",
      "--trust-plugin",
      "--no-publish",
      "--threshold",
      "0",
      "--scaffold",
      "--allow-tools",
      "Bash(git:*)",
      "Bash(npx:*)",
      "Write",
      "Edit",
      "--output-dir",
      "evals/results/x",
      "--ablation",
      "with-without",
      "--runs",
      "1",
      "--concurrency",
      "1",
      "--max-cost-usd",
      "10",
      "--model",
      "claude-opus-5-5",
      "--judge-model",
      "claude-haiku-5-5",
      "--tag",
      "suite:x4-aiscripts",
      "--tag",
      "suite:game-test-runner",
    ]);
  });

  test("pass a case, tags and the caller's own ceiling through; --all adds no filter", () => {
    expect(evalArgs(plan(["x4-aiscripts", "--case", "narrow-*", "--max-cost-usd", "2"]), "none", "o").slice(-10)).toEqual([
      "--max-cost-usd",
      "2",
      "--model",
      "claude-opus-5-5",
      "--judge-model",
      "claude-haiku-5-5",
      "--case",
      "narrow-*",
      "--tag",
      "suite:x4-aiscripts",
    ]);
    expect(evalArgs(plan(["--all"]), "with-without", "o").at(-1)).toBe("claude-haiku-5-5");
  });
});

describe("a paid eval run", () => {
  /** A repo root holding `evals/demo/<name>/prompt.md` for each name. */
  async function repo(dir: string, names = ["a", "b"]): Promise<string> {
    for (const name of names) {
      await mkdir(join(dir, "evals/demo", name), { recursive: true });
      await writeFile(join(dir, "evals/demo", name, "prompt.md"), `---\nname: ${name}\ntags: ["source:x4-modkit#171", "suite:demo"]\n---\n\nDo ${name}.\n`);
    }
    return dir;
  }

  /**
   * A stand-in for `claude`: answers `--version`, logs its eval arguments to `calls.jsonl` beside itself, and writes a
   * report scoring 1 with the plugin and 0 without for each named case, at the requested runs and ablation. Exits `code`.
   */
  async function fakeClaude(dir: string, { names = ["a", "b"], code = 0, version = "2.1.322" } = {}): Promise<string[]> {
    const path = join(dir, "claude.mjs");
    await writeFile(
      path,
      `import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
if (args.includes("--version")) { console.log(${JSON.stringify(`${version} (Claude Code)`)}); process.exit(0); }
appendFileSync(${JSON.stringify(join(dir, "calls.jsonl"))}, JSON.stringify(args) + "\\n");
const opt = (f) => args[args.indexOf(f) + 1];
const runs = Number(opt("--runs"));
const run = (score) => ({ score, passed: score === 1, error: null });
const both = opt("--ablation") === "with-without";
const report = {
  schemaVersion: 1, claudeVersion: ${JSON.stringify(version)}, startedAt: new Date().toISOString(), partial: false,
  suite: { ablation: opt("--ablation"), modelOverride: opt("--model"), judgeModel: opt("--judge-model") },
  cases: ${JSON.stringify(names)}.map((name) => ({
    name, dir: "evals/demo/" + name,
    arms: { with: Array(runs).fill(run(1)), ...(both && { without: Array(runs).fill(run(0)) }) },
    aggregates: { score: 1, ...(both && { scoreWithout: 0, delta: 1 }) },
  })),
};
const out = opt("--output-dir");
mkdirSync(out, { recursive: true });
writeFileSync(out + "/aggregate-result.json", JSON.stringify(report));
process.exit(${code});`,
    );
    return [process.execPath, path];
  }

  const calls = async (dir: string): Promise<string[][]> =>
    (await readFile(join(dir, "calls.jsonl"), "utf8").catch(() => "")).split("\n").filter(Boolean).map((l) => JSON.parse(l) as string[]);

  type Run = { code: number; log: string; out: string; asked: string[] };
  async function run(dir: string, args: string[], { stamp = "2026-12-10T10-00-00Z", answer = true, claude }: { stamp?: string; answer?: boolean; claude?: string[] } = {}): Promise<Run> {
    const out = join(dir, "evals/results", stamp);
    const lines: string[] = [];
    const asked: string[] = [];
    const code = await runEvals({
      claude: claude ?? (await fakeClaude(dir)),
      args,
      root: dir,
      outputDir: out,
      log: (text) => lines.push(text),
      confirm: async (q) => (asked.push(q), answer),
    });
    return { code, log: lines.join("\n"), out, asked };
  }

  test("prints the session count and asks first; a no starts nothing", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
    await repo(dir.path);
    const { code, log, asked } = await run(dir.path, ["demo"], { answer: false });
    expect(log).toContain("2 cases × 1 run × 2 arms = 4 agent sessions on claude-opus-5-5, 1 at a time");
    expect(asked).toEqual(["Start 4 paid sessions?"]);
    expect(code).toBe(2);
    expect(await calls(dir.path)).toEqual([]);
  });

  test("--yes starts without asking", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
    await repo(dir.path);
    const { asked } = await run(dir.path, ["demo", "--yes"]);
    expect(asked).toEqual([]);
    expect(await calls(dir.path)).toHaveLength(1);
  });

  test("a command line it can't run, or a selection matching no case, starts nothing", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
    await repo(dir.path);
    expect(await run(dir.path, [])).toMatchObject({ code: 2, log: expect.stringContaining("Name what to run") });
    expect(await run(dir.path, ["--case", "zzz"])).toMatchObject({ code: 2, log: "No eval case matches that selection." });
    expect(await calls(dir.path)).toEqual([]);
  });

  test("exits 1 when a suite misses the bar though the CLI exited 0, and saves the summary beside the report", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
    await repo(dir.path);
    const out = join(dir.path, "results");
    const claude = join(dir.path, "claude.mjs");
    await writeFile(
      claude,
      `import { copyFileSync, mkdirSync } from "node:fs";
if (process.argv.includes("--version")) { console.log("2.1.322"); process.exit(0); }
const out = process.argv[process.argv.indexOf("--output-dir") + 1];
mkdirSync(out, { recursive: true });
copyFileSync(${JSON.stringify(fixture)}, out + "/aggregate-result.json");`,
    );
    const code = await runEvals({ claude: [process.execPath, claude], args: ["demo", "-y"], root: dir.path, outputDir: out, log: () => {}, confirm: async () => true });
    expect(code).toBe(1);
    expect(await readFile(join(out, "summary.md"), "utf8")).toContain("| x4-aiscripts |");
  });

  test("a 1-run summary says it isn't pasteable", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
    await repo(dir.path);
    const { code, out } = await run(dir.path, ["demo"]);
    expect(code).toBe(0);
    expect(await readFile(join(out, "summary.md"), "utf8")).toMatch(/^\*\*Indicative, not pasteable:\*\* 1 run per case/);
  });

  describe("reusing a baseline", () => {
    test("a second run of unchanged cases reuses the first one's without-plugin runs and runs only the with-plugin arm", async () => {
      await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
      await repo(dir.path);
      await run(dir.path, ["demo", "--runs", "3"], { stamp: "2026-12-09T10-00-00Z" });
      const second = await run(dir.path, ["demo", "--runs", "3"]);
      expect(second.log).toContain("Baseline: reusing earlier without-plugin runs for every case");
      expect(second.log).toContain("2 cases × 3 runs × 1 arm = 6 agent sessions");
      expect((await calls(dir.path)).map((a) => a[a.indexOf("--ablation") + 1])).toEqual(["with-without", "none"]);
      const report = JSON.parse(await readFile(join(second.out, "aggregate-result.json"), "utf8")) as EvalReport;
      expect(report.cases.map((c) => [c.arms.without?.length, c.aggregates.scoreWithout, c.aggregates.delta])).toEqual([
        [3, 0, 1],
        [3, 0, 1],
      ]);
      expect(Object.keys(report.reusedBaselines ?? {})).toEqual(["a", "b"]);
      const text = await readFile(join(second.out, "summary.md"), "utf8");
      expect(text).toContain("Without-plugin baseline reused for 2 of 2 cases");
      expect(text).not.toContain("not pasteable");
      expect(second.code).toBe(0);
    });

    test("a reused baseline is passed on: a third run reuses it again, dated from when it ran", async () => {
      await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
      await repo(dir.path);
      await run(dir.path, ["demo"], { stamp: "2026-12-08T10-00-00Z" });
      const first = JSON.parse(await readFile(join(dir.path, "evals/results/2026-12-08T10-00-00Z/aggregate-result.json"), "utf8")) as EvalReport;
      await run(dir.path, ["demo"], { stamp: "2026-12-09T10-00-00Z" });
      const third = await run(dir.path, ["demo"]);
      const report = JSON.parse(await readFile(join(third.out, "aggregate-result.json"), "utf8")) as EvalReport;
      expect(report.reusedBaselines).toEqual({ a: first.startedAt, b: first.startedAt });
    });

    test("isn't reused once a case's files, the mocks, the CLI, a model or the run count no longer match", async () => {
      await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
      await repo(dir.path);
      await run(dir.path, ["demo"], { stamp: "2026-12-09T10-00-00Z" });
      const both = "so both arms run";
      expect((await run(dir.path, ["demo", "--runs", "2"], { answer: false })).log).toContain(both);
      expect((await run(dir.path, ["demo", "--model", "claude-sonnet-5-5"], { answer: false })).log).toContain(both);
      expect((await run(dir.path, ["demo", "--judge-model", "claude-sonnet-5-5"], { answer: false })).log).toContain(both);
      expect((await run(dir.path, ["demo"], { answer: false, claude: await fakeClaude(dir.path, { version: "2.1.400" }) })).log).toContain(both);
      await mkdir(join(dir.path, "evals/mocks"), { recursive: true });
      await writeFile(join(dir.path, "evals/mocks/tool.md"), "changed");
      expect((await run(dir.path, ["demo"], { answer: false })).log).toContain(both);
    });

    test("when only some cases have one, both arms run for all, and the log names the ones without", async () => {
      await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
      await repo(dir.path);
      await run(dir.path, ["demo"], { stamp: "2026-12-09T10-00-00Z" });
      await writeFile(join(dir.path, "evals/demo/b/prompt.md"), `---\nname: b\ntags: ["source:x4-modkit#171", "suite:demo"]\n---\n\nDo b, better.\n`);
      const { log } = await run(dir.path, ["demo"], { answer: false });
      expect(log).toContain("Baseline: 1 of 2 cases have one to reuse, but not b, so both arms run for all.");
      expect(log).toContain("× 2 arms");
    });

    test("isn't reused when one of its runs never started (#218)", async () => {
      await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
      await repo(dir.path);
      await run(dir.path, ["demo"], { stamp: "2026-12-09T10-00-00Z" });
      const path = join(dir.path, "evals/results/2026-12-09T10-00-00Z/aggregate-result.json");
      const first = JSON.parse(await readFile(path, "utf8")) as EvalReport;
      first.cases[1]!.arms.without![0]!.infrastructureError = "Sandbox is required but failed to initialize";
      await writeFile(path, JSON.stringify(first));
      const { log } = await run(dir.path, ["demo"], { answer: false });
      expect(log).toContain("Baseline: 1 of 2 cases have one to reuse, but not b, so both arms run for all.");
    });

    test("--fresh-baseline runs both arms anyway", async () => {
      await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
      await repo(dir.path);
      await run(dir.path, ["demo"], { stamp: "2026-12-09T10-00-00Z" });
      await run(dir.path, ["demo", "--fresh-baseline"]);
      expect((await calls(dir.path)).map((a) => a[a.indexOf("--ablation") + 1])).toEqual(["with-without", "with-without"]);
    });
  });

  test("puts this Node's own folder first on the CLI's PATH, so npx resolves inside the sandbox when a version manager's shim folder doesn't", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
    await repo(dir.path);
    const out = join(dir.path, "results");
    const claude = join(dir.path, "claude.mjs");
    await writeFile(
      claude,
      `import { mkdirSync, writeFileSync } from "node:fs";
if (process.argv.includes("--version")) { console.log("2.1.322"); process.exit(0); }
const out = process.argv[process.argv.indexOf("--output-dir") + 1];
mkdirSync(out, { recursive: true });
writeFileSync(out + "/path.txt", process.env.PATH);`,
    );
    await runEvals({ claude: [process.execPath, claude], args: ["demo", "-y"], root: dir.path, outputDir: out, log: () => {}, confirm: async () => true });
    const path = (await readFile(join(out, "path.txt"), "utf8")).split(delimiter);
    expect(path[0]).toBe(dirname(process.execPath));
    expect(path.slice(1).join(delimiter)).toBe(process.env.PATH);
  });

  describe("the CLI's TMPDIR (#172)", () => {
    // HOME must sit outside /tmp, where the OS temp folder usually is, or the run refuses to start.
    const homes = join(import.meta.dirname, "../../node_modules/.cache");

    type Seen = { tmp?: string; existed: boolean; code: number; log: string };
    /** Runs a stand-in that records its TMPDIR and whether that folder exists, on `platform` with `HOME` at `home`. */
    // The test homes sit deep in the checkout, past the real limit, so the limit is lifted unless `maxBytes` is given
    // (null: runEvals's own default).
    async function tmpdirSeen(
      dir: string,
      home: string,
      platform: NodeJS.Platform,
      { extraArgs = [], cache, maxBytes = 1000 }: { extraArgs?: string[]; cache?: string; maxBytes?: number | null } = {},
    ): Promise<Seen> {
      await repo(dir);
      const out = join(dir, "results");
      const claude = join(dir, "claude.mjs");
      await writeFile(
        claude,
        `import { existsSync, mkdirSync, writeFileSync } from "node:fs";
if (process.argv.includes("--version")) { console.log("2.1.322"); process.exit(0); }
const out = process.argv[process.argv.indexOf("--output-dir") + 1];
mkdirSync(out, { recursive: true });
const tmp = process.env.TMPDIR;
writeFileSync(out + "/tmpdir.json", JSON.stringify({ tmp, existed: tmp !== undefined && existsSync(tmp) }));`,
      );
      const lines: string[] = [];
      const code = await runEvals({
        claude: [process.execPath, claude],
        args: ["demo", "-y", ...extraArgs],
        root: dir,
        outputDir: out,
        log: (text) => lines.push(text),
        confirm: async () => true,
        env: { PATH: process.env.PATH, HOME: home, ...(cache && { XDG_CACHE_HOME: cache }) },
        platform,
        ...(maxBytes !== null && { tmpdirMaxBytes: maxBytes }),
      });
      const seen = existsSync(join(out, "tmpdir.json")) ? (JSON.parse(await readFile(join(out, "tmpdir.json"), "utf8")) as Pick<Seen, "tmp" | "existed">) : { existed: false };
      return { ...seen, code, log: lines.join("\n") };
    }

    test("on Linux is a fresh folder under the user's cache, outside /tmp, /var/tmp, /dev/shm and /run/shm, gone afterwards", async () => {
      await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
      await mkdir(homes, { recursive: true });
      await using home = await mkdtempDisposable(join(homes, "x4-modkit-run-evals-home-"));
      const { tmp, existed } = await tmpdirSeen(dir.path, home.path, "linux");
      expect(dirname(tmp!)).toBe(join(home.path, ".cache/x4mk"));
      expect(existed).toBe(true);
      expect(existsSync(tmp!)).toBe(false);
    });

    test("on Linux stays after --keep-temp, beside the CLI's own kept files", async () => {
      await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
      await mkdir(homes, { recursive: true });
      await using home = await mkdtempDisposable(join(homes, "x4-modkit-run-evals-home-"));
      const { tmp, log } = await tmpdirSeen(dir.path, home.path, "linux", { extraArgs: ["--keep-temp"] });
      expect(existsSync(tmp!)).toBe(true);
      expect(log).toContain(`The CLI's TMPDIR, kept: ${tmp}`);
    });

    test("on Linux, refuses to start when the user's cache is itself under /tmp", async () => {
      await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
      const { code, log, tmp } = await tmpdirSeen(dir.path, "/home/someone", "linux", { cache: "/tmp/someone/.cache" });
      expect(code).toBe(2);
      expect(tmp).toBeUndefined();
      expect(log).toContain("/tmp/someone/.cache/x4mk is under /tmp");
      expect(await calls(dir.path)).toEqual([]);
    });

    test("leaves room for the sandbox's socket under the CLI's per-session temp folder (#216)", () => {
      // `<TMPDIR>/claude-eval-XXXXXX/tmp/claude-socks-<16 hex>.sock` within sun_path's 107 bytes.
      expect(TMPDIR_MAX_BYTES).toBe(107 - "/claude-eval-XXXXXX/tmp/claude-socks-0123456789abcdef.sock".length);
      // A usual home fits: /home/<a 20-character name>/.cache/x4mk/XXXXXX.
      expect(`/home/${"u".repeat(20)}/.cache/x4mk/XXXXXX`.length).toBeLessThanOrEqual(TMPDIR_MAX_BYTES);
    });

    test("on Linux, starts with a TMPDIR at the limit, and refuses one byte over it (#216)", async () => {
      await mkdir(homes, { recursive: true });
      await using home = await mkdtempDisposable(join(homes, "x4-modkit-run-evals-home-"));
      const exact = Buffer.byteLength(join(home.path, ".cache/x4mk/XXXXXX"));
      await using fits = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
      const seen = await tmpdirSeen(fits.path, home.path, "linux", { maxBytes: exact });
      expect(Buffer.byteLength(seen.tmp!)).toBe(exact);
      expect(seen.existed).toBe(true);

      await using over = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
      const { code, log, tmp } = await tmpdirSeen(over.path, home.path, "linux", { maxBytes: exact - 1 });
      expect(code).toBe(2);
      expect(tmp).toBeUndefined();
      expect(log).toContain(`would be ${exact} bytes, over the ${exact - 1}`);
      expect(log).toContain("set XDG_CACHE_HOME to a shorter folder");
      expect(await calls(over.path)).toEqual([]);
    });

    test("on Linux, refuses a cache deep enough to break the sandbox, by default (#216)", async () => {
      await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
      const { code, log } = await tmpdirSeen(dir.path, "/home/someone", "linux", { cache: `/home/someone/${"d".repeat(30)}`, maxBytes: null });
      expect(code).toBe(2);
      expect(log).toContain(`over the ${TMPDIR_MAX_BYTES} the sandbox's socket paths leave room for`);
      expect(await calls(dir.path)).toEqual([]);
    });

    test("elsewhere is left as it was", async () => {
      await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
      expect((await tmpdirSeen(dir.path, "/home/someone", "darwin")).tmp).toBeUndefined();
    });

    test("is read for each run's trace before it goes: a run whose sandbox never started is an infrastructure failure (#218)", async () => {
      await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
      await mkdir(homes, { recursive: true });
      await using home = await mkdtempDisposable(join(homes, "x4-modkit-run-evals-home-"));
      await repo(dir.path, ["a"]);
      const out = join(dir.path, "results");
      const claude = join(dir.path, "claude.mjs");
      // Each session's trace sits under the TMPDIR; only the with-plugin session's sandbox failed, and no grader
      // quoted the error, so only the trace shows it.
      await writeFile(
        claude,
        `import { mkdirSync, writeFileSync } from "node:fs";
if (process.argv.includes("--version")) { console.log("2.1.322"); process.exit(0); }
const opt = (f) => process.argv[process.argv.indexOf(f) + 1];
const trace = (name, text) => { const path = process.env.TMPDIR + "/" + name + ".jsonl"; writeFileSync(path, text); return path; };
const run = (score, tracePath) => ({ score, passed: score === 1, error: null, tracePath,
  graders: [{ name: "cites", passed: score === 1, explanation: score === 1 ? "pattern found" : "pattern not found in last_message", scored: true }] });
const report = { schemaVersion: 1, partial: false,
  suite: { ablation: "with-without", modelOverride: opt("--model"), judgeModel: opt("--judge-model") },
  cases: [{ name: "a", dir: "evals/demo/a",
    arms: { with: [run(0, trace("with", '{"content":"Sandbox is required but failed to initialize: Failed to create bridge sockets after 5 attempts. Restart to retry."}'))],
            without: [run(0, trace("without", '{"content":"ok"}'))] },
    aggregates: { score: 0, scoreWithout: 0, delta: 0 } }] };
const out = opt("--output-dir");
mkdirSync(out, { recursive: true });
writeFileSync(out + "/aggregate-result.json", JSON.stringify(report));`,
      );
      const lines: string[] = [];
      const code = await runEvals({
        claude: [process.execPath, claude],
        args: ["demo", "-y"],
        root: dir.path,
        outputDir: out,
        log: (text) => lines.push(text),
        confirm: async () => true,
        env: { PATH: process.env.PATH, HOME: home.path },
        platform: "linux",
        tmpdirMaxBytes: 1000,
      });
      expect(code).toBe(1);
      const text = await readFile(join(out, "summary.md"), "utf8");
      expect(text).toMatch(/^\*\*Infrastructure failure:\*\*/);
      expect(text).toContain("- demo/a, with the plugin: 1 of 1 run. Sandbox is required but failed to initialize: Failed to create bridge sockets after 5 attempts.");
      expect(text).toContain("| demo | n/a | n/a | 1 | 0 | infrastructure failure |");
      // The mark is kept in the report, so the bar reads the same once the trace is gone.
      const saved = JSON.parse(await readFile(join(out, "aggregate-result.json"), "utf8")) as EvalReport;
      expect(saved.cases[0]!.arms.with[0]!.infrastructureError).toBe("Sandbox is required but failed to initialize: Failed to create bridge sockets after 5 attempts.");
      expect(saved.cases[0]!.arms.without![0]!.infrastructureError).toBeUndefined();
    });
  });
  test("keeps the CLI's own failure, such as a partial run, when it exits non-zero", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
    await repo(dir.path);
    const { code } = await run(dir.path, ["demo"], { claude: await fakeClaude(dir.path, { code: 2 }) });
    expect(code).toBe(2);
  });
});
