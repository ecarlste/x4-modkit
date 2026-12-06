// The process seam: launching X4, probing for running X4 processes and killing one. A game host
// (ADR 0004) would plug in here. The Windows side drives `tasklist`/`taskkill`, through interop on
// WSL. The POSIX side exists for the fake game that tests set as X4_EXE: a real X4 is never
// launched on plain POSIX.
import { spawn, type ChildProcess } from "node:child_process";
import { accessSync, closeSync, constants, existsSync, openSync, readdirSync, readlinkSync, readSync, realpathSync } from "node:fs";
import { basename, dirname } from "node:path";
import type { PathHost } from "x4-modkit";
import { runWindows } from "./windows.ts";

/** A running X4 process. */
export type X4Process = { name: string; pid: number };

export type ProcessSide = {
  kind: "windows" | "posix";
  /** Every running X4 process this side can see. `undefined` when it couldn't look. */
  running(): X4Process[] | undefined;
  /** Starts the game from its own folder with `args`. */
  launch(args: string[], env?: Record<string, string | undefined>): ChildProcess;
  /** Kills a process by pid, forcibly. */
  kill(pid: number): void;
  /**
   * Kills a game this side launched, forcibly. On WSL the child is only the
   * interop process, so it kills the X4 processes it sees: preflight refused
   * any that ran before the launch.
   */
  stop(game: ChildProcess): void;
};

/** How `exe` would be launched on `host`, or why it can't be. */
export type LaunchPlan = { side: ProcessSide } | { refusal: string };

/**
 * Picks the side that launches `exe` on `host`. A Windows executable runs on
 * Windows, or on WSL through interop; on plain POSIX it is refused, since a
 * real X4 isn't supported there. Anything else (the fake game) runs on the
 * POSIX side when it is executable, and is refused on Windows.
 */
export function planLaunch(exe: string, host: PathHost): LaunchPlan {
  const windowsExe = isWindowsExecutable(exe);
  if (host.kind === "windows") {
    return windowsExe ? { side: windowsSide(exe, host) } : { refusal: `X4_EXE is not a Windows executable, so it can't be launched on Windows: ${exe}` };
  }
  if (windowsExe) {
    if (host.kind === "posix") {
      return { refusal: `X4_EXE is a Windows executable, which can't be launched on this platform (the runner supports Windows and WSL): ${exe}` };
    }
    if (!wslInteropOn()) return { refusal: `WSL interop is off, so the Windows executable in X4_EXE can't be launched from WSL: ${exe}` };
    return { side: windowsSide(exe, host) };
  }
  try {
    accessSync(exe, constants.X_OK);
  } catch {
    return { refusal: `X4_EXE is not executable on this platform: ${exe}` };
  }
  return { side: posixSide(exe) };
}

/**
 * The side that probes for a running X4 when `exe` can't be launched: the
 * Windows side wherever Windows runs (a real X4 runs there), else none.
 */
export function probeSide(exe: string, host: PathHost): ProcessSide | undefined {
  return host.kind === "posix" ? undefined : windowsSide(exe, host);
}

function windowsSide(exe: string, host: PathHost): ProcessSide {
  return {
    kind: "windows",
    running() {
      const out = runWindows("tasklist", ["/FO", "CSV", "/NH", "/FI", "IMAGENAME eq X4*"], host);
      if (out === undefined) return undefined;
      // A line per process: "X4_nonsteam.exe","1234",... ; none prints a (localized) INFO line.
      return [...out.matchAll(/^"([^"]+)","(\d+)"/gm)].map((m) => ({ name: m[1]!, pid: Number(m[2]) }));
    },
    launch: (args, env) => launchFrom(exe, args, env),
    kill(pid) {
      runWindows("taskkill", ["/PID", String(pid), "/T", "/F"], host);
    },
    stop(game) {
      if (host.kind === "windows") {
        if (game.pid !== undefined) this.kill(game.pid);
        return;
      }
      for (const p of this.running() ?? []) this.kill(p.pid);
      game.kill("SIGKILL");
    },
  };
}

/**
 * The POSIX side, for the fake game only. A running X4 is a process of this
 * very `exe` (read from `/proc`), so tests running side by side, each with
 * its own copy of the fake game, never see each other's.
 */
function posixSide(exe: string): ProcessSide {
  return {
    kind: "posix",
    running() {
      if (!existsSync("/proc")) return undefined;
      const target = realpathSync(exe);
      const found: X4Process[] = [];
      for (const entry of readdirSync("/proc")) {
        if (!/^\d+$/.test(entry)) continue;
        try {
          if (readlinkSync(`/proc/${entry}/exe`) === target) found.push({ name: basename(exe), pid: Number(entry) });
        } catch {
          // Gone, or another user's.
        }
      }
      return found;
    },
    launch: (args, env) => launchFrom(exe, args, env),
    kill(pid) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // Already gone.
      }
    },
    stop(game) {
      if (game.pid !== undefined) this.kill(game.pid);
    },
  };
}

function launchFrom(exe: string, args: string[], env: Record<string, string | undefined> = process.env): ChildProcess {
  return spawn(exe, args, { cwd: dirname(exe), env, stdio: "ignore", windowsHide: false });
}

/** Whether `path` starts with the `MZ` of a Windows (PE) executable. */
function isWindowsExecutable(path: string): boolean {
  let fd: number | undefined;
  try {
    fd = openSync(path, "r");
    const head = Buffer.alloc(2);
    return readSync(fd, head, 0, 2, 0) === 2 && head.toString("latin1") === "MZ";
  } catch {
    return false;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function wslInteropOn(): boolean {
  return existsSync("/proc/sys/fs/binfmt_misc/WSLInterop") || existsSync("/proc/sys/fs/binfmt_misc/WSLInterop-late");
}
