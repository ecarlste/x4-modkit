import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { classifyContract } from "../contract/classify.ts";
import { isLockfile, judgePullRequest, readCommitted } from "../contract/gate.ts";
import { runnerSurface } from "../contract/runner.ts";
import { toolsSnapshot } from "../contract/surface.ts";
import { pluginSnapshot } from "../plugin/read.ts";

const root = join(import.meta.dirname, "../../");
const committed = readCommitted(root);
const tools = JSON.parse(committed.get("tools.json")!) as { name: string; outputSchema: unknown }[];

/** Every node under `node` whose description says it's an open enum, with the node that should carry the mark. */
function openEnumNodes(node: unknown, path: string, out: { path: string; marked: boolean }[] = []) {
  if (Array.isArray(node)) node.forEach((n, i) => openEnumNodes(n, `${path}[${i}]`, out));
  else if (node && typeof node === "object") {
    const record = node as Record<string, unknown>;
    if (typeof record.description === "string" && /open enum/i.test(record.description)) {
      const marked = [record, record.propertyNames, (record.additionalProperties as Record<string, unknown> | undefined)?.propertyNames]
        .some((n) => n && typeof n === "object" && "x-open-enum" in n);
      out.push({ path, marked });
    }
    for (const [k, v] of Object.entries(record)) openEnumNodes(v, `${path}.${k}`, out);
  }
  return out;
}

describe("contract lockfiles", () => {
  test("tools.json is what the server lists (npm run contract:update)", async () => {
    expect(JSON.parse(committed.get("tools.json")!)).toEqual(JSON.parse(JSON.stringify(await toolsSnapshot(root))));
  });

  test("plugin.json is what plugin/ holds (npm run contract:update)", () => {
    expect(JSON.parse(committed.get("plugin.json") ?? "null")).toEqual(pluginSnapshot(join(root, "plugin")));
  });

  test("the schema lockfiles are core's published schemas", () => {
    for (const [path, text] of committed) {
      if (!path.startsWith("schemas/")) continue;
      expect(text, path).toBe(readFileSync(`${root}packages/core/schemas/${path.slice(8)}`, "utf8").replaceAll("\r\n", "\n"));
    }
  });

  test("the runner's lockfiles are what the runner declares and ships (npm run contract:update)", () => {
    const runner = new Map([...committed].filter(([path]) => path.startsWith("runner/")));
    expect(runner).toEqual(runnerSurface(root));
  });

  test("the runner's lockfiles hold the spec's commands, exit codes, harness names and log grammar", () => {
    const read = (path: string) => JSON.parse(committed.get(path)!);
    const cli = read("runner/cli.json");
    expect(cli.bin).toBe("x4-mod-runner");
    expect(cli.commands.map((c: { name: string }) => c.name).sort()).toEqual(["attach", "clean", "lock", "manual", "preflight", "run"]);
    expect(cli.exitCodes).toEqual({ "0": "passed", "1": "failed", "2": "couldNotRun" });
    const run = cli.commands.find((c: { name: string }) => c.name === "run");
    expect(run.options.map((o: { name: string }) => o.name).sort()).toEqual(["json", "judge", "junit", "markdown", "only", "tier"]);
    const manual = cli.commands.find((c: { name: string }) => c.name === "manual");
    expect(manual.options.map((o: { name: string }) => o.name).sort()).toEqual(["json", "judge", "junit", "markdown"]);
    expect(read("runner/harness.json")).toEqual({
      extensionId: "x4modkit_harness",
      mdScript: "X4Modkit_Harness",
      cues: ["Info", "Ready", "Report", "Run", "Test_Ended"],
    });
    expect(read("runner/log-grammar.json").lines).toEqual([
      "<marker> run start: <n> tests",
      "<marker> run info: <text>",
      "<marker> test <id>: start",
      "<marker> test <id>: <result>: <detail>",
      "<marker> test <id>: info: <text>",
      "<marker> run end: <p> passed, <f> failed, <s> skipped",
    ]);
    expect(read("runner/game-lock.json")).toMatchObject({ lockFile: "game.lock", queueFolder: "game.queue", tokenEnv: "X4_GAME_LOCK_TOKEN" });
    expect(committed.get("runner/tests.xsd")).toBe(readFileSync(`${root}packages/runner/schemas/tests.xsd`, "utf8").replaceAll("\r\n", "\n"));
  });

  test("every line the shipped harness logs is in the log grammar lockfile", () => {
    const { lines: grammar, results } = JSON.parse(committed.get("runner/log-grammar.json")!) as { lines: string[]; results: string[] };
    const forms = grammar.map((form) => {
      const pattern = form
        .replace(/^<marker> /, "")
        .split(/(<\w+>)/)
        .map((part) => (part === "<result>" ? `(${[...results, "%s"].join("|")})` : /^<\w+>$/.test(part) ? ".+" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
        .join("");
      return new RegExp(`^${pattern}$`);
    });
    const md = readFileSync(join(root, "packages/runner/harness/x4modkit_harness/md/x4modkit_harness.xml"), "utf8");
    // Every Log call passes its line as <param name="Text" value="'format'.[args]"/>.
    const lines = [...md.matchAll(/<param name="Text" value="'([^']*)'/g)].map((m) => m[1]!);
    expect(lines.length).toBeGreaterThan(10);
    for (const line of lines) expect(forms.some((f) => f.test(line)), line).toBe(true);
  });

  test("a cue renamed in the shipped harness, or a command dropped, fails the gate as breaking", () => {
    const copy = mkdtempSync(join(tmpdir(), "x4-contract-runner-"));
    try {
      cpSync(join(root, "packages/runner"), join(copy, "packages/runner"), { recursive: true, filter: (src) => !/node_modules|[\\/]dist$/.test(src) });
      const md = join(copy, "packages/runner/harness/x4modkit_harness/md/x4modkit_harness.xml");
      writeFileSync(md, readFileSync(md, "utf8").replace('<cue name="Test_Ended"', '<cue name="Test_Done"'));
      const before = new Map([...committed].filter(([path]) => path.startsWith("runner/")));
      const renamed = classifyContract(before, runnerSurface(copy));
      expect(renamed).toContainEqual({ kind: "breaking", where: "runner/harness.json cues", message: "Test_Ended removed" });
      expect(judgePullRequest(renamed, "# Changelog\n\n## Unreleased\n\n### Added\n\n- x\n").ok).toBe(false);

      const cli = JSON.parse(before.get("runner/cli.json")!) as { commands: { name: string }[] };
      const dropped = new Map([...before, ["runner/cli.json", JSON.stringify({ ...cli, commands: cli.commands.filter((c) => c.name !== "clean") })]]);
      const changes = classifyContract(before, dropped);
      expect(changes).toEqual([{ kind: "breaking", where: "runner/cli.json clean", message: "command removed" }]);
      expect(judgePullRequest(changes, "# Changelog\n\n## Unreleased\n\n### Breaking\n\n- clean is gone.\n").ok).toBe(true);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });

  test("only lockfiles are read: tests and the replay folder are not", () => {
    expect(isLockfile("tools.json")).toBe(true);
    expect(isLockfile("api/x4-modkit.api.md")).toBe(true);
    expect(isLockfile("plugin.json")).toBe(true);
    expect(isLockfile("runner/cli.json")).toBe(true);
    expect(isLockfile("runner/tests.xsd")).toBe(true);
    expect(isLockfile("tests/core.test.ts")).toBe(false);
    expect(isLockfile(".replay/core.test.ts")).toBe(false);
  });

  test("the lockfiles compare equal to themselves", () => {
    expect(classifyContract(committed, new Map(committed))).toEqual([]);
  });

  test("every output field described as an open enum carries x-open-enum", () => {
    const nodes = tools.flatMap((t) => openEnumNodes(t.outputSchema, t.name));
    expect(nodes.length).toBeGreaterThan(0);
    expect(nodes.filter((n) => !n.marked)).toEqual([]);
  });

  test.each([
    ["get_merged_file", ["properties", "outcomes", "items", "properties", "kind"]],
    ["get_merged_file", ["properties", "outcomes", "items", "properties", "definition", "properties", "kind"]],
    ["get_merged_file", ["properties", "outcomeCounts", "additionalProperties", "propertyNames"]],
    ["find_id", ["properties", "kinds", "items", "properties", "kind"]],
    ["find_id", ["properties", "kinds", "items", "properties", "references", "items", "properties", "kind"]],
    ["check_patches", ["properties", "check"]],
    ["check_patches", ["properties", "reason", "properties", "code"]],
    ["read_log", ["properties", "check"]],
  ])("%s marks %j as an open enum", (name, path) => {
    let node: unknown = tools.find((t) => t.name === name)!.outputSchema;
    for (const key of path) node = (node as Record<string, unknown>)[key];
    expect(node).toMatchObject({ type: "string", "x-open-enum": expect.any(Array) });
  });
});
