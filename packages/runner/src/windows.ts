import { execFileSync } from "node:child_process";
import { toNativePath, type PathHost } from "x4-modkit";

/**
 * A Windows system command's name for `host`: through interop on WSL
 * (`tasklist.exe`), plain on Windows. `undefined` on plain POSIX.
 */
export function windowsCommand(name: string, host: PathHost): string | undefined {
  if (host.kind === "windows") return name;
  if (host.kind === "wsl") return `${name}.exe`;
  return undefined;
}

/**
 * Runs a Windows command with `env` as its environment and returns its stdout,
 * or `undefined` if it can't be run or fails.
 */
export function runWindows(name: string, args: string[], host: PathHost, env: Record<string, string | undefined>): string | undefined {
  const command = windowsCommand(name, host);
  if (!command) return undefined;
  try {
    return execFileSync(command, args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
  } catch {
    return undefined;
  }
}

const SHELL_FOLDERS = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders";

/**
 * The user's Documents folder as Windows resolves it, native for `host`: the
 * registry's `Personal` shell folder, so OneDrive and other redirects are
 * followed, with `%VARIABLES%` expanded the way Windows would: from
 * `env` on Windows, by `cmd.exe` on WSL, where both reads go through interop.
 * `undefined` on plain POSIX or when it can't be read.
 */
export function documentsFolder(host: PathHost, env: Record<string, string | undefined>): string | undefined {
  const query = runWindows("reg", ["query", SHELL_FOLDERS, "/v", "Personal"], host, env);
  const value = query && /^\s*Personal\s+REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/m.exec(query)?.[1];
  if (!value) return undefined;
  let missing = false;
  const expanded = value.replace(/%([A-Za-z0-9_()]+)%/g, (_, name: string) => {
    const found = windowsVariable(name, host, env);
    if (found === undefined) missing = true;
    return found ?? "";
  });
  return missing ? undefined : toNativePath(expanded, host);
}

/** A Windows environment variable: `env`'s on Windows, `cmd.exe`'s through interop on WSL. */
function windowsVariable(name: string, host: PathHost, env: Record<string, string | undefined>): string | undefined {
  if (host.kind === "windows") {
    const key = Object.keys(env).find((k) => k.toLowerCase() === name.toLowerCase());
    return key === undefined ? undefined : env[key];
  }
  const out = runWindows("cmd", ["/d", "/c", `echo %${name}%`], host, env)?.trim();
  return out && out !== `%${name}%` ? out : undefined;
}
