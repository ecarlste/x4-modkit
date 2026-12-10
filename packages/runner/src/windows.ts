import { execFileSync } from "node:child_process";
import { currentPathHost, toNativePath, type PathHost } from "x4-modkit";

/**
 * A Windows system command's name for `host`: through interop on WSL
 * (`tasklist.exe`), plain on Windows. `undefined` on plain POSIX.
 */
export function windowsCommand(name: string, host: PathHost = currentPathHost()): string | undefined {
  if (host.kind === "windows") return name;
  if (host.kind === "wsl") return `${name}.exe`;
  return undefined;
}

/**
 * Runs a Windows command and returns its stdout, or `undefined` if it can't be
 * run or fails. The runner's tests stub every command this is called with
 * (`WINDOWS_COMMANDS` in `test/global-setup.ts`): add a new one there too, or
 * its tests reach real interop on WSL, seconds a call (#197).
 */
export function runWindows(name: string, args: string[], host: PathHost = currentPathHost()): string | undefined {
  const command = windowsCommand(name, host);
  if (!command) return undefined;
  try {
    return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
  } catch {
    return undefined;
  }
}

const SHELL_FOLDERS = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders";

/**
 * The user's Documents folder as Windows resolves it, native for `host`: the
 * registry's `Personal` shell folder, so OneDrive and other redirects are
 * followed, with `%VARIABLES%` expanded the way Windows would. On WSL both
 * reads go through interop. `undefined` on plain POSIX or when it can't be read.
 */
export function documentsFolder(host: PathHost = currentPathHost()): string | undefined {
  const query = runWindows("reg", ["query", SHELL_FOLDERS, "/v", "Personal"], host);
  const value = query && /^\s*Personal\s+REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/m.exec(query)?.[1];
  if (!value) return undefined;
  let missing = false;
  const expanded = value.replace(/%([A-Za-z0-9_()]+)%/g, (_, name: string) => {
    const found = windowsVariable(name, host);
    if (found === undefined) missing = true;
    return found ?? "";
  });
  return missing ? undefined : toNativePath(expanded, host);
}

/** A Windows environment variable: this process's on Windows, `cmd.exe`'s through interop on WSL. */
function windowsVariable(name: string, host: PathHost): string | undefined {
  if (host.kind === "windows") {
    const key = Object.keys(process.env).find((k) => k.toLowerCase() === name.toLowerCase());
    return key === undefined ? undefined : process.env[key];
  }
  const out = runWindows("cmd", ["/d", "/c", `echo %${name}%`], host)?.trim();
  return out && out !== `%${name}%` ? out : undefined;
}
