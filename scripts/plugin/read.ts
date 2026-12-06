// Reads the Claude Code plugin under `plugin/` and the eval suite under `evals/` as data,
// for the structural lint (lint.ts) and the contract lockfile `contract/plugin.json`.
//
// Skill conventions (spec "Skills"): `plugin/skills/<name>/SKILL.md`, YAML frontmatter, and a
// `## Rules` section whose every bullet starts with its rule id in backticks:
//
//   - `narrow-first`: Put narrow handlers before broad ones, because only the first match runs.
//   - `seen-to-fail` (ungraded): ...
//
// `(ungraded)` marks a rule that can't be graded offline (in-game only, or procedure); it is
// exempt from eval coverage. A rule is cited as `<skill>/<slug>`.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parse } from "yaml";
import type { PluginSnapshot } from "../contract/classify.ts";

export type Frontmatter = { data: Record<string, unknown> } | { error: string };

export type Rule = { id: string; slug: string; graded: boolean };

export type Skill = {
  /** The skill's directory name, which is its command name after `/<plugin>:`. */
  dir: string;
  path: string;
  frontmatter: Frontmatter;
  rules: Rule[];
  /** Bullets under `## Rules` that don't start with a rule id. */
  unnamed: string[];
};

export type Agent = { path: string; frontmatter: Frontmatter };

export type EvalCase = { path: string; frontmatter: Frontmatter; tags: string[] };

/** Splits a Markdown file's leading `---` YAML block from its body. */
export function frontmatterOf(text: string): { frontmatter: Frontmatter; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!m) return { frontmatter: { error: "no YAML frontmatter" }, body: text };
  const body = text.slice(m[0].length);
  try {
    const data: unknown = parse(m[1]!);
    if (!data || typeof data !== "object" || Array.isArray(data)) return { frontmatter: { error: "frontmatter is not a mapping" }, body };
    return { frontmatter: { data: data as Record<string, unknown> }, body };
  } catch (e) {
    return { frontmatter: { error: `frontmatter is not valid YAML (${(e as Error).message.split("\n")[0]})` }, body };
  }
}

const RULE = /^- `([a-z0-9]+(?:-[a-z0-9]+)*)`( \(ungraded\))?:/;

/** The rule bullets under a skill body's `## Rules` heading, up to the next `## ` heading. */
export function rulesOf(skill: string, body: string): { rules: Rule[]; unnamed: string[] } {
  const rules: Rule[] = [];
  const unnamed: string[] = [];
  let inRules = false;
  for (const line of body.split(/\r?\n/)) {
    if (/^## /.test(line)) inRules = /^## Rules\s*$/.test(line);
    if (!inRules || !line.startsWith("- ")) continue;
    const m = RULE.exec(line);
    if (m) rules.push({ id: `${skill}/${m[1]!}`, slug: m[1]!, graded: !m[2] });
    else unnamed.push(line);
  }
  return { rules, unnamed };
}

export function readSkills(plugin: string): Skill[] {
  const root = join(plugin, "skills");
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(root, e.name, "SKILL.md")))
    .map((e) => e.name)
    .sort()
    .map((dir) => {
      const path = join(root, dir, "SKILL.md");
      const { frontmatter, body } = frontmatterOf(readFileSync(path, "utf8"));
      return { dir, path, frontmatter, ...rulesOf(dir, body) };
    });
}

/** Agent files: every `.md` under `plugin/agents/`, at any depth. */
export function readAgents(plugin: string): Agent[] {
  return markdownFiles(join(plugin, "agents")).map((path) => ({ path, frontmatter: frontmatterOf(readFileSync(path, "utf8")).frontmatter }));
}

/** The plugin's agent name for an agent file: frontmatter `name`, else the file name; subfolders add segments. */
export function agentName(plugin: string, agent: Agent): string {
  const rel = relative(join(plugin, "agents"), agent.path).replaceAll("\\", "/").replace(/\.md$/, "").split("/");
  const name = "data" in agent.frontmatter ? agent.frontmatter.data.name : undefined;
  if (typeof name === "string") rel[rel.length - 1] = name;
  return rel.join(":");
}

/**
 * Eval cases: each folder under `evals/` holding a `prompt.md` or `case.yaml`, outside `mocks/` and
 * `results/`. Tags come from `prompt.md`'s frontmatter, else from `case.yaml`.
 */
export function readEvalCases(evals: string): EvalCase[] {
  const cases: EvalCase[] = [];
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    const prompt = join(dir, "prompt.md");
    const yaml = join(dir, "case.yaml");
    if (existsSync(prompt) || existsSync(yaml)) {
      const frontmatter = existsSync(prompt) ? frontmatterOf(readFileSync(prompt, "utf8")).frontmatter : yamlFile(yaml);
      const tags = "data" in frontmatter && Array.isArray(frontmatter.data.tags) ? frontmatter.data.tags.map(String) : [];
      cases.push({ path: existsSync(prompt) ? prompt : yaml, frontmatter, tags });
      return;
    }
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory() && !(dir === evals && (e.name === "mocks" || e.name === "results"))) walk(join(dir, e.name));
    }
  };
  walk(evals);
  return cases.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

function yamlFile(path: string): Frontmatter {
  try {
    const data: unknown = parse(readFileSync(path, "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? { data: data as Record<string, unknown> } : { error: "not a mapping" };
  } catch (e) {
    return { error: `not valid YAML (${(e as Error).message.split("\n")[0]})` };
  }
}

function markdownFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith(".md"))
    .map((e) => join(e.parentPath, e.name))
    .sort();
}

/** The plugin's contract names (ADR 0002, item 6), for `contract/plugin.json`. */
export function pluginSnapshot(plugin: string): PluginSnapshot {
  const manifest = JSON.parse(readFileSync(join(plugin, ".claude-plugin", "plugin.json"), "utf8")) as { name: string };
  const mcp = join(plugin, ".mcp.json");
  const servers = existsSync(mcp) ? (JSON.parse(readFileSync(mcp, "utf8")) as { mcpServers?: object }).mcpServers ?? {} : {};
  const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return {
    name: manifest.name,
    mcpServers: Object.keys(servers).sort(byName),
    skills: readSkills(plugin)
      .map(({ dir, frontmatter }) => {
        const data = "data" in frontmatter ? frontmatter.data : {};
        return {
          name: typeof data.name === "string" ? data.name : dir,
          user: data["user-invocable"] !== false,
          model: data["disable-model-invocation"] !== true,
        };
      })
      .sort((a, b) => byName(a.name, b.name)),
    agents: readAgents(plugin)
      .map((agent) => agentName(plugin, agent))
      .sort(byName),
  };
}
