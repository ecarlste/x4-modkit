import { describe, expect, test } from "vitest";
import { detectPathHost, toNativePath, type PathHost } from "x4-modkit";

// Every case passes its host explicitly, so both conversion branches run on
// every CI runner, ubuntu and windows alike.
const wsl: PathHost = { kind: "wsl", automountRoot: "/mnt/" };
const windows: PathHost = { kind: "windows" };
const posix: PathHost = { kind: "posix" };

describe("toNativePath on WSL", () => {
  test("a Windows drive path maps under the automount root, drive letter lowercased", () => {
    expect(toNativePath("E:\\Games\\X4 Foundations", wsl)).toBe("/mnt/e/Games/X4 Foundations");
    expect(toNativePath("e:/Games/X4/", wsl)).toBe("/mnt/e/Games/X4/");
    expect(toNativePath("C:\\", wsl)).toBe("/mnt/c/");
  });

  test("a custom automount root is respected", () => {
    expect(toNativePath("D:\\mods", { kind: "wsl", automountRoot: "/win/" })).toBe("/win/d/mods");
  });

  test("a \\\\wsl$ or \\\\wsl.localhost path maps to the distro's own path", () => {
    expect(toNativePath("\\\\wsl$\\Ubuntu\\home\\me\\mod", wsl)).toBe("/home/me/mod");
    expect(toNativePath("\\\\wsl.localhost\\Ubuntu\\home\\me", wsl)).toBe("/home/me");
  });

  test("a Linux path is unchanged", () => {
    expect(toNativePath("/home/me/x4", wsl)).toBe("/home/me/x4");
    expect(toNativePath("relative/x4", wsl)).toBe("relative/x4");
  });
});

describe("toNativePath on Windows", () => {
  test("a WSL automount path maps back to a drive path", () => {
    expect(toNativePath("/mnt/e/Games/X4", windows)).toBe("E:\\Games\\X4");
    expect(toNativePath("/mnt/c", windows)).toBe("C:\\");
  });

  test("a Windows path is unchanged", () => {
    expect(toNativePath("E:\\Games\\X4", windows)).toBe("E:\\Games\\X4");
    expect(toNativePath("/mnt/data/x4", windows)).toBe("/mnt/data/x4");
  });
});

describe("toNativePath elsewhere", () => {
  test("any path is unchanged on plain Linux or macOS", () => {
    expect(toNativePath("E:\\Games\\X4", posix)).toBe("E:\\Games\\X4");
    expect(toNativePath("/mnt/e/x4", posix)).toBe("/mnt/e/x4");
  });

  test("without a host it uses the running system's and leaves a native absolute path alone", () => {
    const native = process.platform === "win32" ? "C:\\Games\\X4" : "/opt/x4";
    expect(toNativePath(native)).toBe(native);
  });
});

describe("detectPathHost", () => {
  const files = (contents: Record<string, string>) => (path: string) => contents[path];

  test("WSL_DISTRO_NAME means WSL, with the default automount root", () => {
    const host = detectPathHost({ platform: "linux", env: { WSL_DISTRO_NAME: "Ubuntu" }, readFile: files({}) });
    expect(host).toEqual({ kind: "wsl", automountRoot: "/mnt/" });
  });

  test("a Microsoft kernel in /proc/version means WSL", () => {
    const host = detectPathHost({
      platform: "linux",
      env: {},
      readFile: files({ "/proc/version": "Linux version 6.6.87.2-microsoft-standard-WSL2 (gcc)" }),
    });
    expect(host.kind).toBe("wsl");
  });

  test("the automount root comes from /etc/wsl.conf, with a trailing slash", () => {
    const host = detectPathHost({
      platform: "linux",
      env: { WSL_DISTRO_NAME: "Ubuntu" },
      readFile: files({ "/etc/wsl.conf": "[boot]\nsystemd=true\n\n[automount]\nenabled = true\nroot = /win\n" }),
    });
    expect(host).toEqual({ kind: "wsl", automountRoot: "/win/" });
  });

  test("a root key outside [automount] is ignored", () => {
    const host = detectPathHost({
      platform: "linux",
      env: { WSL_DISTRO_NAME: "Ubuntu" },
      readFile: files({ "/etc/wsl.conf": "[other]\nroot = /nope/\n" }),
    });
    expect(host).toEqual({ kind: "wsl", automountRoot: "/mnt/" });
  });

  test("plain Linux is posix, and win32 is windows", () => {
    const linux = detectPathHost({ platform: "linux", env: {}, readFile: files({ "/proc/version": "Linux 6.1" }) });
    const win = detectPathHost({ platform: "win32", env: {}, readFile: files({}) });
    expect(linux).toEqual({ kind: "posix" });
    expect(win).toEqual({ kind: "windows" });
  });
});
