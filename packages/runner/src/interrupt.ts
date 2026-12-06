/** SIGINT and SIGTERM caught while a run holds the game lock, so it can kill its game and clean up first. */
export type Interrupts = {
  /** The first signal caught, if any. */
  readonly signal: NodeJS.Signals | undefined;
  /** Calls `stop` at once if a signal was already caught, else on the first one. */
  onSignal(stop: () => void): void;
  /** Stops catching. */
  [Symbol.dispose](): void;
  /** Stops catching, then raises the caught signal again so the process ends as the signal asked. */
  reraise(): void;
};

/**
 * Catches SIGINT and SIGTERM until disposed. The first one runs the stop
 * callback; later ones only say cleanup is still running.
 */
export function catchInterrupts(log: (text: string) => void): Interrupts {
  let signal: NodeJS.Signals | undefined;
  let stop: (() => void) | undefined;
  const handler = (caught: NodeJS.Signals) => {
    if (signal) {
      log(`Still cleaning up after ${signal}; the game lock is let go once that's done.`);
      return;
    }
    signal = caught;
    log(`Got ${caught}: killing the game and cleaning up before letting the game lock go.`);
    stop?.();
  };
  process.on("SIGINT", handler);
  process.on("SIGTERM", handler);
  const dispose = () => {
    process.off("SIGINT", handler);
    process.off("SIGTERM", handler);
  };
  return {
    get signal() {
      return signal;
    },
    onSignal(callback) {
      stop = callback;
      if (signal) callback();
    },
    [Symbol.dispose]: dispose,
    reraise() {
      dispose();
      if (signal) process.kill(process.pid, signal);
    },
  };
}
