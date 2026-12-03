/**
 * `x4-modkit/zod`: zod helpers for schemas that follow modkit's contract
 * conventions. Needs `zod` (v4), an optional peer dependency of `x4-modkit`;
 * the main entry doesn't import it.
 */
import { z } from "zod";

/**
 * A string that is an open enum: `known` lists the values known today, and
 * consumers must handle others. Marked `x-open-enum` in the JSON Schema, so
 * the contract gate treats widening it as additive (ADR 0002).
 */
export function openEnum(known: readonly string[]): z.ZodString {
  return z.string().meta({ "x-open-enum": [...known] });
}
