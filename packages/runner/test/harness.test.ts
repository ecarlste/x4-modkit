// The harness extension's MD, as the package ships it. Nothing here runs it (only X4 can: the opt-in real-game
// project does); these tests read it as data, holding it to the spec's interface and sequence: its contract names, and
// each log line the spec names coming from the cue or library that owns that step.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SaxesParser } from "saxes";
import { describe, expect, test } from "vitest";

const HARNESS = join(import.meta.dirname, "../harness/x4modkit_harness");

type Element = { name: string; attributes: Record<string, string>; children: Element[] };

function parse(path: string): Element {
  const root: Element = { name: "#document", attributes: {}, children: [] };
  const stack = [root];
  const parser = new SaxesParser();
  parser.on("opentag", (node) => {
    const element: Element = { name: node.name, attributes: node.attributes as Record<string, string>, children: [] };
    stack.at(-1)!.children.push(element);
    if (!node.isSelfClosing) stack.push(element);
  });
  parser.on("closetag", (node) => {
    if (!node.isSelfClosing) stack.pop();
  });
  parser.write(readFileSync(path, "utf8")).close();
  return root.children[0]!;
}

function* descendants(element: Element): Generator<Element> {
  for (const child of element.children) {
    yield child;
    yield* descendants(child);
  }
}

const md = parse(join(HARNESS, "md", "x4modkit_harness.xml"));
const roots = md.children.find((c) => c.name === "cues")!.children;
const named = (name: string) => {
  const found = roots.find((c) => c.attributes.name === name);
  if (!found) throw new Error(`no root cue or library ${name}`);
  return found;
};
/** The text of every line a cue or library logs through Log, and every value it passes. */
const logged = (element: Element) =>
  [...descendants(element)].filter((e) => e.name === "run_actions" && e.attributes.ref === "Log").map((e) => e.children[0]!.attributes.value!);
const has = (element: Element, name: string, attributes: Record<string, string> = {}) =>
  [...descendants(element)].some((e) => e.name === name && Object.entries(attributes).every(([k, v]) => e.attributes[k] === v));

describe("the harness extension", () => {
  test("is the contract's extension and MD script, with the contract's cues", () => {
    expect(readFileSync(join(HARNESS, "content.xml"), "utf8")).toMatch(/<content id="x4modkit_harness"[^>]* enabled="0"/);
    expect(md.attributes.name).toBe("X4Modkit_Harness");
    for (const cue of ["Report", "Info", "Ready", "Test_Ended", "Run"]) expect(named(cue).name).toBe("cue");
    expect(has(named("Log"), "debug_text", { text: "Run.$marker + ' ' + $Text" })).toBe(true);
    expect(readFileSync(join(HARNESS, "ui.xml"), "utf8")).toContain('<file name="ui/x4modkit_harness.lua"/>');
    expect(readFileSync(join(HARNESS, "ui", "x4modkit_harness.lua"), "utf8")).toMatch(/^local gamestart = nil$/m);
  });

  test("Report counts one result from the running test, an unknown $result as FAIL, and logs a late or second report", () => {
    const report = named("Report");
    expect(report.attributes.instantiate).toBe("true");
    expect(logged(report)).toEqual([expect.stringMatching(/^'run info: late report /)]);
    const ends = [...descendants(report)].filter((e) => e.name === "run_actions" && e.attributes.ref === "End_Test");
    const results = ends.map((e) => e.children.find((p) => p.attributes.name === "Result")!.attributes.value);
    expect(results).toEqual(["$result", "'FAIL'"]);
    expect(has(report, "do_if", { value: "$result == 'PASS' or $result == 'FAIL' or $result == 'SKIP'" })).toBe(true);
  });

  test("Info logs the running test's info line, or a late report", () => {
    expect(logged(named("Info"))).toEqual(["'test %s: info: %s'.[State.$current.$id, event.param]", expect.stringMatching(/^'run info: late report /)]);
  });

  test("a test's end logs its result, signals Test_Ended with its id, result and reason, and moves on 3 s later", () => {
    const end = named("End_Test");
    expect(logged(end)).toEqual(["'test %s: %s: %s'.[$id, $Result, $Detail]"]);
    expect(has(end, "signal_cue_instantly", { cue: "Test_Ended", param: "table[$id = $id, $result = $Result, $reason = $Reason]" })).toBe(true);
    expect(has(named("Next_Test_Later"), "delay", { exact: "3s" })).toBe(true);
  });

  test("the harness owns each test's limit: a passed one logs FAIL: limit <x> passed, with reason limit", () => {
    const limit = named("Limit");
    const end = [...descendants(limit)].find((e) => e.attributes.ref === "End_Test")!;
    expect(Object.fromEntries(end.children.map((p) => [p.attributes.name, p.attributes.value]))).toEqual({
      Result: "'FAIL'",
      Detail: "'limit %s passed'.[State.$current.$limittext]",
      Reason: "'limit'",
    });
  });

  test("Next_Test skips unselected tests and tests with no limit for the timing, starts the rest with event.param, and ends the run", () => {
    const next = named("Next_Test");
    expect(logged(next)).toEqual([
      "'test %s: SKIP: not selected'.[$t.$id]",
      "'test %s: SKIP: no limit for timing %s'.[$t.$id, Run.$timing]",
      "'test %s: start'.[$t.$id]",
      "'run end: %s passed, %s failed, %s skipped'.[State.$passed, State.$failed, State.$skipped]",
    ]);
    expect(has(next, "signal_cue_instantly", { cue: "$t.$cue", param: "$t.$param" })).toBe(true);
    expect(has(next, "set_value", { name: "State.$seta", exact: "$t.$speed == 'seta'" })).toBe(true);
    expect(has(next, "run_actions", { ref: "Keep_Player_Safe" })).toBe(true);
    expect(has(next, "signal_cue", { cue: "Quit" })).toBe(true);
    expect(has(named("Quit"), "delay", { exact: "3s" }) && has(named("Quit"), "quit_to_desktop")).toBe(true);
  });

  // Inside an instance, a cue's own name means that instance, which nothing listens to: a skip that signalled
  // Next_Test by name stalled the run (#235). Moving on from a skip signals the static cue.
  test("Next_Test moves on from each kind of skipped test by signalling the static cue", () => {
    // Each skip branch: the block that itself logs a SKIP line.
    const skips = [...descendants(named("Next_Test"))].filter((e) =>
      e.children.some((c) => c.name === "run_actions" && c.attributes.ref === "Log" && c.children[0]!.attributes.value!.includes("SKIP")),
    );
    expect(skips.map((e) => e.children.filter((c) => c.name === "signal_cue").map((c) => c.attributes.cue))).toEqual([
      ["Next_Test.static"],
      ["Next_Test.static"],
    ]);
  });

  test("no instantiated cue signals itself by its bare name", () => {
    const selfSignals = roots
      .filter((c) => c.name === "cue" && c.attributes.instantiate === "true")
      .filter((c) => ["signal_cue", "signal_cue_instantly"].some((action) => has(c, action, { cue: c.attributes.name! })))
      .map((c) => c.attributes.name);
    expect(selfSignals).toEqual([]);
  });

  test("waits for Ready up to the ready limit, logging when it passed, then settles 5 s", () => {
    const begin = named("Begin");
    expect(has(begin, "check_value", { value: "Ready.state == cuestate.complete or player.age ge $since + Run.$readylimit" })).toBe(true);
    expect(logged(begin)).toEqual(["'run info: not ready after %s'.[Run.$readylimittext]"]);
    expect(has(begin, "delay", { exact: "5s" })).toBe(true);
  });

  test("logs run start once a game, then every run parameter", () => {
    const start = named("Start_Run");
    expect(start.attributes.instantiate).toBeUndefined();
    const lines = logged(start);
    expect(lines[0]).toBe("'run start: %s tests'.[Run.$tests.count]");
    const params = lines.slice(1).join(" ");
    for (const param of ["Run.$tier", "Run.$gamestart", "Run.$timing", "Run.$readylimittext", "Run.$marker", "Run.$selection.count"]) expect(params).toContain(param);
  });

  test("only the harness toggles SETA, 3 s apart, and logs when it can't activate", () => {
    const on = named("Keep_Seta_On");
    const off = named("Keep_Seta_Off");
    for (const loop of [on, off]) {
      expect(has(loop, "toggle_timewarp")).toBe(true);
      expect([...descendants(loop)].find((e) => e.name === "check_value")!.attributes.value).toContain("player.age ge State.$toggledat + 3s");
    }
    expect(logged(on)).toEqual([expect.stringMatching(/^'run info: SETA can not activate/)]);
  });

  test("keeps the player alive and logs each step, and keeps a 60 s heartbeat", () => {
    const safe = named("Keep_Player_Safe");
    for (const action of ["pause_spacesuit_oxygen", "set_object_min_hull", "teleport_player"]) expect(has(safe, action)).toBe(true);
    expect(has(safe, "set_object_min_hull", { exact: "25" })).toBe(true);
    expect(logged(safe).every((line) => line.startsWith("'run info: "))).toBe(true);
    expect(logged(safe)).toHaveLength(4);
    expect(has(named("Player_Ejected"), "run_actions", { ref: "Keep_Player_Safe" })).toBe(true);
    expect(named("Heartbeat").attributes.checkinterval).toBe("60s");
  });
});
