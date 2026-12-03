import { readFileSync } from "node:fs";

/**
 * The kind of system paths are made native for. On WSL, Windows paths map
 * under `automountRoot` (always ending in `/`).
 */
export type PathHost = { kind: "wsl"; automountRoot: string } | { kind: "windows" } | { kind: "posix" };

/** What {@link detectPathHost} looks at. `readFile` returns `undefined` for a missing file. */
export type PathHostInputs = {
  platform: NodeJS.Platform;
  env: Record<string, string | undefined>;
  readFile: (path: string) => string | undefined;
};

const DEFAULT_AUTOMOUNT_ROOT = "/mnt/";

/**
 * Converts a path written for the other side of WSL into a native one, and
 * leaves everything else alone. It is pure for a given `host`, which defaults
 * to the running system's (detected once). It never calls `wslpath`.
 *
 * - On WSL: `E:\Games\X4` → `/mnt/e/Games/X4` (under the automount root), and
 *   `\\wsl$\Distro\home\me` or `\\wsl.localhost\Distro\home\me` → `/home/me`.
 * - On Windows: `/mnt/e/Games/X4` → `E:\Games\X4`.
 * - Elsewhere: unchanged.
 */
export function toNativePath(path: string, host: PathHost = currentPathHost()): string {
  if (host.kind === "wsl") {
    const drive = /^([A-Za-z]):(?:[\\/](.*))?$/s.exec(path);
    if (drive) return `${host.automountRoot}${drive[1]!.toLowerCase()}/${toSlashes(drive[2] ?? "")}`;
    const unc = /^[\\/]{2}wsl(?:\$|\.localhost)[\\/][^\\/]+(.*)$/is.exec(path);
    if (unc) return toSlashes(unc[1]!) || "/";
    return path;
  }
  if (host.kind === "windows") {
    const mount = /^\/mnt\/([A-Za-z])(?:\/(.*))?$/s.exec(path);
    if (mount) return `${mount[1]!.toUpperCase()}:\\${(mount[2] ?? "").replaceAll("/", "\\")}`;
  }
  return path;
}

/**
 * Works out the {@link PathHost} from its inputs: WSL when `WSL_DISTRO_NAME` is
 * set or `/proc/version` names a Microsoft kernel, with the automount root from
 * `/etc/wsl.conf` (default `/mnt/`); Windows on `win32`; posix otherwise.
 */
export function detectPathHost({ platform, env, readFile }: PathHostInputs): PathHost {
  if (platform === "win32") return { kind: "windows" };
  if (platform !== "linux") return { kind: "posix" };
  const isWsl = Boolean(env.WSL_DISTRO_NAME) || /microsoft/i.test(readFile("/proc/version") ?? "");
  if (!isWsl) return { kind: "posix" };
  return { kind: "wsl", automountRoot: automountRoot(readFile("/etc/wsl.conf")) };
}

let detected: PathHost | undefined;

/** The running system's {@link PathHost}, detected on first use. */
export function currentPathHost(): PathHost {
  detected ??= detectPathHost({ platform: process.platform, env: process.env, readFile: readTextOrUndefined });
  return detected;
}

function automountRoot(wslConf: string | undefined): string {
  let section = "";
  for (const raw of (wslConf ?? "").split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const header = /^\[(.+)\]$/.exec(line);
    if (header) section = header[1]!.trim().toLowerCase();
    const root = /^root\s*=\s*"?([^"]+?)"?$/.exec(line);
    if (section === "automount" && root) return root[1]!.endsWith("/") ? root[1]! : `${root[1]}/`;
  }
  return DEFAULT_AUTOMOUNT_ROOT;
}

function toSlashes(path: string): string {
  return path.replaceAll("\\", "/");
}

function readTextOrUndefined(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}
