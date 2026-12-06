// The fake game: a stand-in for X4 that tests set as X4_EXE. global-setup.ts builds it into a
// Node single executable application, so the runner launches, probes and kills a real executable.
//
// It reads its case script (a FakeGameScript as JSON) from the file named by X4_FAKE_GAME_SCRIPT,
// then runs the script's steps in order. With no script it exits 0 at once. This file must stay
// self-contained (node: imports only): it is type-stripped and bundled as is.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { FakeGameScript } from "./script.ts";

const args = process.argv.slice(2);
const scriptPath = process.env.X4_FAKE_GAME_SCRIPT;
const script: FakeGameScript = scriptPath ? JSON.parse(readFileSync(scriptPath, "utf8")) : { steps: [] };

/** The value after `flag` on the command line, as X4 reads it. */
const arg = (flag: string) => {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
};

// The log lands where X4 puts it: <profile root>/<-personalfolderid>/<-logfile>.
const logPath =
  script.profileRoot !== undefined
    ? join(script.profileRoot, arg("-personalfolderid") ?? "", arg("-logfile") ?? "debuglog.txt")
    : undefined;

if (script.started) writeFileSync(script.started, JSON.stringify({ args, pid: process.pid }));

for (const step of script.steps) {
  if ("log" in step) {
    if (!logPath) throw new Error("fake game: a log step needs profileRoot");
    mkdirSync(join(logPath, ".."), { recursive: true });
    appendFileSync(logPath, `${step.log}\n`);
  } else if ("wait" in step) {
    await sleep(step.wait);
  } else if ("hang" in step) {
    // Until killed.
    setInterval(() => {}, 60_000);
    await new Promise(() => {});
  } else {
    process.exit(step.exit);
  }
}
