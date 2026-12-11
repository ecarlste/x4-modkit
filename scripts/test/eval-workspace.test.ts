import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

// The game-test-runner suite's workspace.sh, as a case's scaffold.sh calls it: from the workspace, with its mode and
// the case's folder. X4MK_EVAL_NOW stands in for the clock, and TZ (UTC unless a test names one) for the machine's zone.
const run = promisify(execFile);
const suite = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "evals", "game-test-runner");
const workspaces: string[] = [];
afterEach(async () => {
  await Promise.all(workspaces.splice(0).map((w) => rm(w, { recursive: true, force: true })));
});

async function scaffold(mode: "run" | "explain", caseName: string, now?: string, tz = "UTC") {
  const workspace = await mkdtemp(join(tmpdir(), "x4mk-eval-workspace-"));
  workspaces.push(workspace);
  const env = { PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ""}`, TZ: tz, ...(now && { X4MK_EVAL_NOW: now }) };
  await run("bash", [join(suite, "workspace.sh"), mode, join(suite, caseName)], { cwd: workspace, env });
  return workspace;
}

const json = async (path: string) => JSON.parse(await readFile(path, "utf8"));

// Paid evals run only where the CLI's OS sandbox does (bubblewrap on Linux), never on Windows, where Git Bash copies
// the workspace's node_modules/.bin symlink to the stand-in instead of linking it.
const evalHost = process.platform !== "win32";

describe.runIf(evalHost)("workspace.sh run", () => {
  it("re-dates the record so the run ended a minute before the scaffold", async () => {
    const workspace = await scaffold("run", "passing-run", "2026-12-11T20:00:00.000Z");
    const record = join(workspace, "runs", "mymod", "20261211-195832");
    expect(await readdir(join(workspace, "runs", "mymod"))).toEqual(["20261211-195832"]);

    const summary = await json(join(record, "summary.json"));
    expect(summary).toMatchObject({ runId: "20261211-195832", started: "2026-12-11T19:57:52.000Z", ended: "2026-12-11T19:59:00.000Z" });
    expect(summary.checks.log.log).toEqual({
      path: join(record, "debuglog.txt"),
      header: { started: "2026-12-11T19:58:32", gameVersion: "8.00", build: "590967" },
    });
    expect((await readFile(join(record, "debuglog.txt"), "utf8")).split("\n")[0]).toBe("Logfile started, time Fri Dec 11 19:58:32 2026");
  });

  it("writes the run id and the log's times on the local clock, as the game does, and the summary's in UTC", async () => {
    // Evening of the 11th in Denver is already the 12th in UTC.
    const workspace = await scaffold("run", "passing-run", "2026-12-12T02:00:00.000Z", "America/Denver");
    const record = join(workspace, "runs", "mymod", "20261211-185832");
    const summary = await json(join(record, "summary.json"));
    expect(summary).toMatchObject({ runId: "20261211-185832", started: "2026-12-12T01:57:52.000Z", ended: "2026-12-12T01:59:00.000Z" });
    expect(summary.checks.log.log.header.started).toBe("2026-12-11T18:58:32");
    expect((await readFile(join(record, "debuglog.txt"), "utf8")).split("\n")[0]).toBe("Logfile started, time Fri Dec 11 18:58:32 2026");
  });

  it("replays the re-dated run from the stand-in runner", async () => {
    const workspace = await scaffold("run", "passing-run", "2026-12-11T20:00:00.000Z");
    const replay = await run(process.execPath, [join(workspace, "node_modules", ".bin", "x4-mod-runner"), "run", "--tier", "smoke", "--json"], {
      cwd: workspace,
    });
    expect(JSON.parse(replay.stdout)).toMatchObject({ runId: "20261211-195832" });
    expect(replay.stderr).toContain("Deployed (run 20261211-195832):");
    expect(replay.stderr).toContain(`Run record: ${join(workspace, "runs", "mymod", "20261211-195832")}\n`);
    expect(replay.stderr).not.toMatch(/2026112|@REPO@|@ARCHIVE@/);
  });

  it("pads a single-digit day in the log's header as the game does", async () => {
    const workspace = await scaffold("run", "victim-bailed", "2026-12-03T08:00:00.000Z");
    const [id] = await readdir(join(workspace, "runs", "mymod"));
    const log = await readFile(join(workspace, "runs", "mymod", id!, "debuglog.txt"), "utf8");
    expect(log.split("\n")[0]).toMatch(/^Logfile started, time Thu Dec {2}3 07:\d\d:\d\d 2026$/);
  });
});

describe.runIf(evalHost)("workspace.sh explain", () => {
  it("leaves the record's dates as they are, since the prompt names its run id", async () => {
    const workspace = await scaffold("explain", "timeout", "2026-12-11T20:00:00.000Z", "America/Denver");
    expect(await readdir(join(workspace, "runs", "mymod"))).toEqual(["20261101-224816"]);
    expect(await json(join(workspace, "runs", "mymod", "20261101-224816", "summary.json"))).toMatchObject({ runId: "20261101-224816" });
  });
});
