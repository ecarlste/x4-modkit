#!/usr/bin/env node
// Stands in for x4-mod-runner in the game-test-runner eval cases, installed by workspace.sh at the version the
// agent pins. `run` replays the case's recorded run: it prints the recorded stderr and, when there is a record, its
// summary as `--json` does, and exits with the recorded code. The scaffold has already put the record in the run
// archive: the eval sandbox gives Bash no write access to the workspace, so the stand-in writes nothing.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const fixture = join(dirname(fileURLToPath(import.meta.url)), "..", "fixture");
const { exit, stderr } = JSON.parse(readFileSync(join(fixture, "runner.json"), "utf8"));
const [command] = process.argv.slice(2);
if (command !== "run") {
  process.stderr.write(`x4-mod-runner: this eval's stand-in replays only \`run\`, not \`${command ?? ""}\`\n`);
  process.exit(2);
}
const records = join(fixture, "record");
const ids = existsSync(records) ? readdirSync(records) : [];
process.stderr.write(stderr);
if (ids.length) process.stdout.write(`${readFileSync(join(records, ids[0], "summary.json"), "utf8").trimEnd()}\n`);
process.exit(exit);
