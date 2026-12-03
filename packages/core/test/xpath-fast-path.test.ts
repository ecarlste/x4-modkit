/**
 * The internal exception to the public-seam rule (spec, Testing Decisions):
 * the XPath fast path is diff-tested against the npm `xpath` fallback on
 * every expression in the fixture corpus, before and after the DOM changes.
 */
import { execFileSync } from "node:child_process";
import { describe, expect, test } from "vitest";
import { XElement, type XDocument, type XNode } from "../src/xml/dom.ts";
import { compileFastPath, createFastEvaluator } from "../src/xml/fast-path.ts";
import { xpathEvaluator, type XPathValue } from "../src/xml/evaluate.ts";
import { orderStats } from "../src/xml/order.ts";
import { parseXml } from "../src/xml/parse.ts";
import { CORPUS_DOCUMENTS, CORPUS_EXPRESSIONS, FAST_PATH_SHAPES, FALLBACK_SHAPES } from "./xpath-corpus.ts";

const ORIGIN = { layer: "vanilla", source: "01.cat", gamePath: "corpus.xml" };

const parse = (xml: string) => parseXml(Buffer.from(xml, "utf8"), ORIGIN);

/** Nodes as identities (so equal-looking duplicates still differ), values as is. */
function both(expression: string, doc: XDocument, fast = createFastEvaluator()) {
  const evaluate = (e: typeof xpathEvaluator): XPathValue | { error: string } => {
    try {
      return e.evaluate(expression, doc);
    } catch (error) {
      return { error: (error as Error).name };
    }
  };
  return { fast: evaluate(fast), fallback: evaluate(xpathEvaluator) };
}

function expectSame(expression: string, doc: XDocument, fast = createFastEvaluator()) {
  const { fast: a, fallback: b } = both(expression, doc, fast);
  if ("nodes" in a && "nodes" in b) {
    expect(a.nodes.length, expression).toBe(b.nodes.length);
    a.nodes.forEach((n, i) => expect(n === b.nodes[i], `${expression} node ${i}`).toBe(true));
  } else {
    expect(a, expression).toEqual(b);
  }
}

describe("XPath fast path", () => {
  for (const [name, xml] of Object.entries(CORPUS_DOCUMENTS)) {
    test(`every corpus expression gives the fallback's result on ${name}`, () => {
      const doc = parse(xml);
      const fast = createFastEvaluator();
      for (const expression of CORPUS_EXPRESSIONS) expectSame(expression, doc, fast);
    });
  }

  test("every corpus expression still agrees after inserts (through the hook) and removals", () => {
    const doc = parse(CORPUS_DOCUMENTS["md script"]!);
    const fast = createFastEvaluator();
    for (const expression of CORPUS_EXPRESSIONS) both(expression, doc, fast); // build the index and labels first
    const extra = parse(
      `<cue name="Late"><actions><debug_text comment="a"/><set_value name="$x" exact="9"/></actions><cues><cue name="Inner"/></cues></cue>`,
    ).documentElement!;
    const cues = childNamed(doc.documentElement!, "cues");
    cues.insertBefore(extra, cues.firstChild);
    fast.inserted?.(doc, extra);
    const removed = cues.lastChild!;
    cues.removeChild(removed);
    for (const expression of CORPUS_EXPRESSIONS) expectSame(expression, doc, fast);
  });

  test("results come back in document order, even when the tag index was filled out of order", () => {
    const doc = parse(`<r><a n="1"/><b><a n="2"/></b></r>`);
    const fast = createFastEvaluator();
    fast.evaluate("//a", doc);
    const r = doc.documentElement!;
    const first = new XElement("a", doc, ORIGIN);
    r.insertBefore(first, r.firstChild);
    fast.inserted?.(doc, first);
    const nested = new XElement("a", doc, ORIGIN);
    first.appendChild(nested);
    fast.inserted?.(doc, nested);

    const result = fast.evaluate("//a", doc);

    expect("nodes" in result && result.nodes.map((n) => (n as XElement).getAttribute("n"))).toEqual([null, null, "1", "2"]);
    expect("nodes" in result && result.nodes[1]).toBe(nested);
    expectSame("//a", doc, fast);
    expectSame("//a/@n", doc, fast);
  });

  test("many inserts into one gap force relabels and keep document order", () => {
    const doc = parse(`<r><x/><y/></r>`);
    const r = doc.documentElement!;
    const y = r.lastChild!;
    xpathEvaluator.evaluate("//*", doc); // label the document
    const relabelsBefore = orderStats.relabels;
    // Always insert right before y: each new node halves the gap below y's label.
    for (let i = 0; i < 80; i++) {
      const el = new XElement("z", doc, ORIGIN);
      el.setAttribute("i", String(i));
      r.insertBefore(el, y);
      const all = xpathEvaluator.evaluate("//*", doc);
      expect("nodes" in all && all.nodes.map(name)).toEqual(["r", "x", ...Array.from({ length: i + 1 }, () => "z"), "y"]);
    }
    expect(orderStats.relabels).toBeGreaterThan(relabelsBefore);
    const attrs = xpathEvaluator.evaluate("//z/@i | //x", doc);
    expect("nodes" in attrs && attrs.nodes.map((n) => ("value" in n ? (n as { value: string }).value : name(n)))).toEqual([
      "x",
      ...Array.from({ length: 80 }, (_, i) => String(i)),
    ]);
  });

  test("the fast-path grammar takes simple paths and leaves everything else to the fallback", () => {
    for (const shape of FAST_PATH_SHAPES) expect(compileFastPath(shape), shape).not.toBeNull();
    for (const shape of FALLBACK_SHAPES) expect(compileFastPath(shape), shape).toBeNull();
  });

  test("fast-path shapes are answered without the fallback", () => {
    const doc = parse(CORPUS_DOCUMENTS["md script"]!);
    const fallback = { calls: 0, evaluate: (e: string, d: XDocument) => (fallback.calls++, xpathEvaluator.evaluate(e, d)) };
    const fast = createFastEvaluator(fallback);
    for (const shape of FAST_PATH_SHAPES) fast.evaluate(shape, doc);
    expect(fallback.calls).toBe(0);
    expect(fast.stats).toMatchObject({ fast: FAST_PATH_SHAPES.length, fallback: 0 });
  });
});

test("under plain Node (not Vitest's module interop) number, string and boolean results evaluate", () => {
  // npm `xpath` is CommonJS: Node's named-export detection doesn't see its result classes.
  const evaluate = new URL("../src/xml/evaluate.ts", import.meta.url).href;
  const parse = new URL("../src/xml/parse.ts", import.meta.url).href;
  const script = `
    const { xpathEvaluator } = await import(${JSON.stringify(evaluate)});
    const { parseXml } = await import(${JSON.stringify(parse)});
    const doc = parseXml(Buffer.from("<r><a/><a/></r>"), { layer: "", source: "", gamePath: "" });
    console.log(JSON.stringify(["count(//a)", "string(/r)", "count(//a) = 2"].map((e) => xpathEvaluator.evaluate(e, doc))));`;
  const out = execFileSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" });
  expect(JSON.parse(out)).toEqual([{ value: 2 }, { value: "" }, { value: true }]);
});

function childNamed(parent: XNode, tag: string): XElement {
  for (let c = parent.firstChild; c; c = c.nextSibling) if (c instanceof XElement && c.tagName === tag) return c;
  throw new Error(`no <${tag}>`);
}

function name(n: unknown): string {
  return (n as XNode).nodeName;
}
