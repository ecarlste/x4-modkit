// The contract checker (ADR 0002): classifies each difference between two sets of
// contract lockfiles as breaking, additive or cosmetic. Pure: it reads nothing.
//
// Direction matters. An input (a tool's inputSchema, the allowlist, x4.env) must
// still accept everything it accepted; an output (a tool's outputSchema, the
// check report, the error shape) must not return anything a client didn't
// expect. Widening an enum marked `x-open-enum` is additive either way.

import { isDeepStrictEqual } from "node:util";

export type ChangeKind = "breaking" | "additive" | "cosmetic";
export type Change = { kind: ChangeKind; where: string; message: string };
export type Direction = "input" | "output";

/** Lockfiles by path relative to `contract/`, as text. */
export type Lockfiles = Map<string, string>;

type Schema = Record<string, unknown>;

const KIND_ORDER: Record<ChangeKind, number> = { cosmetic: 0, additive: 1, breaking: 2 };

/** The largest kind among `changes`, or undefined when there are none. */
export function worst(changes: readonly Change[]): ChangeKind | undefined {
  let result: ChangeKind | undefined;
  for (const c of changes) if (result === undefined || KIND_ORDER[c.kind] > KIND_ORDER[result]) result = c.kind;
  return result;
}

/** Direction of each published JSON Schema under `contract/schemas/`. Others are treated as both. */
export const SCHEMA_DIRECTIONS: Record<string, Direction> = {
  "allowlist.schema.json": "input",
  "x4-env.schema.json": "input",
  "check-report.schema.json": "output",
  "log-check-report.schema.json": "output",
  "modkit-error.schema.json": "output",
  "run-summary.schema.json": "output",
};

/** Compares two lockfile sets. */
export function classifyContract(before: Lockfiles, after: Lockfiles): Change[] {
  const changes: Change[] = [];
  for (const [path, text] of before) {
    const next = after.get(path);
    if (next === undefined) {
      changes.push({ kind: "breaking", where: path, message: "lockfile removed" });
      continue;
    }
    if (next === text) continue;
    changes.push(...classifyFile(path, text, next));
  }
  for (const path of after.keys()) {
    if (!before.has(path)) changes.push({ kind: "additive", where: path, message: "lockfile added" });
  }
  return changes;
}

function classifyFile(path: string, before: string, after: string): Change[] {
  if (path === "tools.json") return compareTools(JSON.parse(before), JSON.parse(after));
  if (path === "plugin.json") return comparePlugin(JSON.parse(before), JSON.parse(after));
  if (path === "runner/cli.json") return compareRunnerCli(JSON.parse(before), JSON.parse(after));
  if (NAME_LOCKFILES.has(path)) return compareNameSnapshots(JSON.parse(before), JSON.parse(after), path);
  if (path.startsWith("api/")) return compareApiReports(before, after, path);
  if (path === "runner/tests.xsd") return compareXsd(before, after, path);
  if (path.startsWith("schemas/") || /^runner\/[^/]+\.schema\.json$/.test(path)) {
    const file = path.slice(path.indexOf("/") + 1);
    const direction = SCHEMA_DIRECTIONS[file];
    const [a, b] = [JSON.parse(before) as Schema, JSON.parse(after) as Schema];
    if (direction) return compareSchemas(a, b, direction, path);
    return [...compareSchemas(a, b, "input", path), ...compareSchemas(a, b, "output", path)];
  }
  return [{ kind: "breaking", where: path, message: "changed (no rule for this lockfile; treated as breaking)" }];
}

// --- MCP tools/list ---

export type ToolSnapshot = {
  name: string;
  title?: string;
  description?: string;
  annotations?: unknown;
  inputSchema: Schema;
  outputSchema?: Schema;
};

export function compareTools(before: ToolSnapshot[], after: ToolSnapshot[]): Change[] {
  const changes: Change[] = [];
  const next = new Map(after.map((t) => [t.name, t]));
  for (const tool of before) {
    const where = `tools.json ${tool.name}`;
    const now = next.get(tool.name);
    if (!now) {
      changes.push({ kind: "breaking", where, message: "tool removed" });
      continue;
    }
    for (const key of ["title", "description", "annotations"] as const) {
      if (!isDeepStrictEqual(tool[key], now[key])) changes.push({ kind: "cosmetic", where, message: `${key} changed` });
    }
    changes.push(...compareSchemas(tool.inputSchema, now.inputSchema, "input", `${where} inputSchema`));
    if (tool.outputSchema && !now.outputSchema) changes.push({ kind: "breaking", where, message: "outputSchema removed" });
    else if (!tool.outputSchema && now.outputSchema) changes.push({ kind: "additive", where, message: "outputSchema added" });
    else if (tool.outputSchema && now.outputSchema) {
      changes.push(...compareSchemas(tool.outputSchema, now.outputSchema, "output", `${where} outputSchema`));
    }
  }
  const names = new Set(before.map((t) => t.name));
  for (const tool of after) {
    if (!names.has(tool.name)) changes.push({ kind: "additive", where: `tools.json ${tool.name}`, message: "tool added" });
  }
  return changes;
}

// --- Claude Code plugin names (ADR 0002, item 6) ---

/** A skill's name and who can invoke it: `user` from `user-invocable`, `model` from `disable-model-invocation`. */
export type PluginSkill = { name: string; user: boolean; model: boolean };

/** `contract/plugin.json`: the names callers type or match, never descriptions, prompts or rule ids. */
export type PluginSnapshot = { name: string; mcpServers: string[]; skills: PluginSkill[]; agents: string[] };

export function comparePlugin(before: PluginSnapshot, after: PluginSnapshot): Change[] {
  const changes: Change[] = [];
  if (before.name !== after.name) {
    changes.push({ kind: "breaking", where: "plugin.json name", message: `plugin renamed from ${before.name} to ${after.name}` });
  }
  changes.push(...compareNames(before.mcpServers, after.mcpServers, "mcpServer", "MCP server key"));
  const next = new Map(after.skills.map((s) => [s.name, s]));
  for (const skill of before.skills) {
    const where = `plugin.json skill ${skill.name}`;
    const now = next.get(skill.name);
    if (!now) {
      changes.push({ kind: "breaking", where, message: "skill removed" });
      continue;
    }
    for (const who of ["user", "model"] as const) {
      if (skill[who] && !now[who]) changes.push({ kind: "breaking", where, message: `the ${who} can no longer invoke it` });
      if (!skill[who] && now[who]) changes.push({ kind: "additive", where, message: `the ${who} can now invoke it` });
    }
  }
  const names = new Set(before.skills.map((s) => s.name));
  for (const skill of after.skills) {
    if (!names.has(skill.name)) changes.push({ kind: "additive", where: `plugin.json skill ${skill.name}`, message: "skill added" });
  }
  changes.push(...compareNames(before.agents, after.agents, "agent", "agent"));
  return changes;
}

function compareNames(before: string[], after: string[], where: string, what: string): Change[] {
  return [
    ...before.filter((n) => !after.includes(n)).map((n) => ({ kind: "breaking" as const, where: `plugin.json ${where} ${n}`, message: `${what} removed` })),
    ...after.filter((n) => !before.includes(n)).map((n) => ({ kind: "additive" as const, where: `plugin.json ${where} ${n}`, message: `${what} added` })),
  ];
}

// --- x4-mod-runner's CLI (ADR 0004) ---

/** A command's flag as callers type it. Omitted `values` takes any string. */
export type RunnerCliOption = { name: string; type: "boolean" | "string"; multiple?: boolean; required?: boolean; values?: string[] };
export type RunnerCliCommand = { name: string; positionals: string[]; options: RunnerCliOption[] };

/** `contract/runner/cli.json`: the bin, its commands and flags, and its exit codes by meaning. */
export type RunnerCliSnapshot = { bin: string; commands: RunnerCliCommand[]; exitCodes: Record<string, string> };

/** The CLI is an input: a command line that worked must keep working and mean the same. */
export function compareRunnerCli(before: RunnerCliSnapshot, after: RunnerCliSnapshot): Change[] {
  const changes: Change[] = [];
  const add = (kind: ChangeKind, where: string, message: string) => changes.push({ kind, where: `runner/cli.json${where}`, message });
  if (before.bin !== after.bin) add("breaking", " bin", `bin renamed from ${before.bin} to ${after.bin}`);

  const next = new Map(after.commands.map((c) => [c.name, c]));
  for (const command of before.commands) {
    const now = next.get(command.name);
    if (!now) {
      add("breaking", ` ${command.name}`, "command removed");
      continue;
    }
    if (command.positionals.length !== now.positionals.length) {
      add("breaking", ` ${command.name}`, `positionals ${command.positionals.length} -> ${now.positionals.length}`);
    } else if (!isDeepStrictEqual(command.positionals, now.positionals)) {
      add("cosmetic", ` ${command.name}`, "positional renamed");
    }
    const options = new Map(now.options.map((o) => [o.name, o]));
    for (const option of command.options) {
      const where = ` ${command.name} --${option.name}`;
      const o = options.get(option.name);
      if (!o) {
        add("breaking", where, "flag removed");
        continue;
      }
      if (option.type !== o.type) add("breaking", where, `type ${option.type} -> ${o.type}`);
      if (!option.multiple !== !o.multiple) add(o.multiple ? "additive" : "breaking", where, o.multiple ? "now repeatable" : "no longer repeatable");
      if (!option.required !== !o.required) add(o.required ? "breaking" : "additive", where, o.required ? "now required" : "now optional");
      if (option.values && !o.values) add("additive", where, "takes any value");
      else if (!option.values && o.values) add("breaking", where, `restricted to ${o.values.join("|")}`);
      else if (option.values && o.values) {
        const lost = option.values.filter((v) => !o.values!.includes(v));
        const gained = o.values.filter((v) => !option.values!.includes(v));
        if (lost.length) add("breaking", where, `no longer takes ${lost.join(", ")}`);
        if (gained.length) add("additive", where, `now takes ${gained.join(", ")}`);
      }
    }
    const known = new Set(command.options.map((o) => o.name));
    for (const o of now.options) {
      if (!known.has(o.name)) add(o.required ? "breaking" : "additive", ` ${command.name} --${o.name}`, o.required ? "required flag added" : "flag added");
    }
  }
  const names = new Set(before.commands.map((c) => c.name));
  for (const c of after.commands) if (!names.has(c.name)) add("additive", ` ${c.name}`, "command added");

  for (const [code, meaning] of Object.entries(before.exitCodes)) {
    const now = after.exitCodes[code];
    if (now === undefined) add("breaking", ` exit ${code}`, "exit code removed");
    else if (now !== meaning) add("breaking", ` exit ${code}`, `exit code now means ${now}, not ${meaning}`);
  }
  for (const [code, meaning] of Object.entries(after.exitCodes)) {
    if (!(code in before.exitCodes)) add("additive", ` exit ${code}`, `exit code added (${meaning})`);
  }
  return changes;
}

// --- x4-mod-runner's names: the harness interface, the log grammar, the game lock ---

/** Lockfiles of names and values other programs match: what they hold may grow, never change or go. */
export const NAME_LOCKFILES = new Set(["runner/harness.json", "runner/log-grammar.json", "runner/game-lock.json"]);

/**
 * Compares two name snapshots: a key or list entry removed, or a value
 * changed, is breaking; a key or list entry added is additive.
 */
export function compareNameSnapshots(before: unknown, after: unknown, where: string): Change[] {
  if (isDeepStrictEqual(before, after)) return [];
  if (Array.isArray(before) && Array.isArray(after)) {
    const text = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));
    const [a, b] = [before.map(text), after.map(text)];
    return [
      ...a.filter((v) => !b.includes(v)).map((v) => ({ kind: "breaking" as const, where, message: `${v} removed` })),
      ...b.filter((v) => !a.includes(v)).map((v) => ({ kind: "additive" as const, where, message: `${v} added` })),
    ];
  }
  if (isObject(before) && isObject(after)) {
    return [
      ...Object.keys(before).flatMap((k) =>
        k in after ? compareNameSnapshots(before[k], after[k], `${where} ${k}`) : [{ kind: "breaking" as const, where: `${where} ${k}`, message: "removed" }],
      ),
      ...Object.keys(after)
        .filter((k) => !(k in before))
        .map((k) => ({ kind: "additive" as const, where: `${where} ${k}`, message: "added" })),
    ];
  }
  return [{ kind: "breaking", where, message: `${JSON.stringify(before)} -> ${JSON.stringify(after)}`.replaceAll('"', "") }];
}

// --- tests.xml's XSD ---

/** An XSD's lines with comments and `xs:annotation` blocks gone, each trimmed, blanks dropped. */
function xsdLines(text: string): string[] {
  return text
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<xs:annotation>[\s\S]*?<\/xs:annotation>/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

/**
 * Compares two versions of an XSD for files mod authors write (an input), a
 * line at a time: comment and documentation changes are cosmetic; only
 * gaining self-closed optional attributes or `minOccurs="0"` elements is
 * additive; anything else (a removed or changed line, a required attribute,
 * a restriction) is breaking.
 */
export function compareXsd(before: string, after: string, where: string): Change[] {
  const [a, b] = [xsdLines(before), xsdLines(after)];
  if (isDeepStrictEqual(a, b)) return [{ kind: "cosmetic", where, message: "documentation changed" }];
  const removed = a.filter((l) => !b.includes(l));
  const added = b.filter((l) => !a.includes(l));
  const optional = (l: string) =>
    l.endsWith("/>") && ((l.startsWith("<xs:attribute ") && !/\buse="required"/.test(l)) || (l.startsWith("<xs:element ") && /\bminOccurs="0"/.test(l)));
  // The same lines in another order: an xs:sequence may now reject the order it took.
  if (removed.length === 0 && added.length === 0) return [{ kind: "breaking", where, message: "declarations reordered" }];
  if (removed.length === 0 && added.every(optional)) return added.map((l) => ({ kind: "additive", where, message: `added ${l}` }));
  return [
    ...removed.map((l) => ({ kind: "breaking" as const, where, message: `removed ${l}` })),
    ...added.map((l) => ({ kind: "breaking" as const, where, message: `added ${l}` })),
  ];
}

// --- JSON Schema ---

const ANNOTATIONS = new Set(["title", "description", "examples", "$comment", "deprecated", "readOnly", "writeOnly"]);
const IGNORED = new Set(["$schema", "$id", "$defs", "definitions"]);
const HANDLED = new Set([
  "$ref",
  "type",
  "enum",
  "const",
  "x-open-enum",
  "properties",
  "required",
  "additionalProperties",
  "propertyNames",
  "items",
  "anyOf",
  "oneOf",
  "allOf",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
  "minProperties",
  "maxProperties",
]);
const LOWER_BOUNDS = new Set(["minimum", "exclusiveMinimum", "minLength", "minItems", "minProperties"]);
const UPPER_BOUNDS = new Set(["maximum", "exclusiveMaximum", "maxLength", "maxItems", "maxProperties"]);

/** One schema comparison: both roots (for `$ref`), the refs already compared, the changes found, the direction. */
type Comparison = { beforeRoot: Schema; afterRoot: Schema; seen: Set<string>; changes: Change[]; direction: Direction };

/** A comparison at one node: where it is, and `add` to record a change there. */
type NodeComparison = Comparison & { where: string; add: (kind: ChangeKind, message: string) => void };

/**
 * Compares two JSON Schemas for one direction. `input`: the new schema must
 * accept at least what the old one did. `output`: it must allow at most what
 * the old one did, except that an `x-open-enum` may gain values.
 */
export function compareSchemas(before: Schema, after: Schema, direction: Direction, where: string): Change[] {
  const comparison: Comparison = { beforeRoot: before, afterRoot: after, seen: new Set(), changes: [], direction };
  compareNode(before, after, where, comparison);
  return comparison.changes;
}

/** Narrowing what's accepted (input) or widening what's returned (output) is breaking; the opposite is additive. */
function widened(comparison: Comparison): ChangeKind {
  return comparison.direction === "input" ? "additive" : "breaking";
}
function narrowed(comparison: Comparison): ChangeKind {
  return comparison.direction === "input" ? "breaking" : "additive";
}

function compareNode(rawBefore: unknown, rawAfter: unknown, where: string, comparison: Comparison): void {
  if (isDeepStrictEqual(rawBefore, rawAfter) && !hasRef(rawBefore)) return;
  const [before, after] = asUnions(resolve(rawBefore, comparison.beforeRoot), resolve(rawAfter, comparison.afterRoot));
  const key = `${refOf(rawBefore) ?? where}|${refOf(rawAfter) ?? where}`;
  if (refOf(rawBefore) || refOf(rawAfter)) {
    if (comparison.seen.has(key)) return;
    comparison.seen.add(key);
  }
  if (isDeepStrictEqual(before, after)) return;
  const node: NodeComparison = { ...comparison, where, add: (kind, message) => comparison.changes.push({ kind, where, message }) };

  if (typeof before === "boolean" || typeof after === "boolean") {
    const [a, b] = [before === false ? false : true, after === false ? false : true];
    if (a && !b) node.add(narrowed(node), "now accepts nothing");
    else if (!a && b) node.add(widened(node), "now accepts anything");
    else if (!isDeepStrictEqual(before, after)) node.add(narrowed(node), "schema replaced");
    return;
  }

  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (ANNOTATIONS.has(k) && !isDeepStrictEqual(before[k], after[k])) node.add("cosmetic", `${k} changed`);
  }

  compareTypes(before, after, node);
  compareValues(before, after, node);
  compareObject(before, after, node);
  if (before.items !== undefined || after.items !== undefined) {
    compareNode(before.items ?? true, after.items ?? true, `${where}[]`, comparison);
  }
  if (before.propertyNames !== undefined || after.propertyNames !== undefined) {
    compareNode(before.propertyNames ?? true, after.propertyNames ?? true, `${where} (keys)`, comparison);
  }
  compareUnion(before, after, node);
  compareBounds(before, after, node);

  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (ANNOTATIONS.has(k) || IGNORED.has(k) || HANDLED.has(k)) continue;
    if (!isDeepStrictEqual(before[k], after[k])) node.add("breaking", `${k} changed`);
  }
}

function compareTypes(before: Schema, after: Schema, node: NodeComparison): void {
  const types = (s: Schema) => (s.type === undefined ? undefined : new Set([s.type].flat() as string[]));
  const [a, b] = [types(before), types(after)];
  if (!a && !b) return;
  if (!a) return node.add(narrowed(node), `type restricted to ${[...b!].join("|")}`);
  if (!b) return node.add(widened(node), "type no longer restricted");
  // An integer is a number: integer -> number widens, number -> integer narrows.
  const covers = (set: Set<string>, t: string) => set.has(t) || (t === "integer" && set.has("number"));
  const removed = [...a].filter((t) => !covers(b, t));
  const added = [...b].filter((t) => !covers(a, t));
  if (removed.length) node.add(narrowed(node), `type no longer ${removed.join("|")}`);
  if (added.length) node.add(widened(node), `type now also ${added.join("|")}`);
}

type ValueSet = { kind: "finite"; values: string[] } | { kind: "open"; known: string[] } | { kind: "any" };

function valueSet(s: Schema): ValueSet {
  if ("const" in s) return { kind: "finite", values: [JSON.stringify(s.const)] };
  if (Array.isArray(s.enum)) return { kind: "finite", values: s.enum.map((v) => JSON.stringify(v)) };
  if (Array.isArray(s["x-open-enum"])) return { kind: "open", known: (s["x-open-enum"] as unknown[]).map((v) => JSON.stringify(v)) };
  return { kind: "any" };
}

function compareValues(before: Schema, after: Schema, node: NodeComparison): void {
  const [a, b] = [valueSet(before), valueSet(after)];
  if (a.kind === "any" && b.kind === "any") return;
  const diff = (x: string[], y: string[]) => x.filter((v) => !y.includes(v));
  if (a.kind === "finite" && b.kind === "finite") {
    const removed = diff(a.values, b.values);
    const added = diff(b.values, a.values);
    if (removed.length) node.add(narrowed(node), `enum lost ${removed.join(", ")}`);
    if (added.length) node.add(widened(node), `enum gained ${added.join(", ")}`);
    return;
  }
  if (a.kind === "finite") return node.add(widened(node), b.kind === "open" ? "closed enum became open" : "enum removed");
  if (b.kind === "finite") return node.add(narrowed(node), a.kind === "open" ? "open enum became closed" : "enum added");
  if (a.kind === "open" && b.kind === "open") {
    const added = diff(b.known, a.known);
    const removed = diff(a.known, b.known);
    // Clients must already handle values they don't know, so both are safe.
    if (added.length) node.add("additive", `open enum gained ${added.join(", ")}`);
    if (removed.length) node.add("additive", `open enum no longer lists ${removed.join(", ")}`);
    return;
  }
  if (a.kind === "open") return node.add("cosmetic", "x-open-enum mark removed");
  return node.add(node.direction === "input" ? "cosmetic" : "additive", "x-open-enum mark added");
}

function compareObject(before: Schema, after: Schema, node: NodeComparison): void {
  const props = (s: Schema) => (s.properties ?? {}) as Record<string, unknown>;
  const required = (s: Schema) => new Set((s.required ?? []) as string[]);
  const [pa, pb] = [props(before), props(after)];
  const [ra, rb] = [required(before), required(after)];
  for (const name of Object.keys(pa)) {
    if (!(name in pb)) {
      node.add("breaking", `property ${name} removed`);
      continue;
    }
    compareNode(pa[name], pb[name], `${node.where}.${name}`, node);
    if (!ra.has(name) && rb.has(name)) node.add(narrowed(node), `property ${name} now required`);
    if (ra.has(name) && !rb.has(name)) node.add(widened(node), `property ${name} now optional`);
  }
  for (const name of Object.keys(pb)) {
    if (name in pa) continue;
    if (node.direction === "input" && rb.has(name)) node.add("breaking", `required property ${name} added`);
    else node.add("additive", `property ${name} added`);
  }
  const extra = (s: Schema) => s.additionalProperties;
  const [ea, eb] = [extra(before), extra(after)];
  if (ea === undefined && eb === undefined) return;
  // Undefined means anything is allowed, the same as `true` or `{}`.
  const open = (e: unknown) => e === undefined || e === true || (isObject(e) && Object.keys(e).length === 0);
  if (open(ea) && open(eb)) return;
  if (ea === false && eb === false) return;
  if (ea === false) {
    // Accepting more is additive; in an output, extra keys are additive like an added property.
    return node.add("additive", "additional properties now allowed");
  }
  if (eb === false) return node.add(narrowed(node), "additional properties no longer allowed");
  compareNode(ea ?? true, eb ?? true, `${node.where}{*}`, node);
}

/**
 * When one side is an `anyOf` and the other has no union, the plain side as
 * an `anyOf` of itself (annotations kept outside), so a schema widened into a
 * union that keeps it reads as a branch added, and the reverse as branches
 * removed. Not `oneOf`: a branch added there can overlap the old schema and
 * reject values it accepted, so that stays breaking.
 */
function asUnions(before: Schema | boolean, after: Schema | boolean): [Schema | boolean, Schema | boolean] {
  if (typeof before !== "object" || typeof after !== "object" || "oneOf" in before || "oneOf" in after) return [before, after];
  if ("anyOf" in before === "anyOf" in after) return [before, after];
  const wrap = (s: Schema): Schema => {
    const [outer, inner]: [Schema, Schema] = [{}, {}];
    for (const [k, v] of Object.entries(s)) (ANNOTATIONS.has(k) || IGNORED.has(k) ? outer : inner)[k] = v;
    return { ...outer, anyOf: [inner] };
  };
  return "anyOf" in after ? [wrap(before), after] : [before, wrap(after)];
}

function compareUnion(before: Schema, after: Schema, node: NodeComparison): void {
  for (const key of ["anyOf", "oneOf"] as const) {
    const a = before[key] as unknown[] | undefined;
    const b = after[key] as unknown[] | undefined;
    if (!a && !b) continue;
    if (!a || !b) {
      node.add("breaking", `${key} ${a ? "removed" : "added"}`);
      continue;
    }
    const used = new Set<number>();
    const match = (branch: unknown): number => {
      let i = b.findIndex((x, j) => !used.has(j) && isDeepStrictEqual(x, branch));
      if (i < 0) {
        const tag = discriminator(resolve(branch, node.beforeRoot));
        if (tag) i = b.findIndex((x, j) => !used.has(j) && isDeepStrictEqual(discriminator(resolve(x, node.afterRoot)), tag));
      }
      if (i < 0 && a.length === b.length) i = a.indexOf(branch);
      if (i < 0) {
        // The one unused branch of the same type, e.g. the object a widened union kept.
        const type = typeOf(resolve(branch, node.beforeRoot));
        const same = b.flatMap((x, j) => (!used.has(j) && isDeepStrictEqual(typeOf(resolve(x, node.afterRoot)), type) ? [j] : []));
        if (type !== undefined && same.length === 1) i = same[0]!;
      }
      if (i >= 0 && used.has(i)) i = -1;
      return i;
    };
    a.forEach((branch, i) => {
      const j = match(branch);
      if (j < 0) return node.add(narrowed(node), `${key} branch ${label(branch, node.beforeRoot, i)} removed`);
      used.add(j);
      compareNode(branch, b[j], `${node.where}|${label(branch, node.beforeRoot, i)}`, node);
    });
    b.forEach((branch, j) => {
      if (used.has(j)) return;
      const open = node.direction === "output" && isOpenBranch(resolve(branch, node.afterRoot));
      node.add(open ? "additive" : widened(node), `${key} branch ${label(branch, node.afterRoot, j)} added${open ? " (open enum)" : ""}`);
    });
  }
  const a = before.allOf as unknown[] | undefined;
  const b = after.allOf as unknown[] | undefined;
  if (a || b) {
    if (!a || !b || a.length !== b.length) node.add("breaking", "allOf changed");
    else a.forEach((x, i) => compareNode(x, b[i], `${node.where}&${i}`, node));
  }
}

/** A schema's `type` keyword, if it has one. */
function typeOf(s: Schema | boolean): unknown {
  return typeof s === "object" ? s.type : undefined;
}

/** The `{ property: const }` pair that tells a union branch apart, if any. */
function discriminator(s: unknown): [string, unknown] | undefined {
  if (!isObject(s) || !isObject(s.properties)) return undefined;
  for (const [name, p] of Object.entries(s.properties)) {
    if (isObject(p) && "const" in p) return [name, p.const];
    if (isObject(p) && Array.isArray(p.enum) && p.enum.length === 1) return [name, p.enum[0]];
  }
  return undefined;
}

/** A union branch whose discriminator is marked `x-open-enum`: more branches may join it. */
function isOpenBranch(s: unknown): boolean {
  if (!isObject(s) || !isObject(s.properties)) return false;
  const tag = discriminator(s);
  const p = tag && s.properties[tag[0]];
  return isObject(p) && Array.isArray(p["x-open-enum"]);
}

function label(branch: unknown, root: Schema, i: number): string {
  const tag = discriminator(resolve(branch, root));
  return tag ? `${tag[0]}=${JSON.stringify(tag[1])}` : `#${i}`;
}

function compareBounds(before: Schema, after: Schema, node: NodeComparison): void {
  for (const k of [...LOWER_BOUNDS, ...UPPER_BOUNDS]) {
    const [a, b] = [before[k] as number | undefined, after[k] as number | undefined];
    if (a === b) continue;
    const tighter =
      a === undefined || (b !== undefined && (LOWER_BOUNDS.has(k) ? b > a : b < a));
    node.add(tighter ? narrowed(node) : widened(node), `${k} ${a ?? "unset"} -> ${b ?? "unset"}`);
  }
}

function resolve(node: unknown, root: Schema): Schema | boolean {
  let current = node;
  for (let depth = 0; depth < 32; depth++) {
    const ref = refOf(current);
    if (!ref) break;
    const target = pointer(root, ref);
    if (target === undefined) throw new Error(`unresolvable $ref ${ref}`);
    const { $ref: _, ...rest } = current as Schema;
    current = Object.keys(rest).length ? { ...(target as Schema), ...rest } : target;
  }
  if (typeof current === "boolean") return current;
  if (!isObject(current)) return true;
  return current;
}

function refOf(node: unknown): string | undefined {
  return isObject(node) && typeof node.$ref === "string" ? node.$ref : undefined;
}
function hasRef(node: unknown): boolean {
  return JSON.stringify(node ?? null).includes('"$ref"');
}

function pointer(root: Schema, ref: string): unknown {
  if (!ref.startsWith("#")) throw new Error(`only local $refs are supported: ${ref}`);
  let node: unknown = root;
  for (const raw of ref.slice(1).split("/").filter(Boolean)) {
    const part = decodeURIComponent(raw).replaceAll("~1", "/").replaceAll("~0", "~");
    node = isObject(node) ? node[part] : undefined;
  }
  return node;
}

// --- api-extractor reports ---

/**
 * Types whose growth is additive even though their declaration changes: open
 * enums held as interfaces or object unions (ADR 0002). Unions that end in
 * `(string & {})` are recognised as open without being listed.
 */
export const OPEN_TYPES = new Set(["ModkitErrorDetailsMap", "FindingSubject"]);

/**
 * Types that only describe what a caller passes in, so accepting more is
 * additive (ADR 0002): a union that keeps every arm may gain arms. Any other
 * change to them is breaking. `AllowlistMatcher` is the allowlist file's
 * matchers, which gain a kind per new check or finding subject.
 */
export const INPUT_TYPES = new Set(["AllowlistMatcher"]);

type Declaration = { name: string; body: string[]; comments: string[] };

/**
 * Compares two api-extractor reports, one exported declaration at a time. A
 * removed export or a changed declaration is breaking (the checker can't tell
 * an input type from an output type), except: a declaration that only gains
 * optional members, an open type that only gains members, or a listed input
 * type that only gains union arms, is additive.
 * Comment-only changes are cosmetic.
 */
export function compareApiReports(before: string, after: string, where: string): Change[] {
  const changes: Change[] = [];
  const [a, b] = [parseReport(before), parseReport(after)];
  for (const [name, old] of a) {
    const now = b.get(name);
    const at = `${where} ${name}`;
    if (!now) {
      changes.push({ kind: "breaking", where: at, message: "export removed" });
      continue;
    }
    if (old.body.join("\n") === now.body.join("\n")) {
      if (old.comments.join("\n") !== now.comments.join("\n")) changes.push({ kind: "cosmetic", where: at, message: "doc comment changed" });
      continue;
    }
    const removed = old.body.filter((l) => !now.body.includes(l));
    const added = now.body.filter((l) => !old.body.includes(l));
    const open = OPEN_TYPES.has(name) || old.body.some((l) => l.includes("(string & {})"));
    const onlyOptional = added.every((l) => /^\s+(readonly\s+)?["\w$]+\?:/.test(l));
    const [armsBefore, armsAfter] = [unionArms(old.body), unionArms(now.body)];
    const armsKept = armsBefore !== undefined && armsAfter !== undefined && armsBefore.every((x) => armsAfter.includes(x));
    if (open && armsKept) {
      changes.push({ kind: "additive", where: at, message: "open type widened" });
    } else if (INPUT_TYPES.has(name) && armsKept) {
      changes.push({ kind: "additive", where: at, message: "input type widened" });
    } else if (removed.length === 0 && (open || onlyOptional)) {
      changes.push({ kind: "additive", where: at, message: open ? "open type widened" : "optional members added" });
    } else {
      changes.push({ kind: "breaking", where: at, message: "declaration changed" });
    }
  }
  for (const name of b.keys()) {
    if (!a.has(name)) changes.push({ kind: "additive", where: `${where} ${name}`, message: "export added" });
  }
  return changes;
}

/** The arms of `export type X = A | B;` split at the top level, whitespace collapsed; undefined for other declarations. */
function unionArms(body: string[]): string[] | undefined {
  const text = body.join(" ").replace(/\s+/g, " ").trim();
  const m = /^export (?:declare )?type [\w$]+(?:<[^=]*>)? = (.*);$/.exec(text);
  if (!m) return undefined;
  const arms: string[] = [];
  let depth = 0;
  let quote: string | undefined;
  let current = "";
  for (const ch of m[1]!) {
    if (quote) {
      if (ch === quote) quote = undefined;
    } else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if ("{([<".includes(ch)) depth++;
    else if ("})]".includes(ch) || (ch === ">" && !current.endsWith("="))) depth--;
    else if (ch === "|" && depth === 0) {
      if (current.trim()) arms.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) arms.push(current.trim());
  return arms;
}

function parseReport(text: string): Map<string, Declaration> {
  const start = text.indexOf("```ts");
  const end = text.lastIndexOf("```");
  const code = start >= 0 && end > start ? text.slice(start + 5, end) : text;
  const result = new Map<string, Declaration>();
  for (const chunk of code.split(/\n\s*\n/)) {
    const lines = chunk.split("\n").filter((l) => l.trim() !== "");
    const comments = lines.filter((l) => l.trimStart().startsWith("//"));
    const body = lines.filter((l) => !l.trimStart().startsWith("//"));
    if (body.length === 0) continue;
    const m = /^export\s+(?:declare\s+)?(?:abstract\s+)?(?:function|const|let|var|type|interface|class|namespace|enum)\s+([\w$]+)/.exec(body[0]!);
    // Imports and other non-exported lines carry no contract of their own.
    if (!m) continue;
    const name = m[1]!;
    const existing = result.get(name);
    if (existing) {
      existing.body.push(...body);
      existing.comments.push(...comments);
    } else result.set(name, { name, body, comments });
  }
  return result;
}

// --- helpers ---

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

