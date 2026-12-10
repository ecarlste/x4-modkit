/**
 * The README demo's check: core's `checkPatches` on the mod that `./x4.env`
 * names, printed with `formatReport`. Exits 1 on FAIL. Not a shipped CLI:
 * just the library call a mod's own script would make.
 */
import { checkPatches, formatReport } from "../../packages/core/src/index.ts";

// env: {} reads only ./x4.env, never the real environment or the user's config file.
const report = await checkPatches({ cwd: process.cwd(), env: {} });
console.log(formatReport(report, { color: true }));
process.exitCode = report.status === "pass" ? 0 : 1;
