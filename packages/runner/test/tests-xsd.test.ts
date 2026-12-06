import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { validateXML } from "xmllint-wasm";
import { INVALID_CASES, VALID_CASES } from "./tests-xml-cases.ts";

// The published schema, as data: mod repos and the x4-ingame-selftest skill check tests.xml against it, so it must
// agree with the runner's own validation on every case, except the rules marked as ones the schema can't express.
const XSD = join(import.meta.dirname, "../schemas/tests.xsd");

async function validate(xml: string) {
  const schema = await readFile(XSD, "utf8");
  return await validateXML({ xml: [{ fileName: "tests.xml", contents: xml }], schema: [{ fileName: "tests.xsd", contents: schema }] });
}

describe("the published tests.xsd", () => {
  test.each(VALID_CASES)("accepts a valid tests.xml: $name", async ({ xml }) => {
    const result = await validate(xml);

    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  test.each(INVALID_CASES.filter((c) => c.xsd))("refuses an invalid tests.xml: $name", async ({ xml }) => {
    expect((await validate(xml)).valid).toBe(false);
  });

  test.each(INVALID_CASES.filter((c) => !c.xsd))("can't express, so the runner alone refuses: $name", async ({ xml }) => {
    expect((await validate(xml)).valid).toBe(true);
  });
});
