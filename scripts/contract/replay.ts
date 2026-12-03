// The contract gate, replay layer (ADR 0002): runs the last release tag's
// behavioural contract tests (contract/tests/) against the current code.
//
//   npm run contract:replay                   against the last release tag
//   npm run contract:replay -- --base <ref>   against <ref>
//   npm run contract:replay -- --release vX.Y.Z
//                                             against the release before vX.Y.Z
//
// The tests import only `x4-modkit`, `x4-modkit/testing`, `x4-modkit/zod`, `x4-mod-mcp` and `zod`, so the
// old tests exercise the new code. Skipped while no release tag exists.
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { filesAt, lastReleaseTag } from "./git.ts";

const { values } = parseArgs({ options: { base: { type: "string" }, release: { type: "string" } } });
const root = process.cwd();
const base = values.base ?? lastReleaseTag(root, values.release ? `${values.release}^` : "HEAD");

if (!base) {
  console.log("contract replay: no release tag yet; skipped.");
} else {
  const tests = filesAt(root, base, "contract/tests");
  if (tests.size === 0) {
    console.log(`contract replay: ${base} has no contract/tests; skipped.`);
  } else {
    const target = join(root, "contract/.replay");
    rmSync(target, { recursive: true, force: true });
    for (const [path, text] of tests) {
      mkdirSync(dirname(join(target, path)), { recursive: true });
      writeFileSync(join(target, path), text);
    }
    console.log(`contract replay: running ${base}'s contract tests against this checkout`);
    const npx = process.platform === "win32" ? "npx.cmd" : "npx";
    const run = spawnSync(npx, ["vitest", "run", "--project", "replay"], {
      cwd: root,
      stdio: "inherit",
      shell: process.platform === "win32",
      env: { ...process.env, X4_MODKIT_REPLAY: "1", CI: "1" },
    });
    process.exitCode = run.status ?? 1;
  }
}
