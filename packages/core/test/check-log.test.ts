import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { checkLog, logStack, resolveStack, type LogCheckReport } from "x4-modkit";
import { contentXml, diff, fakeInstall, layer } from "x4-modkit/testing";

const HEADER = "Logfile started, time Wed Dec 02 22:18:32 2026";

async function install() {
  return await fakeInstall({
    vanilla: layer({ catalogs: [{ "md/notifications.xml": '<mdscript name="Notifications"/>', "aiscripts/move.race.xml": '<aiscript name="move.race"/>' }] }),
    extensions: {
      swi_folder: layer({
        content: contentXml({ id: "SW Interworlds" }),
        catalogs: [{ "md/swi.xml": '<?xml version="1.0"?>\n<!-- c --><mdscript name="SWI_Main" xmlns:xsi="x"/>' }],
      }),
      x4mk_mod: layer({
        content: contentXml({ id: "x4mk", dependencies: ["SW Interworlds"] }),
        loose: {
          "md/mod.xml": "<mdscript name='X4MK_L'><cues/></mdscript>",
          "md/patch.xml": diff({ op: "remove", sel: "/mdscript/x" }),
          "aiscripts/order.x4mk.xml": '<aiscript name="order.x4mk"/>',
          "md/sub/unread.xml": '<mdscript name="Unread"/>',
        },
      }),
    },
  });
}

async function logIn(dir: string, lines: string[]) {
  const path = join(dir, "debuglog.txt");
  await writeFile(path, [HEADER, ...lines].map((l) => `${l}\n`).join(""));
  return path;
}

const layers = (report: LogCheckReport) => report.findings.map((f) => f.subject.kind === "log" && [f.subject.line.text, f.subject.line.layer ?? null]);

describe("logStack", () => {
  test("names each layer by folder, content id, MD script and aiscript names", async () => {
    await using fixture = await install();

    const names = await logStack(await resolveStack(fixture.path, "x4mk"));

    expect(names.layers).toEqual([
      { id: "vanilla", names: ["move.race", "Notifications"] },
      { id: "SW Interworlds", folder: "swi_folder", names: ["swi_folder", "SW Interworlds", "SWI_Main"] },
      { id: "x4mk", folder: "x4mk_mod", names: ["x4mk_mod", "x4mk", "order.x4mk", "X4MK_L"] },
    ]);
    expect(names.summary.order).toEqual(["vanilla", "SW Interworlds", "x4mk"]);
  });
});

describe("checkLog", () => {
  test("reads X4_LOG, judges its error lines with the layer each names, and reports the header", async () => {
    await using fixture = await install();
    const path = await logIn(fixture.path, [
      "[Init   ] 0.00 Starting new game using gamestart 'x' in 8.00 (590967)",
      "[=ERROR=] 0.00 Error in MD cue md.X4MK_L.Start[0x1]: boom",
      "[=ERROR=] 0.00 Error in MD cue md.SWI_Main.Start[0x1]: boom",
      "[=ERROR=] 0.00 Error in AI script move.race on entity 0x1: x",
      "[=ERROR=] 0.00 CheckGzipHeader() failed",
      "[Scripts] 0.00 *** Context:md.X4MK_L.Start: hi",
    ]);
    await writeFile(
      join(fixture.path, "x4-allowlist.json"),
      JSON.stringify({ entries: [{ log: { match: "^CheckGzipHeader", example: "CheckGzipHeader() failed" }, reason: "engine noise" }] }),
    );

    const report = await checkLog({ cwd: fixture.path, env: { X4_PATH: fixture.path, X4_LOG: path }, stack: { top: "x4mk" } });

    expect(report.status).toBe("fail");
    expect(report.log).toEqual({ path, header: { started: "2026-12-02T22:18:32", gameVersion: "8.00", build: "590967" } });
    expect(layers(report)).toEqual([
      ["Error in MD cue md.X4MK_L.Start[0x1]: boom", "x4mk"],
      ["Error in MD cue md.SWI_Main.Start[0x1]: boom", "SW Interworlds"],
      ["Error in AI script move.race on entity 0x1: x", "vanilla"],
      ["CheckGzipHeader() failed", null],
    ]);
    expect(report.findings.map((f) => f.verdict)).toEqual(["unallowed", "unallowed", "unallowed", "allowed"]);
    expect(report.stack?.top).toBe("x4mk");
  });

  test("judge keeps other layers' lines as info and still judges unowned ones", async () => {
    await using fixture = await install();
    const path = await logIn(fixture.path, [
      "[=ERROR=] 0.00 Error in MD cue md.X4MK_L.Start[0x1]: boom",
      "[=ERROR=] 0.00 Error in MD cue md.SWI_Main.Start[0x1]: boom",
      "[=ERROR=] 0.00 Error in AI script move.race on entity 0x1: x",
      "[=ERROR=] 0.00 CheckGzipHeader() failed",
    ]);

    const report = await checkLog({ cwd: fixture.path, env: { X4_PATH: fixture.path }, path, stack: { top: "x4mk" }, judge: ["x4mk"] });

    expect(report.findings.map((f) => [f.verdict, f.why ?? null])).toEqual([
      ["unallowed", null],
      ["info", "not-judged-layer"],
      ["info", "not-judged-layer"],
      ["unallowed", null],
    ]);
  });

  test("unowned info keeps unowned lines as info", async () => {
    await using fixture = await install();
    const path = await logIn(fixture.path, ["[=ERROR=] 0.00 Error in MD cue md.X4MK_L.Start[0x1]: boom", "[=ERROR=] 0.00 CheckGzipHeader() failed"]);

    const report = await checkLog({ cwd: fixture.path, env: { X4_PATH: fixture.path }, path, stack: { top: "x4mk" }, judge: ["x4mk"], unowned: "info" });

    expect(report.findings.map((f) => [f.verdict, f.why ?? null])).toEqual([
      ["unallowed", null],
      ["info", "unowned"],
    ]);
  });

  test("path, scope, levels and trace", async () => {
    await using fixture = await install();
    const path = await logIn(fixture.path, [
      "[=ERROR=] 0.00 before",
      "[Scripts] 0.00 RUN START",
      "[FileIO ] 0.00 File I/O: Failed to verify the file signature for file '.\\extensions\\x4mk_mod\\md\\mod.xml' (error: 14)",
      "[FileIO ] 0.00 File I/O: Failed to verify the file signature for file '.\\md\\notifications.xml' (error: 13)",
      "[=ERROR=] 0.00 x.xml(1): Warning while parsing expression: y",
    ]);

    const report = await checkLog({
      cwd: fixture.path,
      env: { X4_PATH: fixture.path },
      path,
      stack: { top: "x4mk" },
      scope: { marker: "RUN START" },
      levels: ["error", "warning"],
      trace: true,
    });

    expect(report.findings.map((f) => f.subject.kind === "log" && f.subject.line.text)).toEqual(["x.xml(1): Warning while parsing expression: y"]);
    expect(report.log?.trace).toEqual([
      { line: 4, path: "extensions/x4mk_mod/md/mod.xml", error: 14, layer: "x4mk" },
      { line: 5, path: "md/notifications.xml", error: 13, layer: "vanilla" },
    ]);
  });

  test("a relative path is read against cwd, never the process's working folder", async () => {
    await using fixture = await install();
    const path = await logIn(fixture.path, ["[=ERROR=] 0.00 x"]);
    expect(process.cwd()).not.toBe(fixture.path);

    const report = await checkLog({ cwd: fixture.path, env: { X4_PATH: fixture.path }, path: "debuglog.txt", stack: { top: "vanilla" } });

    expect(report.status).not.toBe("not-checked");
    expect(report.log?.path).toBe(path);
  });

  test("an empty scope is not-checked with nothing-to-check", async () => {
    await using fixture = await install();
    const path = await logIn(fixture.path, ["[=ERROR=] 0.00 x"]);

    const report = await checkLog({ cwd: fixture.path, env: { X4_PATH: fixture.path }, path, scope: { marker: "nope" }, stack: { top: "vanilla" } });

    expect(report).toMatchObject({ status: "not-checked", reason: { code: "nothing-to-check", details: { scope: { marker: "nope" } } } });
    expect(report.log?.header.started).toBe("2026-12-02T22:18:32");
  });

  test("an unreadable log is not-checked with log-unreadable", async () => {
    await using fixture = await install();
    const path = join(fixture.path, "missing.txt");

    const report = await checkLog({ cwd: fixture.path, env: { X4_PATH: fixture.path }, path, stack: { top: "vanilla" } });

    expect(report).toMatchObject({ status: "not-checked", reason: { code: "log-unreadable", details: { path } } });
    expect(report.log).toBeUndefined();
  });

  test("without a path or X4_LOG it is not-checked with config-missing-key, never guessing", async () => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "x4-log-"));

    const report = await checkLog({ cwd: dir.path, env: {} });

    expect(report).toMatchObject({ status: "not-checked", reason: { code: "config-missing-key", details: { key: "X4_LOG" } } });
  });

  test("with no top, no X4_MOD_PATH and no mod in the repo it is not-checked with mod-not-found", async () => {
    await using fixture = await install();
    const path = await logIn(fixture.path, ["[=ERROR=] 0.00 x"]);
    await using repo = await mkdtempDisposable(join(tmpdir(), "x4-repo-"));
    await mkdir(join(repo.path, ".git"));

    const report = await checkLog({ cwd: repo.path, env: { X4_PATH: fixture.path }, path });

    expect(report).toMatchObject({ status: "not-checked", reason: { code: "mod-not-found", details: { folders: [repo.path] } } });
  });
});
