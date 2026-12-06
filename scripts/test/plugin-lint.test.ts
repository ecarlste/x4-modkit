import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, test } from "vitest";
import { lintPlugin } from "../plugin/lint.ts";

const repoRoot = join(import.meta.dirname, "../..");

/** A skill file: frontmatter, then a `## Rules` section with the given bullets. */
const skill = (name: string, rules: string[], frontmatter = `name: ${name}\ndescription: Use when editing files under aiscripts/.`) =>
  `---\n${frontmatter}\n---\n\n# ${name}\n\n## Procedure\n\n1. Read the file.\n\n## Rules\n\n### Topic\n\n${rules.join("\n")}\n`;

/** An eval case's `prompt.md` with the given tags. */
const evalCase = (...tags: string[]) => `---\nname: c\ntags: [${tags.map((t) => JSON.stringify(t)).join(", ")}]\n---\n\nDo it.\n`;

const agent = (name: string, tools: string) => `---\nname: ${name}\ndescription: Reviews patches.\ntools: ${tools}\n---\n\nYou review.\n`;

/** Writes `files` (paths under a fresh folder holding `plugin/` and `evals/`) and lints them. */
async function lint(files: Record<string, string>): Promise<string[]> {
  await using dir = await mkdtempDisposable(join(tmpdir(), "x4-modkit-plugin-lint-"));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir.path, path)), { recursive: true });
    await writeFile(join(dir.path, path), text);
  }
  return lintPlugin({ plugin: join(dir.path, "plugin"), evals: join(dir.path, "evals") });
}

const clean = {
  "plugin/.claude-plugin/plugin.json": JSON.stringify({ name: "x4-modkit" }),
  "plugin/skills/x4-demo/SKILL.md": skill("x4-demo", ["- `narrow-first`: Put narrow handlers first, because only the first runs."]),
  "evals/x4-demo/narrow-first/prompt.md": evalCase("rule:x4-demo/narrow-first", "source:x4-pirates-life-mod#205"),
};

describe("the structural lint", () => {
  test("a skill whose every gradable rule has a sourced case passes", async () => {
    expect(await lint(clean)).toEqual([]);
  });

  test("a plugin with no manifest name fails", async () => {
    expect(await lint({ ...clean, "plugin/.claude-plugin/plugin.json": "{}" })).toEqual([
      "plugin/.claude-plugin/plugin.json: missing, or has no name",
    ]);
  });

  test("a rule id used twice in one skill fails", async () => {
    const twice = skill("x4-demo", ["- `narrow-first`: One.", "- `narrow-first`: Two."]);
    expect(await lint({ ...clean, "plugin/skills/x4-demo/SKILL.md": twice })).toEqual([
      "plugin/skills/x4-demo/SKILL.md: rule id x4-demo/narrow-first is used more than once",
    ]);
  });

  test("a rule: tag naming a rule that doesn't exist fails", async () => {
    const stray = evalCase("rule:x4-demo/narrow-first", "rule:x4-demo/broad-first", "source:x4-pirates-life-mod#205");
    expect(await lint({ ...clean, "evals/x4-demo/narrow-first/prompt.md": stray })).toEqual([
      "evals/x4-demo/narrow-first/prompt.md: rule:x4-demo/broad-first names no rule in any skill",
    ]);
  });

  test("a case with no source: tag, or more than one, fails", async () => {
    expect(await lint({ ...clean, "evals/x4-demo/narrow-first/prompt.md": evalCase("rule:x4-demo/narrow-first") })).toEqual([
      "evals/x4-demo/narrow-first/prompt.md: has 0 source: tags, needs exactly one",
    ]);
    const two = evalCase("rule:x4-demo/narrow-first", "source:x4-pirates-life-mod#205", "source:x4-modkit#128");
    expect(await lint({ ...clean, "evals/x4-demo/narrow-first/prompt.md": two })).toEqual([
      "evals/x4-demo/narrow-first/prompt.md: has 2 source: tags, needs exactly one",
    ]);
  });

  test("an empty source: tag counts as missing", async () => {
    const empty = evalCase("rule:x4-demo/narrow-first", "source:");
    expect(await lint({ ...clean, "evals/x4-demo/narrow-first/prompt.md": empty })).toEqual([
      "evals/x4-demo/narrow-first/prompt.md: has 0 source: tags, needs exactly one",
    ]);
  });

  test("a gradable rule no case cites fails; an ungraded one is exempt", async () => {
    const rules = ["- `narrow-first`: One.", "- `fire-when-visible`: Two.", "- `rates-not-runs` (ungraded): Three."];
    expect(await lint({ ...clean, "plugin/skills/x4-demo/SKILL.md": skill("x4-demo", rules) })).toEqual([
      "plugin/skills/x4-demo/SKILL.md: rule x4-demo/fire-when-visible has no eval case (tag one rule:x4-demo/fire-when-visible)",
    ]);
  });

  test("cases are also read from case.yaml, and the suite's mocks/ and results/ are not cases", async () => {
    expect(
      await lint({
        "plugin/.claude-plugin/plugin.json": clean["plugin/.claude-plugin/plugin.json"],
        "plugin/skills/x4-demo/SKILL.md": clean["plugin/skills/x4-demo/SKILL.md"],
        "evals/x4-demo/narrow-first/case.yaml": 'schema_version: "1.1"\nname: c\ntags: ["rule:x4-demo/narrow-first", "source:x4-modkit#128"]\n',
        "evals/mocks/x4-modkit/get_merged_file.md": evalCase(),
        "evals/results/2026/x/prompt.md": evalCase(),
      }),
    ).toEqual([]);
  });
});

describe("the structural lint on frontmatter", () => {
  const withSkill = (text: string) => lint({ ...clean, "plugin/skills/x4-demo/SKILL.md": text });
  const rules = ["- `narrow-first`: One."];

  test("a skill with no frontmatter, or frontmatter that isn't YAML, fails", async () => {
    expect(await withSkill("# x4-demo\n\n## Rules\n\n- `narrow-first`: One.\n")).toEqual([
      "plugin/skills/x4-demo/SKILL.md: no YAML frontmatter",
    ]);
    expect((await withSkill(skill("x4-demo", rules, "name: [x4-demo"))).join()).toMatch(
      /^plugin\/skills\/x4-demo\/SKILL\.md: frontmatter is not valid YAML/,
    );
  });

  test("a skill's name must be its folder's, and its description must be set", async () => {
    expect(await withSkill(skill("x4-demo", rules, "name: x4-other\ndescription: d"))).toEqual([
      "plugin/skills/x4-demo/SKILL.md: name x4-other doesn't match its folder x4-demo",
    ]);
    expect(await withSkill(skill("x4-demo", rules, "name: x4-demo"))).toEqual([
      "plugin/skills/x4-demo/SKILL.md: description is missing or empty",
    ]);
  });

  test("a description over the listing's 1,536 characters fails", async () => {
    expect(await withSkill(skill("x4-demo", rules, `name: x4-demo\ndescription: ${"a".repeat(1537)}`))).toEqual([
      "plugin/skills/x4-demo/SKILL.md: description and when_to_use run to 1537 characters, over the 1536 the skill listing keeps",
    ]);
  });

  test("the invocation flags must be booleans", async () => {
    expect(await withSkill(skill("x4-demo", rules, "name: x4-demo\ndescription: d\nuser-invocable: no"))).toEqual([
      "plugin/skills/x4-demo/SKILL.md: user-invocable must be true or false",
    ]);
  });

  test("a bullet under ## Rules without a rule id fails", async () => {
    expect(await withSkill(skill("x4-demo", [...rules, "- Put broad handlers last."]))).toEqual([
      "plugin/skills/x4-demo/SKILL.md: rule has no `slug` id: - Put broad handlers last.",
    ]);
  });

  test("an eval case whose frontmatter isn't YAML fails", async () => {
    expect(await lint({ ...clean, "evals/x4-demo/other/prompt.md": "---\ntags: [\n---\n\nDo it.\n" })).toEqual([
      expect.stringMatching(/^evals\/x4-demo\/other\/prompt\.md: frontmatter is not valid YAML/),
      "evals/x4-demo/other/prompt.md: has 0 source: tags, needs exactly one",
    ]);
  });
});

describe("the structural lint on agents", () => {
  test("an agent may read and run its MCP tools", async () => {
    const tools = "Read, Grep, Glob, mcp__plugin_x4-modkit_x4-modkit__*";
    expect(await lint({ ...clean, "plugin/agents/patch-reviewer.md": agent("patch-reviewer", tools) })).toEqual([]);
  });

  test.each([
    ["a comma-separated list", "Read, Edit"],
    ["a YAML list", "[Read, Edit]"],
    ["a scoped rule", "Read, Edit(src/**)"],
  ])("an agent whose tools include Edit fails, written as %s", async (_, tools) => {
    expect(await lint({ ...clean, "plugin/agents/patch-reviewer.md": agent("patch-reviewer", tools) })).toEqual([
      "plugin/agents/patch-reviewer.md: tools includes Edit; agents only read and report",
    ]);
  });

  test("an agent with no tools list (so every tool) fails, as does one whose tools include Write", async () => {
    const noTools = "---\nname: patch-reviewer\ndescription: Reviews patches.\n---\n\nYou review.\n";
    expect(await lint({ ...clean, "plugin/agents/patch-reviewer.md": noTools })).toEqual([
      "plugin/agents/patch-reviewer.md: tools is missing, so the agent inherits Edit and Write",
    ]);
    expect(await lint({ ...clean, "plugin/agents/runner.md": agent("game-test-runner", "Bash, Write") })).toEqual([
      "plugin/agents/runner.md: tools includes Write; agents only read and report",
    ]);
  });

  test("an agent's skills: entries must name the plugin's skills by their x4-modkit: name", async () => {
    const preloads = (skills: string) => `---\nname: patch-reviewer\ndescription: d\ntools: Read\nskills: ${skills}\n---\n\nReview.\n`;
    expect(await lint({ ...clean, "plugin/agents/patch-reviewer.md": preloads("[x4-modkit:x4-demo]") })).toEqual([]);
    expect(await lint({ ...clean, "plugin/agents/patch-reviewer.md": preloads("[x4-demo, x4-modkit:x4-nope]") })).toEqual([
      "plugin/agents/patch-reviewer.md: skills: x4-demo isn't x4-modkit:<skill>; write x4-modkit:x4-demo",
      "plugin/agents/patch-reviewer.md: skills: x4-modkit:x4-nope names no skill in the plugin, and the CLI drops it silently",
    ]);
  });

  test("an agent's MCP tools must name the plugin's server, not the bare server key", async () => {
    const bare = agent("patch-reviewer", "Read, mcp__x4-modkit__*, mcp__x4-modkit__check_patches");
    expect(await lint({ ...clean, "plugin/agents/patch-reviewer.md": bare })).toEqual([
      "plugin/agents/patch-reviewer.md: tools: mcp__x4-modkit__* resolves to no tool; write mcp__plugin_x4-modkit_x4-modkit__*",
      "plugin/agents/patch-reviewer.md: tools: mcp__x4-modkit__check_patches resolves to no tool; write mcp__plugin_x4-modkit_x4-modkit__check_patches",
    ]);
  });

  test("an agent needs a name and a description", async () => {
    expect(await lint({ ...clean, "plugin/agents/runner.md": "---\ntools: Read\n---\n\nRun.\n" })).toEqual([
      "plugin/agents/runner.md: name is missing or empty",
      "plugin/agents/runner.md: description is missing or empty",
    ]);
  });
});

describe("the repo's plugin and evals", () => {
  test("pass the structural lint", () => {
    expect(lintPlugin({ plugin: join(repoRoot, "plugin"), evals: join(repoRoot, "evals") })).toEqual([]);
  });
});
