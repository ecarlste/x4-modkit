import { z } from "zod";

/**
 * Internal: JSON Schemas are generated from zod schemas that are type-checked
 * against the hand-written TS types (see {@link SameType}), so the TS types
 * stay the source of truth and the schema can't drift from them.
 */

/** `true` only when `A` and `B` are assignable both ways. Use as `const _: SameType<A, B> = true`. */
export type SameType<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/**
 * A string that is an open enum: `known` lists the values known today, and
 * consumers must handle others. Marked `x-open-enum` in the JSON Schema.
 */
export function openEnum(known: readonly string[]) {
  return z.string().meta({ "x-open-enum": [...known] });
}

/** The JSON Schema (draft 2020-12) for a zod schema, as plain JSON. */
export function jsonSchemaOf(schema: z.ZodType, io: "input" | "output"): Record<string, unknown> {
  return z.toJSONSchema(schema, { io, target: "draft-2020-12" }) as Record<string, unknown>;
}
