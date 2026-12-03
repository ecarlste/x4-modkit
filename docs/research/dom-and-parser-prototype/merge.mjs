// PROTOTYPE — throwaway. Answers "DOM and parser for the merge engine" (issue #25).
// Same job as the #15 prototype (every file an X4 8.00 DLC diff or SWI 0.91hf1 diff touches),
// with the XPath engine fixed at BA (fast path + npm xpath with incremental labels) and the DOM swapped:
//   xmldom       : (a) xmldom, parsed by xmldom's DOMParser (the #15 baseline)
//   xmldom-saxes : (b) xmldom nodes, built from saxes events
//   own          : (c) a minimal DOM of our own, built from saxes
// Usage: node merge.mjs <dom> [--log out.tsv] [--dump dir] [--copy clone|move]
// Reads hard-coded local reference paths; borrows node_modules from a sibling repo. No game files committed.
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const req = createRequire('/home/ecarlste/workspace/x4-swi-bounty-hunter/package.json');
const xmldom = req('@xmldom/xmldom');
const xpath = req('xpath');
const { SaxesParser } = req('saxes');

const X4 = '/mnt/e/x4-dev/reference/x4-8.00';
const SWI = '/mnt/e/x4-dev/reference/mods/swi-0.91hf1';
const arg = (k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null);
const DOM = process.argv[2] ?? 'own';
const logPath = arg('--log');
const dumpDir = arg('--dump');
const copyMode = arg('--copy') ?? 'clone'; // own DOM only: clone op content (like importNode) or move it

// =====================================================================================
// (c) the minimal own DOM: exactly what npm xpath, the fast path and the op applier touch
// =====================================================================================
const NS_XMLNS = 'http://www.w3.org/2000/xmlns/';
const NS_XML = 'http://www.w3.org/XML/1998/namespace';
class Node {
  constructor(type, doc) { this.nodeType = type; this.ownerDocument = doc; this.parentNode = null; this.firstChild = null; this.lastChild = null; this.previousSibling = null; this.nextSibling = null; }
  get childNodes() { const a = []; for (let c = this.firstChild; c; c = c.nextSibling) a.push(c); a.item = (i) => a[i] ?? null; return a; }
  get prefix() { return null; } get namespaceURI() { return null; }
  insertBefore(n, ref) {
    if (n.parentNode) n.parentNode.removeChild(n);
    const doc = this.nodeType === 9 ? this : this.ownerDocument;
    if (n.ownerDocument !== doc) adopt(n, doc);
    n.parentNode = this;
    if (!ref) { n.previousSibling = this.lastChild; n.nextSibling = null; if (this.lastChild) this.lastChild.nextSibling = n; else this.firstChild = n; this.lastChild = n; }
    else { n.previousSibling = ref.previousSibling; n.nextSibling = ref; if (ref.previousSibling) ref.previousSibling.nextSibling = n; else this.firstChild = n; ref.previousSibling = n; }
    if (n.nodeType === 1 && this.nodeType === 9) this.documentElement = n;
    return n;
  }
  appendChild(n) { return this.insertBefore(n, null); }
  removeChild(n) {
    if (n.previousSibling) n.previousSibling.nextSibling = n.nextSibling; else this.firstChild = n.nextSibling;
    if (n.nextSibling) n.nextSibling.previousSibling = n.previousSibling; else this.lastChild = n.previousSibling;
    n.parentNode = n.previousSibling = n.nextSibling = null;
    if (this.nodeType === 9 && this.documentElement === n) this.documentElement = null;
    return n;
  }
  get textContent() { if (this.nodeType === 3 || this.nodeType === 4 || this.nodeType === 8 || this.nodeType === 7) return this.nodeValue; let s = ''; for (let c = this.firstChild; c; c = c.nextSibling) if (c.nodeType !== 8 && c.nodeType !== 7) s += c.textContent; return s; }
}
// keep ownerDocument right on a moved subtree (the xmldom importNode bug is the thing to avoid)
const adopt = (n, doc) => { n.ownerDocument = doc; if (n.attributes) for (const a of n.attributes) a.ownerDocument = doc; for (let c = n.firstChild; c; c = c.nextSibling) adopt(c, doc); };
class Attr {
  constructor(name, value, owner) { this.nodeType = 2; this.name = this.nodeName = name; this.value = value; this.ownerElement = owner; this.ownerDocument = owner.ownerDocument; this.parentNode = null; const i = name.indexOf(':'); this.prefix = i < 0 ? null : name.slice(0, i); this.localName = i < 0 ? name : name.slice(i + 1); this.namespaceURI = name === 'xmlns' || this.prefix === 'xmlns' ? NS_XMLNS : this.prefix === 'xml' ? NS_XML : null; }
  get nodeValue() { return this.value; } set nodeValue(v) { this.value = v; }
  get textContent() { return this.value; }
  get firstChild() { return null; } get nextSibling() { return null; } get previousSibling() { return null; } get childNodes() { return []; }
}
class Element extends Node {
  constructor(name, doc) { super(1, doc); this.tagName = this.nodeName = this.localName = name; this.attributes = []; this.attributes.item = itemFn; }
  get nodeValue() { return null; }
  getAttributeNode(n) { for (const a of this.attributes) if (a.name === n) return a; return null; }
  getAttribute(n) { return this.getAttributeNode(n)?.value ?? null; }
  getAttributeNS(ns, n) { return ns ? null : this.getAttribute(n); }
  hasAttribute(n) { return this.getAttributeNode(n) !== null; }
  setAttribute(n, v) { const a = this.getAttributeNode(n); if (a) a.value = String(v); else this.attributes.push(new Attr(n, String(v), this)); }
  removeAttributeNode(a) { const i = this.attributes.indexOf(a); if (i >= 0) this.attributes.splice(i, 1); a.ownerElement = null; return a; }
}
function itemFn(i) { return this[i] ?? null; }
class CharData extends Node { constructor(type, name, value, doc) { super(type, doc); this.nodeName = name; this.nodeValue = value; } get data() { return this.nodeValue; } get localName() { return null; } }
class PI extends CharData { constructor(target, data, doc) { super(7, target, data, doc); this.target = target; } get localName() { return this.target; } }
class Doc extends Node {
  constructor() { super(9, null); this.nodeName = '#document'; this.documentElement = null; this.implementation = { hasFeature: () => false }; }
  get nodeValue() { return null; } get localName() { return null; }
  createTextNode(s) { return new CharData(3, '#text', s, this); }
  importNode(n, deep) { return cloneInto(n, this, deep); }
}
const cloneInto = (n, doc, deep = true) => {
  let c;
  switch (n.nodeType) {
    case 1: c = new Element(n.tagName, doc); for (const a of n.attributes) c.attributes.push(new Attr(a.name, a.value, c)); if (deep) for (let k = n.firstChild; k; k = k.nextSibling) c.appendChild(cloneInto(k, doc)); return c;
    case 3: case 4: case 8: return new CharData(n.nodeType, n.nodeName, n.nodeValue, doc);
    case 7: return new PI(n.target, n.nodeValue, doc);
    default: throw new Error('cannot clone ' + n.nodeType);
  }
};

// =====================================================================================
// parsers
// =====================================================================================
const stripBom = (t) => t.replace(/^﻿/, '');
const parseErrors = new Map(); // dom-specific: which inputs the parser refused or complained about
const parseXmldom = (t, file) => new xmldom.DOMParser({ onError: (lvl, msg) => { if (lvl !== 'warning') parseErrors.set(file, `${lvl}: ${String(msg).split('\n')[0]}`); } }).parseFromString(stripBom(t), 'text/xml');

// one saxes driver, two builders
const xmldomImpl = new xmldom.DOMImplementation();
const builders = {
  'xmldom-saxes': {
    doc: () => xmldomImpl.createDocument(null, null, null),
    el: (doc, name, attrs) => { const e = doc.createElement(name); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; },
    text: (doc, s) => doc.createTextNode(s), comment: (doc, s) => doc.createComment(s), cdata: (doc, s) => doc.createCDATASection(s), pi: (doc, t, d) => doc.createProcessingInstruction(t, d),
    doctype: (doc, name) => xmldomImpl.createDocumentType(name, '', ''),
  },
  own: {
    doc: () => new Doc(),
    el: (doc, name, attrs) => { const e = new Element(name, doc); for (const k in attrs) e.attributes.push(new Attr(k, attrs[k], e)); return e; },
    text: (doc, s) => new CharData(3, '#text', s, doc), comment: (doc, s) => new CharData(8, '#comment', s, doc), cdata: (doc, s) => new CharData(4, '#cdata-section', s, doc), pi: (doc, t, d) => new PI(t, d, doc),
    doctype: () => null,
  },
};
const parseSaxes = (B) => (t, file) => {
  const doc = B.doc();
  let cur = doc;
  const p = new SaxesParser({ position: false });
  p.on('opentag', (tag) => { const e = B.el(doc, tag.name, tag.attributes); cur.appendChild(e); if (!tag.isSelfClosing) cur = e; });
  p.on('closetag', (tag) => { if (!tag.isSelfClosing) cur = cur.parentNode; });
  p.on('text', (s) => { if (cur !== doc) cur.appendChild(B.text(doc, s)); });
  p.on('cdata', (s) => cur.appendChild(B.cdata(doc, s)));
  p.on('comment', (s) => cur.appendChild(B.comment(doc, s)));
  p.on('processinginstruction', ({ target, body }) => cur.appendChild(B.pi(doc, target, body)));
  p.on('doctype', (s) => { const dt = B.doctype(doc, s.trim().split(/[\s[]/)[0]); if (dt) doc.appendChild(dt); });
  p.on('error', (e) => { parseErrors.set(file, String(e.message).split('\n')[0]); throw e; });
  try { p.write(stripBom(t)).close(); } catch { return null; }
  return doc;
};
const parse = { xmldom: parseXmldom, 'xmldom-saxes': parseSaxes(builders['xmldom-saxes']), own: parseSaxes(builders.own) }[DOM];
if (!parse) throw new Error('dom must be xmldom | xmldom-saxes | own');

// canonical serializer used for every DOM, so agreement is judged on the same terms
const esc = (s, attr) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(attr ? /"/g : /$^/, '&quot;').replace(attr ? /[\t\n\r]/g : /\r/g, (c) => `&#${c.charCodeAt(0)};`);
const serialize = (n, out = []) => {
  switch (n.nodeType) {
    case 9: for (let c = n.firstChild; c; c = c.nextSibling) if (c.nodeType !== 3 && !(c.nodeType === 7 && c.target === 'xml') && c.nodeType !== 10) serialize(c, out); break;
    case 1: out.push('<', n.tagName); for (let i = 0; i < n.attributes.length; i++) { const a = n.attributes[i]; out.push(' ', a.name, '="', esc(a.value, true), '"'); } if (!n.firstChild) { out.push('/>'); break; } out.push('>'); for (let c = n.firstChild; c; c = c.nextSibling) serialize(c, out); out.push('</', n.tagName, '>'); break;
    case 3: out.push(esc(n.nodeValue)); break;
    case 4: out.push('<![CDATA[', n.nodeValue, ']]>'); break;
    case 8: out.push('<!--', n.nodeValue, '-->'); break;
    case 7: out.push('<?', n.target, ' ', n.nodeValue, '?>'); break;
  }
  return out;
};

// =====================================================================================
// BA engine from #15, unchanged except that compareDocumentPosition is installed on whichever DOM runs
// =====================================================================================
const els = (n) => { const a = []; for (let c = n.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) a.push(c); return a; };
const stats = { parseMs: 0, selectMs: 0, fastMs: 0, fallbackMs: 0, applyMs: 0, ops: 0, selects: 0, fast: 0, fallback: 0, relabels: 0, orFix: 0 };
const fixExpr = (e) => { const f = e.replace(/(?<=[\s\])'"])(or|and)(?=[.@(])/g, '$1 '); if (f !== e) stats.orFix++; return f; };

const GAP = 65536;
let label = new WeakMap();
const fullLabel = (doc) => { stats.relabels++; label = new WeakMap(); let i = 0; const walk = (n) => { label.set(n, (i++) * GAP); for (let c = n.firstChild; c; c = c.nextSibling) walk(c); }; walk(doc); };
const labelOf = (n) => {
  const l = label.get(n);
  if (l !== undefined) return l;
  let top = n; while (top.parentNode && !label.has(top.parentNode)) top = top.parentNode;
  if (!top.parentNode) { fullLabel(top.ownerDocument ?? top); return label.get(n); }
  let L = top, R = top;
  while (L.previousSibling && !label.has(L.previousSibling)) L = L.previousSibling;
  while (R.nextSibling && !label.has(R.nextSibling)) R = R.nextSibling;
  let p = L.previousSibling;
  if (p) { for (;;) { let c = p.lastChild; while (c && !label.has(c)) c = c.previousSibling; if (!c) break; p = c; } } else p = L.parentNode;
  const prev = label.get(p);
  let next = Infinity;
  for (let m = R; m && m.nodeType !== 9; m = m.parentNode) { let s = m.nextSibling; while (s && !label.has(s)) s = s.nextSibling; if (s) { next = label.get(s); break; } }
  const nodes = []; const walk = (x) => { nodes.push(x); for (let c = x.firstChild; c; c = c.nextSibling) walk(c); };
  for (let x = L; ; x = x.nextSibling) { walk(x); if (x === R) break; }
  const step = next === Infinity ? GAP : (next - prev) / (nodes.length + 1);
  if (!(step > 1e-6 * Math.max(1, Math.abs(prev)))) { fullLabel(top.ownerDocument); return label.get(n); }
  nodes.forEach((x, i) => label.set(x, prev + (i + 1) * step));
  return label.get(n);
};
const keyOf = (n) => n.nodeType === 2 ? [labelOf(n.ownerElement), 1, Array.prototype.indexOf.call(n.ownerElement.attributes, n)] : [labelOf(n), 0, 0];
function compareDocumentPosition(o) { const a = keyOf(this), b = keyOf(o); for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? 4 : 2; return 0; }
if (DOM === 'own') { Node.prototype.compareDocumentPosition = compareDocumentPosition; Attr.prototype.compareDocumentPosition = compareDocumentPosition; }
else { let p = parseXmldom('<r/>').documentElement; while (p && !Object.hasOwn(p, 'compareDocumentPosition')) p = Object.getPrototypeOf(p); p.compareDocumentPosition = compareDocumentPosition; }

const NAME = String.raw`[A-Za-z_][\w.\-]*`;
const LIT = String.raw`(?:'[^']*'|"[^"]*")`;
const ATOM = String.raw`(?:@${NAME}(?:\s*=\s*${LIT})?|\d+)`;
const PRED = String.raw`\[\s*${ATOM}(?:\s+and\s+${ATOM})*\s*\]`;
const STEP = String.raw`(?:${NAME}|\*)(?:${PRED})*`;
const PATH_RE = new RegExp(String.raw`^(?:\/\/?${STEP})+(?:\/@${NAME}|\/text\(\))?$`);
const compiled = new Map();
const compile = (expr) => {
  if (compiled.has(expr)) return compiled.get(expr);
  let prog = null;
  const e = expr.trim();
  if (PATH_RE.test(e)) {
    prog = { steps: [], tail: null };
    const stepRe = new RegExp(String.raw`(\/\/?)(${NAME}|\*)((?:${PRED})*)|\/@(${NAME})|\/text\(\)`, 'y');
    let m;
    while (stepRe.lastIndex < e.length && (m = stepRe.exec(e))) {
      if (m[4]) { prog.tail = { attr: m[4] }; continue; }
      if (!m[1]) { prog.tail = { text: true }; continue; }
      const preds = [...m[3].matchAll(new RegExp(PRED, 'g'))].map((p) => [...p[0].matchAll(new RegExp(ATOM, 'g'))].map(([a]) => {
        if (/^\d+$/.test(a)) return { pos: +a };
        const [, n, v] = a.match(new RegExp(String.raw`^@(${NAME})(?:\s*=\s*(${LIT}))?$`));
        return { attr: n, val: v === undefined ? undefined : v.slice(1, -1) };
      }));
      prog.steps.push({ desc: m[1] === '//', name: m[2], preds });
    }
    if (prog.steps.some((s, i) => s.desc && (i > 0 || s.preds.some((p) => p.some((a) => a.pos))))) prog = null;
    if (prog && prog.steps.some((s) => s.preds.some((p) => p.length > 1 && p.some((a) => a.pos)))) prog = null;
  }
  compiled.set(expr, prog);
  return prog;
};
const tagIndex = new WeakMap();
const indexAdd = (map, n) => { if (n.nodeType !== 1) return; let s = map.get(n.tagName); if (!s) map.set(n.tagName, (s = new Set())); s.add(n); for (let c = n.firstChild; c; c = c.nextSibling) indexAdd(map, c); };
const tagsOf = (doc) => { let m = tagIndex.get(doc); if (!m) { m = new Map(); indexAdd(m, doc.documentElement); tagIndex.set(doc, m); } return m; };
const connected = (n, doc) => { while (n.parentNode) n = n.parentNode; return n === doc; };
const onInsert = (doc, n) => { const m = tagIndex.get(doc); if (m) indexAdd(m, n); };
const testPred = (el, atoms) => atoms.every((a) => { const v = el.getAttribute(a.attr); return a.val === undefined ? el.hasAttribute(a.attr) : el.hasAttribute(a.attr) && v === a.val; });
const runFast = (prog, doc) => {
  let ctx = [doc];
  for (const s of prog.steps) {
    let out = [];
    if (s.desc) {
      const set = tagsOf(doc).get(s.name);
      const cands = s.name === '*' ? null : set ? [...set].filter((n) => connected(n, doc)) : [];
      if (cands === null) return null;
      out = cands.filter((el) => s.preds.every((p) => testPred(el, p)));
    } else {
      for (const c of ctx) {
        let kids = [];
        for (let k = c.firstChild; k; k = k.nextSibling) if (k.nodeType === 1 && (s.name === '*' || k.tagName === s.name)) kids.push(k);
        for (const p of s.preds) kids = p[0].pos ? (kids[p[0].pos - 1] ? [kids[p[0].pos - 1]] : []) : kids.filter((el) => testPred(el, p));
        out.push(...kids);
      }
    }
    ctx = out;
    if (!ctx.length) break;
  }
  if (prog.tail?.attr) return ctx.map((el) => el.getAttributeNode(prog.tail.attr)).filter(Boolean);
  if (prog.tail?.text) { const r = []; for (const el of ctx) for (let c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3) r.push(c); return r; }
  return ctx;
};
function select(expr, doc) {
  stats.selects++;
  const t0 = performance.now();
  try {
    const prog = compile(expr);
    if (prog) { const r = runFast(prog, doc); if (r) { stats.fast++; stats.fastMs += performance.now() - t0; return r; } }
    stats.fallback++;
    const r = xpath.select(fixExpr(expr), doc); stats.fallbackMs += performance.now() - t0; return r;
  } finally { stats.selectMs += performance.now() - t0; }
}

const outcomes = [];
function apply(doc, diff, layer, rel) {
  for (const op of els(diff)) {
    stats.ops++;
    const sel = op.getAttribute('sel');
    const rec = (o) => outcomes.push(`${layer}\t${rel}\t${op.tagName}\t${sel}\t${o}`);
    const cond = op.getAttribute('if');
    if (cond) {
      let r; try { r = select(cond, doc); } catch { rec('if-error'); continue; }
      if (Array.isArray(r) ? r.length === 0 : !r) { rec('if-false'); continue; }
    }
    let nodes; try { nodes = select(sel, doc); } catch (e) { rec('sel-error ' + e.message.split('\n')[0]); continue; }
    if (!Array.isArray(nodes)) { rec('sel-not-nodeset'); continue; }
    if (nodes.length !== 1) { rec(nodes.length ? 'multi ' + nodes.length : 'zero'); continue; }
    const t0 = performance.now();
    const target = nodes[0];
    const content = els(op).map((n) => (DOM === 'own' && copyMode === 'move' ? n : doc.importNode(n, true)));
    const ins = (parent, node, before) => { parent.insertBefore(node, before); onInsert(doc, node); };
    if (op.tagName === 'remove') {
      if (target.nodeType === 2) target.ownerElement.removeAttributeNode(target); else target.parentNode.removeChild(target);
      rec('ok');
    } else if (op.tagName === 'replace') {
      if (target.nodeType === 2) { target.value = op.textContent; target.nodeValue = op.textContent; rec('ok'); }
      else if (!content.length) rec('text-replace-skipped');
      else if (target === doc.documentElement) { doc.removeChild(target); for (const c of content) { doc.appendChild(c); onInsert(doc, c); } rec('ok'); }
      else { const p = target.parentNode; for (const c of content) ins(p, c, target); p.removeChild(target); rec('ok'); }
    } else if (op.tagName === 'add') {
      const type = op.getAttribute('type');
      if (type?.startsWith('@')) { target.setAttribute(type.slice(1), op.textContent); rec('ok'); }
      else {
        const pos = op.getAttribute('pos');
        if (pos && !['before', 'after', 'prepend'].includes(pos)) { rec('bad-pos ' + pos); continue; }
        const parent = pos === 'before' || pos === 'after' ? target.parentNode : target;
        const before = pos === 'before' ? target : pos === 'after' ? target.nextSibling : pos === 'prepend' ? target.firstChild : null;
        for (const c of content) ins(parent, c, before);
        rec('ok');
      }
    } else rec('unknown-op');
    stats.applyMs += performance.now() - t0;
  }
}

// ---------- jobs (identical to #15)
const dlcs = fs.readdirSync(X4).filter((d) => d.startsWith('ego_dlc_')).sort();
const xmlUnder = (root) => { const out = []; const walk = (rel) => { for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) { const r = path.join(rel, e.name); if (e.isDirectory()) walk(r); else if (r.endsWith('.xml')) out.push(r); } }; if (fs.existsSync(root)) walk(''); return out; };
const swiFileCache = new Map();
const swiFile = (rel) => { if (!swiFileCache.has(rel)) swiFileCache.set(rel, swiFileUncached(rel)); return swiFileCache.get(rel); };
const swiFileUncached = (rel) => [path.join(SWI, 'ext02', rel), path.join(SWI, 'ext', rel)].find((f) => fs.existsSync(f));
const isDiff = (f) => /^\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[\s\S]*?\]>\s*)?<diff[\s>]/.test(fs.readFileSync(f, 'utf8').replace(/^﻿/, '').slice(0, 4000));
const swiRels = [...new Set([...xmlUnder(path.join(SWI, 'ext')), ...xmlUnder(path.join(SWI, 'ext02'))])].filter((r) => isDiff(swiFile(r)));
const swiRelSet = new Set(swiRels);
const dlcRels = dlcs.flatMap((d) => xmlUnder(path.join(X4, d)).filter((r) => isDiff(path.join(X4, d, r))));
const rels = [...new Set([...swiRels, ...dlcRels])].sort();

const texts = new Map(); const read = (f) => { if (!texts.has(f)) texts.set(f, fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null); return texts.get(f); };
for (const rel of rels) { read(path.join(X4, 'base', rel)); for (const d of dlcs) read(path.join(X4, d, rel)); const s = swiFile(rel); if (s) read(s); }
let bytes = 0; for (const t of texts.values()) if (t) bytes += t.length;

// parse-only pass: every input text once, timed on its own (warm-up run first so JIT is fair to all)
const parseAll = () => { const p0 = performance.now(); for (const [f, t] of texts) if (t) parse(t, f); return performance.now() - p0; };
parseAll();
const parseOnlyMs = parseAll();
parseErrors.clear();

if (dumpDir) fs.mkdirSync(dumpDir, { recursive: true });
const hash = crypto.createHash('sha256');
const t0 = performance.now();
let noTarget = 0; const perFile = [];
for (const rel of rels) {
  const p0 = performance.now();
  const baseFile = path.join(X4, 'base', rel);
  const baseText = read(baseFile);
  let doc = baseText ? parse(baseText, baseFile) : null;
  const layers = [...dlcs.map((d) => [d, path.join(X4, d, rel)]), ['swi', swiRelSet.has(rel) ? swiFile(rel) : null]]
    .filter(([, f]) => f && read(f)).map(([n, f]) => [n, parse(read(f), f)]).filter(([, d]) => d);
  stats.parseMs += performance.now() - p0;
  for (const [name, d] of layers) {
    if (d.documentElement?.tagName === 'diff') { if (doc) apply(doc, d.documentElement, name, rel); else noTarget++; }
    else doc ??= d;
  }
  perFile.push([rel, performance.now() - p0]);
  if (doc) { const s = serialize(doc).join(''); hash.update(rel + '\0' + s + '\0'); if (dumpDir) fs.writeFileSync(path.join(dumpDir, rel.replaceAll('/', '__')), s); }
}
const totalMs = performance.now() - t0;
const counts = {}; for (const o of outcomes) { const k = o.split('\t')[4].split(' ')[0]; counts[k] = (counts[k] ?? 0) + 1; }
const r = (x) => Math.round(x);
const sorted = perFile.map((x) => x[1]).sort((a, b) => a - b);
console.log(JSON.stringify({ dom: DOM, copy: DOM === 'own' ? copyMode : 'importNode', files: rels.length, inputs: texts.size, inputMB: +(bytes / 1e6).toFixed(1), parseOnlyMs: r(parseOnlyMs), totalMs: r(totalMs), parseMs: r(stats.parseMs), selectMs: r(stats.selectMs), fastMs: r(stats.fastMs), fallbackMs: r(stats.fallbackMs), applyMs: r(stats.applyMs), ops: stats.ops, selects: stats.selects, fast: stats.fast, fallback: stats.fallback, relabels: stats.relabels, noTarget, parseErrors: parseErrors.size, perFile_p50_p90_p99_max: [0.5, 0.9, 0.99, 1].map((q) => r(sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))])), maxRssMB: r(process.resourceUsage().maxRSS / 1024), outcomes: counts, docsHash: hash.digest('hex').slice(0, 16), outcomesHash: crypto.createHash('sha256').update(outcomes.join('\n')).digest('hex').slice(0, 16) }, null, 1));
console.log('SLOWEST FILES:\n' + perFile.sort((a, b) => b[1] - a[1]).slice(0, 5).map(([f, ms]) => `${r(ms)}ms\t${f}`).join('\n'));
if (parseErrors.size) console.log('PARSE ERRORS:\n' + [...parseErrors].slice(0, 20).map(([f, e]) => `${f}\t${e}`).join('\n'));
if (logPath) fs.writeFileSync(logPath, outcomes.join('\n') + '\n');
