import { expect, test } from "vitest";
import { openEnum } from "x4-modkit/zod";
import { z } from "zod";

test("openEnum is a string marked x-open-enum with the values known today", () => {
  const known = ["applied", "no-match"];
  const schema = z.toJSONSchema(openEnum(known));
  known.push("later");

  expect(schema).toMatchObject({ type: "string", "x-open-enum": ["applied", "no-match"] });
  expect(openEnum(known).parse("unknown-value")).toBe("unknown-value");
});
