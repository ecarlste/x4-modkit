// The structural lint over the plugin and its eval suite (spec "Structural lint"). It runs as
// an ordinary Vitest test (scripts/test/plugin-lint.test.ts), so it fails every build, but it
// is not part of the contract gate.
import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fromJSONSchema } from "zod";
import { fixtureSummaries, readAgents, readEvalCases, readSkills, type Agent, type Frontmatter } from "./read.ts";

export type LintInput = {
  plugin: string;
  evals: string;
  /** The JSON Schema fixture run-record summaries must match: default, the runner's published one. */
  summarySchema?: string;
};

const RUN_SUMMARY_SCHEMA = join(import.meta.dirname, "../../packages/runner/schemas/run-summary.schema.json");

/** The skill listing keeps this many characters of `description` + `when_to_use` per skill. */
export const DESCRIPTION_LIMIT = 1536;

/** Tools no agent may hold: the agents read and report, and the caller makes the edits. */
const WRITING_TOOLS = ["Edit", "Write"];

/** Every problem found, as `<path>: <message>`, paths relative to the plugin's parent folder. */
export function lintPlugin({ plugin, evals, summarySchema = RUN_SUMMARY_SCHEMA }: LintInput): string[] {
  const root = `${plugin}/..`;
  const at = (path: string) => relative(root, path).replaceAll("\\", "/");
  const problems: string[] = [];

  const skills = readSkills(plugin);
  const rules = new Set<string>();
  for (const skill of skills) {
    const report = (message: string) => problems.push(`${at(skill.path)}: ${message}`);
    const data = frontmatterData(skill.frontmatter, report);
    if (data) {
      if (data.name !== undefined && data.name !== skill.dir) report(`name ${String(data.name)} doesn't match its folder ${skill.dir}`);
      if (!nonEmpty(data.description)) report("description is missing or empty");
      else {
        const length = data.description.length + (typeof data.when_to_use === "string" ? data.when_to_use.length : 0);
        if (length > DESCRIPTION_LIMIT) {
          report(`description and when_to_use run to ${length} characters, over the ${DESCRIPTION_LIMIT} the skill listing keeps`);
        }
      }
      for (const flag of ["user-invocable", "disable-model-invocation"]) {
        if (data[flag] !== undefined && typeof data[flag] !== "boolean") report(`${flag} must be true or false`);
      }
    }
    for (const line of skill.unnamed) report(`rule has no \`slug\` id: ${line}`);
    const seen = new Set<string>();
    for (const rule of skill.rules) {
      if (seen.has(rule.id)) report(`rule id ${rule.id} is used more than once`);
      seen.add(rule.id);
      rules.add(rule.id);
    }
  }

  const manifest = join(plugin, ".claude-plugin", "plugin.json");
  const pluginName = existsSync(manifest) ? (JSON.parse(readFileSync(manifest, "utf8")) as { name?: string }).name : undefined;
  if (!pluginName) problems.push(`${at(manifest)}: missing, or has no name`);
  const skillNames = new Set(skills.map((s) => `${pluginName}:${s.dir}`));

  const agents = readAgents(plugin);
  for (const agent of agents) {
    const report = (message: string) => problems.push(`${at(agent.path)}: ${message}`);
    const data = frontmatterData(agent.frontmatter, report);
    if (!data) continue;
    if (!nonEmpty(data.name)) report("name is missing or empty");
    if (!nonEmpty(data.description)) report("description is missing or empty");
    const tools = toolList(data.tools);
    if (!tools) report("tools is missing, so the agent inherits Edit and Write");
    else for (const tool of WRITING_TOOLS) if (tools.some((t) => t === tool || t.startsWith(`${tool}(`))) report(`tools includes ${tool}; agents only read and report`);
    // A plugin server's tools are mcp__plugin_<plugin>_<server>__*; the bare server key matches nothing, and the
    // Agent tool then refuses to spawn an agent left with no tools (#150).
    for (const tool of tools ?? []) {
      if (tool.startsWith("mcp__") && !tool.startsWith(`mcp__plugin_${pluginName}_`)) {
        report(`tools: ${tool} resolves to no tool; write mcp__plugin_${pluginName}_${tool.slice("mcp__".length)}`);
      }
    }
    // The CLI drops a `skills:` entry that doesn't resolve with only a debug-log warning (#150).
    for (const entry of toolList(data.skills) ?? []) {
      if (!entry.startsWith(`${pluginName}:`)) report(`skills: ${entry} isn't ${pluginName}:<skill>; write ${pluginName}:${entry}`);
      else if (!skillNames.has(entry)) report(`skills: ${entry} names no skill in the plugin, and the CLI drops it silently`);
    }
  }

  const cited = new Set<string>();
  /** The rule ids each suite's cases cite, by suite folder (a skill's or an agent's name). */
  const citedBySuite = new Map<string, Set<string>>();
  for (const c of readEvalCases(evals)) {
    const report = (message: string) => problems.push(`${at(c.path)}: ${message}`);
    frontmatterData(c.frontmatter, report);
    const suite = relative(evals, c.path).replaceAll("\\", "/").split("/")[0]!;
    for (const tag of c.tags.filter((t) => t.startsWith("rule:"))) {
      const id = tag.slice("rule:".length);
      if (rules.has(id)) cited.add(id);
      else report(`${tag} names no rule in any skill`);
      if (!citedBySuite.has(suite)) citedBySuite.set(suite, new Set());
      citedBySuite.get(suite)!.add(id);
    }
    const sources = c.tags.filter((t) => /^source:\S/.test(t)).length;
    if (sources !== 1) report(`has ${sources} source: tags, needs exactly one`);
    // `npm run evals -- <suite>` selects a suite by this tag: the CLI filters only by case name or tag.
    const suiteTags = c.tags.filter((t) => t.startsWith("suite:"));
    if (suiteTags.length !== 1 || suiteTags[0] !== `suite:${suite}`) report(`needs exactly one suite: tag, suite:${suite}`);
  }

  for (const skill of skills) {
    for (const rule of skill.rules) {
      if (rule.graded && !cited.has(rule.id)) {
        problems.push(`${at(skill.path)}: rule ${rule.id} has no eval case (tag one rule:${rule.id})`);
      }
    }
  }

  // The agent cites a rule only through an evidence row, so each row's rules must exist and its own suite must exercise them.
  for (const agent of agents) problems.push(...lintEvidence(agent, rules, citedBySuite, at));

  const schema = fromJSONSchema(JSON.parse(readFileSync(summarySchema, "utf8")));
  for (const path of fixtureSummaries(evals)) {
    let summary: unknown;
    try {
      summary = JSON.parse(readFileSync(path, "utf8"));
    } catch (e) {
      problems.push(`${at(path)}: isn't JSON (${(e as Error).message})`);
      continue;
    }
    const result = schema.safeParse(summary);
    if (!result.success) {
      const issues = result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
      problems.push(`${at(path)}: doesn't match the runner's summary schema: ${issues}`);
    }
  }
  return problems;
}

function lintEvidence(agent: Agent, rules: Set<string>, citedBySuite: Map<string, Set<string>>, at: (path: string) => string): string[] {
  const name = "data" in agent.frontmatter ? agent.frontmatter.data.name : undefined;
  const suite = typeof name === "string" ? name : "";
  const cited = citedBySuite.get(suite) ?? new Set<string>();
  const problems: string[] = [];
  for (const { row, ids } of agent.evidence) {
    if (ids.length === 0) problems.push(`${at(agent.path)}: evidence table row ${row} names no rule id`);
    for (const id of ids) {
      if (!rules.has(id)) problems.push(`${at(agent.path)}: evidence table row ${row} cites ${id}, which names no rule in any skill`);
      else if (!cited.has(id)) {
        problems.push(`${at(agent.path)}: evidence table row ${row} cites ${id}, which no evals/${suite}/ case tags (rule:${id})`);
      }
    }
  }
  return problems;
}

function frontmatterData(frontmatter: Frontmatter, report: (message: string) => void): Record<string, unknown> | undefined {
  if ("error" in frontmatter) {
    report(frontmatter.error);
    return undefined;
  }
  return frontmatter.data;
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** An agent's `tools` or `skills`, written as a comma-separated string or a YAML list; undefined when absent. */
function toolList(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  const items = Array.isArray(value) ? value.map(String) : String(value).split(",");
  return items.map((t) => t.trim()).filter(Boolean);
}
