import { mkdtempDisposable, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { describe, expect, test } from "vitest";
import { evalArgs, runEvals } from "../evals/run.ts";

const fixture = join(import.meta.dirname, "fixtures/aggregate-result.json");

describe("the paid eval run's arguments", () => {
  test("cap the cost, keep the report local, pin both models, and let cases build their workspace, read git, call the runner through npx and write files", () => {
    expect(evalArgs([], "evals/results/x")).toEqual([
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
      "--max-cost-usd",
      "10",
      "--model",
      "claude-opus-5-5",
      "--judge-model",
      "claude-haiku-5-5",
    ]);
  });

  test("pass filters through, and a cost ceiling or model given by the caller replaces the default", () => {
    const args = evalArgs(["--case", "narrow-handlers-first", "--max-cost-usd", "2", "--model", "claude-sonnet-5-5"], "out");
    expect(args.slice(-6)).toEqual(["--case", "narrow-handlers-first", "--max-cost-usd", "2", "--model", "claude-sonnet-5-5"]);
    expect(args.filter((a) => a === "--max-cost-usd" || a === "--model")).toHaveLength(2);
    expect(args).toContain("--judge-model");
  });
});

describe("a paid eval run", () => {
  /** A stand-in for `claude`: copies `report` into the run's --output-dir as aggregate-result.json and exits `code`. */
  async function fakeClaude(dir: string, report: string | null, code: number): Promise<string[]> {
    const path = join(dir, "claude.mjs");
    await writeFile(
      path,
      `import { copyFileSync, mkdirSync } from "node:fs";
const out = process.argv[process.argv.indexOf("--output-dir") + 1];
mkdirSync(out, { recursive: true });
${report ? `copyFileSync(${JSON.stringify(report)}, out + "/aggregate-result.json");` : ""}
process.exit(${code});`,
    );
    return [process.execPath, path];
  }

  test("exits 1 when a suite misses the bar though the CLI exited 0, and saves the summary beside the report", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
    const out = join(dir.path, "results");
    const code = await runEvals({ claude: await fakeClaude(dir.path, fixture, 0), args: [], outputDir: out, log: () => {} });
    expect(code).toBe(1);
    expect(await readFile(join(out, "summary.md"), "utf8")).toContain("| x4-aiscripts |");
  });

  test("puts this Node's own folder first on the CLI's PATH, so npx resolves inside the sandbox when a version manager's shim folder doesn't", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
    const out = join(dir.path, "results");
    const claude = join(dir.path, "claude.mjs");
    await writeFile(
      claude,
      `import { mkdirSync, writeFileSync } from "node:fs";
const out = process.argv[process.argv.indexOf("--output-dir") + 1];
mkdirSync(out, { recursive: true });
writeFileSync(out + "/path.txt", process.env.PATH);`,
    );
    await runEvals({ claude: [process.execPath, claude], args: [], outputDir: out, log: () => {} });
    const path = (await readFile(join(out, "path.txt"), "utf8")).split(delimiter);
    expect(path[0]).toBe(dirname(process.execPath));
    expect(path.slice(1).join(delimiter)).toBe(process.env.PATH);
  });

  test("keeps the CLI's own failure, such as a partial run, when it exits non-zero", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-run-evals-"));
    const code = await runEvals({ claude: await fakeClaude(dir.path, null, 2), args: [], outputDir: join(dir.path, "r"), log: () => {} });
    expect(code).toBe(2);
  });
});
