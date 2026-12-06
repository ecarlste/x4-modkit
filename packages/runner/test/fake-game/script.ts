/** One step of a fake game case, run in order. */
export type FakeGameStep =
  /** Append a line to the debug log. */
  | { log: string }
  /** Wait this many ms. */
  | { wait: number }
  /** Run until killed. */
  | { hang: true }
  /** Exit with this code now. */
  | { exit: number };

/** What the fake game does on one launch. */
export type FakeGameScript = {
  /**
   * The profile root X4 would resolve from Documents. Log steps write to
   * `<profileRoot>/<-personalfolderid>/<-logfile>`, as X4 does.
   */
  profileRoot?: string;
  /** A file the game writes `{ args, pid }` to as soon as it starts. */
  started?: string;
  /** Run in order; running out of steps exits 0, as a game that quit. */
  steps: FakeGameStep[];
};
