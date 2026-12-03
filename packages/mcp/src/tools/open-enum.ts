import { ID_KINDS, OP_OUTCOME_KINDS } from "x4-modkit";
import { z } from "zod";

/**
 * A string that is an open enum: `known` lists the values known today, and
 * clients must handle others. Marked `x-open-enum` in the tool's JSON Schema,
 * so the contract gate treats widening it as additive (ADR 0002).
 */
export function openEnum(known: readonly string[]) {
  return z.string().meta({ "x-open-enum": [...known] });
}

/** An id kind (`macro`, `ware`, `text`…): an open enum. */
export const idKind = () => openEnum(ID_KINDS.map((k) => k.kind));

/** An op-outcome kind (`applied`, `no-match`…): an open enum. */
export const opOutcomeKind = () => openEnum(OP_OUTCOME_KINDS);
