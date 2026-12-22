// The native Windows process list, read through node:ffi from kernel32 rather than through WMI:
// `tasklist` asks WMI, which takes 25 s a call on some machines (#256). node:ffi is experimental
// (added in Node 26.1.0, so not in every Node the runner's `engines` allows), and it can be off
// or denied, so every failure here is `undefined` and the caller falls back to `tasklist`.
import type * as Ffi from "node:ffi";

const KERNEL32 = {
  K32EnumProcesses: { arguments: ["buffer", "uint32", "buffer"], return: "int32" },
  OpenProcess: { arguments: ["uint32", "int32", "uint32"], return: "pointer" },
  QueryFullProcessImageNameW: { arguments: ["pointer", "uint32", "buffer", "buffer"], return: "int32" },
  CloseHandle: { arguments: ["pointer"], return: "int32" },
} as const;

type Kernel32 = Ffi.DynamicLibraryResult<typeof KERNEL32>["functions"];

/** Enough to read a process's image name, even an elevated one's. */
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

let kernel32: Kernel32 | null | undefined;

/** A process on this machine, named by its image's base name, with the image's full path. */
export type WindowsProcess = { name: string; pid: number; path: string };

/**
 * Every process on this Windows machine that can be opened to read its image
 * name, named by the image's base name. `undefined` when it can't be read:
 * not on Windows, or node:ffi missing, off or denied.
 */
export function listProcesses(): WindowsProcess[] | undefined {
  const kernel = loadKernel32();
  if (!kernel) return undefined;
  try {
    return readProcesses(kernel);
  } catch {
    // An experimental API a later Node may marshal differently: fall back rather than crash.
    return undefined;
  }
}

function readProcesses(kernel: Kernel32): WindowsProcess[] | undefined {
  const pids = enumProcesses(kernel);
  if (!pids) return undefined;
  const name = Buffer.alloc(32_768 * 2);
  const length = Buffer.alloc(4);
  const found: WindowsProcess[] = [];
  for (const pid of pids) {
    const handle = kernel.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
    if (!handle) continue; // Gone, or System and its kind.
    try {
      length.writeUInt32LE(name.length / 2, 0);
      if (!kernel.QueryFullProcessImageNameW(handle, 0, name, length)) continue;
      const path = name.toString("utf16le", 0, length.readUInt32LE(0) * 2);
      found.push({ name: path.slice(path.lastIndexOf("\\") + 1), pid, path });
    } finally {
      kernel.CloseHandle(handle);
    }
  }
  return found;
}

/** Every pid, growing the buffer until the list fits. */
function enumProcesses(kernel: Kernel32): number[] | undefined {
  const returned = Buffer.alloc(4);
  for (let size = 4096; size <= 1 << 24; size *= 2) {
    const pids = Buffer.alloc(size);
    if (!kernel.K32EnumProcesses(pids, size, returned)) return undefined;
    const bytes = returned.readUInt32LE(0);
    if (bytes < size) return Array.from({ length: bytes / 4 }, (_, i) => pids.readUInt32LE(i * 4));
  }
  return undefined;
}

function loadKernel32(): Kernel32 | undefined {
  if (kernel32 === undefined) {
    kernel32 = null;
    if (process.platform === "win32") {
      try {
        kernel32 = withoutFfiWarning(() => {
          const ffi = process.getBuiltinModule("node:ffi") as typeof Ffi | undefined;
          return ffi ? ffi.dlopen("kernel32.dll", KERNEL32).functions : null;
        });
      } catch {
        // Off (--no-experimental-ffi), denied (--permission without --allow-ffi) or changed.
      }
    }
  }
  return kernel32 ?? undefined;
}

/**
 * Runs `load` without node:ffi's ExperimentalWarning, which would otherwise
 * print on every command that checks for a running X4. Any other warning
 * still prints.
 */
function withoutFfiWarning<T>(load: () => T): T {
  const emit = process.emitWarning;
  process.emitWarning = function (this: NodeJS.Process, warning: string | Error, ...rest: unknown[]) {
    if (isFfiExperimentalWarning(warning, rest[0])) return;
    return (emit as (...args: unknown[]) => void).call(this, warning, ...rest);
  } as typeof process.emitWarning;
  try {
    return load();
  } finally {
    process.emitWarning = emit;
  }
}

/** Whether `emitWarning(warning, option)` is node:ffi's ExperimentalWarning. */
function isFfiExperimentalWarning(warning: string | Error, option: unknown): boolean {
  const message = typeof warning === "string" ? warning : warning.message;
  const type = typeof option === "string" ? option : (option as { type?: string } | undefined)?.type;
  const resolved = type ?? (warning instanceof Error ? warning.name : "Warning");
  return resolved === "ExperimentalWarning" && /\bFFI\b/.test(message);
}
