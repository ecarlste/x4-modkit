import { ID_KINDS, OP_OUTCOME_KINDS } from "x4-modkit";
import { openEnum } from "x4-modkit/zod";

/** An id kind (`macro`, `ware`, `text`…): an open enum. */
export const idKind = () => openEnum(ID_KINDS.map((k) => k.kind));

/** An op-outcome kind (`applied`, `no-match`…): an open enum. */
export const opOutcomeKind = () => openEnum(OP_OUTCOME_KINDS);
