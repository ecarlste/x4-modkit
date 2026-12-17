import { execFileSync } from "node:child_process";
import { mkdtempDisposable } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

const repoRoot = join(import.meta.dirname, "../..");

const git = (args: string[], input?: string) =>
  execFileSync("git", args, { cwd: repoRoot, encoding: "utf8", input, stdio: ["pipe", "pipe", "pipe"] });

// Git for Windows' installer sets core.autocrlf=true, which turns LF into CRLF on checkout unless .gitattributes says
// otherwise. The contract gate and the generated-schema tests compare bytes, so a clone must check out what was
// committed (#257). core.autocrlf=true converts on any platform, so this reproduces a Windows clone here.
test("a checkout with core.autocrlf=true writes every file exactly as committed", async () => {
  await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-line-endings-"));
  git(["-c", "core.autocrlf=true", "checkout-index", "--all", "--force", `--prefix=${dir.path}/`]);

  const entries = git(["ls-files", "--stage", "-z"])
    .split("\0")
    .filter(Boolean)
    .map((line) => {
      const [meta, path] = line.split("\t") as [string, string];
      return { blob: meta.split(" ")[1], path };
    });
  const written = git(["hash-object", "--no-filters", "--stdin-paths"], entries.map((e) => join(dir.path, e.path)).join("\n"))
    .trim()
    .split("\n");

  expect(entries.filter((e, i) => written[i] !== e.blob).map((e) => e.path)).toEqual([]);
});
