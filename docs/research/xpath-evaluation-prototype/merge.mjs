// PROTOTYPE — throwaway. Answers "XPath evaluation strategy for the merge engine" (issue #15).
// Merges every file that X4 8.00 DLC diffs or SWI 0.91hf1 diffs touch, with one of four XPath engines:
//   base : npm xpath, document order index rebuilt lazily after any mutation (the #3 research approach)
//   A    : npm xpath, incremental document-order labels (new nodes labelled lazily, gap-based floats)
//   B    : own fast-path evaluator for common forms, falling back to `base` for the rest
//   BA   : own fast-path evaluator, falling back to `A`
// Usage: node merge.mjs <engine> [--scope swi|all] [--log out.tsv]
// Reads from hard-coded local reference paths; uses node_modules from a sibling repo. No game files committed.
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const req = createRequire('/home/ecarlste/workspace/x4-swi-bounty-hunter/package.json');
const { DOMParser, XMLSerializer } = req('@xmldom/xmldom');
const xpath = req('xpath');

const X4 = '/mnt/e/x4-dev/reference/x4-8.00';
const SWI = '/mnt/e/x4-dev/reference/mods/swi-0.91hf1';
const engine = process.argv[2] ?? 'BA';
const scope = process.argv.includes('--scope') ? process.argv[process.argv.indexOf('--scope') + 1] : 'all';
const logPath = process.argv.includes('--log') ? process.argv[process.argv.indexOf('--log') + 1] : null;

const parse = (t) => new DOMParser({ onError: () => {} }).parseFromString(t.replace(/^﻿/, ''), 'text/xml');
const els = (n) => Array.from(n.childNodes).filter((c) => c.nodeType === 1);
const stats = { fastMs: 0, fallbackMs: 0, parseMs: 0, selectMs: 0, applyMs: 0, ops: 0, selects: 0, fast: 0, fallback: 0, relabels: 0, reindexes: 0, orFix: 0 };
const misses = new Map(); // fallback expression shapes

// ---------- X4 tolerates `or.='x'`; npm xpath does not. Insert the space X4 doesn't need.
const fixExpr = (e) => { const f = e.replace(/(?<=[\s\])'"])(or|and)(?=[.@(])/g, '$1 '); if (f !== e) stats.orFix++; return f; };

// ---------- document order: install one compareDocumentPosition according to the engine
const NodeProto = (() => { let p = parse('<r/>').documentElement; while (p && !Object.hasOwn(p, 'compareDocumentPosition')) p = Object.getPrototypeOf(p); return p; })();
const useIncremental = engine === 'A' || engine === 'BA';

// base: full reindex when dirty
let order = new WeakMap(); let orderDoc = null; let dirty = true;
const reindex = (doc) => { stats.reindexes++; order = new WeakMap(); let i = 0; const walk = (n) => { order.set(n, i++); if (n.attributes) for (let k = 0; k < n.attributes.length; k++) order.set(n.attributes[k], i++); for (let c = n.firstChild; c; c = c.nextSibling) walk(c); }; walk(doc); orderDoc = doc; dirty = false; };
const markDirty = () => { dirty = true; };

// A: gap labels. Non-attribute nodes carry a float label; attributes sort by (owner label, 1, index).
const GAP = 65536;
let label = new WeakMap();
const fullLabel = (doc) => { stats.relabels++; label = new WeakMap(); let i = 0; const walk = (n) => { label.set(n, (i++) * GAP); for (let c = n.firstChild; c; c = c.nextSibling) walk(c); }; walk(doc); };
const labelOf = (n) => {
  const l = label.get(n);
  if (l !== undefined) return l;
  // highest unlabelled ancestor, widened to the run of unlabelled siblings around it
  let top = n; while (top.parentNode && !label.has(top.parentNode)) top = top.parentNode;
  if (!top.parentNode) { fullLabel(top.ownerDocument ?? top); return label.get(n); }
  let L = top, R = top;
  while (L.previousSibling && !label.has(L.previousSibling)) L = L.previousSibling;
  while (R.nextSibling && !label.has(R.nextSibling)) R = R.nextSibling;
  // nearest labelled node before the run
  let p = L.previousSibling;
  if (p) { for (;;) { let c = p.lastChild; while (c && !label.has(c)) c = c.previousSibling; if (!c) break; p = c; } } else p = L.parentNode;
  const prev = label.get(p);
  // nearest labelled node after the run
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

NodeProto.compareDocumentPosition = useIncremental
  ? function (o) { const a = keyOf(this), b = keyOf(o); for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? 4 : 2; return 0; }
  : function (o) { const d = this.ownerDocument ?? this; if (dirty || orderDoc !== d) reindex(d); const a = order.get(this), b = order.get(o); return a === b ? 0 : a < b ? 4 : 2; };

// ---------- B: fast path for the common shapes
// path   := ('/'|'//') step (('/'|'//') step)* ('/@' name | '/text()')?
// step   := name|'*' pred*      pred := '[' (@name | @name=lit | integer) ( ' and ' same )* ']'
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
    // `//x[n]` is positional per parent — leave it to the fallback; `//` only supported as the first step
    if (prog.steps.some((s, i) => s.desc && (i > 0 || s.preds.some((p) => p.some((a) => a.pos))))) prog = null;
    if (prog && prog.steps.some((s) => s.preds.some((p) => p.length > 1 && p.some((a) => a.pos)))) prog = null;
  }
  compiled.set(expr, prog);
  return prog;
};

// tag index for leading `//name`, kept up to date by insert hooks; removed nodes filtered on read
const tagIndex = new WeakMap();
const indexAdd = (map, n) => { if (n.nodeType !== 1) return; let s = map.get(n.tagName); if (!s) map.set(n.tagName, (s = new Set())); s.add(n); for (let c = n.firstChild; c; c = c.nextSibling) indexAdd(map, c); };
const tagsOf = (doc) => { let m = tagIndex.get(doc); if (!m) { m = new Map(); indexAdd(m, doc.documentElement); tagIndex.set(doc, m); } return m; };
const connected = (n, doc) => { while (n.parentNode) n = n.parentNode; return n === doc; };
const onInsert = (doc, n) => { const m = tagIndex.get(doc); if (m) indexAdd(m, n); };

const testPred = (el, atoms) => atoms.every((a) => { const v = el.getAttribute(a.attr); return a.val === undefined ? el.hasAttribute(a.attr) : el.hasAttribute(a.attr) && v === a.val; });
const runFast = (prog, doc) => {
  let ctx = [doc];
  for (const [i, s] of prog.steps.entries()) {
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
  if (prog.tail?.text) return ctx.flatMap((el) => Array.from(el.childNodes).filter((c) => c.nodeType === 3));
  return ctx;
};
const shape = (e) => e.replace(/'[^']*'|"[^"]*"/g, "'…'").replace(/\b\d+\b/g, 'N');

function select(expr, doc) {
  stats.selects++;
  const t0 = performance.now();
  try {
    if (engine === 'B' || engine === 'BA') {
      const prog = compile(expr);
      if (prog) { const r = runFast(prog, doc); if (r) { stats.fast++; stats.fastMs += performance.now() - t0; return r; } }
      stats.fallback++; const sh = shape(expr); misses.set(sh, (misses.get(sh) ?? 0) + 1);
    }
    const r = xpath.select(fixExpr(expr), doc); stats.fallbackMs += performance.now() - t0; return r;
  } finally { stats.selectMs += performance.now() - t0; }
}

// ---------- applying a diff (game semantics from #13/#14: exactly one match, else skip)
const outcomes = [];
function apply(doc, diff, layer, rel) {
  for (const op of els(diff)) {
    stats.ops++;
    const sel = op.getAttribute('sel');
    const rec = (o) => outcomes.push(`${layer}\t${rel}\t${op.tagName}\t${sel}\t${o}`);
    const cond = op.getAttribute('if');
    if (cond) {
      let r; try { r = select(cond, doc); } catch (e) { rec('if-error'); continue; }
      if (Array.isArray(r) ? r.length === 0 : !r) { rec('if-false'); continue; }
    }
    let nodes; try { nodes = select(sel, doc); } catch (e) { rec('sel-error ' + e.message.split('\n')[0]); continue; }
    if (!Array.isArray(nodes)) { rec('sel-not-nodeset'); continue; }
    if (nodes.length !== 1) { rec(nodes.length ? 'multi ' + nodes.length : 'zero'); continue; }
    const t0 = performance.now();
    const target = nodes[0];
    const content = els(op).map((n) => doc.importNode(n, true));
    const ins = (parent, node, before) => { parent.insertBefore(node, before); onInsert(doc, node); };
    markDirty();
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

// ---------- jobs: every file a DLC or SWI diff touches
const dlcs = fs.readdirSync(X4).filter((d) => d.startsWith('ego_dlc_')).sort();
const xmlUnder = (root) => { const out = []; const walk = (rel) => { for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) { const r = path.join(rel, e.name); if (e.isDirectory()) walk(r); else if (r.endsWith('.xml')) out.push(r); } }; if (fs.existsSync(root)) walk(''); return out; };
const swiFile = (rel) => [path.join(SWI, 'ext02', rel), path.join(SWI, 'ext', rel)].find((f) => fs.existsSync(f));
const isDiff = (f) => /^\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[\s\S]*?\]>\s*)?<diff[\s>]/.test(fs.readFileSync(f, 'utf8').replace(/^﻿/, '').slice(0, 4000));
const swiRels = [...new Set([...xmlUnder(path.join(SWI, 'ext')), ...xmlUnder(path.join(SWI, 'ext02'))])].filter((r) => isDiff(swiFile(r)));
const dlcRels = scope === 'all' ? dlcs.flatMap((d) => xmlUnder(path.join(X4, d)).filter((r) => isDiff(path.join(X4, d, r)))) : [];
const rels = [...new Set([...swiRels, ...dlcRels])].sort();

// read everything up front so timing is about merging, not drvfs
const readT0 = performance.now();
const texts = new Map(); const read = (f) => { if (!texts.has(f)) texts.set(f, fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null); return texts.get(f); };
for (const rel of rels) { read(path.join(X4, 'base', rel)); for (const d of dlcs) read(path.join(X4, d, rel)); const s = swiFile(rel); if (s) read(s); }
const readMs = performance.now() - readT0;

const hash = crypto.createHash('sha256');
const ser = new XMLSerializer();
const t0 = performance.now();
let noTarget = 0; const perFile = [];
for (const rel of rels) {
  const p0 = performance.now();
  const baseText = read(path.join(X4, 'base', rel));
  let doc = baseText ? parse(baseText) : null;
  const layers = [...dlcs.map((d) => [d, read(path.join(X4, d, rel))]), ['swi', swiRels.includes(rel) ? read(swiFile(rel)) : null]].filter(([, t]) => t).map(([n, t]) => [n, parse(t)]);
  stats.parseMs += performance.now() - p0;
  for (const [name, d] of layers) {
    if (d.documentElement?.tagName === 'diff') { if (doc) apply(doc, d.documentElement, name, rel); else noTarget++; }
    else doc ??= d;
  }
  perFile.push([rel, performance.now() - p0]);
  if (doc) hash.update(rel + '\0' + ser.serializeToString(doc) + '\0');
}
const totalMs = performance.now() - t0;
const counts = {}; for (const o of outcomes) { const k = o.split('\t')[4].split(' ')[0]; counts[k] = (counts[k] ?? 0) + 1; }
const r = (x) => Math.round(x);
console.log(JSON.stringify({ engine, scope, files: rels.length, readMs: r(readMs), totalMs: r(totalMs), parseMs: r(stats.parseMs), selectMs: r(stats.selectMs), fastMs: r(stats.fastMs), fallbackMs: r(stats.fallbackMs), applyMs: r(stats.applyMs), ops: stats.ops, selects: stats.selects, fast: stats.fast, fallback: stats.fallback, reindexes: stats.reindexes, relabels: stats.relabels, orFix: stats.orFix, noTarget, outcomes: counts, docsHash: hash.digest('hex').slice(0, 16), outcomesHash: crypto.createHash('sha256').update(outcomes.join('\n')).digest('hex').slice(0, 16) }, null, 1));
console.log('SLOWEST FILES:\n' + perFile.sort((a, b) => b[1] - a[1]).slice(0, 8).map(([f, ms]) => `${r(ms)}ms\t${f}`).join('\n'));
const sorted = perFile.map((x) => x[1]).sort((a, b) => a - b); console.log('per-file p50/p90/p99/max ms', [0.5, 0.9, 0.99, 1].map((q) => r(sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))])).join('/'));
if (misses.size) console.log('FALLBACK SHAPES:\n' + [...misses].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([s, n]) => `${n}\t${s}`).join('\n'));
if (logPath) fs.writeFileSync(logPath, outcomes.join('\n') + '\n');
