import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { classifyContract } from "../contract/classify.ts";
import { isLockfile, readCommitted } from "../contract/gate.ts";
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

  test("only lockfiles are read: tests and the replay folder are not", () => {
    expect(isLockfile("tools.json")).toBe(true);
    expect(isLockfile("api/x4-modkit.api.md")).toBe(true);
    expect(isLockfile("plugin.json")).toBe(true);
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
