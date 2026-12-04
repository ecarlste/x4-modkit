import { basename } from "node:path";
import { fileReadTrace, VANILLA_ID, type Log, type LogLine, type OpOutcome, type Stack } from "x4-modkit";

/** The op-outcome kinds the game logs as `… Skipping node.` (`KnownLogMessage` kinds of the same names). */
const LOGGED_SKIPS = new Set(["no-match", "multi-match", "text-replace", "bad-pos"]);

/** `silent` hides these two in the game's log. */
const SILENCEABLE = new Set(["no-match", "multi-match"]);

export type LogComparison = {
  /** Skipped ops core reports that the game didn't log. */
  onlyInCore: OpOutcome[];
  /** Diff errors the game logged that core has no skipped op for. */
  onlyInLog: LogLine[];
  /** Skipped ops in diff files the launch never read, so not expected in its log. */
  notReadThisLaunch: OpOutcome[];
};

/**
 * Pairs core's skipped ops with the game's logged diff errors one for one, by
 * kind, patch file and `sel`, and returns what's left on each side. When the
 * log traces file reads (`-debug all`), only diff files the launch read are
 * expected in it: a traced read, or a file the log names in a skip (a signed
 * catalog file is read untraced). Throws when
 * the log names no game version, or another one than the stack's install.
 */
export function compareLog(stack: Stack, outcomes: OpOutcome[], log: Log): LogComparison {
  const logged = log.header.gameVersion;
  if (logged === undefined) throw new Error(`${log.path}: the log never names its game version, so it can't be compared`);
  if (versionDat(logged) !== stack.gameVersion.trim()) {
    throw new Error(`${log.path} is from game version ${logged}, but the install is version ${stack.gameVersion}: refused`);
  }

  const folders = new Map(stack.layers.map((l) => [l.id, l.id === VANILLA_ID ? undefined : basename(l.folder)]));
  const skips = log.lines.filter((l) => l.known !== undefined && LOGGED_SKIPS.has(l.known.kind));
  const trace = fileReadTrace(log.lines);
  const read = trace.length === 0 ? undefined : new Set([...trace.map((r) => r.path), ...skips.map((l) => l.known!.file ?? "")].map(normalize));

  const expected = new Map<string, OpOutcome[]>();
  const notReadThisLaunch: OpOutcome[] = [];
  for (const o of outcomes) {
    if (!LOGGED_SKIPS.has(o.kind) || (o.silent && SILENCEABLE.has(o.kind))) continue;
    const folder = folders.get(o.at.layer);
    const file = folder === undefined ? o.at.gamePath : `extensions/${folder}/${o.at.gamePath}`;
    if (read && !read.has(normalize(file))) notReadThisLaunch.push(o);
    else push(expected, key(o.kind, file, o.sel), o);
  }

  const onlyInLog: LogLine[] = [];
  for (const line of skips) {
    const k = key(line.known!.kind, line.known!.file ?? "", line.known!.sel ?? "");
    if (!expected.get(k)?.shift()) onlyInLog.push(line);
  }
  return { onlyInCore: [...expected.values()].flat(), onlyInLog, notReadThisLaunch };
}

/** `8.00` → `800`, as `version.dat` writes it. */
function versionDat(version: string): string {
  const [major = "", minor = ""] = version.split(".");
  return `${Number(major)}${minor.padEnd(2, "0")}`;
}

function key(kind: string, file: string, sel: string): string {
  return `${kind}\0${normalize(file)}\0${sel}`;
}

/** A file path as the game logs it, compared without case or `.\\` and with forward slashes. */
function normalize(file: string): string {
  return file.replaceAll("\\", "/").replace(/^\.\//, "").toLowerCase();
}

function push<K, V>(map: Map<K, V[]>, k: K, v: V): void {
  const list = map.get(k);
  if (list) list.push(v);
  else map.set(k, [v]);
}
