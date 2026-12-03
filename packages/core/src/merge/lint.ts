import { baseXsdSet, contentOf, readBase } from "../schema.ts";
import type { Stack } from "../stack.ts";
import { CDATA, TEXT, XCharData, XElement, type Provenance } from "../xml/dom.ts";
import { hasRelativePath } from "../xml/evaluate.ts";
import type { XsdNode, XsdSet } from "../xsd.ts";
import type { DiffLint, DiffLintKind, OpKind } from "./types.ts";

const DIFF_XSD = "libraries/diff.xsd";
const OPS = new Set<string>(["add", "replace", "remove"]);

const diffXsds = new WeakMap<Stack, Promise<XsdSet | undefined>>();

/**
 * The base game's `diff.xsd`, or `undefined` when it doesn't ship one (as in
 * most fixture installs). Loaded once per stack object.
 */
export function loadDiffXsd(stack: Stack): Promise<XsdSet | undefined> {
  let set = diffXsds.get(stack);
  if (!set) {
    const loading = (async () => ((await readBase(stack, DIFF_XSD)) === undefined ? undefined : await baseXsdSet(stack, DIFF_XSD)))();
    loading.catch(() => {
      if (diffXsds.get(stack) === loading) diffXsds.delete(stack);
    });
    diffXsds.set(stack, (set = loading));
  }
  return set;
}

/** Where the diff is: its layer, source and game path, and the game path it patches. */
export type LintContext = { at: Omit<Provenance, "line">; target: string };

/**
 * Lints one `<diff>` root without changing it: a relative `if` on any op, and,
 * given `diff.xsd`, conformance to it. `add`/`replace` content is `xs:any lax`,
 * so it isn't descended into.
 */
export function lintDiff(root: XElement, ctx: LintContext, xsd: XsdSet | undefined): DiffLint[] {
  const lints: DiffLint[] = [];
  const report = (kind: DiffLintKind, element: XElement, scope: OpScope, extra: Partial<DiffLint>, message: string) =>
    lints.push({
      kind,
      element: element.tagName,
      ...extra,
      ...scope,
      at: { ...ctx.at, line: element.at.line },
      target: ctx.target,
      message,
    });

  const scopes = new Map<XElement, OpScope>();
  let opIndex = -1;
  for (let node = root.firstChild; node; node = node.nextSibling) {
    if (!(node instanceof XElement)) continue;
    opIndex++;
    const sel = node.getAttribute("sel");
    const scope: OpScope = {
      ...(OPS.has(node.tagName) ? { op: node.tagName as OpKind } : {}),
      ...(sel === null ? {} : { sel }),
      opIndex,
    };
    scopes.set(node, scope);
    const condition = node.getAttribute("if");
    if (condition !== null && hasRelativePath(condition)) {
      report(
        "relative-if",
        node,
        scope,
        { attribute: "if", value: condition },
        `if ${JSON.stringify(condition)} has a relative path: the game evaluates it from no context node, so the path is always empty`,
      );
    }
  }

  if (xsd !== undefined) {
    const decl = xsd.elements.get(root.tagName);
    if (decl !== undefined) {
      new Conformance(xsd, (kind, element, extra, message) => {
        let top: XElement | null = element;
        while (top && top.parentNode !== root) top = top.parentNode instanceof XElement ? top.parentNode : null;
        report(kind, element, (top && scopes.get(top)) ?? {}, extra, message);
      }).element(root, decl);
    }
  }
  return lints.sort((a, b) => (a.at.line ?? 0) - (b.at.line ?? 0));
}

type OpScope = { op?: OpKind; sel?: string; opIndex?: number };

type Report = (kind: DiffLintKind, element: XElement, extra: Partial<DiffLint>, message: string) => void;

/** Checks elements against the XSD constructs `diff.xsd` uses. Not a general validator. */
class Conformance {
  private readonly set: XsdSet;
  private readonly report: Report;

  constructor(set: XsdSet, report: Report) {
    this.set = set;
    this.report = report;
  }

  element(element: XElement, decl: XsdNode): void {
    const content = contentOf(this.set, decl);
    const declared = new Map(content.attributes.map((a) => [a.name, a]));
    for (const attr of element.attributes) {
      if (/^xmlns(:|$)|^xsi:/.test(attr.name)) continue;
      const a = declared.get(attr.name);
      if (a === undefined) {
        this.report(
          "xsd-unknown-attribute",
          element,
          { attribute: attr.name, value: attr.value },
          `<${element.tagName}> has no attribute ${attr.name}`,
        );
      } else if (!this.valid(a.type, attr.value)) {
        this.report(
          "xsd-invalid-value",
          element,
          { attribute: attr.name, value: attr.value },
          `${attr.name}=${JSON.stringify(attr.value)} is not a valid ${a.type}`,
        );
      }
    }
    for (const a of content.attributes) {
      if (a.required && !element.hasAttribute(a.name)) {
        this.report(
          "xsd-missing-attribute",
          element,
          { attribute: a.name },
          `<${element.tagName}> needs attribute ${a.name}`,
        );
      }
    }

    const counts = new Map<string, number>();
    let wildcards = 0;
    let text = false;
    for (let c = element.firstChild; c; c = c.nextSibling) {
      if (c instanceof XElement) {
        const childDecl = content.declarations.get(c.tagName);
        if (childDecl !== undefined) {
          counts.set(c.tagName, (counts.get(c.tagName) ?? 0) + 1);
          this.element(c, childDecl);
        } else if (content.anyChildren) {
          wildcards++;
        } else {
          this.report("xsd-unknown-element", c, {}, `<${c.tagName}> is not allowed in <${element.tagName}>`);
        }
      } else if (c instanceof XCharData && (c.nodeType === CDATA || (c.nodeType === TEXT && c.data.trim() !== ""))) {
        text = true;
      }
    }
    for (const child of content.children) {
      const max = child.maxOccurs === "unbounded" ? Infinity : child.maxOccurs;
      if ((counts.get(child.name) ?? 0) > max) {
        this.report("xsd-too-many-children", element, {}, `<${element.tagName}> allows at most ${max} <${child.name}>`);
      }
    }
    if (wildcards > content.anyMaxOccurs) {
      this.report(
        "xsd-too-many-children",
        element,
        {},
        `<${element.tagName}> allows at most ${content.anyMaxOccurs} child element(s), not ${wildcards}`,
      );
    }
    if (text && !content.text) this.report("xsd-text", element, {}, `<${element.tagName}> allows no text`);
  }

  /** Whether `value` is in the simple type `typeName`; constructs it doesn't know pass. */
  private valid(typeName: string, value: string, visiting = new Set<string>()): boolean {
    const name = local(typeName);
    if (/^(xs|xsd):/.test(typeName)) return name !== "boolean" || /^(true|false|1|0)$/.test(value.trim());
    const type = this.set.simpleTypes.get(name);
    if (type === undefined || visiting.has(name)) return true;
    visiting.add(name);
    return this.simple(type, value, visiting);
  }

  private simple(type: XsdNode, value: string, visiting: Set<string>): boolean {
    for (const child of type.children) {
      if (child.name === "restriction") {
        const base = child.attrs["base"];
        const inner = child.children.find((c) => c.name === "simpleType");
        if (base !== undefined && !this.valid(base, value, visiting)) return false;
        if (inner !== undefined && !this.simple(inner, value, visiting)) return false;
        const enumeration = child.children.filter((c) => c.name === "enumeration").map((c) => c.attrs["value"]);
        if (enumeration.length > 0 && !enumeration.includes(value)) return false;
        const patterns = child.children
          .filter((c) => c.name === "pattern")
          .map((c) => xsdPattern(c.attrs["value"] ?? ""));
        if (patterns.length > 0 && !patterns.some((p) => p === undefined || p.test(value))) return false;
      } else if (child.name === "union") {
        const members = (child.attrs["memberTypes"] ?? "").split(/\s+/).filter(Boolean);
        const inline = child.children.filter((c) => c.name === "simpleType");
        return (
          members.some((m) => this.valid(m, value, new Set(visiting))) ||
          inline.some((t) => this.simple(t, value, new Set(visiting)))
        );
      }
    }
    return true;
  }
}

// XML name characters (BMP), for XSD's `\i` (name start) and `\c` (name).
const NAME_START =
  ":A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD";
const NAME = `${NAME_START}\\-.0-9\\u00B7\\u0300-\\u036F\\u203F\\u2040`;

const patterns = new Map<string, RegExp | undefined>();

/**
 * Translates an XSD regular expression to an anchored JS one: `\i`/`\c` (and
 * `\I`/`\C`) become name-character classes, and `^`/`$`, which are literals in
 * XSD, are escaped. `undefined` when the result doesn't compile.
 */
export function xsdPattern(pattern: string): RegExp | undefined {
  if (patterns.has(pattern)) return patterns.get(pattern);
  let out = "";
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]!;
    if (ch === "\\" && i + 1 < pattern.length) {
      const next = pattern[++i]!;
      const set = next === "i" || next === "I" ? NAME_START : next === "c" || next === "C" ? NAME : undefined;
      if (set === undefined) out += ch + next;
      else if (inClass)
        out += set; // only the positive forms make sense inside a class
      else out += next === next.toUpperCase() ? `[^${set}]` : `[${set}]`;
    } else if (ch === "[" && !inClass) {
      inClass = true;
      out += ch;
    } else if (ch === "]" && inClass) {
      inClass = false;
      out += ch;
    } else if ((ch === "^" || ch === "$") && !inClass) {
      out += `\\${ch}`;
    } else {
      out += ch;
    }
  }
  let regex: RegExp | undefined;
  try {
    regex = new RegExp(`^(?:${out})$`);
  } catch {
    regex = undefined;
  }
  patterns.set(pattern, regex);
  return regex;
}

function local(qname: string): string {
  return qname.slice(qname.indexOf(":") + 1);
}
