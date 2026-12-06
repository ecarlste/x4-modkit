import { readFileSync } from "node:fs";
import { SaxesParser } from "saxes";
import { parseDuration } from "./duration.ts";

/** The file a test extension declares its game tests in, at its root. */
export const TESTS_XML = "tests.xml";

/** A game test as `tests.xml` declares it. */
export type DeclaredTest = {
  id: string;
  cue: string;
  tiers: string[];
  speed: "seta" | "realtime";
  /** Each test limit by timing scale, in ms of game time. */
  limits: Map<string, number>;
  params: { name: string; value: string }[];
};

/** A test tier as `tests.xml` declares it. */
export type DeclaredTier = { name: string; gamestart: string; timing: string; hold?: "long" };

/** What a valid `tests.xml` declares. */
export type TestPlan = {
  marker: string;
  /** How long the harness waits for `Ready`, in ms. */
  readyLimit: number;
  tiers: DeclaredTier[];
  tests: DeclaredTest[];
};

const DEFAULT_READY_LIMIT = 120_000;

/** Reads and validates a `tests.xml`: the plan, or every problem found, each a sentence naming its line. */
export function readTestsXml(path: string): { plan: TestPlan } | { problems: string[] } {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    return { problems: [`can't be read: ${(error as Error).message}`] };
  }
  return parseTestsXml(text);
}

/** How an attribute's value is checked; each returns the problem, or nothing. */
type AttributeRule = (value: string, element: string, attribute: string) => string | undefined;

const NAME = /^[A-Za-z0-9._-]+$/;
const MD_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** No `:`, `,` or line break, and no leading or trailing space: the log grammar and `--only` rely on it. */
const TEST_ID = /^[^\s:,](?:[^:,\r\n]*[^\s:,])?$/;

const anyText: AttributeRule = () => undefined;
const name: AttributeRule = (v, e, a) => (NAME.test(v) ? undefined : `<${e}> ${a} must be letters, digits, ".", "_" or "-", not ${JSON.stringify(v)}`);
const duration: AttributeRule = (v, e, a) => (parseDuration(v) === undefined ? `<${e}> ${a} must be a duration such as 2min, not ${JSON.stringify(v)}` : undefined);
const oneOf =
  (...values: string[]): AttributeRule =>
  (v, e, a) =>
    values.includes(v) ? undefined : `<${e}> ${a} must be ${values.map((x) => JSON.stringify(x)).join(" or ")}, not ${JSON.stringify(v)}`;
const names: AttributeRule = (v, e, a) => v.split(/\s+/).filter(Boolean).map((n) => name(n, e, a)).find(Boolean);
const badId = (id: string) => `test id ${JSON.stringify(id)} can't contain ":", ",", a line break, or a leading or trailing space`;
const testId: AttributeRule = (v) => (TEST_ID.test(v) ? undefined : badId(v));
const mdName: AttributeRule = (v, e, a) => (MD_NAME.test(v) ? undefined : `<${e}> ${a} must be an MD variable name without "$", not ${JSON.stringify(v)}`);

type ElementRule = {
  /** Each attribute it takes, and whether it is required. */
  attributes: Record<string, { required: boolean; rule: AttributeRule }>;
  /** The child elements it takes, in the order they must come. */
  children: string[];
};

const req = (rule: AttributeRule) => ({ required: true, rule });
const opt = (rule: AttributeRule) => ({ required: false, rule });

/** The `tests.xml` grammar: the TypeScript twin of `schemas/tests.xsd`, which tests keep in step. */
const ELEMENTS: Record<string, ElementRule> = {
  tests: { attributes: { marker: req(anyText) }, children: ["ready", "tier", "test"] },
  ready: { attributes: { limit: req(duration) }, children: [] },
  tier: { attributes: { name: req(name), gamestart: req(anyText), timing: opt(name), hold: opt(oneOf("long")) }, children: [] },
  test: { attributes: { id: req(testId), cue: req(anyText), tiers: req(names), speed: opt(oneOf("seta", "realtime")) }, children: ["limit", "param"] },
  limit: { attributes: { timing: req(name), value: req(duration) }, children: [] },
  param: { attributes: { name: req(mdName), value: req(anyText) }, children: [] },
};

/** A raw line break in an `id` attribute, which an XML parser hands over as a space. */
const RAW_ID_BREAK = /(?:^|\s)id\s*=\s*(?:"[^"]*[\r\n][^"]*"|'[^']*[\r\n][^']*')/;

/** Every problem with an element's attributes: unknown ones (namespace declarations and `xsi:` aside), missing, empty or malformed ones. */
function attributeProblems(element: string, attributes: Record<string, string>): string[] {
  const rules = ELEMENTS[element]!.attributes;
  const problems: string[] = [];
  for (const attribute of Object.keys(attributes)) {
    if (attribute === "xmlns" || attribute.startsWith("xmlns:") || attribute.startsWith("xsi:")) continue;
    if (!(attribute in rules)) problems.push(`<${element}> has an attribute ${attribute} it doesn't take`);
  }
  for (const [attribute, { required, rule }] of Object.entries(rules)) {
    const value = attributes[attribute];
    if (value === undefined) {
      if (required) problems.push(`<${element}> needs a ${attribute}`);
    } else if (value === "" && required) {
      problems.push(`<${element}> needs a non-empty ${attribute}`);
    } else {
      const found = rule(value, element, attribute);
      if (found) problems.push(found);
    }
  }
  return problems;
}

function parseTestsXml(text: string): { plan: TestPlan } | { problems: string[] } {
  const problems: string[] = [];
  const problem = (line: number, message: string) => problems.push(`line ${line}: ${message}`);
  const plan: TestPlan = { marker: "", readyLimit: DEFAULT_READY_LIMIT, tiers: [], tests: [] };
  const parser = new SaxesParser({ position: true });
  /** Open elements, innermost last, with the furthest child kind seen so far; `undefined` for one not in the grammar. */
  const open: ({ name: string; furthest: number; readies: number } | undefined)[] = [];
  const testLines = new Map<DeclaredTest, number>();
  let test: DeclaredTest | undefined;
  let tagStart = 0;
  let tagLine = 1;
  let rootLine = 1;

  parser.on("opentagstart", () => {
    tagStart = parser.position;
    tagLine = parser.line;
  });
  parser.on("opentag", (node) => {
    const parent = open.at(-1);
    if (open.length === 0 && node.name !== "tests") {
      problem(tagLine, `the root element must be <tests>, not <${node.name}>`);
      open.push(undefined);
      return;
    }
    if (open.length > 0 && parent === undefined) {
      open.push(undefined);
      return;
    }
    if (parent) {
      const order = ELEMENTS[parent.name]!.children;
      const index = order.indexOf(node.name);
      if (index < 0) {
        problem(tagLine, `<${parent.name}> doesn't take a <${node.name}> element`);
        open.push(undefined);
        return;
      }
      if (index < parent.furthest) problem(tagLine, `<${node.name}> must come before every ${order.slice(index + 1).map((n) => `<${n}>`).join(" and ")}`);
      parent.furthest = Math.max(parent.furthest, index);
      if (node.name === "ready" && ++parent.readies > 1) problem(tagLine, "<tests> takes one <ready>");
    }
    open.push({ name: node.name, furthest: 0, readies: 0 });

    const a = node.attributes as Record<string, string>;
    for (const found of attributeProblems(node.name, a)) problem(tagLine, found);

    if (node.name === "tests") {
      plan.marker = a.marker ?? "";
      rootLine = tagLine;
    } else if (node.name === "ready") plan.readyLimit = parseDuration(a.limit ?? "") ?? DEFAULT_READY_LIMIT;
    else if (node.name === "tier") {
      const tierName = a.name ?? "";
      if (plan.tiers.some((t) => t.name === tierName)) problem(tagLine, `tier ${tierName} is declared twice`);
      plan.tiers.push({ name: tierName, gamestart: a.gamestart ?? "", timing: a.timing ?? "default", ...(a.hold === "long" && { hold: "long" as const }) });
    } else if (node.name === "test") {
      const id = a.id ?? "";
      if (id && plan.tests.some((t) => t.id === id)) problem(tagLine, `test id ${JSON.stringify(id)} is declared twice`);
      if (RAW_ID_BREAK.test(text.slice(tagStart, parser.position)) && TEST_ID.test(id)) problem(tagLine, badId(id));
      const tiers = (a.tiers ?? "").split(/\s+/).filter(Boolean);
      if (a.tiers !== undefined && tiers.length === 0) problem(tagLine, `test ${JSON.stringify(id)} needs at least one tier in tiers`);
      for (const twice of new Set(tiers.filter((t, i) => tiers.indexOf(t) !== i))) problem(tagLine, `test ${JSON.stringify(id)} names tier ${twice} twice`);
      test = { id, cue: a.cue ?? "", tiers: [...new Set(tiers)], speed: a.speed === "realtime" ? "realtime" : "seta", limits: new Map(), params: [] };
      plan.tests.push(test);
      testLines.set(test, tagLine);
    } else if (node.name === "limit" && test) {
      const timing = a.timing ?? "";
      if (test.limits.has(timing)) problem(tagLine, `test ${JSON.stringify(test.id)} has two limits for timing ${timing}`);
      test.limits.set(timing, parseDuration(a.value ?? "") ?? 0);
    } else if (node.name === "param" && test) {
      const paramName = a.name ?? "";
      if (test.params.some((p) => p.name === paramName)) problem(tagLine, `test ${JSON.stringify(test.id)} has two params named ${paramName}`);
      if (paramName === "id") problem(tagLine, `test ${JSON.stringify(test.id)} has a param named id, which the harness sets to the test's id`);
      test.params.push({ name: paramName, value: a.value ?? "" });
    }
  });
  parser.on("text", (chunk) => {
    const current = open.at(-1);
    if (current && chunk.trim()) problem(parser.line, `<${current.name}> doesn't take text`);
  });
  parser.on("closetag", (node) => {
    const closed = open.pop();
    if (closed?.name === "test") test = undefined;
    if (closed?.name === "tests" && plan.tiers.length === 0) problem(rootLine, "<tests> needs at least one <tier>");
  });
  parser.on("error", (error) => {
    problems.push(`isn't well-formed XML: ${error.message}`);
  });
  try {
    parser.write(text).close();
  } catch {
    // Reported through the error handler.
  }
  if (problems.length) return { problems };

  const declared = new Set(plan.tiers.map((t) => t.name));
  for (const t of plan.tests) {
    for (const tier of t.tiers) {
      if (!declared.has(tier)) problem(testLines.get(t)!, `test ${JSON.stringify(t.id)} is in tier ${tier}, which isn't declared`);
    }
  }
  return problems.length ? { problems } : { plan };
}

/** The tests a tier runs, in `tests.xml` order. */
export function tierTests(plan: TestPlan, tier: DeclaredTier): DeclaredTest[] {
  return plan.tests.filter((t) => t.tiers.includes(tier.name));
}

const LAUNCH_MS = 60_000;
const SETTLE_MS = 5_000;
const GAP_MS = 3_000;
const MARGIN_MS = 60_000;
/** What the hold estimate adds for the deploy before launch and the cleanup after exit. */
export const DEPLOY_AND_CLEANUP_MS = 30_000;
/** SETA's time factor: a `seta` test's game time passes six times as fast. */
const SETA_FACTOR = 6;

/**
 * The run's kill limit, in ms, all at 1×: 60 s launch, the ready limit, 5 s
 * settle, each test's limit at the tier's timing (none for a test that would
 * skip for want of one), 3 s a test, and a 60 s margin. With `selection`
 * (a partial run's ids), only those tests count.
 */
export function killLimit(plan: TestPlan, tier: DeclaredTier, selection?: readonly string[]): number {
  return runTime(plan, tier, selection, () => 1);
}

/**
 * How long the run is expected to hold the game lock, in ms: the kill limit's
 * formula with each `seta` test's limit at ⅙ and each `realtime` test's at 1×,
 * plus deploy and cleanup. With `selection`, only those tests count.
 */
export function holdEstimate(plan: TestPlan, tier: DeclaredTier, selection?: readonly string[]): number {
  return runTime(plan, tier, selection, (t) => (t.speed === "seta" ? SETA_FACTOR : 1)) + DEPLOY_AND_CLEANUP_MS;
}

function runTime(plan: TestPlan, tier: DeclaredTier, selection: readonly string[] | undefined, factor: (test: DeclaredTest) => number): number {
  const tests = tierTests(plan, tier).filter((t) => !selection || selection.includes(t.id));
  const limits = tests.reduce((sum, t) => sum + (t.limits.get(tier.timing) ?? 0) / factor(t), 0);
  return LAUNCH_MS + plan.readyLimit + SETTLE_MS + limits + GAP_MS * tests.length + MARGIN_MS;
}
