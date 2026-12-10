import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";

const workflow = join(import.meta.dirname, "../../.github/workflows/evals.yml");

test("the paid eval workflow runs only on dispatch, never on push, PR or release", async () => {
  const { on } = parse(await readFile(workflow, "utf8")) as { on: Record<string, unknown> };
  expect(Object.keys(on)).toEqual(["workflow_dispatch"]);
});

test("the paid eval workflow names what it runs, defaults to the pass bar's 3 runs, and passes --yes", async () => {
  const parsed = parse(await readFile(workflow, "utf8")) as {
    on: { workflow_dispatch: { inputs: Record<string, { default?: unknown }> } };
    jobs: { evals: { steps: { run?: string }[] } };
  };
  const { inputs } = parsed.on.workflow_dispatch;
  expect(Object.keys(inputs)).toEqual(expect.arrayContaining(["suite", "all", "runs", "case", "tag"]));
  expect(inputs.runs?.default).toBe("3");
  const script = parsed.jobs.evals.steps.map((s) => s.run ?? "").find((r) => r.includes("npm run evals"));
  expect(script).toContain("--yes");
  expect(script).toContain('--runs "$RUNS"');
});
