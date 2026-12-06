// The fake game: a stand-in for X4 that tests set as X4_EXE. global-setup.ts builds it into a
// Node single executable application, so the runner launches, probes and kills a real executable.
//
// It reads its case script (a FakeGameScript as JSON) from the file named by X4_FAKE_GAME_SCRIPT,
// then runs the script's steps in order. With no script it exits 0 at once. This file must stay
// self-contained (node: imports only): it is type-stripped and bundled as is.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { FakeGameScript, FakeGameStart } from "./script.ts";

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

// Like X4 on a profile's first launch: write a config.xml when there is none.
if (script.config !== undefined && script.profileRoot !== undefined) {
  const config = join(script.profileRoot, arg("-personalfolderid") ?? "", "config.xml");
  if (!existsSync(config)) {
    mkdirSync(join(config, ".."), { recursive: true });
    writeFileSync(config, script.config);
  }
}

if (script.started) {
  const snapshot: FakeGameStart["snapshot"] = {};
  for (const [name, path] of Object.entries(script.snapshot ?? {})) {
    if (!existsSync(path)) snapshot[name] = null;
    else snapshot[name] = statSync(path).isDirectory() ? readdirSync(path).sort() : readFileSync(path, "utf8");
  }
  const start: FakeGameStart = { args, pid: process.pid, token: process.env.X4_GAME_LOCK_TOKEN, snapshot };
  writeFileSync(script.started, JSON.stringify(start));
}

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
