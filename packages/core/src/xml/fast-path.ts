/**
 * The XPath fast path: simple location paths answered straight on the own
 * DOM, everything else handed to the npm `xpath` fallback. In the #15
 * prototype it took 93% of real selects at about 0.25 ms each.
 *
 * Grammar (whitespace allowed between tokens):
 *
 *     path  := ('/' | '//') step ('/' step)* ('/@' name | '/text()')?
 *     step  := (name | '*') ('[' atom ('and' atom)* ']')*
 *     atom  := '@' name ('=' literal)? | digits
 *
 * Guards that keep it equal to XPath: `//` only as the first step, and there
 * only with a name and no positional atom (`//x[2]` is per parent, not the
 * 2nd in the document); a positional atom must stand alone in its predicate;
 * no `xmlns` attributes (namespace declarations aren't XPath attributes);
 * names without prefixes. A leading `//name` reads a per-document tag index
 * that the `inserted` hook keeps current; removed nodes stay in the index and
 * are filtered out by walking to the root.
 */
import { CDATA, TEXT, XElement, type XAttr, type XDocument, type XNode } from "./dom.ts";
import { xpathEvaluator, type Evaluator, type Selected, type XPathValue } from "./evaluate.ts";
import { sortInDocumentOrder } from "./order.ts";

type Atom = { attr: string; value?: string } | { position: number };
type Step = { descendant: boolean; name: string; predicates: Atom[][] };
/** A compiled fast-path expression. */
export type FastPath = { steps: Step[]; tail?: { attr: string } | { text: true } };

const NAME = /[A-Za-z_][\w.-]*/y;
const DIGITS = /\d+/y;
const WS = /\s*/y;
const TEXT_TEST = /text\s*\(\s*\)/y;

/** Compiles `expression` when the fast path can answer it, else `null`. */
export function compileFastPath(expression: string): FastPath | null {
  let i = 0;
  const ws = () => {
    WS.lastIndex = i;
    WS.exec(expression);
    i = WS.lastIndex;
  };
  const eat = (token: string) => {
    ws();
    if (!expression.startsWith(token, i)) return false;
    i += token.length;
    return true;
  };
  const match = (re: RegExp) => {
    ws();
    re.lastIndex = i;
    const m = re.exec(expression);
    if (!m) return null;
    i = re.lastIndex;
    return m[0];
  };
  const name = () => {
    const n = match(NAME);
    // A name followed by `(` or `:` is a function, node test, axis or prefix.
    if (n === null || /^\s*[(:]/.test(expression.slice(i))) return null;
    return n;
  };
  const literal = () => {
    ws();
    const quote = expression[i];
    if (quote !== "'" && quote !== '"') return null;
    const end = expression.indexOf(quote, i + 1);
    if (end < 0) return null;
    const value = expression.slice(i + 1, end);
    i = end + 1;
    return value;
  };
  const atom = (): Atom | null => {
    if (eat("@")) {
      const attr = name();
      if (attr === null || attr === "xmlns") return null;
      if (!eat("=")) return { attr };
      const value = literal();
      return value === null ? null : { attr, value };
    }
    const digits = match(DIGITS);
    return digits === null ? null : { position: Number(digits) };
  };

  const path: FastPath = { steps: [] };
  for (;;) {
    ws();
    if (i === expression.length) break;
    if (path.tail || !eat("/")) return null;
    const descendant = expression[i] === "/";
    if (descendant) i++;
    if (!descendant && path.steps.length > 0) {
      if (eat("@")) {
        const attr = name();
        if (attr === null || attr === "xmlns") return null;
        path.tail = { attr };
        continue;
      }
      if (match(TEXT_TEST) !== null) {
        path.tail = { text: true };
        continue;
      }
    }
    const stepName = eat("*") ? "*" : name();
    if (stepName === null) return null;
    const predicates: Atom[][] = [];
    while (eat("[")) {
      const atoms: Atom[] = [];
      do {
        const a = atom();
        if (!a) return null;
        atoms.push(a);
      } while (eat("and"));
      if (!eat("]")) return null;
      if (atoms.length > 1 && atoms.some((a) => "position" in a)) return null;
      predicates.push(atoms);
    }
    if (descendant) {
      if (path.steps.length > 0 || stepName === "*" || predicates.some((p) => "position" in p[0]!)) return null;
    }
    path.steps.push({ descendant, name: stepName, predicates });
  }
  return path.steps.length > 0 ? path : null;
}

/** An evaluator with the fast path in front of a fallback, and its counters for the bench. */
export type FastEvaluator = Evaluator & {
  stats: { fast: number; fallback: number; fastMs: number; fallbackMs: number };
};

/**
 * The merge engine's evaluator: the fast path for the grammar above, the
 * fallback (npm `xpath` by default) for the rest. Keeps one tag index per
 * document, current through `inserted`.
 */
export function createFastEvaluator(fallback: Pick<Evaluator, "evaluate"> = xpathEvaluator): FastEvaluator {
  const compiled = new Map<string, FastPath | null>();
  const indexes = new WeakMap<XDocument, Map<string, Set<XElement>>>();
  const stats = { fast: 0, fallback: 0, fastMs: 0, fallbackMs: 0 };

  const tagsOf = (doc: XDocument) => {
    let index = indexes.get(doc);
    if (!index) {
      index = new Map();
      for (let c = doc.firstChild; c; c = c.nextSibling) indexAdd(index, c);
      indexes.set(doc, index);
    }
    return index;
  };

  const run = (path: FastPath, doc: XDocument): Selected[] => {
    let context: XNode[] = [doc];
    let sort = false;
    for (const step of path.steps) {
      let out: XElement[] = [];
      if (step.descendant) {
        sort = true;
        for (const el of tagsOf(doc).get(step.name) ?? []) {
          if (step.predicates.every((p) => test(el, p)) && connected(el, doc)) out.push(el);
        }
      } else {
        for (const parent of context) {
          let kids: XElement[] = [];
          for (let k = parent.firstChild; k; k = k.nextSibling) {
            if (k instanceof XElement && (step.name === "*" || k.tagName === step.name)) kids.push(k);
          }
          for (const p of step.predicates) {
            const first = p[0]!;
            if ("position" in first) {
              const kid = kids[first.position - 1];
              kids = kid ? [kid] : [];
            } else {
              kids = kids.filter((el) => test(el, p));
            }
          }
          out.push(...kids);
        }
      }
      context = out;
      if (context.length === 0) return [];
    }
    let result: Selected[] = context;
    const tail = path.tail;
    if (tail && "attr" in tail) {
      result = (context as XElement[]).map((el) => el.getAttributeNode(tail.attr)).filter((a): a is XAttr => a !== null);
    } else if (tail) {
      const texts: XNode[] = [];
      for (const el of context) {
        for (let c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === TEXT || c.nodeType === CDATA) texts.push(c);
      }
      result = texts;
    }
    return sort && result.length > 1 ? sortInDocumentOrder(result) : result;
  };

  return {
    stats,
    evaluate(expression: string, doc: XDocument): XPathValue {
      const start = performance.now();
      let path = compiled.get(expression);
      if (path === undefined) compiled.set(expression, (path = compileFastPath(expression)));
      if (path) {
        const nodes = run(path, doc);
        stats.fast++;
        stats.fastMs += performance.now() - start;
        return { nodes };
      }
      try {
        return fallback.evaluate(expression, doc);
      } finally {
        stats.fallback++;
        stats.fallbackMs += performance.now() - start;
      }
    },
    inserted(doc: XDocument, node: XNode) {
      const index = indexes.get(doc);
      if (index) indexAdd(index, node);
    },
  };
}

function indexAdd(index: Map<string, Set<XElement>>, node: XNode): void {
  if (!(node instanceof XElement)) return;
  let set = index.get(node.tagName);
  if (!set) index.set(node.tagName, (set = new Set()));
  set.add(node);
  for (let c = node.firstChild; c; c = c.nextSibling) indexAdd(index, c);
}

function test(el: XElement, atoms: Atom[]): boolean {
  return atoms.every((a) => {
    if ("position" in a) return false; // never reached: positional atoms are handled per parent
    const value = el.getAttribute(a.attr);
    return a.value === undefined ? value !== null : value === a.value;
  });
}

function connected(node: XNode, doc: XDocument): boolean {
  let n = node;
  while (n.parentNode) n = n.parentNode;
  return n === doc;
}
