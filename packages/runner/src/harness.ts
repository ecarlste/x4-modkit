// The harness extension this package ships (harness/x4modkit_harness/), and the run parameters a run generates
// into its deployed copy: the MD `Run` cue and the Lua autostart's gamestart line. Contract: the extension id, the
// MD script and cue names, and the log grammar (see the MD file's header).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { formatDuration } from "./duration.ts";
import type { DeclaredTest, DeclaredTier, TestPlan } from "./tests-xml.ts";

/** The harness extension's content id: its folder name in the install. Contract. */
export const HARNESS_ID = "x4modkit_harness";

/** The harness's MD script name. Contract. */
export const HARNESS_SCRIPT = "X4Modkit_Harness";

/** The cues a test extension uses: it signals Report, Info and Ready, listens to Test_Ended and reads Run. Contract. */
export const HARNESS_CUES = ["Info", "Ready", "Report", "Run", "Test_Ended"] as const;

/**
 * The log grammar: every line the harness logs, after the mod's marker. `<result>` is one of
 * {@link LOG_RESULTS} (another word counts as FAIL). Contract: core's `checkGameTests` judges these.
 */
export const LOG_GRAMMAR = [
  "<marker> run start: <n> tests",
  "<marker> run info: <text>",
  "<marker> test <id>: start",
  "<marker> test <id>: <result>: <detail>",
  "<marker> test <id>: info: <text>",
  "<marker> run end: <p> passed, <f> failed, <s> skipped",
] as const;

/** A test's results, as `Report` takes them and the log grammar writes them. Contract. */
export const LOG_RESULTS = ["PASS", "FAIL", "SKIP"] as const;

/** The harness's MD file and Lua autostart, relative to its folder. */
export const HARNESS_MD = "md/x4modkit_harness.xml";
export const HARNESS_LUA = "ui/x4modkit_harness.lua";

/** The harness extension's source folder in this package: deployed fresh, at this package's version, every run. */
export function harnessFolder(): string {
  return fileURLToPath(new URL(`../harness/${HARNESS_ID}`, import.meta.url));
}

/** What one run hands the harness. */
export type RunParameters = {
  plan: TestPlan;
  tier: DeclaredTier;
  /** The ids that run, in the tier's order; the tier's other tests log `SKIP: not selected`. */
  selection: string[];
};

/**
 * Writes the run's parameters into a deployed copy of the harness (never its
 * source): the MD `Run` cue, generated whole, and the Lua autostart's
 * gamestart line. Both files lose every comment.
 */
export function writeRunParameters(deployed: string, params: RunParameters): void {
  const md = join(deployed, HARNESS_MD);
  const source = readFileSync(md, "utf8");
  const run = /<cue name="Run"[^>]*>[\s\S]*?<\/cue>/;
  if (!run.test(source)) throw new Error(`${md} has no Run cue`);
  writeFileSync(md, withoutComments(source.replace(run, () => runCue(params))));

  const lua = join(deployed, HARNESS_LUA);
  const autostart = readFileSync(lua, "utf8");
  const line = /^local gamestart = nil$/m;
  if (!line.test(autostart)) throw new Error(`${lua} has no gamestart line`);
  writeFileSync(lua, autostart.replace(line, () => `local gamestart = ${luaString(params.tier.gamestart)}`));
}

/** The generated `Run` cue, indented as the source's. */
function runCue({ plan, tier, selection }: RunParameters): string {
  const values: [string, string][] = [
    ["$tier", mdString(tier.name)],
    ["$gamestart", mdString(tier.gamestart)],
    ["$timing", mdString(tier.timing)],
    ["$marker", mdString(plan.marker)],
    ["$readylimit", mdTime(plan.readyLimit)],
    ["$readylimittext", mdString(formatDuration(plan.readyLimit))],
    ["$selection", `[${selection.map(mdString).join(", ")}]`],
    ["$tests", `[${plan.tests.filter((t) => t.tiers.includes(tier.name)).map((t) => entry(t, tier)).join(", ")}]`],
  ];
  return [
    `<cue name="Run" namespace="this">`,
    `      <actions>`,
    ...values.map(([name, value]) => `        <set_value name="${name}" exact="${xmlAttribute(value)}"/>`),
    `      </actions>`,
    `    </cue>`,
  ].join("\n");
}

/** A test's entry in `Run.$tests`. Its cue and param values are MD expressions, written as `tests.xml` holds them. */
function entry(test: DeclaredTest, tier: DeclaredTier): string {
  const limit = test.limits.get(tier.timing);
  const param = [`$id = ${mdString(test.id)}`, ...test.params.map((p) => `$${p.name} = ${p.value}`)];
  return (
    `table[$id = ${mdString(test.id)}, $cuename = ${mdString(test.cue)}, $cue = ${test.cue}, $speed = ${mdString(test.speed)}, ` +
    `$limit = ${limit === undefined ? "null" : mdTime(limit)}, $limittext = ${limit === undefined ? "null" : mdString(formatDuration(limit))}, ` +
    `$param = table[${param.join(", ")}]]`
  );
}

/** An MD string literal. */
function mdString(text: string): string {
  return `'${text.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;
}

/** An MD time literal for `ms`. */
function mdTime(ms: number): string {
  return ms % 1000 === 0 ? `${ms / 1000}s` : `${ms}ms`;
}

/** A Lua string literal: printable characters as they are, the rest as three-digit decimal escapes. */
function luaString(text: string): string {
  return `"${[...text].map((c) => (c === '"' || c === "\\" ? `\\${c}` : c < " " || c === "\x7f" ? `\\${String(c.charCodeAt(0)).padStart(3, "0")}` : c)).join("")}"`;
}

function xmlAttribute(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** XML without its comments, and without the lines they leave empty. `<!--` can't occur in attributes or text. */
function withoutComments(xml: string): string {
  return xml
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .join("\n")
    .concat("\n");
}
