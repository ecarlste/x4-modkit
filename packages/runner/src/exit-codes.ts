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
