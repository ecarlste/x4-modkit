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
  /**
   * A file the game writes a {@link FakeGameStart} to as soon as it starts,
   * after writing `config` if it does.
   */
  started?: string;
  /**
   * What the game writes as the profile's `config.xml` as it starts,
   * replacing any the profile has: a game that saves its own settings.
   * Needs `profileRoot`.
   */
  config?: string;
  /** Files or folders whose contents (or entries) the game records in `started`, keyed by a name of the test's. */
  snapshot?: Record<string, string>;
  /** Run in order; running out of steps exits 0, as a game that quit. */
  steps: FakeGameStep[];
};

/** What the fake game writes to `started`. */
export type FakeGameStart = {
  args: string[];
  pid: number;
  /** `X4_GAME_LOCK_TOKEN` as the game got it. */
  token?: string;
  /** Each `snapshot` path's text, a folder's sorted entries, or `null` when it was missing. */
  snapshot: Record<string, string | string[] | null>;
};
