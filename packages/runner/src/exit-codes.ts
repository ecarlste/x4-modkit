import { isModkitError } from "x4-modkit";

/** The CLI's exit codes. Contract (ADR 0004). */
export const EXIT = {
  /** The run passed. */
  passed: 0,
  /** Tests or the log failed. */
  failed: 1,
  /** Couldn't run: a preflight refusal, the lock wait or config. */
  couldNotRun: 2,
} as const;

/** Thrown for anything that stops a command before it starts: exits {@link EXIT.couldNotRun}. */
export class CouldNotRun extends Error {}

/** A core `ModkitError` as {@link CouldNotRun}; anything else as it was. */
export function asCouldNotRun(error: unknown): unknown {
  return isModkitError(error) ? new CouldNotRun(error.message, { cause: error }) : error;
}
