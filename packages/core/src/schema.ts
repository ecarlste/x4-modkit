import { ModkitError } from "./errors.ts";
import { toGamePath } from "./game-path.ts";
import { mergeDocument } from "./merge/merged-file.ts";
import { XElement, type XNode } from "./xml/dom.ts";
import { isAttr, XPathSyntaxError, type Selected } from "./xml/evaluate.ts";
import { createFastEvaluator } from "./xml/fast-path.ts";
import { readSourceFile } from "./sources.ts";
import { VANILLA_ID, type Stack } from "./stack.ts";
import { loadXsdSet, type XsdFile, type XsdNode, type XsdSet } from "./xsd.ts";

/**
 * What `schema` is asked. `file` names the file kind: `"md"`, `"aiscripts"`,
 * a library name (`"wares"`), or any game path of that kind (`"md/x.xml"`,
 * `"aiscripts/x.xml"`, `"libraries/wares.xml"`, an `extensions/<folder>/` path,
 * or an `.xsd` itself).
 *
 * - `path`: the parent element path from the root, e.g. `"/mdscript/cues/cue/actions"`.
 *   Predicates are ignored.
 * - `sel`: a diff's `sel` against `file`, answered at the element it selects.
 *   When `file` is a game path the stack has, `sel` is evaluated (full XPath,
 *   as the merge does) on the merged file and the selected element's ancestor
 *   path is used; an attribute or text node answers for its element. Otherwise
 *   (a file kind, or a file no layer has) only absolute element steps are read.
 */
export type SchemaQuery = { file: string; path: string } | { file: string; sel: string };

/** An enumerated value a simple type allows. */
export type SchemaValue = { value: string; documentation?: string };

/** An attribute the element allows. `type` is the declared type name, or a description of an anonymous one. */
export type SchemaAttribute = {
  name: string;
  type: string;
  required: boolean;
  default?: string;
  fixed?: string;
  values?: SchemaValue[];
  documentation?: string;
};

/** A child element the element allows, with how often it may occur in total. */
export type SchemaChild = {
  name: string;
  minOccurs: number;
  maxOccurs: number | "unbounded";
  documentation?: string;
};

/** What may go at one element: its attributes and its children, read from the install's XSDs. */
export type SchemaResult = {
  file: string;
  /** The XSD's game path that answered (after includes, its definitions may come from others). */
  xsd: string;
  gameVersion: string;
  /** The element path that was resolved, root first. */
  path: string[];
  sel?: string;
  documentation?: string;
  attributes: SchemaAttribute[];
  children: SchemaChild[];
  /** Whether any element may also go here (`xs:any`, or no declared type). */
  anyChildren: boolean;
  /** Whether text content may go here. */
  text: boolean;
};

/**
 * Answers what attributes and children are allowed at an element, from the
 * XSDs in the stack's base game layer (`libraries/` in `08.cat`). It is a
 * resolver, not a validator: it follows `include`, named `group`s (nested and
 * recursive), `attributeGroup`s, `complexContent` extensions, `simpleType`s
 * and `documentation`. Element names are not unique, so the lookup walks the
 * path from the root. Throws `schema-invalid-query` unless the query has
 * exactly one of `path` and `sel`.
 */
export async function schema(stack: Stack, query: SchemaQuery): Promise<SchemaResult> {
  const given = (["path", "sel"] as const).filter((k) => (query as Record<string, unknown>)[k] !== undefined);
  if (given.length !== 1) {
    throw new ModkitError("schema-invalid-query", { given: [...given] }, "Give exactly one of `path` and `sel`.");
  }
  const xsd = xsdFor(query.file);
  const set = await baseXsdSet(stack, xsd);
  const { path: pathArg, sel } = query as { path?: string; sel?: string };
  const path = sel !== undefined ? await selPath(stack, query.file, sel) : pathSteps(pathArg!);
  const element = walk(set, xsd, path);
  const content = contentOf(set, element);
  return {
    file: query.file,
    xsd,
    gameVersion: stack.gameVersion,
    path,
    ...(sel !== undefined ? { sel } : {}),
    ...optional("documentation", documentationOf(element) ?? typeDocumentation(set, element)),
    attributes: content.attributes,
    children: content.children,
    anyChildren: content.anyChildren,
    text: content.text,
  };
}

/** The XSD game path for a file kind or game path. */
function xsdFor(file: string): string {
  let path = toGamePath(file);
  while (/^extensions\/[^/]+\//.test(path)) path = path.replace(/^extensions\/[^/]+\//, "");
  const top = path.split("/")[0]!;
  if (top === "md" && !path.endsWith(".xsd")) return "libraries/md.xsd";
  if (top === "aiscripts" && !path.endsWith(".xsd")) return "libraries/aiscripts.xsd";
  if (path.endsWith(".xsd")) return path;
  const library = /^libraries\/([^/]+)\.xml$/.exec(path)?.[1] ?? (/^[\w.-]+$/.test(path) ? path : undefined);
  if (library !== undefined) return `libraries/${library}.xsd`;
  throw new ModkitError("schema-unknown-file", { file }, `No XSD is known for ${file}`);
}

const xsdSets = new WeakMap<Stack, Map<string, Promise<XsdSet>>>();

/**
 * The XSD at `gamePath` with its includes, from the stack's base game layer,
 * parsed once per stack object (a reused stack keeps them across calls).
 * Internal. Throws `schema-missing-xsd`.
 */
export function baseXsdSet(stack: Stack, gamePath: string): Promise<XsdSet> {
  let sets = xsdSets.get(stack);
  if (!sets) xsdSets.set(stack, (sets = new Map()));
  let set = sets.get(gamePath);
  if (!set) {
    const loading = loadXsdSet(gamePath, (path) => readBase(stack, path));
    loading.catch(() => {
      if (sets.get(gamePath) === loading) sets.delete(gamePath);
    });
    sets.set(gamePath, (set = loading));
  }
  return set;
}

/** Reads a file from the base game layer, highest source first. Internal. */
export async function readBase(stack: Stack, gamePath: string): Promise<XsdFile | undefined> {
  const base = stack.layers.find((l) => l.id === VANILLA_ID) ?? stack.layers[0];
  for (const source of [...(base?.sources ?? [])].reverse()) {
    const bytes = await readSourceFile(source, gamePath);
    if (bytes !== undefined) return { bytes, source: source.path };
  }
  return undefined;
}

function pathSteps(path: string): string[] {
  return splitSteps(path).map((step) => step.replace(/\[[\s\S]*\]$/, ""));
}

/** Splits a location path on `/` outside predicates and quotes. */
function splitSteps(path: string): string[] {
  const steps: string[] = [];
  let current = "";
  let depth = 0;
  let quote: string | undefined;
  for (const ch of path.trim()) {
    if (quote !== undefined) {
      if (ch === quote) quote = undefined;
    } else if (ch === "'" || ch === '"') quote = ch;
    else if (ch === "[") depth++;
    else if (ch === "]") depth--;
    else if (ch === "/" && depth === 0) {
      steps.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  steps.push(current.trim());
  if (steps[0] === "") steps.shift();
  return steps;
}

/**
 * The element path a `sel` selects: through the merged file when the stack has
 * `file`, else read off the steps.
 */
async function selPath(stack: Stack, file: string, sel: string): Promise<string[]> {
  const unsupported = (reason: string) =>
    new ModkitError("schema-unsupported-sel", { sel, reason }, `Can't resolve sel ${sel}: ${reason}`);
  const gamePath = toGamePath(file);
  const evaluator = createFastEvaluator();
  const doc = /\.xml$/.test(gamePath) ? (await mergeDocument(stack, gamePath, { evaluator })).doc : undefined;
  if (doc === undefined) return selToPath(sel);
  let nodes: Selected[];
  try {
    const value = evaluator.evaluate(sel, doc);
    if (!("nodes" in value)) throw unsupported("it is not a node-set");
    nodes = value.nodes;
  } catch (error) {
    if (error instanceof XPathSyntaxError) throw unsupported("it does not parse");
    throw error;
  }
  if (nodes.length === 0) {
    throw new ModkitError("schema-sel-no-match", { file, sel }, `sel ${sel} selects nothing in ${gamePath}`);
  }
  const paths = new Map<string, string[]>();
  for (const node of nodes) {
    // An attribute answers for its owner, a text, comment or PI node for its parent.
    const path: string[] = [];
    let element: XNode | null = isAttr(node) ? node.ownerElement : node instanceof XElement ? node : node.parentNode;
    for (; element instanceof XElement; element = element.parentNode) path.unshift(element.tagName);
    if (path.length === 0) throw unsupported("it selects the document, not an element");
    paths.set(path.join("/"), path);
  }
  if (paths.size > 1) {
    throw new ModkitError(
      "schema-ambiguous-sel",
      { file, sel, paths: [...paths.values()] },
      `sel ${sel} selects elements at ${paths.size} different paths in ${gamePath}`,
    );
  }
  return [...paths.values()][0]!;
}

const NAME_STEP = /^[A-Za-z_][\w.-]*(\[[\s\S]*\])?$/;

/** The element path a `sel` selects, read off its steps (no file to select in). */
function selToPath(sel: string): string[] {
  const unsupported = (reason: string) =>
    new ModkitError("schema-unsupported-sel", { sel, reason }, `Can't resolve sel ${sel}: ${reason}`);
  if (!sel.trim().startsWith("/")) throw unsupported("relative, and no merged file to select in");
  const steps = splitSteps(sel);
  const last = steps.at(-1);
  if (last !== undefined && (last.startsWith("@") || last === "text()")) steps.pop();
  if (steps.length === 0) throw unsupported("no element step");
  for (const step of steps) {
    if (step === "") throw unsupported("descendant (//) step, and no merged file to select in");
    if (!NAME_STEP.test(step)) throw unsupported(`step ${step}, and no merged file to select in`);
  }
  return steps.map((step) => step.replace(/\[[\s\S]*\]$/, ""));
}

/** Walks the element path from a global root element, through each element's allowed children. */
function walk(set: XsdSet, xsd: string, path: string[]): XsdNode {
  const notFound = (at: number) =>
    new ModkitError(
      "schema-unknown-path",
      { xsd, path, at },
      at === 0
        ? `${path[0]} is not a root element in ${xsd}`
        : `${path[at]} is not allowed under /${path.slice(0, at).join("/")} in ${xsd}`,
    );
  let element = set.elements.get(path[0] ?? "");
  if (element === undefined) throw notFound(0);
  for (let at = 1; at < path.length; at++) {
    const content = contentOf(set, element, { attributes: false });
    const next = content.declarations.get(path[at]!) ?? (content.anyChildren ? set.elements.get(path[at]!) : undefined);
    if (next === undefined) throw notFound(at);
    element = next;
  }
  return element;
}

export type Content = {
  attributes: SchemaAttribute[];
  children: SchemaChild[];
  declarations: Map<string, XsdNode>;
  anyChildren: boolean;
  /** How many elements the wildcards allow in total (`Infinity` for unbounded). */
  anyMaxOccurs: number;
  text: boolean;
};

const BUILTIN = /^(xs|xsd):/;

/** An element declaration's content: attributes, children, wildcard and text. Internal. */
export function contentOf(set: XsdSet, element: XsdNode, options: { attributes?: boolean } = {}): Content {
  const inline = element.children.find((c) => c.name === "complexType" || c.name === "simpleType");
  const typeName = element.attrs["type"];
  let complexType = inline?.name === "complexType" ? inline : undefined;
  if (inline === undefined && typeName !== undefined && !BUILTIN.test(typeName)) {
    complexType = set.complexTypes.get(local(typeName));
  }
  if (complexType === undefined) {
    // No type at all is xs:anyType; a simple type allows text only.
    const anyType = inline === undefined && (typeName === undefined || local(typeName) === "anyType");
    return {
      attributes: [],
      children: [],
      declarations: new Map(),
      anyChildren: anyType,
      anyMaxOccurs: anyType ? Infinity : 0,
      text: true,
    };
  }
  const parts = complexParts(set, complexType, new Set());
  const counts = new Counts();
  for (const particle of parts.particles) counts.addSequence(particleCounts(set, particle, new Set()));
  const attributes = new Map<string, SchemaAttribute>();
  if (options.attributes !== false) {
    for (const holder of parts.attributeHolders) collectAttributes(set, holder, attributes, new Set());
  }
  return {
    attributes: [...attributes.values()],
    children: [...counts.byName].map(([name, c]) => ({
      name,
      minOccurs: c.min,
      maxOccurs: c.max === Infinity ? "unbounded" : c.max,
      ...optional("documentation", documentationOf(c.decl) ?? typeDocumentation(set, c.decl)),
    })),
    declarations: new Map([...counts.byName].map(([name, c]) => [name, c.decl])),
    anyChildren: counts.any,
    anyMaxOccurs: counts.anyMax,
    text: parts.text,
  };
}

type ComplexParts = { particles: XsdNode[]; attributeHolders: XsdNode[]; text: boolean };

const PARTICLES = new Set(["sequence", "choice", "all", "group", "any", "element"]);

/** Flattens a complex type: base content first for an extension, then its own. */
function complexParts(set: XsdSet, type: XsdNode, visiting: Set<XsdNode>): ComplexParts {
  if (visiting.has(type)) return { particles: [], attributeHolders: [], text: false };
  visiting.add(type);
  let text = type.attrs["mixed"] === "true";
  const derived = type.children.find((c) => c.name === "complexContent" || c.name === "simpleContent");
  if (derived === undefined) {
    return { particles: type.children.filter((c) => PARTICLES.has(c.name)), attributeHolders: [type], text };
  }
  if (derived.name === "simpleContent") text = true;
  if (derived.attrs["mixed"] === "true") text = true;
  const derivation = derived.children.find((c) => c.name === "extension" || c.name === "restriction");
  if (derivation === undefined) return { particles: [], attributeHolders: [], text };
  const own = derivation.children.filter((c) => PARTICLES.has(c.name));
  const baseName = derivation.attrs["base"];
  const base = baseName !== undefined && !BUILTIN.test(baseName) ? set.complexTypes.get(local(baseName)) : undefined;
  if (base === undefined) return { particles: own, attributeHolders: [derivation], text };
  const inherited = complexParts(set, base, visiting);
  return {
    // A restriction restates its content; an extension appends to the base's.
    particles: derivation.name === "extension" ? [...inherited.particles, ...own] : own,
    attributeHolders: [...inherited.attributeHolders, derivation],
    text: text || inherited.text,
  };
}

type Count = { min: number; max: number; decl: XsdNode };

/** Occurrence counts by child name, plus whether a wildcard is allowed. */
class Counts {
  byName = new Map<string, Count>();
  any = false;
  anyMax = 0;

  /** Both occur, one after the other: counts add up. */
  addSequence(other: Counts): void {
    this.any ||= other.any;
    this.anyMax += other.anyMax;
    for (const [name, c] of other.byName) {
      const mine = this.byName.get(name);
      this.byName.set(name, mine ? { min: mine.min + c.min, max: mine.max + c.max, decl: mine.decl } : { ...c });
    }
  }

  /** One branch of a choice: the fewest and the most any branch allows. */
  static choice(branches: Counts[]): Counts {
    const result = new Counts();
    result.any = branches.some((b) => b.any);
    result.anyMax = Math.max(0, ...branches.map((b) => b.anyMax));
    for (const branch of branches) {
      for (const [name, c] of branch.byName) {
        if (result.byName.has(name)) continue;
        const present = branches.map((b) => b.byName.get(name));
        result.byName.set(name, {
          min: Math.min(...present.map((p) => p?.min ?? 0)),
          max: Math.max(...present.map((p) => p?.max ?? 0)),
          decl: c.decl,
        });
      }
    }
    return result;
  }

  times(min: number, max: number): Counts {
    this.anyMax = max === 0 || this.anyMax === 0 ? 0 : this.anyMax * max;
    for (const c of this.byName.values()) {
      c.min *= min;
      c.max = max === 0 || c.max === 0 ? 0 : c.max * max;
    }
    return this;
  }
}

function occurs(node: XsdNode): { min: number; max: number } {
  const max = node.attrs["maxOccurs"];
  return {
    min: Number(node.attrs["minOccurs"] ?? 1),
    max: max === "unbounded" ? Infinity : Number(max ?? 1),
  };
}

/** Counts the child elements one particle allows. `groups` guards against a group that contains itself. */
function particleCounts(set: XsdSet, particle: XsdNode, groups: Set<string>): Counts {
  const { min, max } = occurs(particle);
  let counts = new Counts();
  switch (particle.name) {
    case "element": {
      const name = particle.attrs["name"] ?? local(particle.attrs["ref"] ?? "");
      const decl = particle.attrs["ref"] !== undefined ? (set.elements.get(name) ?? particle) : particle;
      counts.byName.set(name, { min: 1, max: 1, decl });
      break;
    }
    case "any":
      counts.any = true;
      counts.anyMax = 1;
      break;
    case "sequence":
    case "all":
      for (const child of particle.children) {
        if (PARTICLES.has(child.name)) counts.addSequence(particleCounts(set, child, groups));
      }
      break;
    case "choice":
      counts = Counts.choice(
        particle.children.filter((c) => PARTICLES.has(c.name)).map((c) => particleCounts(set, c, groups)),
      );
      break;
    case "group": {
      const ref = particle.attrs["ref"];
      const name = ref === undefined ? undefined : local(ref);
      const group = name === undefined ? particle : set.groups.get(name);
      if (group === undefined || (name !== undefined && groups.has(name))) break;
      const inner = new Set(groups);
      if (name !== undefined) inner.add(name);
      for (const child of group.children) {
        if (PARTICLES.has(child.name)) counts.addSequence(particleCounts(set, child, inner));
      }
      break;
    }
  }
  return counts.times(min, max);
}

/** Adds the attributes declared under `holder` (directly or through attribute groups) to `into`. */
function collectAttributes(
  set: XsdSet,
  holder: XsdNode,
  into: Map<string, SchemaAttribute>,
  groups: Set<string>,
): void {
  for (const child of holder.children) {
    if (child.name === "attribute") {
      const ref = child.attrs["ref"];
      const decl = ref === undefined ? child : (set.attributes.get(local(ref)) ?? child);
      const name = decl.attrs["name"] ?? local(ref ?? "");
      if (child.attrs["use"] === "prohibited") {
        into.delete(name);
        continue;
      }
      into.set(name, describeAttribute(set, name, decl, child));
    } else if (child.name === "attributeGroup") {
      const ref = child.attrs["ref"];
      const name = ref === undefined ? undefined : local(ref);
      if (name === undefined || groups.has(name)) continue;
      const group = set.attributeGroups.get(name);
      if (group !== undefined) collectAttributes(set, group, into, new Set([...groups, name]));
    }
  }
}

function describeAttribute(set: XsdSet, name: string, decl: XsdNode, use: XsdNode): SchemaAttribute {
  const inline = decl.children.find((c) => c.name === "simpleType");
  const typeName = decl.attrs["type"];
  const simple = inline ?? (typeName !== undefined && !BUILTIN.test(typeName) ? set.simpleTypes.get(local(typeName)) : undefined);
  const values = simple === undefined ? [] : enumerations(set, simple, new Set());
  return {
    name,
    type: typeName ?? (inline === undefined ? "xs:anySimpleType" : describeSimpleType(inline)),
    required: use.attrs["use"] === "required",
    ...optional("default", use.attrs["default"] ?? decl.attrs["default"]),
    ...optional("fixed", use.attrs["fixed"] ?? decl.attrs["fixed"]),
    ...(values.length > 0 ? { values } : {}),
    ...optional("documentation", documentationOf(use) ?? documentationOf(decl) ?? (simple && documentationOf(simple))),
  };
}

/** Names an anonymous simple type by what it derives from. */
function describeSimpleType(type: XsdNode): string {
  for (const child of type.children) {
    if (child.name === "restriction") {
      const inner = child.children.find((c) => c.name === "simpleType");
      return child.attrs["base"] ?? (inner === undefined ? "xs:anySimpleType" : describeSimpleType(inner));
    }
    if (child.name === "union") {
      const members = (child.attrs["memberTypes"] ?? "").split(/\s+/).filter(Boolean);
      members.push(...child.children.filter((c) => c.name === "simpleType").map(describeSimpleType));
      return members.join(" | ");
    }
    if (child.name === "list") return `list of ${child.attrs["itemType"] ?? "xs:anySimpleType"}`;
  }
  return "xs:anySimpleType";
}

/** The enumerated values a simple type allows, through restriction bases and union members. */
function enumerations(set: XsdSet, type: XsdNode, visiting: Set<XsdNode>): SchemaValue[] {
  if (visiting.has(type)) return [];
  visiting.add(type);
  const named = (name: string | undefined) =>
    name === undefined || BUILTIN.test(name) ? undefined : set.simpleTypes.get(local(name));
  const values: SchemaValue[] = [];
  for (const child of type.children) {
    if (child.name === "restriction") {
      const own = child.children.filter((c) => c.name === "enumeration");
      if (own.length > 0) {
        for (const e of own) values.push({ value: e.attrs["value"] ?? "", ...optional("documentation", documentationOf(e)) });
      } else {
        const base = named(child.attrs["base"]) ?? child.children.find((c) => c.name === "simpleType");
        if (base !== undefined) values.push(...enumerations(set, base, visiting));
      }
    } else if (child.name === "union") {
      const members = (child.attrs["memberTypes"] ?? "").split(/\s+/).filter(Boolean).map(named);
      members.push(...child.children.filter((c) => c.name === "simpleType"));
      for (const member of members) if (member !== undefined) values.push(...enumerations(set, member, visiting));
    }
  }
  return values;
}

/** The `xs:annotation/xs:documentation` text directly on a node, with each line's indentation trimmed. */
function documentationOf(node: XsdNode): string | undefined {
  const docs = node.children
    .filter((c) => c.name === "annotation")
    .flatMap((a) => a.children.filter((c) => c.name === "documentation"))
    .map((d) =>
      d.text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .join("\n")
        .trim(),
    )
    .filter(Boolean);
  return docs.length > 0 ? docs.join("\n") : undefined;
}

/** The documentation of an element's named type, when the element has none of its own. */
function typeDocumentation(set: XsdSet, element: XsdNode): string | undefined {
  const typeName = element.attrs["type"];
  if (typeName === undefined || BUILTIN.test(typeName)) return undefined;
  const type = set.complexTypes.get(local(typeName)) ?? set.simpleTypes.get(local(typeName));
  return type && documentationOf(type);
}

function local(qname: string): string {
  return qname.slice(qname.indexOf(":") + 1);
}

function optional<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return (value === undefined ? {} : { [key]: value }) as { [P in K]?: V };
}
