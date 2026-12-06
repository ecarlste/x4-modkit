import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";

const workflow = join(import.meta.dirname, "../../.github/workflows/evals.yml");

test("the paid eval workflow runs only on dispatch, never on push, PR or release", async () => {
  const { on } = parse(await readFile(workflow, "utf8")) as { on: Record<string, unknown> };
  expect(Object.keys(on)).toEqual(["workflow_dispatch"]);
});
