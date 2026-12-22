import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { ModkitError } from "./errors.ts";
import { retryRefused } from "./refused.ts";
import { listSourceFiles, readSourceFile } from "./sources.ts";
import { summarizeStack, VANILLA_ID, type Stack, type StackSummary } from "./stack.ts";

/**
 * How severe a log line is. An open enum. The channel is not the level:
 * - `error`: a line on the `[=ERROR=]` channel that isn't a warning;
 * - `warning`: a line on `[=ERROR=]` whose text starts with, or has after a
 *   `: `, the word "warning" (`…xml(12): Warning while parsing expression`,
 *   `WARNING: cutscene file …`);
 * - `info`: every other channel.
 */
export type LogLevel = "error" | "warning" | "info" | (string & {});

/** The kinds of {@link KnownLogMessage}. An open enum. */
export type KnownLogMessageKind =
  | "no-match"
  | "multi-match"
  | "text-replace"
  | "bad-pos"
  | "duplicate-md-script"
  | "duplicate-definition"
  | "duplicate-attention-action"
  | (string & {});

/**
 * A message the reader recognises, with its parts:
 * - `no-match`, `multi-match`, `text-replace`, `bad-pos`: a diff op the game
 *   skipped (`… Skipping node.`), with `sel`, `file` (the patch file as
 *   logged) and, for `bad-pos`, `pos`.
 * - `duplicate-md-script`: `Skipping MD file <file>: Script name '<name>' already found in file <firstFile>`.
 * - `duplicate-definition`: `Duplicate definition of '<id>'[ in file '<file>']`.
 * - `duplicate-attention-action`: `Multiple action nodes for the same attention level`.
 */
export type KnownLogMessage = {
  kind: KnownLogMessageKind;
  sel?: string;
  file?: string;
  pos?: string;
  name?: string;
  firstFile?: string;
  id?: string;
};

/** One line of a debug log, with any `*` continuation lines joined to it. Plain JSON. */
export type LogLine = {
  /** 1-based line number in the file. */
  line: number;
  /** The channel with its padding stripped: `FileIO`, `=ERROR=`, `Scripts`… */
  channel: string;
  /** The channel as written inside the brackets: `FileIO `. */
  rawChannel: string;
  level: LogLevel;
  /** Game time in seconds. It restarts at 0 on a new game or load. */
  time: number;
  /** The text after the `[channel] time ` prefix. */
  text: string;
  /** The `*` continuation lines (and any other unprefixed lines) that follow it, verbatim. */
  continuation?: string[];
  known?: KnownLogMessage;
  /** The content id of the layer the line names (see {@link LogStack}); set when judged with a stack. */
  layer?: string;
};

/** What the first lines say about the launch. `started` is the wall-clock start, as a local ISO time without zone. */
export type LogHeader = { started?: string; gameVersion?: string; build?: string };

/** One launch's debug log. */
export type Log = { path: string; header: LogHeader; lines: LogLine[] };

/**
 * Which part of a launch to read. The whole launch when empty.
 * - `{ marker, occurrence? }`: from a line whose text contains `marker` up
 *   to (not including) the next one. `occurrence` is 1-based; negative counts
 *   from the end; default -1 (the last run).
 * - `{ from?, to? }`: lines whose game time is in `[from, to]`. Game time
 *   restarts at 0 on a new game or load, so a window can match several stretches.
 */
export type LogScope = { marker: string; occurrence?: number } | { from?: number; to?: number };

/** One file the game read, from a `Failed to verify the file signature … (error: NN)` line. */
export type FileRead = {
  line: number;
  /** As logged, with forward slashes and without the leading `./`. */
  path: string;
  /** The code, raw. Its meaning (13 vs 14) is unknown. Absent when the line was truncated. */
  error?: number;
  /** The line was cut short in the file, so `path` may be too. */
  truncated?: true;
  /** The layer whose folder the path is in, when the trace was built with a stack. */
  layer?: string;
};

const HEADER = /^Logfile started, time \w{3} (\w{3}) +(\d{1,2}) (\d{2}):(\d{2}):(\d{2}) (\d{4})\s*$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LINE = /^\[([^\]]*)\] (-?\d+(?:\.\d+)?) ?(.*)$/;
/** A log line's text: the line without its `[channel] time ` prefix. Internal. */
export function stripLogPrefix(line: string): string {
  const m = LINE.exec(line);
  return m ? m[3]! : line;
}

const VERSION = / in (\d+\.\d+) \((\d+)\)\s*$/;

/** Reads one launch's debug log. Throws `log-unreadable` when the file can't be read. */
export async function readLog(path: string): Promise<Log> {
  let text: string;
  try {
    text = await retryRefused(() => readFile(path, "utf8"));
  } catch (error) {
    throw new ModkitError("log-unreadable", { path }, `cannot read the debug log ${path}: ${(error as Error).message}`, {
      cause: error,
    });
  }
  return { path, ...parseLog(text) };
}

function parseLog(text: string): { header: LogHeader; lines: LogLine[] } {
  const header: LogHeader = {};
  const lines: LogLine[] = [];
  const raw = text.replace(/^﻿/, "").split(/\r?\n/);
  raw.forEach((rawLine, i) => {
    if (rawLine.trim() === "") return;
    if (i === 0) {
      const h = HEADER.exec(rawLine);
      if (h) {
        const month = String(MONTHS.indexOf(h[1]!) + 1).padStart(2, "0");
        header.started = `${h[6]}-${month}-${h[2]!.padStart(2, "0")}T${h[3]}:${h[4]}:${h[5]}`;
        return;
      }
    }
    const m = LINE.exec(rawLine);
    if (!m) {
      const parent = lines.at(-1);
      if (parent) (parent.continuation ??= []).push(rawLine);
      return;
    }
    const channel = m[1]!.trim();
    const lineText = m[3]!;
    const line: LogLine = {
      line: i + 1,
      channel,
      rawChannel: m[1]!,
      level: channel === "=ERROR=" ? (/(?:^|: )warning\b/i.test(lineText) ? "warning" : "error") : "info",
      time: Number(m[2]),
      text: lineText,
    };
    const known = knownMessage(lineText);
    if (known) line.known = known;
    if (header.gameVersion === undefined) {
      const v = VERSION.exec(lineText);
      if (v) {
        header.gameVersion = v[1]!;
        header.build = v[2]!;
      }
    }
    lines.push(line);
  });
  return { header, lines };
}

function knownMessage(text: string): KnownLogMessage | undefined {
  let m = /^(No matching node|Multiple matching nodes) for path '(.*)' in patch file '(.*)'\. Skipping node\.$/.exec(text);
  if (m) return { kind: m[1] === "No matching node" ? "no-match" : "multi-match", sel: m[2]!, file: m[3]! };
  m = /^Cannot replace a node as an attribute or text for path '(.*)' node in patch file '(.*)'\. Skipping node\.$/.exec(text);
  if (m) return { kind: "text-replace", sel: m[1]!, file: m[2]! };
  m = /^Invalid pos attribute '(.*?)' for path '(.*)' node in patch file '(.*)'\. Skipping node\.$/.exec(text);
  if (m) return { kind: "bad-pos", sel: m[2]!, file: m[3]!, pos: m[1]! };
  m = /^Skipping MD file (.*?): Script name '(.*)' already found in file (.*)$/.exec(text);
  if (m) return { kind: "duplicate-md-script", name: m[2]!, file: m[1]!, firstFile: m[3]! };
  m = /Duplicate definition of '([^']*)'(?: in file '([^']*)')?/.exec(text);
  if (m) return m[2] === undefined ? { kind: "duplicate-definition", id: m[1]! } : { kind: "duplicate-definition", id: m[1]!, file: m[2] };
  if (/^Multiple action nodes for the same attention level/.test(text)) return { kind: "duplicate-attention-action" };
  return undefined;
}

/** The lines in `scope` ({@link LogScope}); all of them when it is absent or empty. */
export function scopeLog(lines: LogLine[], scope: LogScope = {}): LogLine[] {
  if ("marker" in scope) {
    const starts = lines.flatMap((l, i) => (l.text.includes(scope.marker) ? [i] : []));
    const occurrence = scope.occurrence ?? -1;
    const at = occurrence < 0 ? starts.length + occurrence : occurrence - 1;
    const start = starts[at];
    if (start === undefined) return [];
    return lines.slice(start, starts[at + 1] ?? lines.length);
  }
  const { from = -Infinity, to = Infinity } = scope;
  return lines.filter((l) => l.time >= from && l.time <= to);
}

const SIGNATURE = /^File I\/O: Failed to verify the file signature for file '(.*?)(?:' \(error: (\d+)\))?$/;

/**
 * The file-read trace: every `Failed to verify the file signature` line, in
 * order. With `stack`, each read is tagged with the layer whose folder holds it.
 */
export function fileReadTrace(lines: LogLine[], stack?: LogStack): FileRead[] {
  const folders = new Map(stack?.layers.filter((l) => l.folder !== undefined).map((l) => [l.folder!.toLowerCase(), l.id]));
  const vanilla = stack?.layers.find((l) => l.id === VANILLA_ID);
  const trace: FileRead[] = [];
  for (const l of lines) {
    const m = SIGNATURE.exec(l.text);
    if (!m) continue;
    const path = m[1]!.replace(/\\/g, "/").replace(/^\.\//, "");
    const read: FileRead = { line: l.line, path };
    if (m[2] === undefined) read.truncated = true;
    else read.error = Number(m[2]);
    if (stack) {
      const ext = /^extensions\/([^/]+)\//i.exec(path);
      const layer = ext ? folders.get(ext[1]!.toLowerCase()) : vanilla?.id;
      if (layer !== undefined) read.layer = layer;
    }
    trace.push(read);
  }
  return trace;
}

/**
 * What log ownership needs from a stack: its summary, and per layer the names
 * a log line can name it by (folder, content id, MD script and aiscript
 * names). Built by {@link logStack}.
 */
export type LogStack = {
  summary: StackSummary;
  /** Lowest first. `folder` is the folder's name under `extensions/`; vanilla has none. */
  layers: { id: string; folder?: string; names: string[] }[];
};

/**
 * Collects each layer's names from the stack: its folder name and content id
 * (not for vanilla), and the `name` of every `md/*.xml` `<mdscript>` and
 * `aiscripts/*.xml` `<aiscript>` the layer ships (diffs name no script).
 */
export async function logStack(stack: Stack): Promise<LogStack> {
  const layers: LogStack["layers"] = [];
  for (const layer of stack.layers) {
    const vanilla = layer.id === VANILLA_ID;
    const scripts = new Set<string>();
    for (const source of layer.sources) {
      for (const gamePath of await listSourceFiles(source)) {
        if (!/^(md|aiscripts)\/[^/]+\.xml$/i.test(gamePath)) continue;
        if (layer.unread.some((u) => u.source === source.name && u.gamePath === gamePath)) continue;
        const bytes = await readSourceFile(source, gamePath);
        const name = bytes && scriptName(bytes);
        if (name) scripts.add(name);
      }
    }
    const names = [...new Set([...(vanilla ? [] : [basename(layer.folder), layer.id]), ...[...scripts].sort(compareNames)])];
    layers.push(vanilla ? { id: layer.id, names } : { id: layer.id, folder: basename(layer.folder), names });
  }
  return { summary: summarizeStack(stack), layers };
}

const compareNames = (a: string, b: string) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0);

function scriptName(bytes: Uint8Array): string | undefined {
  const head = new TextDecoder("utf-8").decode(bytes.subarray(0, 4096));
  const root = /<(?!\?|!)([\w:.-]+)([^>]*)>/.exec(head.replace(/<!--[\s\S]*?-->/g, ""));
  if (!root || (root[1] !== "mdscript" && root[1] !== "aiscript")) return undefined;
  return /\sname\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(root[2]!)?.slice(1).find((v) => v !== undefined);
}

/**
 * Finds the layer a text names: the name that appears first (the longest at
 * the same place), compared case-insensitively at word boundaries. When two
 * layers share a name, the lower layer owns it. Internal.
 */
export function ownerFinder(stack: LogStack): (text: string) => string | undefined {
  const byPrefix = new Map<string, { name: string; layer: string }[]>();
  const seen = new Set<string>();
  for (const layer of stack.layers) {
    for (const raw of layer.names) {
      const name = raw.toLowerCase();
      if (name.length < 2 || seen.has(name)) continue;
      seen.add(name);
      const key = name.slice(0, 2);
      const list = byPrefix.get(key) ?? [];
      list.push({ name, layer: layer.id });
      byPrefix.set(key, list);
    }
  }
  for (const list of byPrefix.values()) list.sort((a, b) => b.name.length - a.name.length);
  const word = /[A-Za-z0-9_]/;
  return (text) => {
    const lower = text.toLowerCase();
    for (let i = 0; i < lower.length; i++) {
      if (i > 0 && word.test(lower[i - 1]!)) continue;
      for (const c of byPrefix.get(lower.slice(i, i + 2)) ?? []) {
        if (!lower.startsWith(c.name, i)) continue;
        const after = lower[i + c.name.length];
        if (after !== undefined && word.test(after)) continue;
        return c.layer;
      }
    }
    return undefined;
  };
}
