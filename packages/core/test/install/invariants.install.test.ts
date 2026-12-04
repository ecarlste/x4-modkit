import { describe, expect, test } from "vitest";
import { findId, isModkitError, listSourceFiles, readSourceFile, schema, type Source } from "x4-modkit";
import { countDiffOps } from "./diff-ops.ts";
import { mergeEveryShippedFile, realStack, SWI_ID } from "./real-stack.ts";

describe("invariants on the real stack", () => {
  test("the stack resolves: vanilla, the DLC SWI depends on, and SWI on top", async () => {
    const stack = await realStack();

    expect(stack.top).toBe(SWI_ID);
    expect(stack.layers[0]!.id).toBe("vanilla");
    expect(stack.layers.at(-1)!.id).toBe(SWI_ID);
    expect(stack.layers.map((l) => l.id)).toContain("ego_dlc_timelines");
  });

  test("merging every XML file an extension ships throws nothing but install-xml-parse, for a file that isn't well-formed", async () => {
    const results = await mergeEveryShippedFile();
    const thrown = results.filter((r) => r.error !== undefined && !isModkitError(r.error, "install-xml-parse"));

    expect(results.length).toBeGreaterThan(100);
    expect(thrown.map((r) => `${r.gamePath}: ${String(r.error)}`)).toEqual([]);
  });

  test("every op of every diff file gets exactly one outcome", async () => {
    const stack = await realStack();
    const results = await mergeEveryShippedFile();
    // A file that isn't well-formed stops its path's merge, so its ops get no outcome.
    const unparsed = new Set(results.flatMap((r) => (isModkitError(r.error, "install-xml-parse") ? [r.gamePath] : [])));
    const seen = new Map<string, number[]>();
    for (const { file } of results) {
      for (const o of file?.outcomes ?? []) {
        if (o.op === "append" || o.op === "file") continue;
        const k = `${o.at.layer}\0${o.at.source}\0${o.at.gamePath}`;
        seen.set(k, [...(seen.get(k) ?? []), o.opIndex]);
      }
    }

    const wrong: string[] = [];
    let diffs = 0;
    // The base game ships no diffs, and listing its catalogs costs more than the rest together.
    for (const layer of stack.layers.slice(1)) {
      const unread = new Set(layer.unread.map((u) => `${u.source}\0${u.gamePath}`));
      for (const source of layer.sources) {
        for (const gamePath of await listXml(source)) {
          if (unread.has(`${source.name}\0${gamePath}`) || unparsed.has(gamePath)) continue;
          const bytes = await readSourceFile(source, gamePath);
          const ops = bytes && countDiffOps(new TextDecoder().decode(bytes));
          if (ops === undefined || ops === 0) continue;
          diffs++;
          const indexes = (seen.get(`${layer.id}\0${source.name}\0${gamePath}`) ?? []).sort((a, b) => a - b);
          const want = Array.from({ length: ops }, (_, i) => i);
          if (JSON.stringify(indexes) !== JSON.stringify(want)) {
            wrong.push(`${layer.id} ${source.name} ${gamePath}: ${ops} ops, outcomes for op indexes [${indexes.join(",")}]`);
          }
        }
      }
    }

    expect(diffs).toBeGreaterThan(50);
    expect(wrong).toEqual([]);
  });

  test("findId answers known ids", async () => {
    const stack = await realStack();

    const ware = await findId(stack, "energycells", { kind: "ware" });
    const macro = await findId(stack, "ship_arg_s_fighter_01_a_macro", { kind: "macro" });

    expect(ware.kinds[0]?.definition).toBeDefined();
    expect(macro.kinds[0]?.definition).toBeDefined();
  });

  test("schema answers a known MD element", async () => {
    const stack = await realStack();

    const result = await schema(stack, { file: "md/x.xml", path: "/mdscript/cues/cue" });

    expect(result.attributes.map((a) => a.name)).toContain("name");
  });
});

async function listXml(source: Source): Promise<string[]> {
  return (await listSourceFiles(source)).filter((p) => p.endsWith(".xml") && p !== "content.xml");
}
